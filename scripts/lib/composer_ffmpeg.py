"""Pure-FFmpeg video compositor with RTX NVENC auto-detection, ASS burn-in, and BGM ducking."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

from .media_pexels import ResolvedMedia
from .subtitle_ass import escape_ffmpeg_filter_path

BGM_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}


def _run_ffmpeg(cmd: List[str], step_label: str) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        tail = "\n".join((proc.stderr or "").splitlines()[-25:])
        raise RuntimeError(f"FFmpeg failed during '{step_label}' (exit {proc.returncode}):\n{tail}")


def detect_nvenc_support() -> bool:
    """Actively probe whether h264_nvenc works on the current GPU and driver."""
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x256:r=30:d=0.1",
        "-c:v",
        "h264_nvenc",
        "-f",
        "null",
        "-",
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15, check=False)
        return proc.returncode == 0
    except Exception:
        return False


def pick_bgm_file(bgm_override: Optional[str], bgm_dir: Path, mood: str = "calm") -> Optional[Path]:
    """Select an explicit BGM track or match one by mood keyword from ~/.agy-auto-video/bgm."""
    if bgm_override:
        if bgm_override.strip().lower() in ("none", "off", "false"):
            return None
        explicit = Path(bgm_override).expanduser().resolve()
        if not explicit.exists():
            raise FileNotFoundError(f"BGM file not found: {explicit}")
        return explicit

    if not mood or mood.strip().lower() in ("none", "off", "false"):
        return None
    if not bgm_dir.exists() or not bgm_dir.is_dir():
        return None

    tracks = [p for p in sorted(bgm_dir.iterdir()) if p.is_file() and p.suffix.lower() in BGM_EXTS]
    if not tracks:
        return None

    mood_key = mood.strip().lower()
    for track in tracks:
        if mood_key in track.stem.lower():
            return track
    return tracks[0]


def normalize_scene_clip(
    media: ResolvedMedia,
    dest_mp4: Path,
    duration: float,
    width: int,
    height: int,
    fps: int,
) -> Path:
    """Normalize a video or still image into exact WxH, fps, yuv420p, and exact duration."""
    dest_mp4.parent.mkdir(parents=True, exist_ok=True)
    frames = max(1, int(round(duration * fps)))

    if media.kind == "image":
        # Gentle Ken Burns zoom-in for still images
        vf = (
            f"scale={width * 2}:{height * 2}:force_original_aspect_ratio=increase,"
            f"crop={width * 2}:{height * 2},"
            f"zoompan=z='min(zoom+0.0008,1.12)':d={frames}:"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps},"
            "format=yuv420p,setsar=1"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(media.path),
            "-t",
            f"{duration:.3f}",
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-an",
            str(dest_mp4),
        ]
    else:
        vf = (
            f"scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},"
            f"fps={fps},format=yuv420p,setsar=1"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-stream_loop",
            "-1",
            "-i",
            str(media.path),
            "-t",
            f"{duration:.3f}",
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-an",
            str(dest_mp4),
        ]

    _run_ffmpeg(cmd, f"normalize scene clip {media.path.name}")
    return dest_mp4


def build_narration_track(
    scene_audio_paths: List[Path],
    pause_sec: float,
    output_wav: Path,
) -> Path:
    """Concatenate per-scene voiceovers with exact inter-scene breathing pauses."""
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    if not scene_audio_paths:
        raise RuntimeError("No scene audio files to concatenate.")

    cmd = ["ffmpeg", "-y"]
    for p in scene_audio_paths:
        cmd += ["-i", str(p)]

    filter_parts: List[str] = []
    concat_inputs: List[str] = []
    for idx in range(len(scene_audio_paths)):
        filter_parts.append(
            f"[{idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a{idx}]"
        )
        concat_inputs.append(f"[a{idx}]")
        if idx < len(scene_audio_paths) - 1 and pause_sec > 0.01:
            filter_parts.append(
                f"anullsrc=r=48000:cl=stereo,atrim=0:{pause_sec:.3f},asetpts=PTS-STARTPTS[sil{idx}]"
            )
            concat_inputs.append(f"[sil{idx}]")

    n_segs = len(concat_inputs)
    filter_parts.append(f"{''.join(concat_inputs)}concat=n={n_segs}:v=0:a=1[vo_cat]")
    filter_parts.append("[vo_cat]loudnorm=I=-16:TP=-1.5:LRA=11[vo_out]")

    cmd += [
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        "[vo_out]",
        "-c:a",
        "pcm_s16le",
        str(output_wav),
    ]
    _run_ffmpeg(cmd, "build narration track")
    return output_wav


def compose_final_video(
    normalized_clips: List[Path],
    narration_wav: Path,
    ass_path: Path,
    output_mp4: Path,
    total_duration: float,
    bgm_path: Optional[Path] = None,
    bgm_volume_db: float = -18.0,
    use_nvenc: bool = True,
) -> str:
    """Concatenate clips, burn ASS subtitles, duck BGM under voiceover, and encode final MP4."""
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    concat_list = output_mp4.parent / f".{output_mp4.stem}_concat.txt"
    lines = []
    for clip in normalized_clips:
        escaped_clip = clip.resolve().as_posix().replace("'", "'\\''")
        lines.append(f"file '{escaped_clip}'")
    concat_list.write_text("\n".join(lines) + "\n", encoding="utf-8")

    encoder = "h264_nvenc" if use_nvenc else "libx264"
    escaped_ass = escape_ffmpeg_filter_path(ass_path)
    video_filter = f"[0:v]ass='{escaped_ass}'[vout]"

    try:
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-i",
            str(narration_wav),
        ]

        if bgm_path is not None:
            cmd += ["-stream_loop", "-1", "-i", str(bgm_path)]
            fade_out_start = max(0.0, total_duration - 2.2)
            audio_filter = (
                "[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                "asplit=2[vo_main][vo_sc];"
                f"[2:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"atrim=0:{total_duration:.3f},asetpts=PTS-STARTPTS,"
                f"volume={bgm_volume_db:.1f}dB,"
                f"afade=t=in:st=0:d=1.2,afade=t=out:st={fade_out_start:.3f}:d=2.2[bgm_bed];"
                "[bgm_bed][vo_sc]sidechaincompress=threshold=0.03:ratio=4:attack=80:release=450[bgm_duck];"
                "[vo_main][bgm_duck]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,"
                "alimiter=limit=0.95[aout]"
            )
            filter_complex = f"{video_filter};{audio_filter}"
            audio_map = "[aout]"
        else:
            filter_complex = video_filter
            audio_map = "1:a"

        cmd += [
            "-filter_complex",
            filter_complex,
            "-map",
            "[vout]",
            "-map",
            audio_map,
        ]

        if encoder == "h264_nvenc":
            cmd += ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "20", "-pix_fmt", "yuv420p"]
        else:
            cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p"]

        cmd += [
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            "-shortest",
            str(output_mp4),
        ]
        _run_ffmpeg(cmd, f"compose final MP4 ({encoder})")
        return encoder
    finally:
        if concat_list.exists():
            try:
                concat_list.unlink()
            except OSError:
                pass


def probe_video_summary(video_path: Path) -> Dict[str, Any]:
    """Verify rendered MP4 streams and return structured metadata."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate",
        "-of",
        "json",
        str(video_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe verification failed: {proc.stderr.strip()}")
    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams") or []
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt = data.get("format") or {}

    fps_val = 0.0
    if v_stream and v_stream.get("r_frame_rate"):
        num, _, den = str(v_stream["r_frame_rate"]).partition("/")
        try:
            fps_val = round(float(num) / float(den or 1), 2)
        except (ValueError, ZeroDivisionError):
            fps_val = 0.0

    size_bytes = int(fmt.get("size") or (video_path.stat().st_size if video_path.exists() else 0))
    return {
        "exists": video_path.exists(),
        "duration_sec": round(float(fmt.get("duration") or 0.0), 2),
        "size_mb": round(size_bytes / (1024 * 1024), 2),
        "has_video": v_stream is not None,
        "has_audio": a_stream is not None,
        "width": int((v_stream or {}).get("width") or 0),
        "height": int((v_stream or {}).get("height") or 0),
        "fps": fps_val,
        "video_codec": (v_stream or {}).get("codec_name") or "",
        "audio_codec": (a_stream or {}).get("codec_name") or "",
    }
