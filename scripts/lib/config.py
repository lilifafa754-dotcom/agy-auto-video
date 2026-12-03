"""Runtime configuration & isolated data directory management (~/.agy-auto-video)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict

DEFAULT_CONFIG: Dict[str, Any] = {
    "pexels_api_key": "",
    "pixabay_api_key": "",
    "default_voice": "zh-CN-XiaoxiaoNeural",
    "default_ratio": "9:16",
    "default_subtitle_style": "modern-gold",
    "subtitle_font": "",
    "bgm_dir": "",
    "output_dir": "",
    "prefer_nvenc": True,
}


def get_runtime_home() -> Path:
    """Return the isolated user data directory outside the plugin install folder."""
    override = os.environ.get("AGY_AUTO_VIDEO_HOME", "").strip()
    if override:
        return Path(override).expanduser().resolve()
    return (Path.home() / ".agy-auto-video").resolve()


def get_default_output_root() -> Path:
    """Return the default folder for rendered MP4 files when --output is omitted."""
    videos_dir = Path.home() / "Videos"
    if videos_dir.exists():
        return videos_dir / "agy-auto-video"
    return get_runtime_home() / "output"


@dataclass
class RuntimeConfig:
    home: Path
    config_path: Path
    bgm_dir: Path
    cache_media_dir: Path
    output_dir: Path
    pexels_api_key: str
    pixabay_api_key: str
    default_voice: str
    default_ratio: str
    default_subtitle_style: str
    subtitle_font: str
    prefer_nvenc: bool


def ensure_runtime_home() -> Path:
    """Create ~/.agy-auto-video subdirectories and default config.json if absent."""
    home = get_runtime_home()
    (home / "bgm").mkdir(parents=True, exist_ok=True)
    (home / "cache" / "media").mkdir(parents=True, exist_ok=True)
    cfg_path = home / "config.json"
    if not cfg_path.exists():
        cfg_path.write_text(
            json.dumps(DEFAULT_CONFIG, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    return home


def load_config(create_if_missing: bool = False) -> RuntimeConfig:
    """Load config.json merged with environment variable overrides."""
    home = ensure_runtime_home() if create_if_missing else get_runtime_home()
    cfg_path = home / "config.json"
    raw: Dict[str, Any] = dict(DEFAULT_CONFIG)
    if cfg_path.exists():
        try:
            loaded = json.loads(cfg_path.read_text(encoding="utf-8-sig"))
            if isinstance(loaded, dict):
                raw.update(loaded)
        except (OSError, json.JSONDecodeError):
            pass

    pexels_key = (
        os.environ.get("PEXELS_API_KEY", "").strip()
        or str(raw.get("pexels_api_key", "") or "").strip()
    )
    pixabay_key = (
        os.environ.get("PIXABAY_API_KEY", "").strip()
        or str(raw.get("pixabay_api_key", "") or "").strip()
    )

    bgm_override = str(raw.get("bgm_dir", "") or "").strip()
    bgm_dir = Path(bgm_override).expanduser().resolve() if bgm_override else (home / "bgm")

    out_override = str(raw.get("output_dir", "") or "").strip()
    output_dir = (
        Path(out_override).expanduser().resolve() if out_override else get_default_output_root()
    )

    return RuntimeConfig(
        home=home,
        config_path=cfg_path,
        bgm_dir=bgm_dir,
        cache_media_dir=home / "cache" / "media",
        output_dir=output_dir,
        pexels_api_key=pexels_key,
        pixabay_api_key=pixabay_key,
        default_voice=str(raw.get("default_voice") or DEFAULT_CONFIG["default_voice"]).strip(),
        default_ratio=str(raw.get("default_ratio") or DEFAULT_CONFIG["default_ratio"]).strip(),
        default_subtitle_style=str(
            raw.get("default_subtitle_style") or DEFAULT_CONFIG["default_subtitle_style"]
        ).strip(),
        subtitle_font=str(raw.get("subtitle_font") or "").strip(),
        prefer_nvenc=bool(raw.get("prefer_nvenc", True)),
    )


def mask_secret(secret: str) -> str:
    """Mask an API key for safe diagnostic printing."""
    if not secret:
        return ""
    if len(secret) <= 8:
        return "*" * len(secret)
    return f"{secret[:4]}...{secret[-4:]}"
