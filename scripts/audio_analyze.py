"""LRC/SRT lyric alignment parser and pure-NumPy audio beat/frequency-band analyzer.
Zero external Python dependencies beyond numpy + ffmpeg (already required by agy-auto-video)."""
from __future__ import annotations

import os
import re
import subprocess
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from common import die, hf_env, parse_ruby_segments, strip_ruby

_CJK_RE = re.compile(r"[\u4e00-\u9fff]")
_RUBY_OR_CJK_RE = re.compile(r"\{[^{}|]+\|[^{}|]+\}|[\u4e00-\u9fff]")
_LRC_TIME_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
_LRC_OFFSET_RE = re.compile(r"^\[offset\s*:\s*([+-]?\d+)\s*\]$", re.I)
_SRT_TIME_RE = re.compile(
    r"(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})"
)


def _split_lyric_clauses(text: str) -> List[str]:
    """Split a lyric line on punctuation while preserving '{base|ruby}' inline annotations."""
    cleaned = re.sub(r"<[^>]+>", "", text).strip()
    if not cleaned:
        return []
    plain = strip_ruby(cleaned)
    if _CJK_RE.search(plain):
        # Protect ruby annotations during punctuation split
        protected: List[str] = []
        def _stash(m):
            protected.append(m.group(0))
            return f"\x00R{len(protected) - 1}\x00"
        masked = re.sub(r"\{[^{}|]+\|[^{}|]+\}", _stash, cleaned)
        parts = [p.strip() for p in re.split(r"(?<=[，。！？；：、,.!?;:])", masked) if p.strip()]
        def _unstash(s):
            return re.sub(r"\x00R(\d+)\x00", lambda m: protected[int(m.group(1))], s)
        out: List[str] = []
        for part in parts:
            raw_p = _unstash(part)
            if len(strip_ruby(raw_p)) <= 18:
                out.append(raw_p)
            else:
                out.append(raw_p)
        return out or [cleaned]
    return [tok for tok in cleaned.split() if tok]


def _expand_clause_tokens(clause: str, t0: float, t1: float, auto_ruby: bool = False) -> List[Dict[str, Any]]:
    """Expand a clause into timed per-character/unit entries preserving {base|ruby} metadata."""
    segs = parse_ruby_segments(clause)
    plain_full = strip_ruby(clause).strip()
    has_cjk = bool(_CJK_RE.search(plain_full))
    auto_fn = None
    if auto_ruby and has_cjk:
        try:
            from glyph_paths import auto_pinyin
            auto_fn = auto_pinyin
        except Exception:
            auto_fn = None

    units: List[Dict[str, str]] = []
    if has_cjk:
        for seg in segs:
            txt = seg["text"]
            rub = seg["ruby"]
            if rub:
                if len(txt) > 1 and " " in rub and len(rub.split()) == len(txt):
                    for ch, r_part in zip(txt, rub.split()):
                        units.append({"text": ch, "ruby": r_part})
                else:
                    units.append({"text": txt, "ruby": rub})
            else:
                # Keep runs of ASCII letters together; split CJK/punct individually
                buf = ""
                for ch in txt:
                    if ch.isascii() and ch.isalnum():
                        buf += ch
                    else:
                        if buf:
                            units.append({"text": buf, "ruby": ""})
                            buf = ""
                        if not ch.isspace():
                            units.append({"text": ch, "ruby": auto_fn(ch) if (auto_fn and _CJK_RE.match(ch)) else ""})
                if buf:
                    units.append({"text": buf, "ruby": ""})
    else:
        for seg in segs:
            txt = seg["text"].strip()
            if not txt:
                continue
            if seg["ruby"]:
                units.append({"text": txt, "ruby": seg["ruby"]})
            else:
                for tok in txt.split():
                    units.append({"text": tok, "ruby": ""})

    if not units:
        return []
    if len(units) == 1:
        entry: Dict[str, Any] = {"text": units[0]["text"], "start": round(t0, 3), "end": round(t1, 3)}
        if units[0]["ruby"]:
            entry["ruby"] = units[0]["ruby"]
        return [entry]

    weights = [0.35 if re.fullmatch(r"[，。！？；：、,.!?;:]+", u["text"]) else max(1.0, float(len(u["text"]))) for u in units]
    tot = float(sum(weights)) or 1.0
    span = max(0.12, t1 - t0)
    cur = t0
    out: List[Dict[str, Any]] = []
    for idx, (u, w) in enumerate(zip(units, weights)):
        dt = span * (w / tot)
        end_t = t1 if idx == len(units) - 1 else max(cur + 0.04, cur + dt - 0.005)
        entry = {"text": u["text"], "start": round(cur, 3), "end": round(end_t, 3)}
        if u["ruby"]:
            entry["ruby"] = u["ruby"]
        out.append(entry)
        cur += dt
    return out


def _lines_to_words(lines: List[Dict[str, Any]], auto_ruby: bool = False) -> List[Dict[str, Any]]:
    """Expand timed lyric lines into words.json entries preserving exact line boundaries and ruby."""
    words: List[Dict[str, Any]] = []
    for ln in lines:
        t0 = float(ln["start"])
        t1 = max(t0 + 0.12, float(ln["end"]))
        clauses = _split_lyric_clauses(ln["text"])
        if not clauses:
            continue
        weights = [max(1, len(strip_ruby(c))) for c in clauses]
        total_w = float(sum(weights))
        cur = t0
        span = max(0.12, t1 - t0)
        for idx, (clause, w) in enumerate(zip(clauses, weights)):
            dt = span * (w / total_w)
            seg_end = t1 if idx == len(clauses) - 1 else max(cur + 0.06, cur + dt - 0.01)
            words.extend(_expand_clause_tokens(clause, cur, seg_end, auto_ruby=auto_ruby))
            cur += dt
    return words


def parse_lrc(path: str, total_dur: Optional[float] = None, auto_ruby: bool = False) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse an .lrc file into (words, lines) with timestamps in seconds."""
    if not os.path.isfile(path):
        die(f"lyrics file not found: {path}")
    raw_lines = open(path, encoding="utf-8-sig").read().splitlines()
    offset_s = 0.0
    entries: List[Tuple[float, str]] = []
    for raw in raw_lines:
        s = raw.strip()
        if not s:
            continue
        m_off = _LRC_OFFSET_RE.match(s)
        if m_off:
            offset_s = float(m_off.group(1)) / 1000.0
            continue
        tags = list(_LRC_TIME_RE.finditer(s))
        if not tags:
            continue
        text = _LRC_TIME_RE.sub("", s).strip()
        if not text:
            continue
        for m in tags:
            mins = int(m.group(1))
            secs = int(m.group(2))
            frac_raw = m.group(3) or "0"
            frac = float(frac_raw) / (10 ** len(frac_raw))
            t = max(0.0, mins * 60.0 + secs + frac + offset_s)
            entries.append((t, text))
    entries.sort(key=lambda item: item[0])
    lines: List[Dict[str, Any]] = []
    for idx, (t0, text) in enumerate(entries):
        if idx + 1 < len(entries):
            nxt = entries[idx + 1][0]
            # Keep >=0.18s gap when lines are separated so caption_chunks never merges two lyric lines
            t1 = min(max(t0 + 0.25, nxt - 0.18), t0 + 8.0)
            if t1 > nxt - 0.02:
                t1 = max(t0 + 0.12, nxt - 0.02)
        else:
            fallback_end = t0 + max(1.8, min(5.5, len(text) * 0.24))
            t1 = min(total_dur - 0.05, fallback_end) if (total_dur and total_dur > t0 + 0.3) else fallback_end
        lines.append({"text": text, "start": round(t0, 3), "end": round(max(t0 + 0.12, t1), 3)})
    return _lines_to_words(lines, auto_ruby=auto_ruby), lines


def _srt_ts(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600.0 + int(m) * 60.0 + int(s) + int(ms.ljust(3, "0")[:3]) / 1000.0


def parse_srt(path: str, auto_ruby: bool = False) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse an .srt file into (words, lines) with timestamps in seconds."""
    if not os.path.isfile(path):
        die(f"lyrics file not found: {path}")
    text = open(path, encoding="utf-8-sig").read().replace("\r\n", "\n")
    blocks = re.split(r"\n\s*\n+", text.strip())
    lines: List[Dict[str, Any]] = []
    for block in blocks:
        rows = [r.strip() for r in block.splitlines() if r.strip()]
        ts_idx = next((i for i, r in enumerate(rows) if _SRT_TIME_RE.search(r)), None)
        if ts_idx is None:
            continue
        m = _SRT_TIME_RE.search(rows[ts_idx])
        if not m:
            continue
        t0 = _srt_ts(*m.groups()[:4])
        t1 = max(t0 + 0.12, _srt_ts(*m.groups()[4:]))
        body_rows = rows[ts_idx + 1 :]
        if not body_rows:
            continue
        joined = ""
        for r in body_rows:
            if not joined:
                joined = r
            elif _CJK_RE.search(joined[-1]) or _CJK_RE.search(r[0]):
                joined += r
            else:
                joined += " " + r
        joined = re.sub(r"<[^>]+>", "", joined).strip()
        if joined:
            lines.append({"text": joined, "start": round(t0, 3), "end": round(t1, 3)})
    lines.sort(key=lambda item: item["start"])
    return _lines_to_words(lines, auto_ruby=auto_ruby), lines


def parse_lyrics_file(path: str, total_dur: Optional[float] = None, auto_ruby: bool = False) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Auto-dispatch .lrc or .srt lyrics/subtitles file."""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".srt":
        return parse_srt(path, auto_ruby=auto_ruby)
    if ext == ".lrc":
        return parse_lrc(path, total_dur=total_dur, auto_ruby=auto_ruby)
    sample = open(path, encoding="utf-8-sig").read(400)
    if "-->" in sample:
        return parse_srt(path, auto_ruby=auto_ruby)
    return parse_lrc(path, total_dur=total_dur, auto_ruby=auto_ruby)


def _pick_flux_peaks(flux: np.ndarray, work_rate: int, std_k: float, min_gap_s: float, floor_pct: float = 60.0) -> List[float]:
    n_frames = len(flux)
    if n_frames < 6 or float(np.max(flux)) <= 1e-6:
        return []
    half_w = max(5, int(round(work_rate * 0.60)))
    min_gap_frames = max(3, int(round(work_rate * min_gap_s)))
    global_floor = float(np.percentile(flux, floor_pct))
    last_hit = -min_gap_frames
    hits: List[float] = []
    for i in range(1, n_frames - 1):
        lo = max(0, i - half_w)
        hi = min(n_frames, i + half_w + 1)
        local = flux[lo:hi]
        thresh = max(global_floor, float(np.mean(local) + std_k * np.std(local)))
        if flux[i] >= thresh and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1]:
            if i - last_hit >= min_gap_frames:
                hits.append(round(i / float(work_rate), 3))
                last_hit = i
    return hits


def analyze_audio(audio_path: str, rate: int = 15) -> Dict[str, Any]:
    """Extract deterministic beats, kicks, transients, BPM, and 15Hz band/section envelopes."""
    empty = {
        "duration": 0.0, "rate": rate, "bpm": 110.0,
        "beats": [], "kicks": [], "transients": [],
        "energy": [], "bass": [], "mid": [], "high": [], "sectionEnergy": [],
    }
    if not audio_path or not os.path.isfile(audio_path):
        return empty
    sr = 22050
    proc = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", audio_path, "-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
        capture_output=True,
        env=hf_env(),
    )
    if proc.returncode != 0 or not proc.stdout:
        return empty

    pcm = np.frombuffer(proc.stdout, dtype=np.float32).astype(np.float64)
    dur = float(len(pcm)) / sr
    if len(pcm) < 512:
        empty["duration"] = round(dur, 3)
        return empty

    # Compute spectral flux at >=30Hz (33ms) for crisp beat precision, then downsample curves to `rate` Hz
    work_rate = max(int(rate), 30)
    hop = max(1, int(round(sr / float(work_rate))))
    win = 2048
    n_frames = max(1, int(np.ceil(len(pcm) / hop)))
    padded = np.pad(pcm, (win // 2, win // 2 + hop), mode="constant")
    hann = np.hanning(win)
    freqs = np.fft.rfftfreq(win, 1.0 / sr)
    m_bass = (freqs >= 20.0) & (freqs <= 180.0)
    m_mid = (freqs >= 250.0) & (freqs <= 2500.0)
    m_high = (freqs >= 3000.0) & (freqs <= 9000.0)
    m_flux = (freqs >= 30.0) & (freqs <= 4500.0)
    m_kick = (freqs >= 25.0) & (freqs <= 150.0)
    m_trans = (freqs >= 1500.0) & (freqs <= 7500.0)

    rms = np.zeros(n_frames, dtype=np.float64)
    bass = np.zeros(n_frames, dtype=np.float64)
    mid = np.zeros(n_frames, dtype=np.float64)
    high = np.zeros(n_frames, dtype=np.float64)
    flux = np.zeros(n_frames, dtype=np.float64)
    kick_flux = np.zeros(n_frames, dtype=np.float64)
    trans_flux = np.zeros(n_frames, dtype=np.float64)
    prev_full = prev_kick = prev_trans = None

    for i in range(n_frames):
        start = i * hop
        seg = padded[start : start + win]
        if len(seg) < win:
            seg = np.pad(seg, (0, win - len(seg)))
        rms[i] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
        mag = np.abs(np.fft.rfft(seg * hann))
        bass[i] = float(np.mean(mag[m_bass])) if np.any(m_bass) else 0.0
        mid[i] = float(np.mean(mag[m_mid])) if np.any(m_mid) else 0.0
        high[i] = float(np.mean(mag[m_high])) if np.any(m_high) else 0.0
        lf = np.log1p(mag[m_flux] * 4.0)
        lk = np.log1p(mag[m_kick] * 5.0)
        lt = np.log1p(mag[m_trans] * 5.0)
        if prev_full is not None:
            d_f = lf - prev_full
            d_k = lk - prev_kick
            d_t = lt - prev_trans
            flux[i] = float(np.sum(d_f[d_f > 0.0]))
            kick_flux[i] = float(np.sum(d_k[d_k > 0.0]))
            trans_flux[i] = float(np.sum(d_t[d_t > 0.0]))
        prev_full, prev_kick, prev_trans = lf, lk, lt

    def _norm(arr: np.ndarray) -> List[float]:
        if work_rate != rate and len(arr) > 1:
            t_src = np.linspace(0.0, dur, len(arr))
            n_out = max(1, int(np.ceil(dur * rate)))
            t_dst = np.linspace(0.0, dur, n_out)
            arr = np.interp(t_dst, t_src, arr)
        scale = float(np.percentile(arr, 97))
        if scale <= 1e-9:
            return [0.0] * len(arr)
        return [round(float(x), 3) for x in np.clip(arr / scale, 0.0, 1.0)]

    # 2.5-second smoothed macro section energy envelope
    smooth_w = max(5, int(round(work_rate * 2.5)))
    kernel = np.hanning(smooth_w)
    kernel /= float(np.sum(kernel)) or 1.0
    sec_rms = np.convolve(rms, kernel, mode="same")

    beats = _pick_flux_peaks(flux, work_rate, std_k=0.45, min_gap_s=0.28, floor_pct=60.0)
    kicks = _pick_flux_peaks(kick_flux, work_rate, std_k=0.55, min_gap_s=0.24, floor_pct=62.0)
    transients = _pick_flux_peaks(trans_flux, work_rate, std_k=0.65, min_gap_s=0.18, floor_pct=62.0)

    bpm = 110.0
    if len(beats) >= 4:
        iois = np.diff(np.asarray(beats, dtype=np.float64))
        valid = iois[(iois >= 0.28) & (iois <= 1.5)]
        if len(valid) >= 3:
            est = 60.0 / float(np.median(valid))
            while est < 72.0:
                est *= 2.0
            while est > 165.0:
                est *= 0.5
            bpm = round(est, 1)

    return {
        "duration": round(dur, 3),
        "rate": rate,
        "bpm": bpm,
        "beats": beats,
        "kicks": kicks,
        "transients": transients,
        "energy": _norm(rms),
        "bass": _norm(bass),
        "mid": _norm(mid),
        "high": _norm(high),
        "sectionEnergy": _norm(sec_rms),
    }
