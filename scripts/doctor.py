#!/usr/bin/env python3
"""Environment diagnostics for agy-auto-video (read-only)."""

from __future__ import annotations

import argparse
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from lib.composer_ffmpeg import BGM_EXTS, detect_nvenc_support
from lib.config import load_config, mask_secret
from lib.subtitle_ass import detect_chinese_font


def _check_ffmpeg_libass() -> bool:
    try:
        proc = subprocess.run(
            ["ffmpeg", "-hide_banner", "-filters"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        return proc.returncode == 0 and " ass " in (proc.stdout or "")
    except Exception:
        return False


def run_diagnostics() -> Dict[str, Any]:
    cfg = load_config(create_if_missing=False)
    py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    python_ok = sys.version_info >= (3, 10)
    has_edge_tts = importlib.util.find_spec("edge_tts") is not None
    has_httpx = importlib.util.find_spec("httpx") is not None

    ffmpeg_path = shutil.which("ffmpeg") or ""
    ffprobe_path = shutil.which("ffprobe") or ""
    ffmpeg_ok = bool(ffmpeg_path and ffprobe_path)
    libass_ok = _check_ffmpeg_libass() if ffmpeg_ok else False
    nvenc_ok = detect_nvenc_support() if ffmpeg_ok else False

    bgm_files: List[str] = []
    if cfg.bgm_dir.exists() and cfg.bgm_dir.is_dir():
        bgm_files = [
            p.name
            for p in sorted(cfg.bgm_dir.iterdir())
            if p.is_file() and p.suffix.lower() in BGM_EXTS
        ]

    issues: List[str] = []
    if not python_ok:
        issues.append(f"Python >= 3.10 required (current: {py_ver}). Run scripts/setup.ps1 with uv.")
    if not has_edge_tts or not has_httpx:
        issues.append("Missing Python packages (edge-tts / httpx). Run scripts/setup.ps1.")
    if not ffmpeg_ok:
        issues.append("ffmpeg / ffprobe not found in PATH. Install via: winget install Gyan.FFmpeg")
    elif not libass_ok:
        issues.append("Installed ffmpeg lacks the 'ass' subtitle filter. Install Gyan.FFmpeg full build.")

    notes: List[str] = []
    if not cfg.pexels_api_key and not cfg.pixabay_api_key:
        notes.append(
            "No Pexels/Pixabay API key configured yet — pass --media-dir <folder> for local footage "
            "or add a free pexels_api_key to ~/.agy-auto-video/config.json."
        )
    if not bgm_files:
        notes.append(
            f"No BGM tracks found in {cfg.bgm_dir} — videos will render with clean narration until you drop .mp3/.wav files there."
        )

    return {
        "ready": len(issues) == 0,
        "python_version": py_ver,
        "python_executable": sys.executable,
        "python_ok": python_ok,
        "deps": {
            "edge_tts": has_edge_tts,
            "httpx": has_httpx,
            "deps_ok": has_edge_tts and has_httpx,
        },
        "ffmpeg": {
            "ffmpeg_ok": ffmpeg_ok,
            "ffmpeg_path": ffmpeg_path,
            "ffprobe_path": ffprobe_path,
            "libass_ok": libass_ok,
            "nvenc_ok": nvenc_ok,
        },
        "chinese_font": detect_chinese_font(cfg.subtitle_font),
        "runtime_home": str(cfg.home),
        "config_exists": cfg.config_path.exists(),
        "has_pexels_key": bool(cfg.pexels_api_key),
        "pexels_key_masked": mask_secret(cfg.pexels_api_key),
        "has_pixabay_key": bool(cfg.pixabay_api_key),
        "bgm_dir": str(cfg.bgm_dir),
        "bgm_count": len(bgm_files),
        "bgm_samples": bgm_files[:5],
        "issues": issues,
        "notes": notes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Diagnose agy-auto-video local runtime.")
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON.")
    args = parser.parse_args()

    report = run_diagnostics()
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        status = "READY" if report["ready"] else "NEEDS SETUP"
        print(f"=== agy-auto-video doctor: {status} ===")
        print(f"Python       : {report['python_version']} ({report['python_executable']})")
        print(f"Dependencies : edge-tts={report['deps']['edge_tts']}, httpx={report['deps']['httpx']}")
        print(
            f"FFmpeg       : ok={report['ffmpeg']['ffmpeg_ok']}, "
            f"libass={report['ffmpeg']['libass_ok']}, nvenc={report['ffmpeg']['nvenc_ok']}"
        )
        print(f"Chinese Font : {report['chinese_font']}")
        print(f"Runtime Home : {report['runtime_home']} (config_exists={report['config_exists']})")
        print(
            f"Stock Keys   : pexels={report['has_pexels_key']} ({report['pexels_key_masked'] or 'unset'}), "
            f"pixabay={report['has_pixabay_key']}"
        )
        print(f"BGM Library  : {report['bgm_count']} track(s) in {report['bgm_dir']}")
        if report["issues"]:
            print("\nBlocking issues:")
            for item in report["issues"]:
                print(f"  - {item}")
        if report["notes"]:
            print("\nOptional tips:")
            for note in report["notes"]:
                print(f"  * {note}")

    return 0 if report["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
