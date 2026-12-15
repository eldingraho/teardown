---
name: teardown
description: >-
  Platform-agnostic 3D model exploder and interactive teardown simulator toolkit
  for Three.js and GLB/GLTF models. Supports two modes: Mode 1 explodes, isolates,
  and section-cuts a GLB or Three.js model inside an existing webpage or app
  (vanilla Three.js, React Three Fiber, Vue/TresJS, Svelte/Threlte) without
  touching host chrome; Mode 2 generates a full standalone interactive teardown
  page with studio lighting, engineering telemetry chrome, cutaways, callouts,
  auto-tour, and optional 60 fps video capture. Use when a user wants to explode
  a 3D model or GLB, add an exploded view or cutaway to an existing 3D webpage,
  or build an interactive 3D mechanical explainer or simulator.
---

# Teardown

Turn any GLB or Three.js model into an interactive exploded-view teardown — either **embedded directly into an existing 3D webpage** (Mode 1) or **as a complete standalone simulator with full engineering chrome** (Mode 2).

In commands below, replace `<SKILL_DIR>` with the absolute path to the directory containing this `SKILL.md` (this avoids POSIX-only `$VAR` / `&&` syntax so commands work identically in bash, zsh, and Windows PowerShell). All scripts require Node.js ≥ 20.

## Choose the mode first

| Mode | When to use | What you touch |
|---|---|---|
| **Mode 1 · Explode in existing webpage** | The user already has a webpage, React/Vue/Svelte/Vite app, or Three.js scene with a 3D model (or a `.glb` they want inside their existing UI). | Attach `lib/exploder.js` (and optionally `lib/controls.js`) to the existing `Object3D` / `gltf.scene`. Keep the host page's layout, CSS, renderer, and `OrbitControls` intact. |
| **Mode 2 · Full chrome + explode** | The user wants a complete standalone teardown page — from a `.glb` file or a newly built procedural 3D mechanism — with studio lighting, telemetry panels, cutaways, camera presets, part isolation, callouts, auto-tour, and optional video capture. | Use `lib/studio.js`, `lib/exploder.js`, `lib/chrome.js`, and `scripts/build.mjs` to bundle a standalone offline HTML file. |

---

## Mode 1: Explode a GLB / Three.js model in an existing webpage

Reference implementation: `examples/mode1-existing-page/`.

### What `createExploder` handles automatically

- **Unwraps nested GLB wrapper nodes** (`Sketchfab_model -> root -> Scene`) to discover disjoint mesh-bearing parts without selecting both a parent and its descendant.
- **Handles arbitrary nested transforms** (parent rotations, non-uniform CAD scales like `0.01`, mirrored sub-assemblies like `scale.x = -1`, `InstancedMesh` bounds, and `matrixAutoUpdate = false`).
- **Outer-first staged sequencing (`stagger`)** ranked by outer bounding extent and enclosure (so exterior housings/shells peel away before enclosed gears/cores move — preventing interpenetration). In `axial` mode, parts are sorted monotonically along `axis` so inner parts never overtake outer parts.
- **Strictly non-destructive materials** — original host materials are never mutated (even in `section` cutaway mode, which uses cloned section materials sharing a live `THREE.Plane`). Shared materials, multi-material meshes, host clipping planes, and glTF `MASK` (`alphaTest`) materials are preserved cleanly.
- **Unique part IDs** even when a GLB has duplicate node names (e.g. multiple `Bolt` meshes become `Bolt`, `Bolt#2`, etc.).

### Step 1: Copy or import only the Mode 1 files

Copy `lib/exploder.js` (and optionally `lib/controls.js`) into the host project so it resolves the host project's single copy of `three` (avoids bundling duplicate Three.js copies). Do not import the `lib/index.js` barrel in Mode 1.

```js
import {createExploder} from './exploder.js';
import {mountExplodeControls} from './controls.js';

// Required only if you want Section cutaway mode:
renderer.localClippingEnabled = true;

const exploder = createExploder(modelRoot, {
  mode: 'radial',       // 'radial' | 'axial' | 'planar'
  axis: [0, 1, 0],      // primary axis for 'axial' mode
  distance: 0.85,       // multiplier of assembly radius
  stagger: 0.35,        // 0..0.75 outer-first stagger
  granularity: 'auto',  // 'auto' | 'group' | 'mesh'
  onClippingChange: (plane) => { /* optional: sync GTAO normalMaterial.clippingPlanes */ },
});

// Inspect discovered parts before writing explicit rules (GLTFLoader sanitizes node names):
console.table(exploder.parts.map((p) => ({id: p.id, label: p.label, dist: p.distRoot.toFixed(3)})));

// Option A: Drop-in Shadow-DOM floating bar (stops pointer/wheel bubbling to container-bound OrbitControls)
const bar = mountExplodeControls(viewportContainer, exploder, {
  theme: 'light', // 'light' | 'dark'
  damped: true,   // set false if the host renders on-demand without a rAF loop
});

// Inside the host's existing requestAnimationFrame loop (also keeps section plane synced if root moves):
exploder.tick(dt);
```

### Step 2: Framework-specific recipes

- **React Three Fiber (R3F) + drei:**
  - `useGLTF` caches scenes globally — clone with `useMemo(() => scene.clone(true), [scene])` before passing to `createExploder` if the model is mounted more than once.
  - Create inside `useEffect` and return `() => exploder.dispose()`.
  - Call `exploder.tick(delta)` inside `useFrame`. If using `frameloop="demand"`, pass `damped: false` to `mountExplodeControls` (or wire your own UI) and call `invalidate()` inside `exploder.onChange(() => invalidate())`.
  - Mount `mountExplodeControls` on the `<Canvas>` parent container; it blocks `pointerdown`/`wheel`/`touchstart` from bubbling to drei's container-bound `OrbitControls`.
- **Vue / TresJS:**
  - Wrap `modelRoot` and the `exploder` instance in `markRaw()` / `shallowRef()` — Vue's deep reactive `Proxy` breaks Three.js object identity checks (`===`).
- **Svelte 5 / Threlte:**
  - Hold `modelRoot` and `exploder` in `$state.raw()` (never deep `$state()`).
- **Plain HTML without a bundler:**
  - Add an `<script type="importmap">` mapping `"three"` and `"three/addons/"` (e.g. to esm.sh or local vendor files) and import `./exploder.js` + `./controls.js` directly in `<script type="module">`.

### Step 3: Explicit part sequencing (optional)

For assemblies with known mechanical layers (gearboxes, engines, lenses, stacked PCBs), inspect `exploder.parts` first, then pass explicit `parts` specs. Note: **`dist` is in `root`-local units** (e.g. `0.25` for a metre-scale model, `250` for a millimetre-scale model). Descendants of an already-matched node are automatically skipped so regexes like `/^Bolt/i` never double-move child primitives.

```js
const exploder = createExploder(root, {
  parts: [
    {match: /^Bolt/i, dir: [0, 0, 1], dist: 0.28, delay: 0.0, span: 0.38, label: 'Housing Bolts'},
    {match: 'FrontCover', dir: [0, 0, 1], dist: 0.20, delay: 0.08, span: 0.44, label: 'Front Cover'},
    {match: 'Core', fixed: true, label: 'Main Housing'},
  ],
});
```

### Mode 1 gotchas & verification

- **Single-mesh / merged GLBs:** If `exploder.parts.length <= 1`, `createExploder` logs a warning — a single merged mesh cannot be exploded into subparts until separated in Blender/CAD.
- **Host material swaps & `AnimationMixer`:** If the host swaps a mesh's material after initialization, call `exploder.refresh()`. Note that `createExploder` offsets from rest `position`; if an `AnimationMixer` animates the same nodes' `position` tracks, attach `createExploder` to parent wrapper groups or pause position tracks while exploded.
- **Compressed GLBs (Draco / Meshopt / KTX2):** When using `lib/glb.js`, pass `dracoDecoderPath`, `meshoptDecoder`, or `ktx2TranscoderPath` + `renderer` in `loadModel(src, opts)`.
- **Mode 1 check before finishing:** Open the host page, confirm the host layout and `OrbitControls` still work, drag the explode slider from 0% → 100% without orbiting the camera, verify `X-Ray`, `Section`, and `Parts` isolation, and confirm `0%` / `Reset` restores the exact original look.

---

## Mode 2: Create the full chrome and explode the model

Reference implementation: `examples/mode2-full-chrome/`.

### First-time setup (once per machine)

Run in `<SKILL_DIR>`:

```sh
npm install
```

Only needed if you want headless PNG/MP4 capture:

```sh
npx playwright install chromium
```

Builds and renders write to `./teardown-out` in your current working directory (override with `TEARDOWN_OUT`).

### Fast path: full chrome for any `.glb` or `.gltf` file

```sh
node "<SKILL_DIR>/scripts/build.mjs" --glb "./path/to/model.glb" --title "Turbocharger" --mode radial --theme light
```

- Produces a **fully self-contained offline HTML** in `teardown-out/dist/<name>-teardown.html` that opens directly from `file://` (model inlined as base64, auto-framed for both assembled and exploded bounds, floor-clamped, with studio lighting, adaptive GPU tiers, shader warm-up, cutaway/section controls, subsystem isolation, auto-tour, and drag-and-drop `.glb` replacement).
- **Large models / web hosting:** The base runtime + inlined fonts are ~750 KB before the model, and base64 adds ~33%. If you are deploying to an HTTP server and want the HTML under ~1 MB for link crawlers or fast initial loads, pass `--external` (which copies the `.glb` next to the HTML and loads it via relative `fetch` — requires serving `dist/` over HTTP, e.g. `npx serve teardown-out/dist`).

### Custom Mode 2 simulator (procedural mechanism or enriched GLB)

Split each machine into clean files inside its own folder:

| File | Responsibility |
|---|---|
| `kin.js` | Pure math in real physical units (mm, teeth, link lengths, gear ratios). Zero Three.js. Every readout and pose reads from here. |
| `model.js` | Builds Three.js geometry (or loads a `.glb` via `teardown-lib/glb.js`) and exports `explodeSpecs` + `update(input)`. |
| `timeline.json` | Duration, FPS, and named beat timestamps (`{"duration": 18, "fps": 60, "beats": [{"t": 0, "name": "..."}]}`). Drives both the auto-tour and capture review sheets. |
| `main.js` | Wires `createStudio`, `createExploder`, `createChrome`, camera views, orbit/zoom, keyboard shortcuts, and `window.SIM`. |
| `build.json` | Optional `{title, swap, external, files}`. Note: `external` requires HTTP serving (not `file://`). |

Import toolkit modules via the `teardown-lib/` alias from any directory:

```js
import {createStudio, createExploder, createChrome, loadModel} from 'teardown-lib/index.js';
```

Build with:

```sh
node "<SKILL_DIR>/scripts/build.mjs" "./my-machine"
```

---

## Craft & engineering rules (both modes)

1. **Start from real references and real dimensions.** Use real tooth counts, bore/stroke, link lengths, or real CAD/GLB geometry. Check constraints by hand (e.g. planetary gear condition `Z_ring = Z_sun + 2 * Z_planet`).
2. **One source of truth.** Every telemetry metric, progress bar, callout, and 3D pose reads from the same kinematic/exploder state so numbers never disagree with motion.
3. **Outer-first explosion — fix collisions with numbers.** Shells, covers, and bolts must clear before internal parts move. If parts clip, adjust `dir`, `dist`, or `delay` — never hide collisions with camera angles.
4. **Light studio, one accent.** Pale studio backdrops read cleanly across desktop and feeds; use one accent color for the active/changing element.
5. **Respect integrated GPUs.** Use `createStudio`'s adaptive `tiers` and `studio.warm()` (`compileAsync`) so pages never freeze on first draw. Never rebuild SVG/HTML trees with `.innerHTML` every frame — update pooled DOM elements and SVG attributes (as `lib/chrome.js` does).

### Three.js WebGL traps to avoid

- **`smoothstep(a, b, x)` with `a > b` returns `0` on ANGLE/D3D (Windows).** Always write `1.0 - smoothstep(b, a, x)`.
- **Clamp every `pow()` base in GLSL** (`pow(max(0.0, base), exp)`): a single `NaN` pixel can corrupt bloom/post-processing across the whole frame.
- **Shadow catcher / ground decals under post-processing** need `polygonOffset: true` so they don't lose the depth test.
- **Avoid deprecated `THREE.PCFSoftShadowMap`** (use `THREE.PCFShadowMap` or `THREE.VSMShadowMap`).
- **Sync `gtao.normalMaterial.clippingPlanes`** whenever section clipping toggles — and **only** set `needsUpdate = true` when clipping state actually transitions (never every frame). `createStudio().setClippingPlane` + `createExploder({onClippingChange})` handles this automatically.

---

## Capture & visual review loop (Mode 2)

Any Mode 2 page exposing `window.SIM = { duration, fps, ready: true, render(t) }` (pure function of `t`) can be inspected frame-by-frame or recorded to 60 fps MP4 on macOS, Linux, and Windows:

```sh
# 1. Build
node "<SKILL_DIR>/scripts/build.mjs" "./my-machine"

# 2. Capture a tiled review sheet at every timeline.json beat (+0.3 s)
node "<SKILL_DIR>/scripts/capture.mjs" my-machine --stills beats --timeline "./my-machine/timeline.json" --cols 3

# 3. Inspect a single frame or transition
node "<SKILL_DIR>/scripts/capture.mjs" my-machine --still 4.5 --out teardown-out/check.png
node "<SKILL_DIR>/scripts/capture.mjs" my-machine --stills every:0.5 --from 2 --to 6

# 4. Record 60 fps MP4 (requires ffmpeg on PATH or FFMPEG env var)
node "<SKILL_DIR>/scripts/capture.mjs" my-machine --size 1600x900 --dpr 1.2 --out teardown-out/demo.mp4

# 5. Verify encoded video with a cross-platform contact sheet
node "<SKILL_DIR>/scripts/sheet.mjs" --video teardown-out/demo.mp4 --timeline "./my-machine/timeline.json"
```

Inspect the rendered contact sheet before calling a build done:
- **Mechanism:** Parts mesh/touch when assembled; nothing clips while exploding; readouts match pose.
- **Composition:** Machine fills ~60–70% of the viewport; callouts never cover the part they label or collide with side panels.
- **Lighting & cutaway:** No blown-out whites, no GTAO ghost half in section mode, clean shadow contact on the floor.
