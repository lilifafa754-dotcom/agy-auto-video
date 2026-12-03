"""Free Edge-TTS voice synthesis with exact word/sentence timing extraction."""

from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple


@dataclass
class TimedCue:
    start: float
    end: float
    text: str


@dataclass
class SceneAudio:
    audio_path: Path
    duration: float
    cues: List[TimedCue]


_SENTENCE_SPLIT_RE = re.compile(r"(?<=[。！？；：.!?;:\n])|(?<=[，、,])")


def probe_audio_duration(audio_path: Path) -> float:
    """Measure exact audio duration in seconds using ffprobe."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        str(audio_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed on {audio_path}: {proc.stderr.strip()}")
    data = json.loads(proc.stdout or "{}")
    dur_raw = (data.get("format") or {}).get("duration")
    if dur_raw is None:
        raise RuntimeError(f"Could not read duration from {audio_path}")
    return max(0.2, float(dur_raw))


def split_text_for_cues(text: str, max_chars: int = 16) -> List[str]:
    """Split Chinese/bilingual narration into crisp subtitle-sized phrases."""
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return []

    raw_parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(cleaned) if p and p.strip()]
    merged: List[str] = []
    buf = ""
    for part in raw_parts:
        if not buf:
            buf = part
        elif len(buf) + len(part) <= max_chars and not buf.endswith(("。", "！", "？", ".", "!", "?")):
            buf += part
        else:
            merged.append(buf)
            buf = part
    if buf:
        merged.append(buf)

    # Hard-wrap overly long chunks without punctuation
    final: List[str] = []
    for chunk in merged:
        if len(chunk) <= max_chars + 4:
            final.append(chunk)
            continue
        start = 0
        while start < len(chunk):
            final.append(chunk[start : start + max_chars])
            start += max_chars
    return final


def build_proportional_cues(text: str, duration: float, max_chars: int = 16) -> List[TimedCue]:
    """Fallback proportional phrase cues weighted by character length."""
    phrases = split_text_for_cues(text, max_chars=max_chars)
    if not phrases:
        return []
    weights = [max(1, len(re.sub(r"[\s，。！？、,.!?;:：；]", "", p))) for p in phrases]
    total_w = float(sum(weights))
    cues: List[TimedCue] = []
    cursor = 0.0
    for idx, (phrase, w) in enumerate(zip(phrases, weights)):
        seg_dur = duration * (w / total_w)
        end = duration if idx == len(phrases) - 1 else min(duration, cursor + seg_dur)
        cues.append(TimedCue(start=cursor, end=max(cursor + 0.15, end), text=phrase))
        cursor = end
    return cues


def group_boundary_events(
    events: List[Tuple[float, float, str]],
    max_chars: int = 16,
    max_gap_sec: float = 0.45,
) -> List[TimedCue]:
    """Group fine-grained Edge-TTS WordBoundary/SentenceBoundary events into readable cues."""
    if not events:
        return []
    cues: List[TimedCue] = []
    cur_start = events[0][0]
    cur_end = events[0][1]
    cur_tokens: List[str] = [events[0][2]]

    def _join_tokens(tokens: List[str]) -> str:
        out = ""
        for tok in tokens:
            if not out:
                out = tok
            elif re.match(r"^[A-Za-z0-9]", tok) and re.search(r"[A-Za-z0-9]$", out):
                out += " " + tok
            else:
                out += tok
        return out.strip()

    for start, end, tok in events[1:]:
        candidate = _join_tokens(cur_tokens + [tok])
        prev_text = _join_tokens(cur_tokens)
        should_break = (
            len(candidate) > max_chars
            or (start - cur_end) > max_gap_sec
            or prev_text.endswith(("。", "！", "？", ".", "!", "?", "；", ";"))
        )
        if should_break and prev_text:
            cues.append(TimedCue(start=cur_start, end=max(cur_start + 0.12, cur_end), text=prev_text))
            cur_start = start
            cur_end = end
            cur_tokens = [tok]
        else:
            cur_end = max(cur_end, end)
            cur_tokens.append(tok)

    tail = _join_tokens(cur_tokens)
    if tail:
        cues.append(TimedCue(start=cur_start, end=max(cur_start + 0.12, cur_end), text=tail))
    return cues


def _detect_http_proxy() -> Optional[str]:
    """Read HTTP(S) proxy from env vars or Windows/macOS system proxy settings for edge-tts."""
    candidates: List[str] = []
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        val = os.environ.get(key, "").strip()
        if val:
            candidates.append(val)
    try:
        sys_proxies = urllib.request.getproxies()
        for key in ("https", "http", "all"):
            val = str(sys_proxies.get(key) or "").strip()
            if val:
                candidates.append(val)
    except Exception:
        pass

    for raw in candidates:
        if raw.lower().startswith(("http://", "https://")):
            return raw
        if "://" not in raw and ":" in raw:
            return f"http://{raw}"
    return None


async def _stream_once(
    edge_tts_mod,
    text: str,
    audio_path: Path,
    voice: str,
    rate: str,
    pitch: str,
    proxy: Optional[str],
) -> Tuple[List[Tuple[float, float, str]], List[Tuple[float, float, str]]]:
    kwargs = {"rate": rate, "pitch": pitch}
    if proxy:
        kwargs["proxy"] = proxy
    try:
        communicate = edge_tts_mod.Communicate(text, voice, boundary="WordBoundary", **kwargs)
    except TypeError:
        communicate = edge_tts_mod.Communicate(text, voice, **kwargs)

    word_events: List[Tuple[float, float, str]] = []
    sentence_events: List[Tuple[float, float, str]] = []

    with audio_path.open("wb") as fp:
        async for chunk in communicate.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                fp.write(chunk["data"])
            elif ctype in ("WordBoundary", "SentenceBoundary"):
                offset_sec = float(chunk.get("offset", 0)) / 10_000_000.0
                dur_sec = float(chunk.get("duration", 0)) / 10_000_000.0
                piece = str(chunk.get("text", "") or "").strip()
                if piece:
                    entry = (offset_sec, offset_sec + max(0.05, dur_sec), piece)
                    if ctype == "WordBoundary":
                        word_events.append(entry)
                    else:
                        sentence_events.append(entry)

    return word_events, sentence_events


async def _synthesize_async(
    text: str,
    audio_path: Path,
    voice: str,
    rate: str,
    pitch: str,
    max_cue_chars: int,
    display_text: Optional[str] = None,
) -> SceneAudio:
    try:
        import edge_tts  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Missing dependency 'edge-tts'. Run scripts/setup.ps1 to initialize ~/.agy-auto-video/.venv."
        ) from exc

    audio_path.parent.mkdir(parents=True, exist_ok=True)
    detected_proxy = _detect_http_proxy()
    attempts: List[Optional[str]] = [detected_proxy, detected_proxy, None] if detected_proxy else [None, None]

    last_err: Optional[Exception] = None
    word_events: List[Tuple[float, float, str]] = []
    sentence_events: List[Tuple[float, float, str]] = []
    for idx, proxy_url in enumerate(attempts):
        try:
            word_events, sentence_events = await _stream_once(
                edge_tts_mod=edge_tts,
                text=text,
                audio_path=audio_path,
                voice=voice,
                rate=rate,
                pitch=pitch,
                proxy=proxy_url,
            )
            if audio_path.exists() and audio_path.stat().st_size > 100:
                last_err = None
                break
        except Exception as exc:
            last_err = exc
            if idx < len(attempts) - 1:
                await asyncio.sleep(0.5)

    if last_err is not None:
        raise last_err

    duration = probe_audio_duration(audio_path)

    # If user overrode on-screen display_text, map proportionally to exact audio duration.
    if display_text and display_text.strip() and display_text.strip() != text.strip():
        cues = build_proportional_cues(display_text, duration, max_chars=max_cue_chars)
    elif len(word_events) >= 2:
        cues = group_boundary_events(word_events, max_chars=max_cue_chars)
    elif len(sentence_events) >= 2:
        cues = group_boundary_events(sentence_events, max_chars=max_cue_chars)
    else:
        cues = build_proportional_cues(text, duration, max_chars=max_cue_chars)

    if not cues:
        cues = [TimedCue(start=0.0, end=duration, text=(display_text or text).strip())]

    # Clamp cue bounds safely within [0, duration]
    clamped: List[TimedCue] = []
    for cue in cues:
        s = max(0.0, min(cue.start, max(0.0, duration - 0.1)))
        e = max(s + 0.1, min(cue.end, duration))
        clamped.append(TimedCue(start=s, end=e, text=cue.text))

    return SceneAudio(audio_path=audio_path, duration=duration, cues=clamped)


def synthesize_scene(
    text: str,
    audio_path: Path,
    voice: str = "zh-CN-XiaoxiaoNeural",
    rate: str = "+4%",
    pitch: str = "+0Hz",
    max_cue_chars: int = 16,
    display_text: Optional[str] = None,
) -> SceneAudio:
    """Synchronous entry point to synthesize a single scene narration with Edge-TTS."""
    return asyncio.run(
        _synthesize_async(
            text=text,
            audio_path=audio_path,
            voice=voice,
            rate=rate,
            pitch=pitch,
            max_cue_chars=max_cue_chars,
            display_text=display_text,
        )
    )
