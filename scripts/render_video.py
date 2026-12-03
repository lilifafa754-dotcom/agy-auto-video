#!/usr/bin/env python3
"""Main rendering CLI for agy-auto-video: storyboard.json -> narrated MP4 with subtitles & BGM."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from lib.composer_ffmpeg import (
    build_narration_track,
    compose_final_video,
    detect_nvenc_support,
    normalize_scene_clip,
    pick_bgm_file,
    probe_video_summary,
)
from lib.config import ensure_runtime_home, load_config
from lib.media_pexels import MediaResolver
from lib.subtitle_ass import write_ass_subtitles
from lib.tts_edge import TimedCue, synthesize_scene


def parse_aspect_ratio(ratio: str) -> Tuple[int, int, bool]:
    norm = ratio.strip()
    if norm == "16:9":
        return (1920, 1080, False)
    if norm == "9:16":
        return (1080, 1920, True)
    raise ValueError(f"Unsupported aspect_ratio '{ratio}'. Use '9:16' or '16:9'.")


def slugify_title(title: str) -> str:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff-]+", "_", title.strip()).strip("_")
    return cleaned[:48] or "auto_video"


def validate_storyboard(data: Any) -> Dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError("storyboard.json root must be a JSON object.")
    scenes = data.get("scenes")
    if not isinstance(scenes, list) or not scenes:
        raise ValueError("storyboard.json requires a non-empty 'scenes' array.")
    for idx, scene in enumerate(scenes):
        if not isinstance(scene, dict):
            raise ValueError(f"Scene #{idx + 1} must be a JSON object.")
        if not str(scene.get("narration") or "").strip():
            raise ValueError(f"Scene #{idx + 1} is missing non-empty 'narration'.")
    return data


def render_from_storyboard(args: argparse.Namespace) -> Dict[str, Any]:
    cfg = load_config(create_if_missing=True)

    sb_path = Path(args.storyboard).expanduser().resolve()
    if not sb_path.exists():
        raise FileNotFoundError(f"Storyboard file not found: {sb_path}")
    sb = validate_storyboard(json.loads(sb_path.read_text(encoding="utf-8-sig")))

    title = str(sb.get("title") or sb_path.stem)
    ratio = str(args.ratio or sb.get("aspect_ratio") or cfg.default_ratio)
    width, height, want_portrait = parse_aspect_ratio(ratio)
    fps = int(sb.get("fps") or 30)
    voice = str(args.voice or sb.get("voice") or cfg.default_voice)
    rate = str(sb.get("rate") or "+4%")
    pitch = str(sb.get("pitch") or "+0Hz")
    style = str(args.style or sb.get("subtitle_style") or cfg.default_subtitle_style)
    font = str(sb.get("subtitle_font") or cfg.subtitle_font)
    bgm_mood = str(sb.get("bgm_mood") or "calm")
    bgm_volume_db = float(sb.get("bgm_volume_db") if sb.get("bgm_volume_db") is not None else -18.0)
    pause_sec = max(0.0, min(1.0, float(sb.get("scene_pause_sec") if sb.get("scene_pause_sec") is not None else 0.22)))
    scenes: List[Dict[str, Any]] = sb["scenes"]

    if args.output:
        output_mp4 = Path(args.output).expanduser().resolve()
    else:
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        output_mp4 = (cfg.output_dir / f"{slugify_title(title)}_{stamp}.mp4").resolve()

    media_dir: Optional[Path] = Path(args.media_dir).expanduser().resolve() if args.media_dir else None
    bgm_path = pick_bgm_file(args.bgm, cfg.bgm_dir, mood=bgm_mood)

    if args.dry_run:
        return {
            "ok": True,
            "dry_run": True,
            "title": title,
            "scene_count": len(scenes),
            "resolution": f"{width}x{height}",
            "fps": fps,
            "voice": voice,
            "subtitle_style": style,
            "media_dir": str(media_dir) if media_dir else "",
            "has_pexels_key": bool(cfg.pexels_api_key),
            "has_pixabay_key": bool(cfg.pixabay_api_key),
            "bgm_path": str(bgm_path) if bgm_path else "",
            "output_path": str(output_mp4),
        }

    use_nvenc = (not args.no_nvenc) and cfg.prefer_nvenc and detect_nvenc_support()
    max_cue_chars = 14 if want_portrait else 22

    work_dir = Path(tempfile.mkdtemp(prefix="agy_auto_video_"))
    resolver = MediaResolver(
        cache_dir=cfg.cache_media_dir,
        pexels_api_key=cfg.pexels_api_key,
        pixabay_api_key=cfg.pixabay_api_key,
        media_dir=media_dir,
        allow_color_fallback=bool(args.allow_color_fallback),
    )

    try:
        scene_audio_paths: List[Path] = []
        normalized_clips: List[Path] = []
        all_cues: List[TimedCue] = []
        attributions: List[str] = []
        timeline_cursor = 0.0

        for idx, scene in enumerate(scenes):
            narration = str(scene["narration"]).strip()
            display_text = str(scene.get("subtitle_text") or "").strip() or None
            queries = [str(q).strip() for q in (scene.get("visual_queries") or []) if str(q).strip()]
            local_media = str(scene.get("local_media") or "").strip() or None

            print(f"[{idx + 1}/{len(scenes)}] Synthesizing voiceover ({voice})...", file=sys.stderr)
            audio_mp3 = work_dir / f"scene_{idx + 1:02d}.mp3"
            scene_audio = synthesize_scene(
                text=narration,
                audio_path=audio_mp3,
                voice=voice,
                rate=rate,
                pitch=pitch,
                max_cue_chars=max_cue_chars,
                display_text=display_text,
            )
            scene_audio_paths.append(scene_audio.audio_path)

            for cue in scene_audio.cues:
                all_cues.append(
                    TimedCue(
                        start=timeline_cursor + cue.start,
                        end=timeline_cursor + cue.end,
                        text=cue.text,
                    )
                )

            seg_video_dur = scene_audio.duration + (pause_sec if idx < len(scenes) - 1 else 0.0)

            print(f"[{idx + 1}/{len(scenes)}] Resolving footage...", file=sys.stderr)
            media = resolver.resolve_scene_media(
                scene_index=idx,
                queries=queries,
                local_media=local_media,
                want_portrait=want_portrait,
                min_duration=seg_video_dur,
                temp_dir=work_dir,
                width=width,
                height=height,
                fps=fps,
            )
            if media.attribution and media.attribution not in attributions:
                attributions.append(media.attribution)

            norm_clip = work_dir / f"clip_{idx + 1:02d}.mp4"
            normalize_scene_clip(
                media=media,
                dest_mp4=norm_clip,
                duration=seg_video_dur,
                width=width,
                height=height,
                fps=fps,
            )
            normalized_clips.append(norm_clip)
            timeline_cursor += seg_video_dur

        print("[compose] Building normalized narration track...", file=sys.stderr)
        narration_wav = build_narration_track(
            scene_audio_paths=scene_audio_paths,
            pause_sec=pause_sec,
            output_wav=work_dir / "narration.wav",
        )

        print("[compose] Generating ASS subtitles...", file=sys.stderr)
        ass_path = write_ass_subtitles(
            cues=all_cues,
            output_ass=work_dir / "subtitles.ass",
            width=width,
            height=height,
            style_name=style,
            font_name=font,
        )

        print(f"[compose] Rendering final MP4 ({'NVENC' if use_nvenc else 'CPU libx264'})...", file=sys.stderr)
        encoder_used = compose_final_video(
            normalized_clips=normalized_clips,
            narration_wav=narration_wav,
            ass_path=ass_path,
            output_mp4=output_mp4,
            total_duration=timeline_cursor,
            bgm_path=bgm_path,
            bgm_volume_db=bgm_volume_db,
            use_nvenc=use_nvenc,
        )

        probe = probe_video_summary(output_mp4)
        return {
            "ok": bool(probe["exists"] and probe["has_video"] and probe["has_audio"]),
            "title": title,
            "output_path": str(output_mp4),
            "storyboard_path": str(sb_path),
            "voice": voice,
            "subtitle_style": style,
            "encoder": encoder_used,
            "bgm_used": str(bgm_path) if bgm_path else "",
            "scene_count": len(scenes),
            "verification": probe,
            "attributions": attributions,
        }
    finally:
        resolver.close()
        if not args.keep_temp:
            shutil.rmtree(work_dir, ignore_errors=True)
        else:
            print(f"[keep-temp] Intermediate files preserved at: {work_dir}", file=sys.stderr)


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Render a narrated short video MP4 from a storyboard.json file."
    )
    parser.add_argument("--storyboard", help="Path to storyboard.json")
    parser.add_argument("--output", help="Destination .mp4 path")
    parser.add_argument("--media-dir", help="Local folder of video/image clips (0 API key mode)")
    parser.add_argument("--bgm", help="Explicit BGM audio file path, or 'none' to disable")
    parser.add_argument("--voice", help="Override Edge-TTS voice name")
    parser.add_argument("--ratio", choices=["9:16", "16:9"], help="Override aspect ratio")
    parser.add_argument("--style", choices=["modern-gold", "clean-white", "cinema-box"], help="Override subtitle preset")
    parser.add_argument("--no-nvenc", action="store_true", help="Force CPU libx264 encoding")
    parser.add_argument(
        "--allow-color-fallback",
        action="store_true",
        help="Generate subtle animated color clips if no local media or stock API key is configured",
    )
    parser.add_argument("--keep-temp", action="store_true", help="Preserve temporary working directory")
    parser.add_argument("--dry-run", action="store_true", help="Validate storyboard and print plan only")
    parser.add_argument(
        "--init-config",
        action="store_true",
        help="Create ~/.agy-auto-video/{config.json,bgm,cache} and exit",
    )
    return parser


def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()

    if args.init_config:
        home = ensure_runtime_home()
        print(json.dumps({"ok": True, "runtime_home": str(home), "config": str(home / "config.json")}, indent=2))
        return 0

    if not args.storyboard:
        parser.error("--storyboard is required unless --init-config is passed.")

    result = render_from_storyboard(args)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
