# `/swarm` 1-Director + Multi-Builder Studio Playbook

> Activate this workflow **only** when the user explicitly requests `/swarm` (or multi-agent studio production).

## Two Zero-Conflict Collaboration Patterns

1. **Single-Take 3-Act Mode (`graphics/world.html` + `graphics/acts/act1.js`..`act3.js`)**: Best for 40–75s continuous camera flythroughs (`Mode: 3d`, `illustrated`, or `motion`).
2. **Multi-Chapter Hybrid MV Mode (`Mode: hybrid`, `Transition: crossfade` or `fade-black`, `graphics/ch01.html`..`chNN.html`)**: Best for 60–240s multi-aesthetic art films / MVs where each builder owns independent visual worlds (e.g., `@ink` owns Xuan-paper calligraphy `ch01.html`, `@swiss` owns Swiss typographic grid `ch02.html`, `@wood3d` owns 3D InstancedMesh movable-type `ch03.html`, `@neon3d` owns 3D cyberpunk street `ch04.html`).

## Crew Roster & Ownership

1. **Coordinator / `@director`** (Lead Director & Visual Critic):
   - Authors `script.md` (with `Lyrics:` or narration, `Style: cinema-film` / `cinema-dark`, `Transition: crossfade` for `hybrid`), runs `narrate.py` **first** to lock exact scene timestamps (`work/transcript.md`) and beat/energy cues.
   - Defines the shared signature motif palette (e.g. vermilion `#C83E32` + warm gold `#E8B85C`), Light ↔ Dark chapter polarity rhythm, and opening/closing bookend symmetry.
   - Assigns non-overlapping files & time spans to parallel builders (`graphics/acts/actN.js` for single-take, or `graphics/chNN.html` for `Mode: hybrid`).
   - Runs `render.py --preview` → `--draft` → `qa.py`, inspects `work/qa/contact.jpg` and `work/qa/opening.jpg`, **roasts any static beat, weak framing, label overlap, or `Explainer`/badge leak**, and sends targeted fix requests back to the owning builder until `qa.py` is `10/10`.
   - Hands the polished draft + `review.py` browser URL to the user for `v1 → v2 → v3` frame-pinned iteration.

## Zero-Conflict Multi-Act Contract (`graphics/acts/act1.js`..`act3.js`)

In `graphics/world.html`:
- Load shared engines (`three.min.js`, `studio3d.js`, or `illustrated.js`, `stage.js`, `explainer-data.js`).
- Create the shared `stage` / `Studio3D` rig and register:
  ```html
  <script src="assets/acts/act1.js"></script>
  <script src="assets/acts/act2.js"></script>
  <script src="assets/acts/act3.js"></script>
  ```
- Each builder writes ONLY their own `graphics/acts/actN.js`:
  ```javascript
  window.ACT_BUILDERS = window.ACT_BUILDERS || {};
  window.ACT_BUILDERS.act1 = function (studio, t0, t1) {
    // For Mode: 3d, register directly via Studio3D.registerAct("act1", [t0, t1], ...):
    Studio3D.registerAct("act1", [t0, t1], (rig) => {
      const group = new THREE.Group();
      return {
        group,
        update(t) { /* deterministic animation */ },
        getCameraPose(t) { return { pos: [0, 1.2, 8], target: [0, 0, 0], fov: 42 }; }
      };
    });
  };
  ```
- `build.py` automatically copies `graphics/acts/*.js` into `hf/assets/acts/` during every build!

## Mandatory Director Roast Checklist

Before `@director` shows any draft to the user:
- Does Act 1 hook within 3 seconds with continuous motion (not a static title card)?
- Do camera positions & lighting match cleanly across Act 1 → Act 2 → Act 3 handoffs?
- Are all 3D plaques facing the camera (`<= 8°`) and clear of the bottom caption zone?
- Zero presenter avatars, zero `Explainer` text, zero corner mode badges?
- `qa.py` returns `10/10`?
