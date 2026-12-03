---
name: auto-video
description: Generate complete Chinese or bilingual short videos from a single sentence or topic using Antigravity for script & storyboard authoring, free Edge-TTS voiceover with synced timing, Pexels/Pixabay or local footage folders, ASS dynamic subtitles, BGM audio ducking, and FFmpeg (NVENC/CPU) rendering. Use when the user asks to create a narrated short video, explainer, or social clip with voiceover, subtitles, and background music, or asks to diagnose/set up agy-auto-video.
---

# Auto Video · 一句话短视频工坊 (`auto-video`)

Turn a single topic or sentence into a polished 1080p MP4 video with narration, synchronized Chinese/bilingual ASS subtitles, stock or local footage, and ducked background music — with zero external LLM API keys and zero paid TTS subscriptions.

---

## Path Resolution Rules (Critical)

1. **Plugin directory (`$PLUGIN_DIR`)**: Always resolve `scripts/` relative to the directory containing *this* `SKILL.md` file (`../../scripts/`). Never hardcode a single install directory name, because AGY Market may install the plugin as `agy-auto-video` or scoped as `lilifafa754-dotcom--agy-auto-video`.
2. **Isolated Python runtime (`$VENV_PY`)**:
   - Windows: `$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe`
   - macOS / Linux: `$HOME/.agy-auto-video/.venv/bin/python`
3. **Never write runtime files inside `$PLUGIN_DIR`**: User config, `.venv`, BGM tracks, and media caches live in `~/.agy-auto-video/`. Storyboards and rendered MP4 files must go to the user's active workspace or `$env:USERPROFILE\Videos\agy-auto-video\`.
4. **Never print raw API keys**: Never echo `pexels_api_key` or `pixabay_api_key` values into chat output.

---

## Workflow

### Step 1: Environment Preflight (`doctor.py`)

Before rendering (or when the user asks to check their environment), run `doctor.py --json` using `$VENV_PY` (or fallback `python` if the venv does not exist yet):

```powershell
& "$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe" "$PLUGIN_DIR\scripts\doctor.py" --json
```

Inspect the JSON report:
- If `venv` is missing or `python_ok` / `deps_ok` is false: guide the user (or run with their confirmation) to execute `$PLUGIN_DIR\scripts\setup.ps1` after installing `Gyan.FFmpeg` and `astral-sh.uv`.
- If `ffmpeg_ok` is false: stop before rendering and instruct the user to install FFmpeg (`winget install Gyan.FFmpeg`) and restart the terminal.
- If neither `has_pexels_key` nor `has_pixabay_key` is true AND the user did not supply a local `--media-dir`: ask whether they want to configure a free Pexels key in `~/.agy-auto-video/config.json`, provide a local footage folder (`--media-dir`), or run a quick offline preview with `--allow-color-fallback`.

### Step 2: Author Script & Storyboard (`storyboard.json`)

Read [storyboard-schema.md](references/storyboard-schema.md) and [voices-and-styles.md](references/voices-and-styles.md) when needed, then write a structured `storyboard.json` directly (no external LLM call needed):

- **Hook first (Scene 1)**: Open with a punchy 12–22 Chinese character question, contrast, or counter-intuitive fact (3–5 seconds).
- **Scene count & pacing**:
  - 30–45s short: 5–8 scenes, ~18–35 Chinese characters per scene (~4–7s per clip).
  - 60–90s explainer: 9–14 scenes, clear narrative arc (Hook → Core Explanation → Concrete Example → Takeaway).
- **Visual search queries (`visual_queries`)**: Write **2–4 concrete English phrases** per scene describing filmable real-world visuals (avoid abstract nouns like `"intelligence"` — use `"student studying late night desk lamp"`, `"glowing neural network dark abstract"`, `"coffee cup steam morning sunlight"`).
- **Defaults**:
  - `aspect_ratio`: `"9:16"` for Shorts/Douyin/Reels, `"16:9"` for YouTube/Bilibili landscape.
  - `voice`: `"zh-CN-XiaoxiaoNeural"` (warm female explainer) or `"zh-CN-YunxiNeural"` (clear male narrator); adjust `rate` (e.g. `"+6%"` for brisk shorts, `"+0%"` for calm storytelling).
  - `subtitle_style`: `"modern-gold"` (default), `"clean-white"`, or `"cinema-box"`.
  - `bgm_mood`: e.g. `"calm"`, `"tech"`, `"upbeat"`, `"cinematic"`, or `"none"`.

Save `storyboard.json` in a dedicated output folder (e.g. `<workspace>/video_output/<slug>/storyboard.json` or `$env:USERPROFILE\Videos\agy-auto-video\<slug>\storyboard.json`).

### Step 3: Render Video (`render_video.py`)

Run the rendering pipeline:

```powershell
& "$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe" "$PLUGIN_DIR\scripts\render_video.py" `
  --storyboard "<path-to-storyboard.json>" `
  --output "<path-to-output.mp4>"
```

Useful optional flags:
- `--media-dir "<local-footage-folder>"` — Use local video/image clips (0 API key required).
- `--bgm "<path-to-bgm.mp3>"` — Override BGM with a specific audio file (`--bgm none` disables BGM).
- `--voice "zh-CN-YunxiNeural"` — Override narration voice.
- `--ratio "16:9"` — Override aspect ratio (`9:16` or `16:9`).
- `--style "cinema-box"` — Override ASS subtitle preset.
- `--no-nvenc` — Force CPU `libx264` encoding if hardware encoding hits driver issues.
- `--allow-color-fallback` — Generate animated color backdrop clips if neither stock API keys nor local clips are available (useful for offline smoke tests).
- `--dry-run` — Validate storyboard and print execution plan without downloading or rendering.

### Step 4: Verify & Deliver

`render_video.py` prints a structured JSON summary including `ffprobe` verification metrics (`duration_sec`, `width`, `height`, `fps`, `video_codec`, `audio_codec`, `size_mb`, `attributions`).

Before finishing:
1. Confirm `ok: true`, valid file size, non-zero duration, and both video & audio streams present.
2. Provide the clickable `file:///` link to the rendered `.mp4` and `storyboard.json`.
3. Include any Pexels/Pixabay creator attributions returned in `attributions`, and offer quick follow-up adjustments (change voice, tighten pacing, switch subtitle style, swap a specific scene's query or local clip).
