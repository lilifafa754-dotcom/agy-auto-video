# Auto Video (`agy-auto-video v2.3`)

**English** | [简体中文](README.zh-CN.md)

An open-source (MIT) code-driven video & procedural MV creation plugin for **Google Antigravity**, combining **HyperFrames + HTML/SVG/GSAP + Xuan Ink-Wash & Swiss Editorial Grids + Three.js GLSL Raymarching & InstancedMesh 3D Typography + LRC/SRT Beat-Synced Audio Analysis + Unboxed Cinema Subtitles + free proxy-aware Chinese/English TTS + 10-check visual QA + frame-pinned browser review UI + native `/swarm` multi-chapter studio workflow**, tailored for **Windows & AGY Market**.

## Highlights

- **Four Visual Engines (`motion` / `illustrated` / `3d` / `hybrid`)**:
  - `motion`: 2D kinetic SVG/GSAP, Swiss `1px` editorial grids, vertical Chinese typography, museum micro-annotations.
  - `illustrated`: Gouache/pastel storybook + East Asian Xuan paper grain, *feibai* dry-brush ink strokes, and weathered vermilion seals (`StoryBrush`).
  - `3d` / `hybrid`: Three.js + GLSL raymarching (`makeRaymarchQuad`), theme-aware warm/cool museum PMREM, Catmull-Rom / `"whip"` / `"overshoot"` `createStationRig()`, `studio3d_kit.js` Cinema-4D builders (`makeExtrudedGlyph` beveled 3D solid Hanzi with `"imperial-gold"` / `"obsidian-jade"` / `"molten-fire"` 3D FBM magma, `makeReflectorFloor` real planar mirror floor, `makeAtmosphere` volumetric horizon mist, `makeBokehParticles` dust/embers, `makeGlowTube` 3D luminous tubes, volumetric `makeHarmonicStrings`, `makeGridFloor`, `makeCalligraphicRibbon`, `makeMonolithGallery`, `makeStampImpact`, `makeGlyphArch`), `setLightPen` star flares, stateless camera-velocity shutter motion blur (`shutter`), and optical post-FX.
- **Obsidian-Gold, Zero-Warning CSS Ruby Subtitles & IDS Rare-Hanzi Synthesis**: Zero presenter/host avatars and zero corner tags. Includes `obsidian-gold`, `cinema-film`, and `ink-xuan`, zero-warning CSS flex Ruby karaoke subtitles with active micro-underline and auto light-frame inversion (`[cut, light]`), `Odometer:` HUD -> 3D stele handoff, offline Make Me a Hanzi vector caching + automatic IDS compound synthesis for rare Hanzi (`燚`/`龘`/`骉`/`犇` etc.), and full-1080p per-scene hero stills in `work/qa/heroes/*.jpg`.
- **Voiceover OR Music/Lyrics Beat-Sync**: Free proxy-aware Chinese `edge-tts`, local `kokoro`, `gemini` TTS, OR `Voice: none` + `Music:` + `Lyrics: song.lrc/.srt` with pure-NumPy 15Hz `beats`/`kicks`/`transients`/`bass`/`sectionEnergy` analysis and `synth:guofeng` + `pluck`/`stamp`/`crack`/`flash` SFX.
- **Iterative Quality Loop (`v1 → v2 → v3`)**: Fast `--preview` contact sheet, 10-check `qa.py`, and local frame-pinned browser review UI (`review.py`).
- **Native `/swarm` Studio Mode**: Parallel 1-Director + N-Builder multi-act or multi-chapter (`graphics/ch01.html`..`chNN.html`) production.
- **100% AGY Market Compliant**: Pure `declarative-only` plugin with isolated runtime in `~/.agy-auto-video/`.

## Install via AGY Market

Paste `https://github.com/lilifafa754-dotcom/agy-auto-video` into **AGY Market → Add URL** (`链接添加`).

## Windows One-Time Setup

```powershell
winget install Gyan.FFmpeg
winget install astral-sh.uv
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\lilifafa754-dotcom--agy-auto-video\scripts\setup.ps1" -WithCjkFonts -WithHanziData
```

## License & Attribution

MIT License ([LICENSE](LICENSE)). Front-end visual engines and pipeline architecture adapted from MIT-licensed [petergyang/video-explainer](https://github.com/petergyang/video-explainer) (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
