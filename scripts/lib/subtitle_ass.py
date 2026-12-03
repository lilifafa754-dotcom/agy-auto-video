"""Chinese & bilingual ASS dynamic subtitle generator with safe wrapping and style presets."""

from __future__ import annotations

import os
import platform
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .tts_edge import TimedCue

_TRAILING_PUNCT = set("，。！？；：、,.!?;:）】》」』”’")


def detect_chinese_font(explicit_font: str = "") -> str:
    """Detect a crisp CJK-capable system font family name."""
    if explicit_font.strip():
        return explicit_font.strip()

    sys_name = platform.system().lower()
    if sys_name == "windows":
        fonts_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
        candidates: List[Tuple[str, str]] = [
            ("msyhbd.ttc", "Microsoft YaHei"),
            ("msyh.ttc", "Microsoft YaHei"),
            ("simhei.ttf", "SimHei"),
            ("NotoSansSC-Regular.otf", "Noto Sans SC"),
            ("SourceHanSansSC-Regular.otf", "Source Han Sans SC"),
        ]
        for filename, family in candidates:
            if (fonts_dir / filename).exists():
                return family
        return "Microsoft YaHei"

    if sys_name == "darwin":
        return "PingFang SC"

    return "Noto Sans CJK SC"


def _escape_ass_text(text: str) -> str:
    escaped = text.replace("\\", r"\\").replace("{", r"\{").replace("}", r"\}")
    escaped = escaped.replace("\r\n", "\n").replace("\r", "\n")
    return escaped.replace("\n", r"\N")


def _visual_width(ch: str) -> float:
    return 1.0 if ord(ch) > 127 else 0.55


def wrap_subtitle_lines(text: str, max_units: float = 13.5) -> str:
    """Wrap CJK/bilingual text cleanly into 1-2 balanced lines without orphan punctuation."""
    clean = re.sub(r"\s+", " ", text.strip())
    if not clean:
        return ""

    total_w = sum(_visual_width(c) for c in clean)
    if total_w <= max_units:
        return clean

    # Prefer breaking near the middle on punctuation or whitespace
    target = total_w / 2.0
    best_idx = -1
    best_dist = 1e9
    acc = 0.0
    for idx, ch in enumerate(clean[:-1]):
        acc += _visual_width(ch)
        if ch in _TRAILING_PUNCT or ch == " ":
            dist = abs(acc - target)
            if dist < best_dist:
                best_dist = dist
                best_idx = idx + 1

    if best_idx > 0 and best_dist <= max_units * 0.35:
        left = clean[:best_idx].strip()
        right = clean[best_idx:].strip()
        if left and right:
            return f"{left}\n{right}"

    # Fallback balanced 2-line split near the visual midpoint (avoids 1-2 char orphan widows)
    if total_w <= max_units * 2.0:
        acc = 0.0
        split_idx = 0
        best_mid_dist = 1e9
        for idx, ch in enumerate(clean[:-1]):
            acc += _visual_width(ch)
            if clean[idx + 1] in _TRAILING_PUNCT:
                continue
            dist = abs(acc - target)
            if dist < best_mid_dist:
                best_mid_dist = dist
                split_idx = idx + 1
        if split_idx > 0:
            left = clean[:split_idx].strip()
            right = clean[split_idx:].strip()
            if left and right:
                return f"{left}\n{right}"

    # Greedy wrap for very long 3-line fallback
    lines: List[str] = []
    cur = ""
    cur_w = 0.0
    for ch in clean:
        w = _visual_width(ch)
        if cur and cur_w + w > max_units and ch not in _TRAILING_PUNCT:
            lines.append(cur.strip())
            cur = ch
            cur_w = w
        else:
            cur += ch
            cur_w += w
    if cur.strip():
        lines.append(cur.strip())
    return "\n".join(lines[:3])


def format_ass_timestamp(seconds: float) -> str:
    """Format seconds as ASS timestamp H:MM:SS.cs."""
    total_cs = max(0, int(round(seconds * 100.0)))
    cs = total_cs % 100
    total_s = total_cs // 100
    s = total_s % 60
    total_m = total_s // 60
    m = total_m % 60
    h = total_m // 60
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _build_style_line(
    style_name: str,
    font_name: str,
    width: int,
    height: int,
) -> str:
    is_portrait = height >= width
    font_size = 64 if is_portrait else 56
    margin_lr = 70 if is_portrait else 110
    margin_v = 280 if is_portrait else 88

    # ASS colors are &HAABBGGRR (alpha 00 = opaque, FF = transparent)
    presets: Dict[str, Dict[str, object]] = {
        "modern-gold": {
            "primary": "&H004DD8FF",  # warm gold (#FFD84D)
            "secondary": "&H00FFFFFF",
            "outline_color": "&H00141414",
            "back_color": "&H96000000",
            "border_style": 1,
            "outline": 4.2,
            "shadow": 2.0,
            "bold": -1,
        },
        "clean-white": {
            "primary": "&H00FFFFFF",
            "secondary": "&H00D0D0D0",
            "outline_color": "&H00121212",
            "back_color": "&H80000000",
            "border_style": 1,
            "outline": 3.5,
            "shadow": 1.6,
            "bold": -1,
        },
        "cinema-box": {
            "primary": "&H00FFFFFF",
            "secondary": "&H00E0E0E0",
            "outline_color": "&H8C101018",  # translucent dark box when BorderStyle=3
            "back_color": "&H8C101018",
            "border_style": 3,
            "outline": 12.0,
            "shadow": 0.0,
            "bold": 0,
        },
    }
    p = presets.get(style_name, presets["modern-gold"])
    return (
        f"Style: Default,{font_name},{font_size},"
        f"{p['primary']},{p['secondary']},{p['outline_color']},{p['back_color']},"
        f"{p['bold']},0,0,0,100,100,1.5,0,"
        f"{p['border_style']},{p['outline']},{p['shadow']},"
        f"2,{margin_lr},{margin_lr},{margin_v},1"
    )


def write_ass_subtitles(
    cues: List[TimedCue],
    output_ass: Path,
    width: int,
    height: int,
    style_name: str = "modern-gold",
    font_name: str = "",
) -> Path:
    """Write a complete styled ASS subtitle file with subtle fade-in transitions."""
    resolved_font = detect_chinese_font(font_name)
    is_portrait = height >= width
    max_units = 13.5 if is_portrait else 22.0

    header = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        _build_style_line(style_name, resolved_font, width, height),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]

    events: List[str] = []
    for cue in cues:
        wrapped = wrap_subtitle_lines(cue.text, max_units=max_units)
        if not wrapped:
            continue
        start_ts = format_ass_timestamp(cue.start)
        end_ts = format_ass_timestamp(max(cue.start + 0.12, cue.end))
        escaped = _escape_ass_text(wrapped)
        events.append(f"Dialogue: 0,{start_ts},{end_ts},Default,,0,0,0,,{{\\fad(80,60)}}{escaped}")

    output_ass.parent.mkdir(parents=True, exist_ok=True)
    output_ass.write_text("\n".join(header + events) + "\n", encoding="utf-8-sig")
    return output_ass


def escape_ffmpeg_filter_path(path: Path) -> str:
    """Escape a Windows or POSIX filesystem path safely for FFmpeg's ass= filter."""
    posix = path.resolve().as_posix()
    # FFmpeg filtergraph treats ':' and single quotes specially
    return posix.replace(":", r"\:").replace("'", r"\'")
