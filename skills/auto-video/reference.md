# Auto Video v2.2 Reference

Set `$S` to this plugin's `scripts` folder (two levels up from `SKILL.md`: `../../scripts`) and `$PY` to the isolated Python 3.12 runtime (`$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe` on Windows, or `~/.agy-auto-video/.venv/bin/python` on macOS/Linux). HyperFrames runs via `npx.cmd` / cached binary, pinned to `0.9.79`.

```powershell
$S = "<PLUGIN_DIR>\scripts"
$PY = "$env:USERPROFILE\.agy-auto-video\.venv\Scripts\python.exe"
$P = "$env:USERPROFILE\Videos\agy-auto-video\my-project"
New-Item -ItemType Directory -Force -Path "$P\graphics", "$P\media", "$P\captures" | Out-Null
```

## Commands

```powershell
# First use on Windows: setup isolated Python 3.12 venv, HyperFrames headless Chrome (~390 MB), and three.min.js
powershell -ExecutionPolicy Bypass -File "$S\setup.ps1"

# Recommended for Chinese art/MV styles & offline vector Hanzi strokes: cache SIL OFL fonts + Make Me a Hanzi data under ~/.agy-auto-video/
powershell -ExecutionPolicy Bypass -File "$S\setup.ps1" -WithCjkFonts -WithHanziData

# Optional: add local Kokoro TTS + Parakeet word alignment (~980 MB additional)
powershell -ExecutionPolicy Bypass -File "$S\setup.ps1" -WithLocalVoice

# Check runtime readiness
& $PY -B "$S\doctor.py" --json

# 1. Optional web/local media & captures (recorded in work/media-sources.json)
& $PY -B "$S\media.py" image "wikimedia:M87 black hole" "$P\media\m87.jpg"
& $PY -B "$S\media.py" image "https://example.com/diagram.png" "$P\media\diagram.png" --credit "Example Lab"
& $PY -B "$S\media.py" clip "https://example.com/demo.mp4" "$P\media\demo.mp4" --start 2 --duration 6 --credit "Demo"
& $PY -B "$S\capture.py" "https://example.com/docs" "$P\captures\docs.png"

# 2. Optional Lyria music bed (needs GEMINI_API_KEY in env, ~/.agy-auto-video/.env, or config.json)
& $PY -B "$S\generate.py" music "$P\music.mp3" --prompt "warm minimal synth pulse, soft marimba, 104 bpm" --seconds 75

# 3. Narrate and align (writes work/narration.wav, work/words.json, work/transcript.md, syncs script.md)
& $PY -B "$S\narrate.py" "$P"

# 4. Pre-flight contact sheet (~3s), single-chapter clip, draft render, QA, and browser review
& $PY -B "$S\render.py" "$P" --preview --smart  # writes smart keyframe contact.jpg at scene midpoints & cuts
& $PY -B "$S\render.py" "$P" --draft --scene s03 # optional fast single-scene/range clip into work/preview/
& $PY -B "$S\render.py" "$P" --draft
& $PY -B "$S\qa.py" "$P"
& $PY -B "$S\review.py" "$P"                  # keep alive in background; later drafts use --no-open
& $PY -B "$S\review.py" --poll "$P\work"      # run in foreground while user reviews
& $PY -B "$S\review.py" --ack "$P\work" BATCH_ID

# 5. Final 1080p delivery render and QA (pass --share only when a 720p copy in renders/share/ is wanted)
& $PY -B "$S\render.py" "$P"
& $PY -B "$S\qa.py" "$P"
```

`media.py image` normalizes direct URLs, `wikimedia:<query>` Commons files (with artist/license credit), or local images to `.jpg` or alpha `.png` (max 1920px). `media.py clip` trims local files, URLs, `wikimedia:<query>` clips, or `yt-dlp` sources to seek-safe 30 fps H.264 MP4 (`-crf 19 -g 15 yuv420p`, silent `-an` unless `--keep-audio`). `build.py` stages `$P/media/` and `$P/captures/` into `hf/assets/media/` (`assets/media/<file>` and `../assets/media/<file>` both resolve).

`qa.py` runs `10/10` checks in `work/qa/report.md`: dimensions, 30 fps, audio stream, A/V sync, `duration_cap` (`<= Max duration + 2.0s`), loudness (`-15 to -13 LUFS`), peak (`<= -1.0 dBFS`), black frames, upper-canvas `motion_liveliness` (`< 4.0s` max frozen stretch, `>= 65%` active intervals on clips `>= 8s`), and `hyperframes check` (lint, runtime, layout, caption-zone, WCAG contrast).

## `script.md` format

```markdown
# script.md: how-https-works

Mode: motion
Aspect: 16:9
Audience: general
Style: blueprint
Voice: kokoro:af_heart
Voice speed: 1.0
Captions: auto
Music: synth:warm
Music level: -19
Sound effects: on

## Narration
- s01: Every time you log in over public Wi-Fi, dozens of routers can read plain text.
- s02: HTTPS fixes this with a three-step handshake before your password leaves the laptop.

## Scenes
| id | start | end | visual | note |
|---|---|---|---|---|
| s01 | auto | auto | graphic: graphics/world.html | plaintext packet stream |
| s02 | auto | auto | graphic: graphics/world.html | whip-pan to 3-step handshake |

## Sound
- @s01+0.20: zoom 0.7
- @s02:handshake: whoosh 0.8 pan=0.3

## Caption fixes
- Wi Fi -> Wi-Fi

## Emphasis
- three-step handshake
```

### Settings

- `Mode`: `motion` (default; aliases `2d`, `kinetic`), `illustrated` (aliases `storybook`, `hand-drawn`), `3d` (aliases `3d motion`, `3d studio`), or `hybrid` (aliases `mv`, `art`, `cinema`, `mixed` — mixes independent 2D/Ink/Swiss/3D chapter HTML files).
- `Aspect`: `16:9` (`1920x1080`, default), `9:16` (`1080x1920`), or `1:1` (`1080x1080`).
- `Audience`: `general` (default; alias `smart adult`), `eli5`, or `technical` (alias `engineer`).
- `Max duration`: seconds (`120` default; raise e.g. `240` for full-length MVs).
- `Style`: `default`, `paper`, `blueprint`, `cinema-dark`, `cinema-film`, `ink-xuan`, `obsidian-gold` (obsdian `#040406` + gold/cinnabar + unboxed Ruby karaoke subtitles + auto dark-ink inversion on `[light]` scenes + relaxed dark-frame QA), or path to a `.json` file.
- `Allow dark frames`: `on` to relax `qa.py` `blackdetect` (`pix_th=0.02, d=0.60`) for intentional obsidian chiaroscuro openings/breathers (enabled automatically for `Style: cinema-film` and `obsidian-gold`).
- `Voice`: `edge[:voice_id]`, `kokoro[:voice_id]`, `gemini[:VoiceName]`, `<audio_path>`, or `none`. Inline `{字|zì}` Ruby syntax in narration/lyrics is automatically stripped before TTS and preserved into `words.json`.
- `Lyrics`: optional path to `.lrc` or `.srt` file (supports `{字|zì}` Ruby markup; expanded to per-character timing for karaoke tracking).
- `Captions`: `auto`, `on`, `karaoke` (per-char highlight + golden micro-underline), `ruby` (top Pinyin + karaoke), or `off`.
- `Odometer`: optional HUD counter `Odometer: 笔画 | 0 -> 3478 | 5.0-30.0` (or `auto-strokes` using real Make Me a Hanzi stroke counts; exported as `window.__EXPLAINER_DATA__.odometer` and `studio.odometerAt(t)` for 3D pedestal handoff).
- `Glyphs`: optional extra characters to compile into `window.__GLYPH_PATHS__` (`glyph_paths.py` auto-includes narration/lyric CJK chars with SVG strokes, Y-up `medians3d`, `radicalStrokes`, and `pinyin`).
- `Music`: `synth[:cosmic|guofeng|warm|minimal]`, `<audio_path>`, or `none`. `build.py` extracts 15Hz `bpm`, `beats`, `kicks`, `transients`, `energy`, `bass`, `mid`, `high`, and `sectionEnergy`.
- `Sound effects`: adds `pluck` (pentatonic guzheng), `stamp` (heavy seal slam), `crack` (lightning fracture), `flash` alongside `whoosh`, `zoom`, `impact`, `boom`, `sub_drop`, `riser`, `rumble`, `chime`, `shimmer`, `pop`, `tick`, `pulse`, `tap`, `air`.
- `Transition`: `motion`, `crossfade`, `fade-black`, `cut`, `flash`, `whip`. Override per row in `## Scenes` using trailing tags, e.g. `graphic: graphics/ch02.html [cut, light]` or `graphic: graphics/ch03.html [flash]`.

## Built-in single-beat visuals

Separate fields with `;` (use ` / ` instead of `|` inside table cells):

- `title: Headline ; Subtitle [; Kicker]`
- `card: Title ; row 1 ; row 2` (repeating title + prior rows reveals only new rows)
- `flow: Step 1 -> *Active Step 2* -> Step 3 [; Heading]`
- `compare: Left :: item 1, item 2 ; Right :: item 1, item 2 [; Heading]`
- `number: 99.98% ; Label [; Subtext]`
- `code: auth.ts ; const token = sign(p); ; *return encrypt(token, key);*` (pad ` ; ` with spaces)
- `image: media/photo.jpg [; Caption ; Source credit]`
- `clip: media/demo.mp4 [; Caption ; Source credit]`
- `quote: Quote text ; Author [; Role or Source ; media/avatar.jpg]`
- `page: captures/docs.png [TOP>TOP]`
- `receipt: captures/post.png [mark X,Y,W,H]...`
- `graphic: graphics/world.html`

## Mode 1: `Motion` (`ExplainerStage` + `stage.css`)

Auto-injected into `graphics/*.html`: `stage.css`, `gsap@3.14.2`, `explainer-data.js` (`window.__EXPLAINER_DATA__`), and `stage.js` (`window.ExplainerStage`).

- **CSS kit (`stage.css`):** `.st-stage` (`paper`, `blueprint`, `xuan`, `swiss`), `.st-vertical` (`writing-mode: vertical-rl`), `.st-seal` (vermilion Chinese seal), `.st-micro-note` (quiet peripheral museum caption), `.st-pinyin` (`<ruby>/<rt>`), `.st-backdrop`, `.st-parallax`, `.st-cam-shake`, `.st-cam-pivot`, `.st-cam`, `.st-badge` (`gold`, `cyan`, `crimson`, `violet`, `green`, `paper`, `ink`), `.st-kinetic` (`sm`, `lg`, `xl`), `.st-clipping`, `.st-highlight`, `.st-stamp`, `.st-media-card`, `.st-quote-card`, `.st-3d-rig`, `.st-phone-shell`.
- **Stage API (`stage.js`):**
  - `ExplainerStage.create(compId, { duration, drift })`, `stage.setDrift(cfg)`, `stage.mountBackdrop("#backdrop", { preset: "cosmos" | "paper" | "blueprint", onDraw: (ctx, t, camPose) => ... })`.
  - Audio beat/energy reactivity: `stage.energy(t)`, `stage.bass(t)`, `stage.mid(t)`, `stage.high(t)`, `stage.beatPulse(t, decay)` (deterministic `1 -> 0` pulse on detected musical beats).
  - World coordinates: `(0, 0)` inside `#cam` sits at the frame's horizontal center and 46% down, so place art with negative and positive `left`/`top` around it, as in the example below.
  - Camera: `camInit({ x, y, scale, rot })`, `camTo(t, { x, y, scale, rot, dur, ease })`, `whipTo(t, cfg)`, `zoomThrough(t, { x, y, peakScale, dur, toX, toY, toScale })`, `shake(t, dur, amp)`.
  - Choreography: `drawStroke(sel, t, dur, ease)`, `highlightSweep(sel, t, dur)`, `stampSlam(sel, t, cfg)`, `kineticPunch(sel, t, cfg)`, `kenBurns(sel, t0, t1, cfg)`, `popIn(sel, t, cfg)`, `fadeOut(sel, t, dur)`, `implode(sel, t, cfg)`, `counter(sel, from, to, t, dur, fmt)`.
  - Timing & SVG: `scene("s02")`, `cue("s02", "phrase", 0.4)`, `scallopPath(...)`, `coronaFlares(...)`, `onTick((t, camPose) => ...)`, `finalize()`.

```html
<template id="world-tpl">
  <div data-composition-id="world-comp" data-width="1920" data-height="1080" data-duration="24.00">
    <div class="st-stage paper">
      <canvas id="backdrop" class="st-backdrop" data-layout-allow-overflow></canvas>
      <div id="cam-shake" class="st-cam-shake"><div id="cam-pivot" class="st-cam-pivot"><div id="cam" class="st-cam">
        <svg width="2400" height="1400" viewBox="-1200 -700 2400 1400" style="overflow:visible" data-layout-allow-overflow>
          <path id="route-arc" d="M -680 120 Q -120 -360 520 -80" fill="none" stroke="#be123c" stroke-width="6" />
        </svg>
        <div id="press1" class="st-clipping" style="left:-640px;top:-280px;width:580px">
          <div class="st-clipping-mast">Investigative Desk</div>
          <h3 class="st-clipping-head">Route Flagged in <span id="hl-memo" class="st-highlight">Board Memo</span></h3>
          <img id="press-img" src="../assets/media/founder.jpg" alt="" style="height:240px;margin-top:12px">
        </div>
        <div id="stamp1" class="st-stamp" style="left:-140px;top:-330px">PROBE</div>
        <div id="hero-stat" class="st-kinetic crimson" style="left:820px;top:-140px">-$500B</div>
      </div></div></div>
    </div>
    <script>
      const stage = ExplainerStage.create("world-comp");
      stage.camInit({ x: 0, y: 0, scale: 1 }).mountBackdrop("#backdrop", { preset: "paper" });
      stage.drawStroke("#route-arc", 0.15, 1.1).popIn("#press1", 0.35, { fromScale: 0.92, y: 24 });
      stage.kenBurns("#press-img", 0.35, 10.0).highlightSweep("#hl-memo", stage.cue("s01", "memo", 1.2), 0.5);
      stage.stampSlam("#stamp1", stage.cue("s01", "probe", 2.1), { rot: -7 });
      stage.whipTo(stage.scene("s02").start, { x: 860, scale: 1.12 });
      stage.kineticPunch("#hero-stat", stage.cue("s02", "billion", 0.4));
      stage.finalize();
    </script>
  </div>
</template>
```

## Mode 2: `Illustrated` (`StoryBrush` + `IllustratedStage` in `illustrated.js`)

Auto-injected when `Mode: illustrated` or `IllustratedStage` / `StoryBrush` appears in `graphics/*.html`. Bake textured sprites once at startup (`bake` / `bakeBoil`) and composite them in `onDraw` so 30 fps renders stay fast and token-light.

- **`StoryBrush`:**
  - `bake(key, w, h, (ctx, w, h, seed) => ..., seed)` and `bakeBoil(key, 3, w, h, (ctx, w, h, frameIdx, seed) => ..., seed)` + `pickBoil(framesArr, t, 10, phaseSeed)`.
  - `paperGrain(ctx, w, h, baseHex, toothAlpha, seed)` (`#FCFBF7` warm cotton rag or `#0D162B` night indigo).
  - East Asian ink-wash & seal kit: `xuanPaper(ctx, w, h, seed)` (cached warm fibrous Xuan paper with tea clouds & vignette), `inkStroke(ctx, pts, width, { feibai, ink, progress, splatter, splatterColor, seed })` (tapered Chinese brush with dry-brush *feibai* gaps & ink splatter), `drawSeal(ctx, text, x, y, size, { color, yang, weathered, rot, alpha, seed })` (weathered vermilion seal).
  - `gouacheFill(ctx, pts, color, { wobble, tooth, poolColor, seed })`.
  - `fillPastel(ctx, pts, color, { angle, density, tooth, wobble, seed })` and `fillStriped(ctx, pts, [colA, colB], { stripeHeight, stripeAngle, tooth, seed })`.
  - `crayonStroke(ctx, pts, color, width, roughness, seed)`, `drawBlush(ctx, cx, cy, rx, ry, color, density, seed)`, `drawDryRibbon(ctx, p0, p1, p2, p3, wStart, wEnd, color, bristles, seed, { dryness })`, `drawHairLock(ctx, p0, p1, p2, p3, wStart, color, { highlightColor, flyaways, seed })`.
  - Deterministic math: `mulberry32(seed)` (`.gauss()`, `.range(lo, hi)`), `noise2`, `fbm2`, `noise01`.
- **`IllustratedStage.mount(compId, "#canvas", opts)`:**
  - `stage.onDraw(({ ctx, W, H, t, scene, speech, palette, brush, safeBottomY }) => ...)` + `stage.finalize()`.
  - `speech`: `{ speaking, word, viseme, openness, mouthWidth, progress }` computed from `words.json`; `stage.blinkAt(t, seed)` returns `0..1` periodic blink.
  - `stage.withCamera(ctx, { x, y, scale, rot, drift, shake, t }, drawFn)`, `stage.pageWipe(ctx, progress, bgHex, seed)`, `stage.drawLabel(ctx, text, x, y, { size, bg, fg, border, rot, alpha })` (clamped above `SAFE_BOTTOM_Y`).

```html
<template id="ill-tpl">
  <div data-composition-id="ill-comp" data-width="1920" data-height="1080" data-duration="12.00">
    <canvas id="ill-canvas" width="1920" height="1080" data-layout-allow-overflow style="position:absolute;inset:0;width:100%;height:100%"></canvas>
    <script>
      const B = StoryBrush;
      const sunBoil = B.bakeBoil("sun", 3, 520, 520, (g, w, h, f, seed) => {
        const pts = Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2;
          return [260 + Math.cos(a) * 190, 260 + Math.sin(a) * 190];
        });
        B.gouacheFill(g, pts, B.palette.sunGold, { wobble: 5, tooth: 0.4, seed });
        B.crayonStroke(g, pts.concat([pts[0]]), B.palette.charcoalInk, 5, 0.55, seed + 9);
      }, 42);
      const stage = IllustratedStage.mount("ill-comp", "#ill-canvas");
      stage.onDraw(({ ctx, W, H, t, scene }) => {
        B.paperGrain(ctx, W, H, scene.index === 0 ? B.palette.paperCream : B.palette.nightIndigo, 0.16, 7);
        stage.withCamera(ctx, { t, scale: 1 + 0.08 * scene.progress }, (g) => {
          g.drawImage(B.pickBoil(sunBoil, t, 10), W * 0.5 - 260, H * 0.46 - 260);
        });
        stage.drawLabel(ctx, "20x MASSIVE STAR", W * 0.5, 130);
      }).finalize();
    </script>
  </div>
</template>
```

## Mode 3: `3D` (`Studio3D` in `studio3d.js` + optional `blender_export.py`)

Auto-injected when `Mode: 3d` or `Studio3D` / `THREE.` appears in `graphics/*.html`: cached `three.min.js` (`r149`), `studio3d.js`, and `studio3d_kit.js` (`studio.kit`).

- **`Studio3D.create(compId, "#webgl", opts)`:**
  - Configures `WebGLRenderer`, theme-aware warm/cool studio PMREM (`opts.lighting: "warm" | "cool"`), luxury material presets (`imperialGold`, `obsidianLacquer`, `cinnabarSeal`), ACES Filmic composer (`studio.bloom.params`: `threshold`, `bloomStrength`, `exposure`, `vignette`, `anamorphic`, `chromatic`, `grain`, `tiltShift`, `focusY`, `focusBand`, `radialBlur`, `flash`, `flarePos`, `flareIntensity`, `motionBlur`, `shutter`), `onPreRender(fn)` hook, and theme palette (`studio.palette` auto-inherited from `style.json`).
  - Camera, impulses & typography: `setCameraPath(kfs, { mode: "catmull" })` (supports per-keyframe `ease: "whip" | "overshoot" | "expo" | "linear"`), `createStationRig(stations)` (zero-cut continuous 3D one-take journey), `setLightPen(worldPos, intensity, color)` (4-point star cross-flare), `impactDecay(t, triggers, decay)`, `applyShake(t, triggers, amp, dur)`, `makeKineticGlyph(text, { ruby, cinnabar })`, `makeGlyphAtlas(chars, { mode: "wood" | "neon" | "ink" | "glow" | "gold-silk" | "outline-gold" })`, `kickPulse(t)`, `transientPulse(t)`, `odometerAt(t)`, `glyphData(ch)` (with automatic IDS rare-Hanzi synthesis for `燚`/`龘`/`骉`/`犇` etc.).
- **`studio.kit` (`studio3d_kit.js`) — 13 Cinema-4D & Architectural 3D Builders (theme-tokenized & deterministic):**
  - `makeExtrudedGlyph(char, { size, depth, bevel, material: "imperial-gold" | "obsidian-jade" | "molten-fire", highlightRadical })` (true beveled 3D solid from Make Me a Hanzi + IDS SVG `strokes`, staggered stroke assembly `setProgress(p, t)` & `getTip(p)`)
  - `makeReflectorFloor({ y, reflectivity, roughness, gridOpacity, ripples })` (real half-res planar mirror reflection floor via `onPreRender`, 5-tap roughness blur, Fresnel fade & water ripples)
  - `makeAtmosphere({ horizonColor, zenithColor, accentColor })` (volumetric chiaroscuro horizon mist dome eliminating flat black voids)
  - `makeBokehParticles({ mode: "dust" | "embers", count })` (3D depth-faded optical Gaussian/ring bokeh sprites)
  - `makeGlowTube(points3d, { radius, color })` (volumetric 3D `TubeGeometry` with Fresnel core+halo shader & `setProgress(p)`)
  - `makeGridFloor({ kind: "rect" | "polar" | "slatted-water", ripples })` (GLSL `fwidth` anti-aliased)
  - `makeCalligraphicRibbon(charOrPts, width, opts)` (auto-sweeps Make Me a Hanzi medians into glowing 3D brush ribbons + `getTip(p)`)
  - `makeWireframeCorridor(opts)` + `setTravel(z)`
  - `makeMonolithGallery(items, opts)` (obsidian museum steles, 5x5 grids, `updatePedestal(text)`)
  - `makeStampImpact(glyph, { tHit })` (3D seal slam + sparks + concentric shockwaves + floor decal)
  - `makeHarmonicStrings(count)` (volumetric luminous 3D ribbon strings with damped standing waves morphing into a 5-line wave staff)
  - `makeRadialMechanics("fan" | "radar" | "spiral" | "cardSwarm")`
  - `makeGlyphArch(chars, opts)` (3D parabolic Milky Way of instanced glyphs) & `makeLightningCrack(opts)`.
- **Optional headless Blender exporter (`$S/blender_export.py`):**
  - When `blender` is installed and beveled hardware or Voronoi fracture shards help, write a short generator importing `blender_export` (`clear_scene`, `new_mesh_obj`, `add_rounded_rect_prism`, `apply_bevel`, `fracture_solid`, `pack_object`, `write_studio_assets`) and run `blender -b -P gen_meshes.py` to output `$P/media/studio_assets.js`. Fall back to procedural `THREE` geometries when `blender` is absent.

```html
<template id="three-tpl">
  <div data-composition-id="three-comp" data-width="1920" data-height="1080" data-duration="12.00">
    <canvas id="webgl" width="1920" height="1080" data-layout-allow-overflow style="position:absolute;inset:0;width:100%;height:100%"></canvas>
    <script>
      const studio = Studio3D.create("three-comp", "#webgl");
      const torus = new THREE.Mesh(new THREE.TorusKnotGeometry(1.35, 0.38, 160, 28), studio.materials.titaniumBrushed());
      const plaque = studio.makePlaque("SINGLE-TAKE 3D", { width: 3.1 });
      plaque.position.set(0, 2.25, 0);
      studio.scene.add(torus, plaque);
      studio.setCameraPath([
        { t: 0, pos: [0, 0.9, 6.8], target: [0, 0.3, 0], fov: 42 },
        { t: 12, pos: [2.4, 1.4, 5.4], target: [0, 0.2, 0], fov: 40 }
      ]);
      studio.onTick((t) => {
        torus.rotation.set(t * 0.35, t * 0.55, 0);
        studio.faceCamera(plaque);
        studio.clampAboveCaptions(plaque);
      }).finalize();
    </script>
  </div>
</template>
```

## `style.json` and themes

Built-in presets: `default`, `paper`, `blueprint`, `cinema-dark`, `cinema-film`, `ink-xuan`, and `obsidian-gold`. Lookup order: `--style` -> `<project>/style.json` -> `Style:` in `script.md` -> `~/.agy-auto-video/style.json` -> `styles/default.json`.

```json
{
  "projects_dir": "~/Videos/explainers",
  "caption_y": {"16:9": 965, "9:16": 1480, "1:1": 960},
  "caption": {"font": "../fonts/InterVariable.woff2", "weight": 600, "size": 42, "color": "#FFFFFF",
              "box": "#0B0B0DD9", "border": "#FFFFFF22", "radius": 12, "pad": [24, 12],
              "uppercase": false, "max_words": 6, "max_chars": 38, "emphasis": "#3B82F6"},
  "theme": {"background": "#0B0B0D", "surface": "#15161B", "surface_2": "#1E2028",
            "border": "#FFFFFF1F", "text": "#F8FAFC", "muted": "#94A3B8",
            "accent": "#3B82F6", "accent_2": "#60A5FA", "good": "#10B981", "warn": "#F59E0B", "danger": "#EF4444"},
  "sound_effects": "subtle"
}
```
