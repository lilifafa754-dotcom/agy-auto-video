# Auto Video (`agy-auto-video`)

**English** | [简体中文](README.zh-CN.md)

A lightweight, open-source (MIT) one-prompt short video plugin for **Google Antigravity**. Describe a topic in a single sentence and let Antigravity write the script & storyboard, synthesize free neural voiceovers via **Edge-TTS**, source HD stock clips via **Pexels / Pixabay** (or local footage folders), burn synchronized **ASS dynamic subtitles**, duck background music automatically, and render 1080p MP4s via **FFmpeg** (with automatic NVIDIA NVENC acceleration).

---

## Highlights

- **Zero external LLM API cost**: Antigravity authors the narration script, pacing beats, and English visual search queries directly.
- **Free Chinese & bilingual TTS + synced captions**: Uses `edge-tts` (no API key required) to generate narration audio and timing boundaries, compiling directly into styled ASS subtitles without heavy Whisper/PyTorch/ImageMagick stacks.
- **Dual-mode footage sourcing**:
  - **Free stock APIs**: Pexels (primary) and Pixabay (fallback) with orientation filtering, deduplication, and local caching.
  - **Local footage fallback**: Point `--media-dir` to any local folder of videos or still images (with gentle Ken Burns motion) for 100% API-key-free rendering.
- **Automatic BGM audio ducking**: Drops background music cleanly under speech via FFmpeg `sidechaincompress` and normalizes loudness.
- **Pure declarative plugin (`declarative-only`)**: Zero persistent rules, zero hooks, zero background MCP daemons. All user secrets, Python `.venv`, BGM files, and media caches live in `~/.agy-auto-video/` outside the plugin directory, so toggling, updating, or reinstalling via **AGY Market** never touches your settings.

---

## Install via AGY Market

1. Open **AGY Market** in the Antigravity sidebar and click **Add URL** (`链接添加`).
2. Paste:
   ```text
   https://github.com/lilifafa754-dotcom/agy-auto-video
   ```
3. Confirm the preflight shows `Declarative Skill` (`🟢 纯声明式技能`) and click Install.

Or via CLI:

```powershell
npx --yes github:azwosile/agy-market add https://github.com/lilifafa754-dotcom/agy-auto-video
```

---

## One-Time Local Setup (Windows)

```powershell
# 1. Install FFmpeg (full build with libass/nvenc) and uv (manages isolated Python 3.12)
winget install Gyan.FFmpeg
winget install astral-sh.uv

# 2. Restart terminal, then initialize the isolated runtime in ~/.agy-auto-video/
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-auto-video\scripts\setup.ps1"
```

Configure optional free API keys in `~/.agy-auto-video/config.json` (`pexels_api_key`, `pixabay_api_key`), or pass `--media-dir <folder>` to use local clips directly. Drop royalty-free `.mp3`/`.wav` tracks into `~/.agy-auto-video/bgm/` for automatic background music.

---

## License

[MIT](LICENSE)
