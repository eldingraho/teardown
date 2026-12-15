// Mode 2 example: full engineering chrome + studio + staged axial explosion + auto tour + capture contract.

import {createChrome, createExploder, createStudio, smootherstep} from 'teardown-lib/index.js';
import {buildPlanetaryGearbox} from './gearbox.js';
import {GEAR_RATIO, R_CARRIER, R_RING, R_SUN, SPEC} from './kin.js';
import TIMELINE from './timeline.json';

const VIEWS = [
  {id: 'hero', label: 'Hero', cam: {tx: 0, ty: 0.13, tz: 0, az: 36, el: 20, d: 0.78}},
  {id: 'front', label: 'Front', cam: {tx: 0, ty: 0.13, tz: 0, az: 0, el: 4, d: 0.74}},
  {id: 'side', label: 'Axial Side', cam: {tx: 0, ty: 0.13, tz: 0.02, az: 76, el: 12, d: 0.96}},
  {id: 'top', label: 'Top ¾', cam: {tx: 0, ty: 0.13, tz: 0, az: 28, el: 58, d: 0.88}},
];
const VIEW_MAP = Object.fromEntries(VIEWS.map((v) => [v.id, v.cam]));

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (a, b, t) => smootherstep((t - a) / (b - a));
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// Pure auto-tour choreographer synced directly to timeline.json beats.
const DURATION = TIMELINE.duration;
const BEATS = Object.fromEntries(TIMELINE.beats.map((b) => [b.name, b.t]));

function tourStateAt(t) {
  const cyc = ((t % DURATION) + DURATION) % DURATION;
  const explode =
    ss(BEATS['explode-open'], BEATS['explode-open'] + 2.2, cyc) *
    (1 - ss(BEATS['section-cut'], BEATS['section-cut'] + 1.2, cyc));

  let view = 'hero';
  let cam;
  if (cyc < BEATS['side-axial']) {
    view = 'hero';
    cam = {...VIEW_MAP.hero, az: 30 + cyc * 6, d: 0.78 + explode * 0.16};
  } else if (cyc < BEATS['isolate-planets']) {
    view = 'side';
    const k = ss(BEATS['side-axial'], BEATS['side-axial'] + 1.4, cyc);
    cam = blendCam({...VIEW_MAP.hero, az: 30 + BEATS['side-axial'] * 6, d: 0.94}, VIEW_MAP.side, k);
  } else if (cyc < BEATS['section-cut']) {
    view = 'hero';
    const k = ss(BEATS['isolate-planets'], BEATS['isolate-planets'] + 1.2, cyc);
    cam = blendCam(VIEW_MAP.side, {...VIEW_MAP.hero, az: 46, el: 18, d: 0.9}, k);
  } else {
    view = 'hero';
    const k = ss(BEATS['section-cut'], BEATS['section-cut'] + 1.2, cyc);
    cam = blendCam({...VIEW_MAP.hero, az: 46, el: 18, d: 0.9}, {...VIEW_MAP.hero, az: 26 + (cyc - BEATS['section-cut']) * 8, d: 0.78}, k);
  }

  const isolatedId =
    cyc >= BEATS['isolate-planets'] + 0.3 && cyc < BEATS['section-cut'] ? 'PlanetGears12T' : null;
  const cutaway =
    cyc >= BEATS['section-cut'] + 0.2 && cyc < BEATS['reassemble'] ? 'section' : 'none';

  return {explode, view, cam, isolatedId, cutaway};
}

function blendCam(a, b, k) {
  return {
    tx: a.tx + (b.tx - a.tx) * k,
    ty: a.ty + (b.ty - a.ty) * k,
    tz: a.tz + (b.tz - a.tz) * k,
    az: a.az + wrapDeg(b.az - a.az) * k,
    el: a.el + (b.el - a.el) * k,
    d: a.d + (b.d - a.d) * k,
  };
}

async function main() {
  const app = document.getElementById('app');
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  app.appendChild(canvas);

  const capture = !!window.__CAPTURE || new URLSearchParams(location.search).has('capture');
  const studio = createStudio({
    canvas,
    theme: 'light',
    fov: 28,
    floorY: 0,
    shadowExtent: 0.55,
    capture,
  });

  const gearbox = buildPlanetaryGearbox();
  studio.scene.add(gearbox.root);

  const exploder = createExploder(gearbox.root, {
    parts: gearbox.explodeSpecs,
    onClippingChange: (plane) => studio.setClippingPlane(plane),
  });

  let T = 0;
  let sunRad = 0;
  let speedScale = 1.0;
  let paused = false;
  let tourOn = true;
  let lastInput = 0;
  let activeView = 'hero';
  const off = {az: 0, el: 0, k: 1};
  const cam = {...VIEW_MAP.hero};

  const takeOver = () => {
    lastInput = T;
    tourOn = false;
  };

  const chrome = createChrome(app, {
    title: 'Epicyclic Gearbox',
    subtitle: `PLANETARY REDUCTION · ${SPEC.zSun}T SUN / ${SPEC.planets}×${SPEC.zPlanet}T PLANETS / ${SPEC.zRing}T RING`,
    heroUnit: 'INPUT RPM',
    theme: 'light',
    accent: '#d63626',
    capture,
    exploder,
    views: VIEWS,
    metrics: [
      {id: 'outRpm', label: 'Output Speed', unit: 'RPM', bar: true},
      {id: 'ratio', label: 'Gear Ratio'},
      {id: 'torque', label: 'Torque Mult'},
      {id: 'pitchV', label: 'Pitch Velocity', unit: 'm/s'},
      {id: 'geom', label: 'Pitch Radii'},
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
        paused = !paused;
      },
      onSpeed(v) {
        takeOver();
        speedScale = v;
      },
      onReset() {
        takeOver();
        activeView = 'hero';
        paused = false;
        speedScale = 1.0;
        Object.assign(off, {az: 0, el: 0, k: 1});
        exploder.reset();
      },
      onTourToggle() {
        tourOn = !tourOn;
        if (tourOn) {
          paused = false;
          speedScale = 1.0;
          Object.assign(off, {az: 0, el: 0, k: 1});
        } else {
          lastInput = T;
        }
      },
    },
  });

  // Pointer orbit & wheel zoom
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    takeOver();
    drag = {x: e.clientX, y: e.clientY};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    off.az -= (e.clientX - drag.x) * 0.32;
    off.el = clamp(off.el + (e.clientY - drag.y) * 0.22, -25, 72);
    drag = {x: e.clientX, y: e.clientY};
    lastInput = T;
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      takeOver();
      off.k = clamp(off.k * Math.exp(e.deltaY * 0.0012), 0.45, 2.2);
    },
    {passive: false},
  );

  // Keyboard shortcuts (only take over tour on bound keys)
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    const idx = Number(key) - 1;
    if (idx >= 0 && idx < VIEWS.length) {
      takeOver();
      activeView = VIEWS[idx].id;
      Object.assign(off, {az: 0, el: 0, k: 1});
    } else if (key === ' ') {
      takeOver();
      paused = !paused;
    } else if (key === 'h') {
      chrome.setHidden(!chrome.isHidden());
    } else if (key === 'r') {
      takeOver();
      activeView = 'hero';
      Object.assign(off, {az: 0, el: 0, k: 1});
      exploder.reset();
    } else {
      return;
    }
    e.preventDefault();
  });

  const resize = () => {
    studio.resize(window.innerWidth, window.innerHeight, capture ? window.devicePixelRatio || 1 : null);
  };
  window.addEventListener('resize', resize);
  resize();

  const BASE_RPM = 120;

  function renderAt(t, dt = 0, isCapture = false) {
    const inputRpm = paused && !isCapture ? 0 : BASE_RPM * speedScale;
    if (isCapture) {
      sunRad = (t * BASE_RPM * Math.PI * 2) / 60 / 4; // 1/4 visual playback speed
    } else if (!paused) {
      sunRad += ((inputRpm * Math.PI * 2) / 60 / 4) * dt;
    }

    const mech = gearbox.update(sunRad, inputRpm);

    if (tourOn || isCapture) {
      const ts = tourStateAt(t);
      activeView = ts.view;
      exploder.apply({explode: ts.explode, isolatedId: ts.isolatedId, cutaway: ts.cutaway});
      Object.assign(cam, ts.cam);
    } else {
      exploder.tick(dt);
      const tgt = VIEW_MAP[activeView] || VIEW_MAP.hero;
      const k = 1 - Math.exp(-dt / 0.18);
      cam.tx += (tgt.tx - cam.tx) * k;
      cam.ty += (tgt.ty - cam.ty) * k;
      cam.tz += (tgt.tz - cam.tz) * k;
      cam.az += wrapDeg(tgt.az + off.az - cam.az) * k;
      cam.el += (clamp(tgt.el + off.el, -18, 82) - cam.el) * k;
      cam.d += (tgt.d * off.k - cam.d) * k;
      if (T - lastInput > 25) {
        tourOn = true;
        paused = false;
        speedScale = 1.0;
        Object.assign(off, {az: 0, el: 0, k: 1});
      }
    }

    studio.setCamera(cam);
    studio.render();

    const st = exploder.getState();
    const callouts = [];
    if (st.explode > 0.35 && st.cutaway === 'none') {
      const anchors = [
        {id: 'SunGear18T', name: 'Sun Gear · 18T', sub: 'INPUT SHAFT', dx: -155, dy: -62},
        {id: 'PlanetGears12T', name: '3× Planet Gears · 12T', sub: 'ORBIT ON CARRIER', dx: 74, dy: -74},
        {id: 'PlanetCarrier', name: 'Planet Carrier', sub: `OUTPUT · ${GEAR_RATIO.toFixed(2)}:1`, dx: 82, dy: 42},
      ];
      const op = clamp((st.explode - 0.35) / 0.35, 0, 1);
      for (const a of anchors) {
        if (st.isolatedId && st.isolatedId !== a.id) continue;
        const wpos = exploder.getPartWorldCenter(a.id);
        if (!wpos) continue;
        const p = studio.project(wpos);
        callouts.push({
          name: a.name,
          sub: a.sub,
          at: p,
          labelX: p.x + a.dx,
          labelY: p.y + a.dy,
          opacity: op,
        });
      }
    }

    chrome.update({
      hero: Math.round(mech.inputRpm),
      explode: st.explode,
      explodeTarget: st.explodeTarget,
      cutaway: st.cutaway,
      sectionOffset: st.sectionOffset,
      isolatedId: st.isolatedId,
      view: activeView,
      paused,
      speed: speedScale,
      tourOn,
      callouts,
      metrics: {
        outRpm: {text: mech.outputRpm.toFixed(1), frac: mech.outputRpm / (BASE_RPM * 2 / GEAR_RATIO)},
        ratio: `${mech.ratio.toFixed(2)} : 1`,
        torque: `${mech.torqueMult.toFixed(2)}×`,
        pitchV: mech.pitchVelocityMs.toFixed(2),
        geom: `${R_SUN}/${R_CARRIER}/${R_RING} mm`,
      },
    });
  }

  window.SIM = {
    duration: DURATION,
    fps: TIMELINE.fps || 60,
    ready: true,
    render: (t) => renderAt(t, 0, true),
  };

  if (capture) {
    renderAt(0, 0, true);
    return;
  }

  await studio.warm();
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    T += dt;
    studio.observeFrame(dt);
    renderAt(T, dt, false);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

main();
