---
name: auto-video
description: "Turn any topic, article, codebase, music/lyrics, or URL into a cinema-grade 1080p video or kinetic typography MV (16:9 default; 9:16 and 1:1 supported) in Motion (2D SVG/GSAP + Swiss grids), Illustrated (gouache + Xuan ink-wash/feibai/seals), 3D (Three.js + GLSL raymarching, beveled 3D extruded Hanzi solids with molten-fire shaders, planar mirror floors, volumetric atmosphere & bokeh embers, glow tubes, stateless shutter blur, StationRig one-take camera), or Hybrid multi-chapter mode — with zero-warning CSS Ruby karaoke subtitles, IDS rare-Hanzi stroke synthesis, 1080p per-scene hero QA stills, free Chinese Edge-TTS, browser review, and /swarm studio workflow."
---

# Auto Video (`auto-video` v2.3)

Input: a topic, article, codebase, or rough notes. Output: `renders/<slug>-vN.mp4` at 1920x1080 (`16:9` default, or `9:16` / `1:1` when requested) and 30 fps, plus the `script.md`, `media/`, and `graphics/` files that produced it.

## Path Resolution Rules (Critical)

1. **Resolve scripts relative to this `SKILL.md`**: `$SCRIPTS_DIR` is `../../scripts` relative to this file (works identically whether AGY Market installs the plugin under `agy-auto-video` or `lilifafa754-dotcom--agy-auto-video`).
2. **Use the isolated Python 3.12 runtime**:
   - Windows: `$VENV_PY = "$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe"`
   - macOS / Linux: `$VENV_PY = "$HOME/.agy-auto-video/.venv/bin/python"`
3. **Verify environment first if unsure**: run `& $VENV_PY -B "$SCRIPTS_DIR\doctor.py" --json`. If missing dependencies or HyperFrames Chrome, instruct or run `"$SCRIPTS_DIR\setup.ps1"` (Windows) with user confirmation. Never write venvs, caches, or rendered videos inside the plugin directory.

Commands, `script.md` syntax, engine APIs, and `style.json` keys live in [reference.md](reference.md).

---

## Clean Cinema Canvas Rules (Non-Negotiable)

- **ZERO on-screen presenter/host/avatar characters** unless the user explicitly asks for one.
- **ZERO `Explainer`, `Motion`, `3D`, `Illustrated`, or `SCENE 01/03` corner tags or watermarks** on the video canvas. Keep the viewport clean and dedicated to the story and visuals.
- **Tone**: Write natural, vivid documentary/cinematic narration (never preachy "let me explain" filler).

---

## 1. Pick Archetype, Aspect & Visual Mode

Default aspect is **`16:9` (`1920x1080`)**. Support four visual modes (`Mode:` in `script.md`):

1. **Motion (`Mode: motion`)**: Full-frame 2D kinetic graphics, live SVG routes/charts, Swiss `1px` architectural grids (`.st-stage.swiss`), vertical typography (`.st-vertical`), and documentary media on `VideoStage`.
2. **Illustrated (`Mode: illustrated`)**: Hand-drawn gouache/pastel animation OR East Asian Xuan-paper ink-wash (`StoryBrush.xuanPaper`, `inkStroke` with dry-brush *feibai*, weathered vermilion `drawSeal`).
3. **3D (`Mode: 3d`)**: Single-take Three.js cinema flythroughs with Catmull-Rom / `"whip"` / `"overshoot"` `createStationRig()`, warm museum PMREM auto-matched to gold/crimson themes, custom GLSL shaders, `makeRaymarchQuad()`, `makeGlyphAtlas()`, `studio.kit.*` Cinema-4D builders (`makeExtrudedGlyph` with `"imperial-gold"` / `"obsidian-jade"` / `"molten-fire"` 3D FBM magma, `makeReflectorFloor` real planar mirror reflections, `makeAtmosphere` volumetric horizon dome, `makeBokehParticles` dust/embers, `makeGlowTube` anti-CAD 3D luminous tubes, volumetric `makeHarmonicStrings`, `makeGridFloor`, `makeCalligraphicRibbon`, `makeWireframeCorridor`, `makeMonolithGallery`, `makeStampImpact`, `makeRadialMechanics`, `makeGlyphArch`, `makeLightningCrack`), optical Light-Pen star flares (`setLightPen`), and stateless camera-velocity shutter motion blur (`bloom.params.shutter`) + optical post-FX (`anamorphic`, `chromatic`, `radialBlur`, `flash`, `tiltShift`).
4. **Hybrid (`Mode: hybrid`, aliases `mv`, `art`, `cinema`)**: Multi-chapter procedural art film / kinetic typography PV mixing independent 2D Xuan ink-wash, Swiss editorial grids, vector radical-split calligraphy, and continuous 3D one-take StationRig chapters (`graphics/ch01.html`..`chNN.html`) with per-scene transitions (`[cut]`, `[flash]`, `[whip]`, `[crossfade]`, `[light]` polarity inversion).

If the user already named a mode (`3d`, `illustrated`, `motion`, `hybrid`) or asked to run with defaults, proceed immediately (`Mode: motion` if unspecified, `Aspect: 16:9`, `Captions: auto`). Otherwise, briefly ask which visual mode and whether they want captions (`auto` on by default) before writing `graphics/`.

---

## 2. Research, Source Media, and Write `script.md`

Create one project folder (e.g. `~/Videos/agy-auto-video/<slug>` or inside the active workspace) with `graphics/`, `media/`, and `captures/`.

- **Choose pacing by archetype**:
  - **Tight Explainer (40–75s target, 120s default cap)**: `5 to 8` scenes (~120–240 Chinese chars or 135–185 English words). Land the hook in 3 seconds and resolve it in the final scene.
  - **MV / Kinetic Typography PV (60–240s, set `Max duration: 240`, `Mode: hybrid` or `3d`)** — follow the **4 Director Craft Laws**:
    1. **Luma-Budget Discipline**: Hold ~80–85% dark obsidian chiaroscuro (`Style: obsidian-gold` or `cinema-film`) and reserve 1–3% high-key ivory paper (`[cut, light]`) or white impact flashes (`[flash]`) for maximum shock without fatigue.
    2. **Macro-Pacing Contrast**: Combine contemplative prologues with percussive rapid-cut bursts (`[cut]` on drum/vocal hits) and sustained **15–75s zero-cut continuous 3D one-take StationRig journeys** (`createStationRig`).
    3. **Semantic Word-Painting Mandate**: Translate every key phrase into a bespoke geometric/physical metaphor (`studio3d_kit.js`: grid/polar floors, vibrating harmonic strings, slam stamps, lightning cracks, swept calligraphic ribbons, radical-colored SVG calligraphy) — never generic centered slides.
    4. **Diegetic Information Layering**: Pair 3-state typography (`1px` outline -> stroke draw with Light-Pen star flare -> warm gold fill) with boxless Ruby karaoke subtitles (`Captions: ruby`, per-character micro-underline) and a quantitative narrative `Odometer:` HUD that graduates into a 3D finale monument pedestal.
- **Audio, lyrics, HUD & theme headers**:
  - **Voiced narration**: `Voice: edge:zh-CN-XiaoxiaoNeural` or documentary male `edge:zh-CN-YunyangNeural` / `edge:zh-CN-YunjianNeural`, `kokoro:af_heart`, `gemini:Kore`, or local audio path.
  - **Music / Lyrics MV mode**: `Voice: none`, `Music: media/song.mp3` (or `synth:guofeng`, `synth:cosmic`), `Lyrics: media/song.lrc` (or `.srt`). Supports inline `{字|zì}` Ruby annotations (auto-stripped before TTS; auto-completed from Make Me a Hanzi `dictionary.txt` when missing). `build.py` extracts 15Hz `bpm` / `beats` / `kicks` / `transients` / `bass` / `energy` / `sectionEnergy` (`stage.kickPulse(t)`, `studio.impactDecay(t, kicks)`).
  - **Theme & subtitles**: `Style: obsidian-gold` (`#040406` obsidian + ivory/gold/cinnabar + unboxed Ruby karaoke captions with active micro-underline + auto dark-ink inversion on `[light]` scenes), `cinema-film`, `cinema-dark`, `ink-xuan`, `default`, `paper`, or `blueprint`. Cache SIL OFL CJK fonts (`-WithCjkFonts`) + Make Me a Hanzi vector stroke/radical/Pinyin data (`-WithHanziData`) in `~/.agy-auto-video/`.
  - **Narrative Odometer & Transitions**: `Odometer: 笔画 | 0 -> 3478 | 6.0-30.0` (or `auto-strokes`); per-scene tags in `## Scenes`: `[cut]`, `[flash]`, `[whip]`, `[light]`.
  - `Music: synth:cosmic` (`synth:guofeng`, `synth:warm`, `synth:minimal`, audio path, or `none`), `Music lift: 31.5-34.0`, `Sound effects: on` with `## Sound` cues (`pluck`, `stamp`, `crack`, `flash`, `sub_drop`, etc.).
  - `Captions: auto` (`karaoke`, `ruby`, `on`, or `off`).

---

## 3. Narrate and Align First (`narrate.py`)

```powershell
& $VENV_PY -B "$SCRIPTS_DIR\narrate.py" "<PROJECT_DIR>"
```

Read `<PROJECT_DIR>\work\transcript.md` before coding `graphics/world.html` so animations and `stage.cue("s03", "关键词", 1.2)` lock to exact spoken timing.

---

## 4. Build Graphics Efficiently (Single Agent or `/swarm`)

Point consecutive rows in `## Scenes` at `graphics/world.html` so `build.py` mounts one continuous composition and auto-injects `stage.css`, `stage.js`, `explainer-data.js`, plus `illustrated.js` (`Mode: illustrated`) or `three.min.js` and `studio3d.js` (`Mode: 3d`).

- **Single Agent (default)**: Build `graphics/world.html` directly (single-take) OR independent chapter files `graphics/ch01.html`..`chNN.html` in `Mode: hybrid` with `Transition: crossfade` / `fade-black`.
- **`/swarm` Studio Mode (ONLY when the user explicitly invokes `/swarm`)**: Read [references/swarm-studio.md](references/swarm-studio.md) — supports both single-world 3-act builders (`graphics/acts/act1.js`..`act3.js`) AND multi-chapter MV builders (`graphics/ch01.html`..`chNN.html`).
- **Anti-Beginner 5-Layer Cinema Craft Mandate (Never produce flat slides or programmer art)**:
  1. **Volumetric Atmosphere Layer**: Eliminate dead-black `#040406` vacuums with `makeAtmosphere()` horizon glow & slow mist ribbons (or fibrous `StoryBrush.xuanPaper` on `[light]` acts).
  2. **Grounded Spatial Mirror / Floor Layer**: Anchor 3D heroes above a live `makeReflectorFloor()` planar mirror (with ripple/grid fade) or `makeGridFloor()`.
  3. **True Sculptural / Vector-Brush Hero**: Use beveled 3D `makeExtrudedGlyph()` solids (with Make Me a Hanzi + IDS rare-Hanzi synthesis) or SVG `Path2D` calligraphic masks + volumetric `makeGlowTube()` — never flat 512px canvas stickers or raw `1px` `THREE.Line` wireframes as hero subjects.
  4. **Asymmetric Editorial Hierarchy (5:1–10:1 Scale Ratio)**: Reserve 50–65% intentional negative space; pair one monumental off-center hero with delicate vertical colophons, leader-line callouts, or micro-annotations. **Explicitly banned**: placing 3–4 equal-sized characters centered horizontally in a single row.
  5. **Optical Depth & Motion Polish**: Layer `makeBokehParticles("dust"|"embers")`, `setLightPen` star flares, AE `"whip"`/`"overshoot"` camera easing, and stateless `bloom.params.shutter` motion blur.
- **Make it a moving film, never slides**: One hero visual fills 60–85% of the frame and visibly transforms every 2–3 seconds. Invest 200–350+ lines of bespoke art-directed code per 6–10s chapter rather than generic one-liner boilerplate. Keep callouts to 1–4 words (`28px+`), high contrast, camera-facing in 3D, and safely above the bottom caption band (`y < 860` on `16:9`, `y < 1400` on `9:16`).
- **Deterministic on seek**: Bind all updates to `stage.onTick` / `stage.onDraw` and end with `.finalize()`. Never use `Math.random()`, never render a presenter/avatar or `Explainer`/mode corner badge, and put `data-layout-allow-overflow` on full-bleed `<canvas>`.

---

## 5. Preview, Draft, 10-Check QA, Browser Review (`v1 → v3`), and Final Delivery

1. **Fast Pre-Flight**:
   ```powershell
   & $VENV_PY -B "$SCRIPTS_DIR\render.py" "<PROJECT_DIR>" --preview --smart
   ```
   Inspect `work/preview/contact.jpg` via `read_file` (use `--scene s03` or `--range 15.0-22.0` for rapid single-chapter iteration).
2. **Draft & 10-Check Automated QA**:
   ```powershell
   & $VENV_PY -B "$SCRIPTS_DIR\render.py" "<PROJECT_DIR>" --draft
   & $VENV_PY -B "$SCRIPTS_DIR\qa.py" "<PROJECT_DIR>"
   ```
   Fix any failed check until **`10/10` pass**, then inspect `work/qa/contact.jpg` and `work/qa/opening.jpg`.
3. **Mandatory 1080p Hero-Poster Critique Loop**: Never rely solely on tiny `384x216` contact-sheet thumbnails. Inspect the full-resolution `1920x1080` per-scene hero stills in `work/qa/heroes/*.jpg` (plus `work/qa/contact.jpg` and `work/qa/opening.jpg`): verify genuine 3D bevels/reflections/atmosphere, asymmetric editorial balance, zero static slides, zero flat 1px CAD wireframe look, zero `Explainer` or corner mode badges, crisp zero-warning CSS Ruby/Chinese captions, and a compelling first 15 seconds. Re-author any scene below poster standard (using `--scene <id>` for rapid iteration) before final render.
4. **Browser Frame-Pinned Review Loop (`v1 → v2 → v3`)**:
   Start `review.py "<PROJECT_DIR>" --port 8791` in a background shell, share its URL, and poll with `review.py --poll "<PROJECT_DIR>\work"`. Apply pinned comments on specific frames, re-render `--draft`, refresh (`review.py "<PROJECT_DIR>" --no-open`), `--ack`, and iterate until the user clicks **Looks good**.
5. **Final Render**: Run `render.py "<PROJECT_DIR>"` and `qa.py "<PROJECT_DIR>"`, verify [eval.md](eval.md), and deliver clickable `file:///` links to the final `.mp4`, duration, and loudness.
