"""Render script.md into the finished video: build HyperFrames, render, and mux audio.
usage: render.py PROJECT [--style STYLE] [--draft] [--share] [--preview] [--smart] [--at t1,t2,...] [--scene ID] [--range T0-T1] [--gpu]
--preview builds hf/, snapshots keyframes into work/preview/, and tiles work/preview/contact.jpg in ~3s.
--smart samples every scene midpoint and [light]/[flash]/[cut] boundaries during --preview.
--draft renders fast for review.
--share also writes a smaller 720p copy to renders/share/.
Output: renders/<project>-vN.mp4 (1080p on 16:9). A draft keeps one earlier draft;
a final render replaces every earlier version, and later drafts leave it alone."""
import argparse, glob, math, os, re, shutil, subprocess, sys, tempfile

from build import build
from common import FPS, die, hf_cmd, hf_env, parse_script, project_paths, resolve_aspect, run, validate_scenes


def hyperframes(*args, allow_fail=False):
    p = subprocess.run(hf_cmd(*args), capture_output=True, text=True, encoding="utf-8", errors="replace", env=hf_env())
    if p.returncode and not allow_fail:
        die(f"hyperframes {args[0]} failed:\n{(p.stdout + p.stderr)[-1500:]}")
    return p


def next_version(renders, slug):
    os.makedirs(renders, exist_ok=True)
    taken = [int(m.group(1)) for f in os.listdir(renders) if (m := re.fullmatch(rf"{re.escape(slug)}-v(\d+)\.mp4", f))]
    return os.path.join(renders, f"{slug}-v{max(taken, default=0) + 1}.mp4")


def prune(out, final):
    """Keep the newest two drafts + saved final; a final render replaces every earlier version."""
    renders = os.path.dirname(out)
    slug = re.fullmatch(r"(.+)-v\d+\.mp4", os.path.basename(out)).group(1)
    versions = {int(m.group(1)): f for f in os.listdir(renders) if (m := re.fullmatch(rf"{re.escape(slug)}-v(\d+)\.mp4", f))}
    marker = os.path.join(renders, ".final")
    if final:
        keep = {os.path.basename(out)}
        open(marker, "w", encoding="utf-8").write(os.path.basename(out))
    else:
        saved = open(marker, encoding="utf-8").read().strip() if os.path.exists(marker) else ""
        drafts = [versions[n] for n in sorted(versions) if versions[n] != saved]
        keep = {saved, *drafts[-2:]}
    for name in versions.values():
        if name not in keep:
            for path in (os.path.join(renders, name), os.path.join(renders, "share", name)):
                if os.path.exists(path):
                    os.remove(path)


def encode_share_copy(src, dst, share_scale):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if sys.platform == "darwin":
        r = subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-i", src, "-vf", f"scale={share_scale}",
            "-c:v", "h264_videotoolbox", "-b:v", "2200k", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dst,
        ], capture_output=True, text=True, encoding="utf-8", errors="replace", env=hf_env())
        if r.returncode == 0:
            return
    run([
        "ffmpeg", "-v", "error", "-y", "-i", src, "-vf", f"scale={share_scale}",
        "-c:v", "libx264", "-crf", "26", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dst,
    ])


def _smart_preview_timestamps(script, dur):
    pts = [min(dur * 0.15, 0.8), max(0.0, dur - 0.6)]
    for sc in script.get("scenes") or []:
        if sc.get("start") is None or sc.get("end") is None:
            continue
        t0, t1 = float(sc["start"]), float(sc["end"])
        pts.append(round((t0 + t1) * 0.5, 2))
        tags = sc.get("tags") or {}
        if tags.get("polarity") == "light" or tags.get("transition") in ("cut", "flash", "whip"):
            pts.append(round(min(t1 - 0.05, t0 + 0.18), 2))
    dedup = []
    for p in sorted(pts):
        p = round(max(0.05, min(dur - 0.05, p)), 2)
        if not dedup or p - dedup[-1] >= 0.45:
            dedup.append(p)
    if len(dedup) > 16:
        step = len(dedup) / 16.0
        dedup = [dedup[int(i * step)] for i in range(16)]
    return ",".join(f"{x:.2f}" for x in dedup)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--style")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--share", action="store_true", help="Also write a smaller 720p copy in renders/share/")
    ap.add_argument("--preview", action="store_true", help="Fast ~3s 8-frame snapshot check into work/preview/")
    ap.add_argument("--smart", action="store_true", help="With --preview, capture scene midpoints and [light]/[flash]/[cut] boundaries")
    ap.add_argument("--at", help="Comma-separated timestamps in seconds for --preview")
    ap.add_argument("--scene", help="Render only the matching scene id into work/preview/clip_<id>.mp4")
    ap.add_argument("--range", dest="clip_range", help="Render only T0-T1 seconds into work/preview/clip_T0_T1.mp4")
    ap.add_argument("--gpu", action="store_true", help="Probe GPU encoding first and fall back cleanly to CPU if unsupported")
    a = ap.parse_args()
    if not shutil.which("npx.cmd") and not shutil.which("npx") and not shutil.which("node"):
        die("HyperFrames needs Node.js 22 or newer: https://nodejs.org")

    paths = project_paths(a.project)
    parsed_script = parse_script(paths["script"])
    aspect_name, _ = resolve_aspect(parsed_script)
    share_scale = {"16:9": "1280:720", "9:16": "720:1280", "1:1": "720:720"}[aspect_name]

    hf, mix, dur = build(a.project, a.style)
    hyperframes("lint", hf)

    if a.preview:
        prev_dir = os.path.join(paths["work"], "preview")
        os.makedirs(prev_dir, exist_ok=True)
        for old_png in glob.glob(os.path.join(prev_dir, "*.png")):
            os.remove(old_png)
        snap_args = ["snapshot", hf, "-o", prev_dir, "--describe", "false"]
        at_spec = a.at or (_smart_preview_timestamps(parsed_script, dur) if a.smart else None)
        if at_spec:
            snap_args += ["--at", at_spec, "--no-end"]
        else:
            snap_args += ["--frames", "8"]
        hyperframes(*snap_args)
        pngs = sorted(glob.glob(os.path.join(prev_dir, "*.png")))
        contact_jpg = os.path.join(prev_dir, "contact.jpg")
        if pngs:
            tile_wh = {"16:9": "480:270", "9:16": "270:480", "1:1": "360:360"}[aspect_name]
            cols = min(4, len(pngs))
            rows = max(1, math.ceil(len(pngs) / cols))
            cmd = ["ffmpeg", "-v", "error", "-y"]
            for p_img in pngs:
                cmd += ["-i", p_img]
            inputs_tag = "".join(f"[{idx}:v]scale={tile_wh}[s{idx}];" for idx in range(len(pngs)))
            concat_in = "".join(f"[s{idx}]" for idx in range(len(pngs)))
            vf = f"{inputs_tag}{concat_in}concat=n={len(pngs)}:v=1:a=0,tile={cols}x{rows}"
            cmd += ["-filter_complex", vf, "-frames:v", "1", "-q:v", "3", contact_jpg]
            run(cmd)
        print(f"Captured {len(pngs)} preview snapshots ({dur:.2f}s) -> {contact_jpg} (frames in {prev_dir})")
        return

    quality = "draft" if a.draft else "looks"
    clip_start = clip_end = clip_tag = None
    if a.scene or a.clip_range:
        if a.scene:
            scenes = validate_scenes(parsed_script, paths["root"])
            sc = next((s for s in scenes if s["id"] == a.scene), None)
            if not sc:
                die(f"--scene '{a.scene}' not found in script.md")
            clip_start, clip_end = float(sc["start"]), float(sc["end"])
            clip_tag = a.scene
        else:
            m_rng = re.fullmatch(r"([\d.]+)-([\d.]+)", (a.clip_range or "").strip())
            if not m_rng:
                die("--range must look like T0-T1 (seconds), e.g. 15.0-22.0")
            clip_start, clip_end = max(0.0, float(m_rng.group(1))), min(dur, float(m_rng.group(2)))
            clip_tag = f"{clip_start:.1f}_{clip_end:.1f}".replace(".", "p")
        if clip_end <= clip_start:
            die(f"invalid clip window: {clip_start}..{clip_end}")

    with tempfile.TemporaryDirectory() as tmp:
        silent = os.path.join(tmp, "video.mp4")
        extra_args = []
        if clip_start is not None:
            extra_args += ["--start", f"{clip_start:.3f}", "--end", f"{clip_end:.3f}"]
        rendered = False
        if a.gpu or sys.platform == "darwin":
            p = hyperframes("render", hf, "-o", silent, "--quality", quality, "--gpu", *extra_args, allow_fail=True)
            rendered = (p.returncode == 0 and os.path.isfile(silent))
        if not rendered:
            hyperframes("render", hf, "-o", silent, "--quality", quality, *extra_args)

        if clip_start is not None:
            clip_dur = clip_end - clip_start
            prev_dir = os.path.join(paths["work"], "preview")
            os.makedirs(prev_dir, exist_ok=True)
            out = os.path.join(prev_dir, f"clip_{clip_tag}.mp4")
            run([
                "ffmpeg", "-v", "error", "-y", "-i", silent,
                "-ss", f"{clip_start:.3f}", "-t", f"{clip_dur:.3f}", "-i", mix,
                "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
                "-frames:v", str(max(1, round(clip_dur * FPS))), "-t", f"{clip_dur:.6f}", "-movflags", "+faststart", out,
            ])
            print(f"Rendered clip {out} ({clip_start:.2f}s..{clip_end:.2f}s).")
            return

        out = next_version(paths["renders"], os.path.basename(paths["root"]))
        run([
            "ffmpeg", "-v", "error", "-y", "-i", silent, "-i", mix, "-map", "0:v", "-map", "1:a",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-frames:v", str(round(dur * FPS)),
            "-t", f"{dur:.6f}", "-movflags", "+faststart", out,
        ])

    if a.share:
        share = os.path.join(paths["renders"], "share", os.path.basename(out))
        encode_share_copy(out, share, share_scale)
        prune(out, final=not a.draft)
        print(f"Rendered {out} ({dur:.2f}s), share copy at {share}. Run qa.py next.")
    else:
        prune(out, final=not a.draft)
        print(f"Rendered {out} ({dur:.2f}s). Run qa.py next.")


if __name__ == "__main__":
    main()
