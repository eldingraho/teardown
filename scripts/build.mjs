#!/usr/bin/env node
// Bundles a teardown project (any folder with main.js) into a single offline HTML file:
//   teardown-out/dist/<name>.html
//
// Usage:
//   node scripts/build.mjs                             build all examples in examples/
//   node scripts/build.mjs mode2-full-chrome           build one example by name
//   node scripts/build.mjs ./path/to/my-machine        build any folder with a main.js
//   node scripts/build.mjs --glb ./model.glb [--title "My Model"] [--mode radial|axial|planar]
//        [--theme light|warm|dark] [--external]
//                                                      build a standalone Mode 2 full-chrome HTML for any .glb/.gltf file
//                                                      (inlined by default so file:// works; pass --external for HTTP hosting)
//
// Optional build.json inside a project folder:
//   {
//     "title": "Custom Title",
//     "swap": { "heavy.glb": "light.glb" },
//     "external": { "large.glb": "large.glb" },
//     "files": ["three/examples/jsm/libs/draco/draco_decoder.wasm"]
//   }

import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {DEPS, DIST, LIB_DIR, ROOT, fromDeps} from './paths.mjs';

const esbuild = fromDeps('esbuild');
const EXAMPLES_DIR = path.join(ROOT, 'examples');

const escHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function inlineFonts() {
  const blocks = [];
  for (const w of [400, 600, 700]) {
    const f = path.join(DEPS, `@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`);
    if (fs.existsSync(f)) {
      const b64 = fs.readFileSync(f).toString('base64');
      blocks.push(
        `@font-face{font-family:'JetBrains Mono';font-weight:${w};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`,
      );
    }
  }
  const interFile = path.join(DEPS, '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
  if (fs.existsSync(interFile)) {
    const b64 = fs.readFileSync(interFile).toString('base64');
    blocks.push(
      `@font-face{font-family:'Inter';font-weight:100 900;font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`,
    );
  }
  return blocks.join('\n');
}

const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#eaebee}
#app{position:fixed;inset:0;width:100%;height:100%}
#gl{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
`;

// Resolve `teardown-lib/*` to this skill's `lib/` directory.
const libPlugin = {
  name: 'teardown-lib',
  setup(b) {
    b.onResolve({filter: /^teardown-lib\//}, (args) => ({
      path: path.join(LIB_DIR, args.path.slice('teardown-lib/'.length)),
    }));
  },
};

// Deduplicate `three` and `three/*` to one single copy (prevents duplicate Three.js instances
// when bundling external projects that also have their own `node_modules/three`).
function makeSingleThreePlugin(searchRoot) {
  const reqFromTarget = createRequire(path.join(searchRoot, '_resolve.js'));
  const reqFromDeps = createRequire(path.join(DEPS, '_resolve.js'));
  let threePkgDir = null;
  for (const req of [reqFromTarget, reqFromDeps]) {
    try {
      threePkgDir = path.dirname(req.resolve('three/package.json'));
      break;
    } catch {
      // try next
    }
  }
  if (!threePkgDir) return {name: 'teardown-single-three', setup() {}};
  const threePkg = JSON.parse(fs.readFileSync(path.join(threePkgDir, 'package.json'), 'utf8'));
  const mainEntry = path.resolve(threePkgDir, threePkg.module || threePkg.main || 'build/three.module.js');

  return {
    name: 'teardown-single-three',
    setup(b) {
      b.onResolve({filter: /^three$/}, () => ({path: mainEntry}));
      b.onResolve({filter: /^three\/addons\//}, (args) => ({
        path: path.join(threePkgDir, 'examples/jsm', args.path.slice('three/addons/'.length)),
      }));
      b.onResolve({filter: /^three\/examples\/jsm\//}, (args) => ({
        path: path.join(threePkgDir, args.path.slice('three/'.length)),
      }));
    },
  };
}

function makeAssetPlugins(bcfg, assets) {
  const plugins = [];
  const swap = bcfg.swap || {};
  const external = bcfg.external || {};

  if (Object.keys(external).length) {
    plugins.push({
      name: 'teardown-external',
      setup(b) {
        b.onResolve({filter: /\.(glb|gltf)$/i}, (args) => {
          const base = path.basename(args.path);
          if (!external[base]) return undefined;
          const src = path.resolve(args.resolveDir, path.dirname(args.path), external[base]);
          const outName = path.basename(src);
          if (!assets.some((a) => a.src === src)) assets.push({src, outName});
          return {path: outName, namespace: 'td-ext'};
        });
        b.onLoad({filter: /.*/, namespace: 'td-ext'}, (args) => ({
          contents: `export default ${JSON.stringify('url:./' + args.path)};`,
          loader: 'js',
        }));
      },
    });
  }

  if (Object.keys(swap).length) {
    plugins.push({
      name: 'teardown-swap',
      setup(b) {
        b.onResolve({filter: /\.(glb|gltf)$/i}, (args) => {
          const base = path.basename(args.path);
          if (!swap[base] || external[base]) return undefined;
          return {path: path.resolve(args.resolveDir, path.dirname(args.path), swap[base])};
        });
      },
    });
  }

  return plugins;
}

const ASSET_LOADERS = {
  '.glb': 'base64',
  '.GLB': 'base64',
  '.gltf': 'base64',
  '.GLTF': 'base64',
  '.woff2': 'base64',
};

const argv = process.argv.slice(2);
const readFlag = (flag, fallback = null) => {
  const i = argv.indexOf(`--${flag}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const readBoolFlag = (flag) => {
  const i = argv.indexOf(`--${flag}`);
  if (i === -1) return false;
  argv.splice(i, 1);
  return true;
};

fs.mkdirSync(DIST, {recursive: true});
const FONTS = inlineFonts();

// Quick Mode 2 generator for any raw .glb/.gltf file:
//   node scripts/build.mjs --glb ./part.glb --title "Pump Housing" --mode radial --theme light [--external]
const glbArg = readFlag('glb');
if (glbArg) {
  const glbPath = path.resolve(glbArg);
  if (!fs.existsSync(glbPath)) {
    console.error(`Model file not found: ${glbPath}`);
    process.exit(1);
  }
  const stem = path.basename(glbPath, path.extname(glbPath));
  const title = readFlag('title', stem.replace(/[_-]+/g, ' '));
  const mode = readFlag('mode', 'radial');
  const theme = readFlag('theme', 'light');
  const outName = readFlag('name', `${stem}-teardown`);
  const useExternal = readBoolFlag('external');

  const assets = [];
  let modelImportLine;
  if (useExternal) {
    const assetName = path.basename(glbPath);
    assets.push({src: glbPath, outName: assetName});
    modelImportLine = `const MODEL_SOURCE = ${JSON.stringify('url:./' + assetName)};`;
  } else {
    modelImportLine = `import MODEL_SOURCE from ${JSON.stringify(glbPath)};`;
  }

  const entrySource = `
import {
  createStudio,
  computeFramingForBox,
  createExploder,
  createChrome,
  loadModel,
  disposeModel,
  smootherstep,
} from 'teardown-lib/index.js';
${modelImportLine}

function makeViews(exploder, fov, aspect) {
  const assembled = computeFramingForBox(exploder.assemblyBox, fov, aspect, 0.62);
  const exploded = computeFramingForBox(exploder.getExplodedBox(1), fov, aspect, 0.72);
  const baseD = Math.max(assembled.d, exploded.d * 0.85);
  const expExtra = Math.max(0, exploded.d - baseD);
  const ty = assembled.ty;
  return {
    expExtra,
    list: [
      {id: 'hero', label: 'Hero', cam: {tx: assembled.tx, ty, tz: assembled.tz, az: 38, el: 20, d: baseD}},
      {id: 'front', label: 'Front', cam: {tx: assembled.tx, ty, tz: assembled.tz, az: 0, el: 6, d: baseD * 0.95}},
      {id: 'side', label: 'Side', cam: {tx: assembled.tx, ty, tz: assembled.tz, az: 90, el: 8, d: baseD * 0.95}},
      {id: 'top', label: 'Top', cam: {tx: assembled.tx, ty, tz: assembled.tz, az: 24, el: 66, d: baseD * 1.08}},
    ],
  };
}

async function boot() {
  const app = document.getElementById('app');
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  app.appendChild(canvas);

  const capture = !!window.__CAPTURE || new URLSearchParams(location.search).has('capture');
  const studio = createStudio({canvas, theme: ${JSON.stringify(theme)}, capture});
  const resize = () =>
    studio.resize(window.innerWidth, window.innerHeight, capture ? window.devicePixelRatio || 1 : null);
  window.addEventListener('resize', resize);
  resize();

  let modelRoot = null;
  let exploder = null;
  let viewsCfg = null;
  let viewMap = {};
  let activeView = 'hero';
  let tourOn = true;
  let lastInput = 0;
  let T = 0;
  const off = {az: 0, el: 0, k: 1};
  const cam = {tx: 0, ty: 1, tz: 0, az: 38, el: 20, d: 4.5};

  const takeOver = () => {
    lastInput = T;
    tourOn = false;
  };

  function bindModel(loaded) {
    modelRoot = loaded.root;
    studio.scene.add(modelRoot);
    exploder = createExploder(modelRoot, {
      mode: ${JSON.stringify(mode)},
      floorY: 0,
      onClippingChange: (plane) => studio.setClippingPlane(plane),
    });
    viewsCfg = makeViews(exploder, studio.camera.fov, studio.camera.aspect);
    viewMap = Object.fromEntries(viewsCfg.list.map((v) => [v.id, v.cam]));
    Object.assign(cam, viewMap.hero);
  }

  let chrome = null;
  try {
    const loaded = await loadModel(MODEL_SOURCE, {normalize: true, targetSize: 2.0, renderer: studio.renderer});
    bindModel(loaded);
  } catch (err) {
    chrome = createChrome(app, {
      title: ${JSON.stringify(title)},
      subtitle: 'MODEL LOAD FAILED',
      theme: ${JSON.stringify(theme)},
      capture,
      showTransport: false,
      showTour: false,
    });
    chrome.showError('Failed to load model: ' + (err?.message || err), 0);
    console.error(err);
    return;
  }

  chrome = createChrome(app, {
    title: ${JSON.stringify(title)},
    subtitle: 'GLB TEARDOWN · ' + exploder.parts.length + ' PARTS',
    heroUnit: 'EXPLODE',
    theme: ${JSON.stringify(theme)},
    capture,
    exploder,
    views: viewsCfg.list,
    pauseLabel: 'Explode',
    playLabel: 'Assemble',
    allowDropGlb: true,
    metrics: [
      {id: 'parts', label: 'Parts'},
      {id: 'cutaway', label: 'Cutaway'},
      {id: 'isolated', label: 'Focus'},
    ],
    callbacks: {
      onView(id) {
        takeOver();
        activeView = id;
        Object.assign(off, {az: 0, el: 0, k: 1});
      },
      onExplode() { takeOver(); },
      onCutaway() { takeOver(); },
      onSectionOffset() { takeOver(); },
      onIsolate() { takeOver(); },
      onPauseToggle() {
        takeOver();
        const cur = exploder.getState();
        exploder.setExplodeTarget(cur.explodeTarget > 0.5 ? 0 : 1);
      },
      onReset() {
        takeOver();
        activeView = 'hero';
        Object.assign(off, {az: 0, el: 0, k: 1});
        exploder.reset();
      },
      onTourToggle() {
        tourOn = !tourOn;
        if (tourOn) Object.assign(off, {az: 0, el: 0, k: 1});
        else lastInput = T;
      },
      async onDropFile(file) {
        takeOver();
        try {
          const next = await loadModel(file, {normalize: true, targetSize: 2.0, renderer: studio.renderer});
          const oldRoot = modelRoot;
          const oldExploder = exploder;
          studio.setClippingPlane(null);
          oldExploder.dispose();
          studio.scene.remove(oldRoot);
          disposeModel(oldRoot);
          bindModel(next);
          activeView = 'hero';
          Object.assign(off, {az: 0, el: 0, k: 1});
          chrome.setExploder(exploder, 'GLB TEARDOWN · ' + exploder.parts.length + ' PARTS');
        } catch (err) {
          chrome.showError('Could not load ' + file.name + ': ' + (err?.message || err));
          console.error(err);
        }
      },
    },
  });

  // Orbit & zoom
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    takeOver();
    drag = {x: e.clientX, y: e.clientY};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    off.az -= (e.clientX - drag.x) * 0.32;
    off.el = Math.max(-25, Math.min(72, off.el + (e.clientY - drag.y) * 0.22));
    drag = {x: e.clientX, y: e.clientY};
    lastInput = T;
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    takeOver();
    off.k = Math.max(0.45, Math.min(2.4, off.k * Math.exp(e.deltaY * 0.0012)));
  }, {passive: false});

  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    const idx = Number(k) - 1;
    if (idx >= 0 && idx < viewsCfg.list.length) {
      takeOver();
      activeView = viewsCfg.list[idx].id;
      Object.assign(off, {az: 0, el: 0, k: 1});
    } else if (k === 'h') {
      chrome.setHidden(!chrome.isHidden());
    } else if (k === 'r') {
      takeOver();
      activeView = 'hero';
      Object.assign(off, {az: 0, el: 0, k: 1});
      exploder.reset();
    } else {
      return;
    }
    e.preventDefault();
  });

  const renderFrame = (t, dt = 0) => {
    if (tourOn) {
      const cyc = t % 12;
      const exp = cyc < 5 ? smootherstep((cyc - 1) / 3.5) : cyc < 7 ? 1 : 1 - smootherstep((cyc - 7) / 3.5);
      exploder.apply({explode: exp, cutaway: 'none', isolatedId: null});
      const base = viewMap.hero;
      cam.tx = base.tx;
      cam.ty = base.ty;
      cam.tz = base.tz;
      cam.az = base.az + t * 14;
      cam.el = base.el;
      cam.d = base.d + viewsCfg.expExtra * exp;
    } else {
      exploder.tick(dt);
      const stNow = exploder.getState();
      const tgt = viewMap[activeView] || viewMap.hero;
      const k = 1 - Math.exp(-dt / 0.18);
      const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
      cam.tx += (tgt.tx - cam.tx) * k;
      cam.ty += (tgt.ty - cam.ty) * k;
      cam.tz += (tgt.tz - cam.tz) * k;
      cam.az += wrap(tgt.az + off.az - cam.az) * k;
      cam.el += (Math.max(-15, Math.min(82, tgt.el + off.el)) - cam.el) * k;
      cam.d += ((tgt.d + viewsCfg.expExtra * stNow.explode) * off.k - cam.d) * k;
      if (T - lastInput > 25) {
        tourOn = true;
        Object.assign(off, {az: 0, el: 0, k: 1});
      }
    }
    studio.setCamera(cam);
    studio.render();
    const st = exploder.getState();
    const focused = exploder.parts.find((p) => p.id === st.isolatedId);
    chrome.update({
      hero: Math.round(st.explode * 100) + '%',
      explode: st.explode,
      explodeTarget: st.explodeTarget,
      cutaway: st.cutaway,
      sectionOffset: st.sectionOffset,
      isolatedId: st.isolatedId,
      view: activeView,
      paused: st.explodeTarget > 0.5,
      tourOn,
      metrics: {
        parts: String(exploder.parts.length),
        cutaway: st.cutaway.toUpperCase(),
        isolated: focused ? focused.label : 'ALL',
      },
    });
  };

  window.SIM = {
    duration: 12,
    fps: 60,
    ready: true,
    render: (t) => renderFrame(t, 0),
  };

  if (capture) {
    renderFrame(0, 0);
    return;
  }

  await studio.warm();
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    T += dt;
    studio.observeFrame(dt);
    renderFrame(T, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

boot();
`;

  const t0 = Date.now();
  const res = await esbuild.build({
    stdin: {
      contents: entrySource,
      resolveDir: ROOT,
      loader: 'js',
    },
    plugins: [libPlugin, makeSingleThreePlugin(ROOT)],
    bundle: true,
    nodePaths: [DEPS],
    format: 'esm',
    minify: !process.env.TEARDOWN_DEBUG,
    write: false,
    target: 'es2022',
    legalComments: 'none',
    loader: ASSET_LOADERS,
    logLevel: 'warning',
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escHtml(title)}</title>
<style>
${FONTS}
${BASE_CSS}
</style>
</head>
<body>
<div id="app"></div>
<script type="module">
${js}
</script>
</body>
</html>
`;
  const out = path.join(DIST, `${outName}.html`);
  fs.writeFileSync(out, html);
  for (const a of assets) fs.copyFileSync(a.src, path.join(DIST, a.outName));
  const extraNote = useExternal
    ? ` (+ external ${assets[0].outName}; serve dist/ over HTTP, e.g. npx serve)`
    : '';
  console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms${extraNote}`);
  process.exit(0);
}

// Project folder builds
const targets = argv.length
  ? argv
  : fs.existsSync(EXAMPLES_DIR)
    ? fs
        .readdirSync(EXAMPLES_DIR)
        .filter((d) => fs.existsSync(path.join(EXAMPLES_DIR, d, 'main.js')))
    : [];

if (!targets.length) {
  console.error('No targets found. Pass a project directory (with main.js) or --glb <file.glb>.');
  process.exit(1);
}

for (const arg of targets) {
  const inExamples = path.join(EXAMPLES_DIR, arg);
  const dir = fs.existsSync(path.join(inExamples, 'main.js')) ? inExamples : path.resolve(arg);
  if (!fs.existsSync(path.join(dir, 'main.js'))) {
    console.error(`No main.js found in ${dir}`);
    process.exit(1);
  }
  const name = path.basename(dir);
  const t0 = Date.now();
  const cfgPath = path.join(dir, 'build.json');
  const bcfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
  const assets = [];
  const plugins = [libPlugin, makeSingleThreePlugin(dir), ...makeAssetPlugins(bcfg, assets)];

  const res = await esbuild.build({
    plugins,
    entryPoints: [path.join(dir, 'main.js')],
    bundle: true,
    nodePaths: [DEPS],
    format: 'esm',
    minify: !process.env.TEARDOWN_DEBUG,
    write: false,
    target: 'es2022',
    legalComments: 'none',
    loader: ASSET_LOADERS,
    logLevel: 'warning',
  });

  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const customCss = fs.existsSync(path.join(dir, 'style.css'))
    ? fs.readFileSync(path.join(dir, 'style.css'), 'utf8')
    : '';
  const customBody = fs.existsSync(path.join(dir, 'body.html'))
    ? fs.readFileSync(path.join(dir, 'body.html'), 'utf8')
    : '<div id="app"></div>';
  const useBaseCss = !fs.existsSync(path.join(dir, 'body.html'));

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escHtml(bcfg.title || name)}</title>
<style>
${FONTS}
${useBaseCss ? BASE_CSS : ''}
${customCss}
</style>
</head>
<body>
${customBody}
<script type="module">
${js}
</script>
</body>
</html>
`;

  const out = path.join(DIST, `${name}.html`);
  fs.writeFileSync(out, html);

  for (const rel of bcfg.files || []) {
    const src = path.resolve(DEPS, rel);
    assets.push({src, outName: path.basename(src)});
  }

  const listFile = path.join(DIST, `${name}.assets.json`);
  if (assets.length) {
    for (const a of assets) fs.copyFileSync(a.src, path.join(DIST, a.outName));
    fs.writeFileSync(listFile, JSON.stringify(assets.map((a) => a.outName), null, 2));
  } else if (fs.existsSync(listFile)) {
    fs.rmSync(listFile);
  }

  console.log(`${out}  ${(html.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
}
