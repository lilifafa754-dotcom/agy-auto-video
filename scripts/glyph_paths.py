#!/usr/bin/env python3
"""Offline CJK stroke-order, radical-mask, and tone-marked Pinyin extractor for agy-auto-video v2.2.
Uses the open Make Me a Hanzi dataset (dictionary.txt + graphics.txt) cached under ~/.agy-auto-video/data/.
Zero external pip dependencies beyond stdlib + httpx (already in isolated venv)."""
from __future__ import annotations

import argparse
import json
import os
import re
import socket
import sys
from typing import Any, Dict, Iterable, List, Optional

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common import DATA_HOME  # noqa: E402

DICT_URL = "https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt"
GRAPHICS_URL = "https://raw.githubusercontent.com/skishore/makemeahanzi/master/graphics.txt"

_CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")
_IDS_OPS = set("⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻")
_SVG_TOK_RE = re.compile(r"[MLQCZ]|-?\d+(?:\.\d+)?")

# Built-in IDS compound specifications for iconic rare / triad / quad Hanzi absent from graphics.txt.
# Tuple: (layout_kind, child_chars, pinyin, radical, definition)
_COMPOUND_SPECS: Dict[str, tuple[str, List[str], str, str, str]] = {
    "燚": ("grid2x2", ["火", "火", "火", "火"], "yì", "火", "blaze of four fires"),
    "叕": ("grid2x2", ["又", "又", "又", "又"], "zhuó", "又", "linked together"),
    "㗊": ("grid2x2", ["口", "口", "口", "口"], "jí", "口", "clamor of voices"),
    "㸚": ("grid2x2", ["爻", "爻", "爻", "爻"], "lǐ", "爻", "interlaced lines"),
    "龘": ("triad", ["龙", "龙", "龙"], "dá", "龙", "flight of dragons"),
    "骉": ("triad", ["马", "马", "马"], "biāo", "马", "galloping horses"),
    "犇": ("triad", ["牛", "牛", "牛"], "bēn", "牛", "stampeding oxen"),
    "羴": ("triad", ["羊", "羊", "羊"], "shān", "羊", "flock of sheep"),
    "鱻": ("triad", ["鱼", "鱼", "鱼"], "xiān", "鱼", "fresh fish"),
    "赑": ("triad", ["贝", "贝", "贝"], "bì", "贝", "strength; monumental stele"),
    "毳": ("triad", ["毛", "毛", "毛"], "cuì", "毛", "fine down"),
    "矗": ("triad", ["直", "直", "直"], "chù", "目", "towering upright"),
    "淼": ("triad", ["水", "水", "水"], "miǎo", "水", "vast waters"),
    "森": ("triad", ["木", "木", "木"], "sēn", "木", "deep forest"),
    "磊": ("triad", ["石", "石", "石"], "lěi", "石", "heap of stones"),
    "鑫": ("triad", ["金", "金", "金"], "xīn", "金", "prosperous gold"),
    "晶": ("triad", ["日", "日", "日"], "jīng", "日", "radiant crystal"),
}

_LAYOUT_SLOTS: Dict[str, List[tuple[float, float, float, float]]] = {
    "grid2x2": [
        (0.46, 0.46, 290.0, 610.0),
        (0.46, 0.46, 734.0, 610.0),
        (0.46, 0.46, 290.0, 166.0),
        (0.46, 0.46, 734.0, 166.0),
    ],
    "triad": [
        (0.48, 0.46, 512.0, 628.0),
        (0.46, 0.46, 286.0, 162.0),
        (0.46, 0.46, 738.0, 162.0),
    ],
    "⿰": [
        (0.47, 0.92, 272.0, 388.0),
        (0.47, 0.92, 752.0, 388.0),
    ],
    "⿱": [
        (0.90, 0.47, 512.0, 624.0),
        (0.90, 0.47, 512.0, 162.0),
    ],
}

_DICT_CACHE: Optional[Dict[str, Dict[str, Any]]] = None
_GRAPHICS_CACHE: Optional[Dict[str, Dict[str, Any]]] = None


def dict_path() -> str:
    return os.path.join(DATA_HOME, "makemeahanzi_dictionary.txt")


def graphics_path() -> str:
    return os.path.join(DATA_HOME, "makemeahanzi_graphics.txt")


def has_hanzi_data() -> bool:
    dp, gp = dict_path(), graphics_path()
    return (
        os.path.isfile(dp)
        and os.path.getsize(dp) > 100_000
        and os.path.isfile(gp)
        and os.path.getsize(gp) > 1_000_000
    )


def _detect_proxy() -> Optional[str]:
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        v = os.environ.get(key, "").strip()
        if v:
            return v
    try:
        with socket.create_connection(("127.0.0.1", 7897), timeout=0.25):
            return "http://127.0.0.1:7897"
    except OSError:
        return None


def _download_file(url: str, dst: str, min_bytes: int, proxy: Optional[str]) -> bool:
    try:
        import httpx  # already in isolated venv
    except ImportError:
        return False
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".tmp"
    try:
        with httpx.Client(proxy=proxy, timeout=60.0, follow_redirects=True) as client:
            resp = client.get(url)
            resp.raise_for_status()
            if len(resp.content) < min_bytes:
                return False
            with open(tmp, "wb") as fh:
                fh.write(resp.content)
        os.replace(tmp, dst)
        return True
    except Exception:
        if os.path.isfile(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass
        return False


def ensure_hanzi_data(auto_download: bool = True, verbose: bool = False) -> bool:
    """Ensure Make Me a Hanzi dictionary & stroke files exist in ~/.agy-auto-video/data/."""
    if has_hanzi_data():
        return True
    if not auto_download:
        return False
    proxy = _detect_proxy()
    dp, gp = dict_path(), graphics_path()
    ok_d = os.path.isfile(dp) and os.path.getsize(dp) > 100_000
    ok_g = os.path.isfile(gp) and os.path.getsize(gp) > 1_000_000
    if not ok_d:
        if verbose:
            print(f"[glyph_paths] Downloading Make Me a Hanzi dictionary -> {dp}")
        ok_d = _download_file(DICT_URL, dp, 100_000, proxy)
        if not ok_d and proxy:
            ok_d = _download_file(DICT_URL, dp, 100_000, None)
    if not ok_g:
        if verbose:
            print(f"[glyph_paths] Downloading Make Me a Hanzi stroke vectors -> {gp}")
        ok_g = _download_file(GRAPHICS_URL, gp, 1_000_000, proxy)
        if not ok_g and proxy:
            ok_g = _download_file(GRAPHICS_URL, gp, 1_000_000, None)
    return ok_d and ok_g


def _load_dict(auto_download: bool = False) -> Dict[str, Dict[str, Any]]:
    global _DICT_CACHE
    if _DICT_CACHE is not None:
        return _DICT_CACHE
    dp = dict_path()
    if not os.path.isfile(dp) and auto_download:
        ensure_hanzi_data(auto_download=True)
    db: Dict[str, Dict[str, Any]] = {}
    if os.path.isfile(dp):
        with open(dp, encoding="utf-8") as fh:
            for line in fh:
                s = line.strip()
                if not s:
                    continue
                try:
                    rec = json.loads(s)
                    ch = rec.get("character")
                    if ch:
                        db[ch] = rec
                except json.JSONDecodeError:
                    continue
    _DICT_CACHE = db
    return db


def _load_graphics(auto_download: bool = False) -> Dict[str, Dict[str, Any]]:
    global _GRAPHICS_CACHE
    if _GRAPHICS_CACHE is not None:
        return _GRAPHICS_CACHE
    gp = graphics_path()
    if not os.path.isfile(gp) and auto_download:
        ensure_hanzi_data(auto_download=True)
    db: Dict[str, Dict[str, Any]] = {}
    if os.path.isfile(gp):
        with open(gp, encoding="utf-8") as fh:
            for line in fh:
                s = line.strip()
                if not s:
                    continue
                try:
                    rec = json.loads(s)
                    ch = rec.get("character")
                    if ch:
                        db[ch] = rec
                except json.JSONDecodeError:
                    continue
    _GRAPHICS_CACHE = db
    return db


def lookup_dict(ch: str, auto_download: bool = False) -> Optional[Dict[str, Any]]:
    if not ch:
        return None
    return _load_dict(auto_download=auto_download).get(ch)


def auto_pinyin(ch: str, auto_download: bool = False) -> str:
    """Return tone-marked Mandarin Pinyin for a single CJK character, or '' if unavailable."""
    rec = lookup_dict(ch, auto_download=auto_download)
    if rec:
        pinyins = rec.get("pinyin") or []
        if pinyins:
            return str(pinyins[0]).strip()
    spec = _COMPOUND_SPECS.get(ch)
    return spec[2] if spec else ""


def _top_level_children(decomp: str) -> List[str]:
    """Parse IDS decomposition string to locate top-level child trees under the root operator."""
    if not decomp or decomp[0] not in _IDS_OPS:
        return []
    arity_map = {"⿲": 3, "⿳": 3}

    def _parse(pos: int) -> tuple[str, int]:
        if pos >= len(decomp):
            return ("", pos)
        c = decomp[pos]
        if c in _IDS_OPS:
            n = arity_map.get(c, 2)
            start = pos
            cur = pos + 1
            for _ in range(n):
                _, cur = _parse(cur)
            return (decomp[start:cur], cur)
        return (c, pos + 1)

    n_root = arity_map.get(decomp[0], 2)
    children: List[str] = []
    cur = 1
    for _ in range(n_root):
        sub, cur = _parse(cur)
        children.append(sub)
    return children


def compute_radical_strokes(dict_rec: Optional[Dict[str, Any]], stroke_count: int) -> List[int]:
    """Infer exact stroke indices belonging to a character's radical from IDS matches."""
    if not dict_rec or stroke_count <= 0:
        return []
    radical = dict_rec.get("radical") or ""
    decomp = dict_rec.get("decomposition") or ""
    matches = dict_rec.get("matches") or []
    if not radical or not matches:
        return []
    children = _top_level_children(decomp)
    target_idx: Optional[int] = None
    for idx, sub in enumerate(children):
        if radical in sub:
            target_idx = idx
            break
    if target_idx is None:
        return []
    out: List[int] = []
    for i in range(min(stroke_count, len(matches))):
        m = matches[i]
        if isinstance(m, list) and m and m[0] == target_idx:
            out.append(i)
    return out


def _transform_svg_path(d_str: str, sx: float, sy: float, tx: float, ty: float) -> str:
    """Affine-transform a Make Me a Hanzi SVG stroke path (M/L/Q/C/Z) around (512, 388)."""
    toks = _SVG_TOK_RE.findall(d_str)
    out: List[str] = []
    i = 0
    n = len(toks)
    pair_counts = {"M": 1, "L": 1, "Q": 2, "C": 3, "Z": 0}
    while i < n:
        cmd = toks[i]
        i += 1
        if cmd not in pair_counts:
            continue
        out.append(cmd)
        pairs = pair_counts[cmd]
        for _ in range(pairs):
            if i + 1 >= n:
                break
            x = float(toks[i])
            y = float(toks[i + 1])
            i += 2
            nx = int(round(tx + (x - 512.0) * sx))
            ny = int(round(ty + (y - 388.0) * sy))
            out.append(str(nx))
            out.append(str(ny))
    return " ".join(out)


def _transform_median(poly: List[List[float]], sx: float, sy: float, tx: float, ty: float) -> List[List[int]]:
    return [
        [int(round(tx + (float(pt[0]) - 512.0) * sx)), int(round(ty + (float(pt[1]) - 388.0) * sy))]
        for pt in poly
        if len(pt) >= 2
    ]


def _synthesize_compound_glyph(ch: str, depth: int = 0) -> Optional[Dict[str, Any]]:
    """Recursively synthesize vector strokes for compound rare Hanzi missing from graphics.txt."""
    if depth > 2:
        return None
    drec = lookup_dict(ch, auto_download=False)
    spec = _COMPOUND_SPECS.get(ch)
    layout_key = ""
    children: List[str] = []
    pinyin_val = (drec.get("pinyin") or [""])[0] if drec else ""
    definition = (drec.get("definition") or "") if drec else ""
    radical = (drec.get("radical") or "") if drec else ""

    if spec:
        layout_key, children, sp_py, sp_rad, sp_def = spec
        if not pinyin_val:
            pinyin_val = sp_py
        if not radical:
            radical = sp_rad
        if not definition:
            definition = sp_def
    elif drec and drec.get("decomposition"):
        decomp = drec["decomposition"]
        if decomp and decomp[0] in ("⿰", "⿱"):
            sub_parts = _top_level_children(decomp)
            if len(sub_parts) == 2 and all(len(p) == 1 and _CJK_CHAR_RE.match(p) for p in sub_parts):
                layout_key = decomp[0]
                children = sub_parts

    slots = _LAYOUT_SLOTS.get(layout_key)
    if not slots or len(children) != len(slots):
        return None

    strokes_all: List[str] = []
    medians_all: List[List[List[int]]] = []
    rad_strokes: List[int] = []
    for slot_idx, (child_ch, (sx, sy, tx, ty)) in enumerate(zip(children, slots)):
        child_rec = extract_glyph(child_ch, auto_download=False, _depth=depth + 1)
        if not child_rec or not child_rec.get("strokes"):
            return None
        base_idx = len(strokes_all)
        for s_str in child_rec["strokes"]:
            strokes_all.append(_transform_svg_path(s_str, sx, sy, tx, ty))
        for m_poly in child_rec.get("medians") or []:
            medians_all.append(_transform_median(m_poly, sx, sy, tx, ty))
        if slot_idx == 0:
            rad_strokes = list(range(base_idx, len(strokes_all)))

    medians_3d: List[List[List[float]]] = []
    for poly in medians_all:
        medians_3d.append([
            [round(float(pt[0]) / 1024.0 - 0.5, 4), round((float(pt[1]) - 388.0) / 1024.0, 4)]
            for pt in poly
            if len(pt) >= 2
        ])

    return {
        "char": ch,
        "source": "makemeahanzi-ids",
        "viewBox": [0, 0, 1024, 1024],
        "yFlip": 900,
        "strokes": strokes_all,
        "medians": medians_all,
        "medians3d": medians_3d,
        "strokeCount": len(strokes_all),
        "radical": radical,
        "radicalStrokes": rad_strokes,
        "pinyin": pinyin_val,
        "definition": definition,
    }


def extract_glyph(ch: str, auto_download: bool = False, _depth: int = 0) -> Optional[Dict[str, Any]]:
    """Return normalized SVG stroke paths, Y-up 3D medians, radical strokes, pinyin, and gloss."""
    if not ch or len(ch) != 1:
        return None
    drec = lookup_dict(ch, auto_download=auto_download)
    grec = _load_graphics(auto_download=auto_download).get(ch)
    pinyin_val = (drec.get("pinyin") or [""])[0] if drec else ""
    definition = (drec.get("definition") or "") if drec else ""
    radical = (drec.get("radical") or "") if drec else ""

    if grec and grec.get("strokes"):
        strokes = list(grec.get("strokes") or [])
        medians_raw = list(grec.get("medians") or [])
        # Make Me a Hanzi coordinate box: x in [0..1024], y in [-124..900] (900 is top, -124 is bottom).
        # Precompute 3D centered Y-up normalized medians (x, y in [-0.5..0.5]) for direct Three.js usage.
        medians_3d: List[List[List[float]]] = []
        for poly in medians_raw:
            medians_3d.append([
                [round(float(pt[0]) / 1024.0 - 0.5, 4), round((float(pt[1]) - 388.0) / 1024.0, 4)]
                for pt in poly
                if len(pt) >= 2
            ])
        rad_strokes = compute_radical_strokes(drec, len(strokes))
        return {
            "char": ch,
            "source": "makemeahanzi",
            "viewBox": [0, 0, 1024, 1024],
            "yFlip": 900,
            "strokes": strokes,
            "medians": medians_raw,
            "medians3d": medians_3d,
            "strokeCount": len(strokes),
            "radical": radical,
            "radicalStrokes": rad_strokes,
            "pinyin": pinyin_val,
            "definition": definition,
        }

    synth = _synthesize_compound_glyph(ch, depth=_depth)
    if synth:
        return synth

    is_cjk = bool(_CJK_CHAR_RE.match(ch))
    if not is_cjk and not pinyin_val:
        return None
    return {
        "char": ch,
        "source": "fallback",
        "viewBox": [0, 0, 1024, 1024],
        "yFlip": 900,
        "strokes": [],
        "medians": [],
        "medians3d": [],
        "strokeCount": 10 if is_cjk else 1,
        "radical": radical,
        "radicalStrokes": [],
        "pinyin": pinyin_val,
        "definition": definition,
    }


def extract_glyphs_for_chars(chars: Iterable[str], auto_download: bool = True, limit: int = 200) -> Dict[str, Dict[str, Any]]:
    """Extract unique CJK glyph records preserving input order."""
    if auto_download and any(_CJK_CHAR_RE.match(c) for c in chars):
        ensure_hanzi_data(auto_download=True)
    out: Dict[str, Dict[str, Any]] = {}
    for ch in chars:
        if not ch or ch in out or not _CJK_CHAR_RE.match(ch):
            continue
        rec = extract_glyph(ch, auto_download=False)
        if rec:
            out[ch] = rec
            if len(out) >= limit:
                break
    return out


def count_strokes(text: str, auto_download: bool = False) -> int:
    """Count total calligraphy strokes across all CJK characters in text."""
    if not text:
        return 0
    g_db = _load_graphics(auto_download=auto_download)
    total = 0
    for ch in text:
        if not _CJK_CHAR_RE.match(ch):
            continue
        rec = g_db.get(ch)
        if rec and rec.get("strokes"):
            total += len(rec["strokes"])
        else:
            synth = extract_glyph(ch, auto_download=False)
            total += synth["strokeCount"] if synth else 10
    return total


def main() -> int:
    ap = argparse.ArgumentParser(description="Compile offline Hanzi SVG strokes, radical masks, and Pinyin.")
    ap.add_argument("--ensure", action="store_true", help="Ensure Make Me a Hanzi dataset is cached in ~/.agy-auto-video/data/")
    ap.add_argument("--chars", default="", help="Characters to inspect/export")
    ap.add_argument("--out", default="", help="Optional output JSON path")
    args = ap.parse_args()

    if args.ensure:
        ok = ensure_hanzi_data(auto_download=True, verbose=True)
        print(json.dumps({"ok": ok, "data_home": DATA_HOME, "has_hanzi_data": has_hanzi_data()}))
        if not args.chars:
            return 0 if ok else 1

    if args.chars:
        res = extract_glyphs_for_chars(args.chars, auto_download=True)
        if args.out:
            os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
            with open(args.out, "w", encoding="utf-8") as fh:
                json.dump(res, fh, ensure_ascii=False, separators=(",", ":"))
            print(f"Exported {len(res)} glyphs -> {args.out}")
        else:
            summary = {
                k: {
                    "source": v["source"],
                    "strokeCount": v["strokeCount"],
                    "radical": v["radical"],
                    "radicalStrokes": v["radicalStrokes"],
                    "pinyin": v["pinyin"],
                }
                for k, v in res.items()
            }
            print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
