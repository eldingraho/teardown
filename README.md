# teardown

A platform-agnostic agent skill and Three.js toolkit for exploding GLB/Three.js models — either dropped into an existing 3D webpage or built as a standalone interactive teardown simulator.

Works across **any Agent Skills-compatible coding agent** (Claude Code, Codex, Antigravity, Cursor, Windsurf, OpenCode), **any OS** (macOS, Linux, Windows), and **any web framework** (vanilla Three.js, React Three Fiber, Vue/TresJS, Svelte/Threlte).

## Two Modes

### Mode 1 · Explode a GLB / Three.js model in an existing webpage
Copy or import `lib/exploder.js` and `lib/controls.js` directly into any existing Three.js page or app without rewriting its CSS, layout, renderer, or `OrbitControls`.

```js
import {createExploder} from './lib/exploder.js';
import {mountExplodeControls} from './lib/controls.js';

renderer.localClippingEnabled = true; // needed for Section cutaway

const exploder = createExploder(gltf.scene, {
  mode: 'radial', // 'radial' | 'axial' | 'planar'
  distance: 0.85,
  stagger: 0.35,  // outer housings/shells peel away before inner parts move
});

// Optional Shadow-DOM floating pill bar (blocks pointer/wheel bubbling to container-bound OrbitControls)
mountExplodeControls(viewportContainer, exploder, {theme: 'light', damped: true});

// In your existing render loop:
exploder.tick(dt);
```

- Auto-unwraps nested GLB wrapper hierarchies and converts displacements into each part's parent local space (handles rotated, scaled, and mirrored sub-assemblies).
- Strictly non-destructive materials: host original materials and clipping planes are never mutated (safe with shared materials, multi-material meshes, and glTF `MASK` transparency).
- Pure deterministic `apply()` for both live apps and frame-by-frame capture.

### Mode 2 · Create the full chrome and explode the model
Generate a complete standalone offline HTML teardown page with studio lighting, adaptive GPU quality tiers, parallel shader warm-up, engineering telemetry panels, cutaway/section controls, camera presets, subsystem isolation, 3D-anchored callout pins, auto-tour, and optional 60 fps MP4 capture.

Build a standalone offline full-chrome teardown directly from **any `.glb` or `.gltf` file** (inlined by default so it opens directly via `file://`; pass `--external` for HTTP-hosted sidecar loading):

```sh
node scripts/build.mjs --glb ./model.glb --title "Pump Assembly" --mode radial --theme light
```

Or build the bundled examples:

```sh
node scripts/build.mjs mode1-existing-page   # teardown-out/dist/mode1-existing-page.html
node scripts/build.mjs mode2-full-chrome     # teardown-out/dist/mode2-full-chrome.html
```

## Install as an Agent Skill

```sh
npx skills add eldingraho/teardown
```

Or clone directly into your agent's skills directory (`.agents/skills/teardown`, `.claude/skills/teardown`, `.cursor/skills/teardown`, etc.).

Then install dependencies once (Node.js ≥ 20):

```sh
npm install
# Optional, only needed for headless PNG/MP4 capture:
npx playwright install chromium
```

For video recording and contact sheets, `ffmpeg` / `ffprobe` should be on `PATH` (or set via `FFMPEG` / `FFPROBE`).

## Repository Layout

| Path | Description |
|---|---|
| `SKILL.md` | Platform-agnostic instructions and framework recipes for Mode 1 and Mode 2. |
| `lib/exploder.js` | Core Three.js/GLB part discovery, outer-first explosion math, non-destructive isolation & section cutaway, and raycast picking. |
| `lib/controls.js` | Mode 1 Shadow-DOM-isolated floating control bar for existing webpages. |
| `lib/glb.js` | GLB/GLTF loader (URL, Blob/File, ArrayBuffer, TypedArray views, base64, optional Draco/Meshopt/KTX2) with auto-normalization and disposal. |
| `lib/studio.js` | Mode 2 studio stage (light/warm/dark themes, PMREM softboxes, GTAO with safe clipping sync, framing helper, adaptive quality tiers). |
| `lib/chrome.js` | Mode 2 responsive teardown UI with pooled 3D callouts, `setExploder()` rebinding, and zero per-frame `innerHTML` churn. |
| `lib/warm.js` | Parallel `compileAsync` shader warm-up for scene and `EffectComposer` passes. |
| `scripts/build.mjs` | Offline single-file HTML bundler with single-Three.js deduplication (project folders and `--glb`). |
| `scripts/capture.mjs` | Cross-platform headless Chromium still, review contact sheet, and 60 fps MP4 capture. |
| `scripts/sheet.mjs` | Cross-platform contact sheets from rendered MP4 videos. |
| `examples/mode1-existing-page/` | Existing docs/product webpage with embedded Three.js canvas + Mode 1 exploder. |
| `examples/mode2-full-chrome/` | Standalone epicyclic planetary gearbox (`18T / 3×12T / 42T`) with full Mode 2 chrome and `timeline.json`. |
| `test/` | Automated unit, YAML frontmatter, and build tests (`npm test`). |

## Testing

```sh
npm test
```

## Credits

Inspired by [elvarofficial/teardown](https://github.com/elvarofficial/teardown) and [whaleyxbt/claude-motion](https://github.com/whaleyxbt/claude-motion) (MIT). Rebuilt for cross-platform, agent-agnostic, and existing-webpage use.

MIT License.
