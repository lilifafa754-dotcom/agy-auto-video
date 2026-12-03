"""Stock media retrieval (Pexels / Pixabay) with local cache and local-folder fallback."""

from __future__ import annotations

import hashlib
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
SUPPORTED_MEDIA_EXTS = VIDEO_EXTS | IMAGE_EXTS

FALLBACK_PALETTE = [
    "#141E30",
    "#1B263B",
    "#1E1B4B",
    "#0F3D3E",
    "#231942",
    "#1A2A3A",
]


@dataclass
class ResolvedMedia:
    path: Path
    kind: str  # "video" | "image"
    source: str  # "local" | "pexels" | "pixabay" | "color-fallback"
    attribution: str = ""


def _is_image(path: Path) -> bool:
    return path.suffix.lower() in IMAGE_EXTS


def list_local_media(media_dir: Path) -> List[Path]:
    """List supported video and image files inside a local footage folder."""
    if not media_dir.exists() or not media_dir.is_dir():
        return []
    files = [
        p
        for p in sorted(media_dir.iterdir())
        if p.is_file() and p.suffix.lower() in SUPPORTED_MEDIA_EXTS
    ]
    return files


def _pick_local_clip(
    pool: List[Path],
    queries: List[str],
    used_paths: Set[Path],
    scene_index: int,
) -> Optional[Path]:
    if not pool:
        return None
    unused = [p for p in pool if p not in used_paths]
    candidates = unused if unused else pool

    # Try lightweight filename keyword match first
    tokens = {
        tok
        for q in queries
        for tok in re.findall(r"[a-z0-9\u4e00-\u9fff]+", q.lower())
        if len(tok) >= 2
    }
    if tokens:
        scored: List[Tuple[int, Path]] = []
        for p in candidates:
            stem = p.stem.lower()
            score = sum(1 for tok in tokens if tok in stem)
            if score > 0:
                scored.append((score, p))
        if scored:
            scored.sort(key=lambda item: (-item[0], item[1].name))
            return scored[0][1]

    return candidates[scene_index % len(candidates)]


def _select_best_pexels_file(video_files: List[Dict], want_portrait: bool) -> Optional[Dict]:
    mp4s = [f for f in video_files if (f.get("file_type") or "").lower() == "video/mp4" and f.get("link")]
    if not mp4s:
        return None

    def _score(f: Dict) -> Tuple[int, int, int]:
        w = int(f.get("width") or 0)
        h = int(f.get("height") or 0)
        is_portrait = h >= w
        orient_ok = 1 if (is_portrait == want_portrait) else 0
        short_side = min(w, h)
        # Prefer ~1080p HD (720 <= short_side <= 1200) over tiny previews or huge 4K streams
        if 720 <= short_side <= 1200:
            res_tier = 3
        elif short_side > 1200:
            res_tier = 2
        else:
            res_tier = 1
        return (orient_ok, res_tier, -abs(short_side - 1080))

    mp4s.sort(key=_score, reverse=True)
    return mp4s[0]


def _download_file(client, url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        with client.stream("GET", url, follow_redirects=True, timeout=60.0) as resp:
            resp.raise_for_status()
            with tmp.open("wb") as fp:
                for chunk in resp.iter_bytes(chunk_size=65536):
                    if chunk:
                        fp.write(chunk)
        tmp.replace(dest)
        return dest
    except Exception:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass
        raise


def _search_pexels(
    client,
    api_key: str,
    queries: List[str],
    want_portrait: bool,
    min_duration: float,
    used_ids: Set[str],
    cache_dir: Path,
) -> Optional[ResolvedMedia]:
    orientation = "portrait" if want_portrait else "landscape"
    headers = {"Authorization": api_key}

    for query in queries:
        if not query.strip():
            continue
        resp = client.get(
            "https://api.pexels.com/videos/search",
            params={"query": query.strip(), "orientation": orientation, "per_page": 12},
            headers=headers,
            timeout=20.0,
        )
        if resp.status_code == 401:
            raise RuntimeError("Pexels API key was rejected (HTTP 401). Check ~/.agy-auto-video/config.json.")
        if resp.status_code >= 400:
            continue
        videos = resp.json().get("videos") or []
        if not videos:
            continue

        # Prefer clips longer than target narration and not yet used
        ordered = sorted(
            videos,
            key=lambda v: (
                0 if f"pexels:{v.get('id')}" in used_ids else 1,
                1 if float(v.get("duration") or 0) >= min_duration else 0,
                -abs(float(v.get("duration") or 8) - max(min_duration, 6.0)),
            ),
            reverse=True,
        )

        for vid in ordered:
            vid_id = str(vid.get("id") or "")
            if not vid_id:
                continue
            key = f"pexels:{vid_id}"
            if key in used_ids and len(ordered) > 1:
                continue
            chosen = _select_best_pexels_file(vid.get("video_files") or [], want_portrait=want_portrait)
            if not chosen:
                continue
            cache_file = cache_dir / f"pexels_{vid_id}_{orientation}.mp4"
            if not cache_file.exists() or cache_file.stat().st_size < 10_000:
                _download_file(client, chosen["link"], cache_file)
            used_ids.add(key)
            author = ((vid.get("user") or {}).get("name") or "Pexels Creator").strip()
            page_url = vid.get("url") or "https://www.pexels.com"
            return ResolvedMedia(
                path=cache_file,
                kind="video",
                source="pexels",
                attribution=f"Video by {author} on Pexels ({page_url})",
            )
    return None


def _search_pixabay(
    client,
    api_key: str,
    queries: List[str],
    want_portrait: bool,
    used_ids: Set[str],
    cache_dir: Path,
) -> Optional[ResolvedMedia]:
    for query in queries:
        if not query.strip():
            continue
        resp = client.get(
            "https://pixabay.com/api/videos/",
            params={"key": api_key, "q": query.strip(), "per_page": 12, "safesearch": "true"},
            timeout=20.0,
        )
        if resp.status_code >= 400:
            continue
        hits = resp.json().get("hits") or []
        for hit in hits:
            vid_id = str(hit.get("id") or "")
            if not vid_id:
                continue
            key = f"pixabay:{vid_id}"
            if key in used_ids and len(hits) > 1:
                continue
            streams = hit.get("videos") or {}
            picked = streams.get("medium") or streams.get("large") or streams.get("small")
            if not picked or not picked.get("url"):
                continue
            suffix = "portrait" if want_portrait else "landscape"
            cache_file = cache_dir / f"pixabay_{vid_id}_{suffix}.mp4"
            if not cache_file.exists() or cache_file.stat().st_size < 10_000:
                _download_file(client, picked["url"], cache_file)
            used_ids.add(key)
            author = str(hit.get("user") or "Pixabay Creator").strip()
            page_url = hit.get("pageURL") or "https://pixabay.com"
            return ResolvedMedia(
                path=cache_file,
                kind="video",
                source="pixabay",
                attribution=f"Video by {author} on Pixabay ({page_url})",
            )
    return None


def generate_color_fallback_clip(
    dest: Path,
    width: int,
    height: int,
    duration: float,
    fps: int,
    scene_index: int,
) -> ResolvedMedia:
    """Create a subtle gradient/vignette fallback clip via FFmpeg for offline smoke testing."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    color_hex = FALLBACK_PALETTE[scene_index % len(FALLBACK_PALETTE)]
    # Add a subtle vignette and gentle film grain so fallback frames look intentional
    vf = "vignette=angle=PI/4,noise=alls=4:allf=t"
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c={color_hex}:s={width}x{height}:r={fps}:d={duration:.3f}",
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-an",
        str(dest),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg color fallback failed: {proc.stderr.strip()}")
    return ResolvedMedia(path=dest, kind="video", source="color-fallback", attribution="")


class MediaResolver:
    """Resolves one media clip per scene using local files, Pexels, Pixabay, or optional color fallback."""

    def __init__(
        self,
        cache_dir: Path,
        pexels_api_key: str = "",
        pixabay_api_key: str = "",
        media_dir: Optional[Path] = None,
        allow_color_fallback: bool = False,
    ) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.pexels_api_key = pexels_api_key.strip()
        self.pixabay_api_key = pixabay_api_key.strip()
        self.local_pool = list_local_media(media_dir) if media_dir else []
        self.allow_color_fallback = allow_color_fallback
        self.used_local: Set[Path] = set()
        self.used_remote: Set[str] = set()
        self._client = None

    def _get_http_client(self):
        if self._client is None:
            try:
                import httpx  # type: ignore
            except ImportError as exc:
                raise RuntimeError(
                    "Missing dependency 'httpx'. Run scripts/setup.ps1 to initialize ~/.agy-auto-video/.venv."
                ) from exc
            self._client = httpx.Client(headers={"User-Agent": "agy-auto-video/1.0"})
        return self._client

    def close(self) -> None:
        if self._client is not None:
            self._client.close()
            self._client = None

    def resolve_scene_media(
        self,
        scene_index: int,
        queries: List[str],
        local_media: Optional[str],
        want_portrait: bool,
        min_duration: float,
        temp_dir: Path,
        width: int,
        height: int,
        fps: int,
    ) -> ResolvedMedia:
        # 1. Explicit per-scene local_media override
        if local_media:
            explicit = Path(local_media).expanduser().resolve()
            if not explicit.exists():
                raise FileNotFoundError(f"Scene {scene_index + 1} local_media not found: {explicit}")
            return ResolvedMedia(
                path=explicit,
                kind="image" if _is_image(explicit) else "video",
                source="local",
            )

        # 2. Shared --media-dir local footage pool
        if self.local_pool:
            picked = _pick_local_clip(self.local_pool, queries, self.used_local, scene_index)
            if picked is not None:
                self.used_local.add(picked)
                return ResolvedMedia(
                    path=picked,
                    kind="image" if _is_image(picked) else "video",
                    source="local",
                )

        # 3. Online Pexels -> Pixabay stock search
        search_queries = list(queries) if queries else ["cinematic modern background abstract"]
        if self.pexels_api_key:
            client = self._get_http_client()
            found = _search_pexels(
                client=client,
                api_key=self.pexels_api_key,
                queries=search_queries,
                want_portrait=want_portrait,
                min_duration=min_duration,
                used_ids=self.used_remote,
                cache_dir=self.cache_dir,
            )
            if found is not None:
                return found

        if self.pixabay_api_key:
            client = self._get_http_client()
            found = _search_pixabay(
                client=client,
                api_key=self.pixabay_api_key,
                queries=search_queries,
                want_portrait=want_portrait,
                used_ids=self.used_remote,
                cache_dir=self.cache_dir,
            )
            if found is not None:
                return found

        # 4. Optional offline color backdrop fallback
        if self.allow_color_fallback:
            digest = hashlib.sha1(f"{scene_index}:{','.join(search_queries)}".encode("utf-8")).hexdigest()[:8]
            out_clip = temp_dir / f"fallback_{scene_index:02d}_{digest}.mp4"
            return generate_color_fallback_clip(
                dest=out_clip,
                width=width,
                height=height,
                duration=min_duration + 0.5,
                fps=fps,
                scene_index=scene_index,
            )

        raise RuntimeError(
            "No footage source available for scene "
            f"{scene_index + 1}. Provide --media-dir <folder>, set a free pexels_api_key in "
            "~/.agy-auto-video/config.json, or pass --allow-color-fallback for offline preview."
        )
