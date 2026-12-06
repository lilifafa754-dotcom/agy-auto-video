#!/usr/bin/env python3
"""Environment diagnostics for agy-auto-video v2.3 (read-only)."""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from common import DATA_HOME, RUNTIME_HOME, SKILL_DIR, hf_cmd, hf_env, resolve_cached_cjk_fonts, settings_key


def _check_node() -> Dict[str, Any]:
    node_path = shutil.which("node") or ""
    npx_path = (shutil.which("npx.cmd") if sys.platform == "win32" else shutil.which("npx")) or ""
    ver_str = ""
    major = 0
    if node_path:
        try:
            p = subprocess.run([node_path, "-v"], capture_output=True, text=True, timeout=5, check=False)
            ver_str = (p.stdout or "").strip()
            major = int(ver_str.lstrip("v").split(".")[0]) if ver_str else 0
        except Exception:
            pass
    return {
        "node_ok": bool(node_path and major >= 22 and npx_path),
        "node_path": node_path,
        "node_version": ver_str,
        "npx_path": npx_path,
    }


def _check_hyperframes_browser() -> Dict[str, Any]:
    cmd = hf_cmd("browser", "path")
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=25, env=hf_env(), check=False)
        lines = [ln.strip() for ln in (p.stdout or "").splitlines() if ln.strip()]
        chrome = lines[-1] if lines and os.path.isfile(lines[-1]) else ""
        return {
            "hf_bin": cmd[0],
            "browser_ok": bool(p.returncode == 0 and chrome),
            "browser_path": chrome,
        }
    except Exception as exc:
        return {"hf_bin": cmd[0] if cmd else "", "browser_ok": False, "browser_path": "", "error": str(exc)}


def run_diagnostics() -> Dict[str, Any]:
    py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    python_ok = sys.version_info >= (3, 10)
    has_numpy = importlib.util.find_spec("numpy") is not None
    has_edge_tts = importlib.util.find_spec("edge_tts") is not None
    has_httpx = importlib.util.find_spec("httpx") is not None
    has_kokoro = importlib.util.find_spec("kokoro_onnx") is not None

    env = hf_env()
    ffmpeg_path = shutil.which("ffmpeg", path=env.get("PATH")) or ""
    ffprobe_path = shutil.which("ffprobe", path=env.get("PATH")) or ""
    ffmpeg_ok = bool(ffmpeg_path and ffprobe_path)
    blender_path = shutil.which("blender", path=env.get("PATH")) or ""

    node_info = _check_node()
    hf_info = _check_hyperframes_browser() if node_info["node_ok"] else {"hf_bin": "", "browser_ok": False, "browser_path": ""}

    three_cache = Path(RUNTIME_HOME) / "vendor" / "three.min.js"
    three_ok = three_cache.is_file() and three_cache.stat().st_size > 100_000
    cjk_fonts = resolve_cached_cjk_fonts()
    hanzi_dict = Path(DATA_HOME) / "makemeahanzi_dictionary.txt"
    hanzi_gfx = Path(DATA_HOME) / "makemeahanzi_graphics.txt"
    hanzi_ok = hanzi_dict.is_file() and hanzi_dict.stat().st_size > 100_000 and hanzi_gfx.is_file() and hanzi_gfx.stat().st_size > 1_000_000

    assets_ok = all(
        os.path.isfile(os.path.join(SKILL_DIR, "assets", name))
        for name in ("stage.css", "stage.js", "illustrated.js", "studio3d.js", "studio3d_kit.js")
    )

    issues: List[str] = []
    if not python_ok:
        issues.append(f"Python >= 3.10 required (current: {py_ver}). Run scripts/setup.ps1.")
    if not (has_numpy and has_edge_tts and has_httpx):
        issues.append("Missing Python packages (numpy / edge-tts / httpx). Run scripts/setup.ps1.")
    if not ffmpeg_ok:
        issues.append("ffmpeg / ffprobe not found. Install via: winget install Gyan.FFmpeg")
    if not node_info["node_ok"]:
        issues.append("Node.js >= 22 and npx.cmd required for HyperFrames.")
    elif not hf_info["browser_ok"]:
        issues.append("HyperFrames headless Chromium not ready. Run scripts/setup.ps1.")
    if not assets_ok:
        issues.append(f"Plugin frontend assets missing under {SKILL_DIR}/assets.")

    notes: List[str] = []
    if not three_ok:
        notes.append("three.min.js not cached offline yet; run setup.ps1 or build.py will fetch from CDN on Mode: 3d/hybrid.")
    if not cjk_fonts:
        notes.append("Optional SIL OFL CJK art fonts (Noto Serif SC + LXGW WenKai) not cached; run setup.ps1 -WithCjkFonts for cinema-film/obsidian-gold/ink-xuan styles.")
    if not hanzi_ok:
        notes.append("Optional Make Me a Hanzi stroke/radical/Pinyin dataset not cached yet; run setup.ps1 -WithHanziData or glyph_paths.py --ensure (auto-downloaded on CJK builds).")
    if not has_kokoro:
        notes.append("Optional local English Kokoro TTS not installed (Edge-TTS + Gemini/none modes work without it).")
    if not blender_path:
        notes.append("Optional Blender not in PATH (procedural Three.js 3D scenes work without Blender).")

    return {
        "ready": len(issues) == 0,
        "version": "2.3.0",
        "python_version": py_ver,
        "python_executable": sys.executable,
        "python_ok": python_ok,
        "deps": {
            "numpy": has_numpy,
            "edge_tts": has_edge_tts,
            "httpx": has_httpx,
            "kokoro_onnx": has_kokoro,
            "deps_ok": has_numpy and has_edge_tts and has_httpx,
        },
        "node": node_info,
        "hyperframes": hf_info,
        "three_min_cached": three_ok,
        "cjk_fonts_cached": sorted(cjk_fonts.keys()),
        "hanzi_data_cached": hanzi_ok,
        "ffmpeg_ok": ffmpeg_ok,
        "ffmpeg_path": ffmpeg_path,
        "blender_path": blender_path,
        "has_gemini_key": bool(settings_key("GEMINI_API_KEY")),
        "runtime_home": RUNTIME_HOME,
        "issues": issues,
        "notes": notes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Diagnose agy-auto-video v2.3 local runtime.")
    parser.add_argument("--json", action="store_true", help="Output JSON.")
    args = parser.parse_args()
    report = run_diagnostics()
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        status = "READY" if report["ready"] else "NEEDS SETUP"
        print(f"=== agy-auto-video v2.3 doctor: {status} ===")
        print(f"Python       : {report['python_version']} ({report['python_executable']})")
        print(f"Deps         : numpy={report['deps']['numpy']}, edge-tts={report['deps']['edge_tts']}, httpx={report['deps']['httpx']}")
        print(f"Node / npx   : {report['node']['node_version']} (ok={report['node']['node_ok']})")
        print(f"HyperFrames  : browser_ok={report['hyperframes']['browser_ok']} ({report['hyperframes']['browser_path']})")
        print(f"Three.js     : cached={report['three_min_cached']} | CJK Fonts={report['cjk_fonts_cached']} | HanziData={report['hanzi_data_cached']} | FFmpeg={report['ffmpeg_ok']}")
        print(f"Runtime Home : {report['runtime_home']}")
        if report["issues"]:
            print("\nBlocking issues:")
            for item in report["issues"]:
                print(f"  - {item}")
        if report["notes"]:
            print("\nOptional notes:")
            for note in report["notes"]:
                print(f"  * {note}")
    return 0 if report["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
