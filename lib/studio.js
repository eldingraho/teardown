// Mode 2 reusable 3D studio: pale/warm/dark backdrop, procedural PMREM softboxes, soft shadows,
// optional GTAO with safe clipping-plane sync, adaptive GPU quality tiers, and smooth camera rig.

import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {Pass} from 'three/addons/postprocessing/Pass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {warmComposer} from './warm.js';

const V3 = THREE.Vector3;

export const STUDIO_THEMES = {
  light: {
    top: '#f4f4f6',
    mid: '#eaebee',
    low: '#e2e4e8',
    envBg: '#dcdde0',
    envGround: '#c9cacd',
    hemiSky: '#ffffff',
    hemiGround: '#cfd2d8',
    sun: '#ffffff',
    shadow: '#565c66',
    shadowOpacity: 0.28,
  },
  warm: {
    top: '#f6efe4',
    mid: '#efe4d2',
    low: '#e5d4b9',
    envBg: '#eadec9',
    envGround: '#d4c2a3',
    hemiSky: '#fffaf2',
    hemiGround: '#d8c5a4',
    sun: '#fff6ea',
    shadow: '#6d5133',
    shadowOpacity: 0.3,
  },
  dark: {
    top: '#181c23',
    mid: '#12151b',
    low: '#0c0e13',
    envBg: '#232833',
    envGround: '#151820',
    hemiSky: '#c9d6ea',
    hemiGround: '#1a1d24',
    sun: '#fff9f0',
    shadow: '#000000',
    shadowOpacity: 0.48,
  },
};

class TogglePass extends Pass {
  constructor(fn) {
    super();
    this.needsSwap = false;
    this.fn = fn;
  }
  render() {
    this.fn();
  }
}

function makeBackdropTexture(top, mid, low) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, top);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, low);
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStudioEnvironment(renderer, theme) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(theme.envBg);
  const tempGeos = [];
  const tempMats = [];
  const addSoftbox = (w, h, pos, intensity) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 0.99, 0.97).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    tempGeos.push(geo);
    tempMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  addSoftbox(12, 12, new V3(0, 14, 2), 2.5);
  addSoftbox(3, 14, new V3(-12, 4, 6), 3.1);
  addSoftbox(3, 14, new V3(12, 4, -4), 2.1);
  addSoftbox(18, 2, new V3(0, 2, 14), 1.5);

  const gGeo = new THREE.CircleGeometry(40, 32);
  const gMat = new THREE.MeshBasicMaterial({color: theme.envGround, side: THREE.DoubleSide});
  tempGeos.push(gGeo);
  tempMats.push(gMat);
  const ground = new THREE.Mesh(gGeo, gMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  env.add(ground);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.025);
  pmrem.dispose();
  for (const g of tempGeos) g.dispose();
  for (const m of tempMats) m.dispose();
  return rt;
}

export const DEFAULT_TIERS = [
  {samples: 8, ao: true, shadow: 2048, pr: 2},
  {samples: 4, ao: false, shadow: 2048, pr: 1.5},
  {samples: 0, ao: false, shadow: 1024, pr: 1.1},
];

/**
 * Compute spherical framing parameters {tx, ty, tz, d} that fit `box` cleanly inside `camera`
 * with `fill` fraction (default 0.65) of the viewport.
 */
export function computeFramingForBox(box, fovDeg = 28, aspect = 16 / 9, fill = 0.65) {
  const center = box.getCenter(new V3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(1e-3, sphere.radius);
  const vFov = (fovDeg * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.5, aspect));
  const limitingFov = Math.min(vFov, hFov);
  const d = radius / Math.sin(limitingFov / 2) / fill;
  return {tx: center.x, ty: center.y, tz: center.z, d};
}

/**
 * Create a self-contained Three.js studio stage.
 */
export function createStudio({
  canvas,
  theme = 'light',
  fov = 28,
  floorY = 0,
  shadowExtent = 2.4,
  ao = true,
  capture = false,
  tiers = DEFAULT_TIERS,
}) {
  const T =
    typeof theme === 'string'
      ? STUDIO_THEMES[theme] || STUDIO_THEMES.light
      : {...STUDIO_THEMES.light, ...theme};

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const bgTex = makeBackdropTexture(T.top, T.mid, T.low);
  scene.background = bgTex;

  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.02, 120);

  const envRT = buildStudioEnvironment(renderer, T);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.95;

  const sun = new THREE.DirectionalLight(T.sun, 2.2);
  sun.position.set(-2.2, 4.6, 2.8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -shadowExtent,
    right: shadowExtent,
    top: shadowExtent,
    bottom: -shadowExtent,
    near: 0.2,
    far: 20,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.004;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(T.hemiSky, T.hemiGround, 0.72);
  scene.add(hemi);

  // Invisible shadow catcher floor with polygonOffset so it never fights depth in post-processing.
  const floorGeo = new THREE.PlaneGeometry(40, 40);
  const floorMat = new THREE.ShadowMaterial({
    color: T.shadow,
    opacity: T.shadowOpacity,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  scene.add(floor);

  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: 8}),
  );
  composer.addPass(new RenderPass(scene, camera));

  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.72;
  gtao.updateGtaoMaterial({
    radius: 0.08,
    distanceExponent: 1.4,
    thickness: 0.6,
    scale: 1.0,
    samples: 12,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  gtao.updatePdMaterial({lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12});
  gtao.enabled = ao;

  const aoExcluded = new Set([floor]);
  const setAoExcludedVisible = (visible) => {
    for (const o of aoExcluded) o.visible = visible;
  };
  composer.addPass(new TogglePass(() => setAoExcludedVisible(false)));
  composer.addPass(gtao);
  composer.addPass(new TogglePass(() => setAoExcludedVisible(true)));
  composer.addPass(new OutputPass());

  // Safe clipping-plane sync for GTAO (only updates material when clipping state actually changes).
  let activeClipPlane = null;
  const setClippingPlane = (planeOrNull) => {
    const next = planeOrNull || null;
    if (next === activeClipPlane) return;
    activeClipPlane = next;
    gtao.normalMaterial.clippingPlanes = next ? [next] : null;
    gtao.normalMaterial.needsUpdate = true;
  };

  // Start on lowest tier only on coarse touch/mobile devices (not small desktop windows).
  const isTouchMobile =
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches &&
    Math.min(innerWidth, innerHeight) < 900;
  let tier = capture ? 0 : isTouchMobile ? tiers.length - 1 : 0;
  const size = {w: 1600, h: 900, pr: 1};

  const applyQuality = ({samples, ao: aoWant, shadow}) => {
    if (samples !== undefined) {
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
        rt.samples = samples;
        rt.dispose();
      }
    }
    if (aoWant !== undefined) gtao.enabled = ao && aoWant;
    if (shadow !== undefined) {
      sun.shadow.mapSize.set(shadow, shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  };

  const resize = (w, h, prOverride = null) => {
    const W = Math.max(1, Math.round(w));
    const H = Math.max(1, Math.round(h));
    const maxPr = tiers[tier]?.pr ?? 2;
    const pr = prOverride ?? Math.min(window.devicePixelRatio || 1, maxPr);
    size.w = W;
    size.h = H;
    size.pr = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(pr);
    composer.setSize(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  };

  applyQuality(tiers[tier]);

  const perf = {age: 0, sum: 0, n: 0, slow: 0};
  const observeFrame = (dt) => {
    if (capture || tier >= tiers.length - 1) return;
    perf.age += dt;
    if (perf.age <= 0.6) return;
    perf.sum += dt;
    perf.n++;
    if (perf.sum >= 0.5 && perf.n >= 6) {
      perf.slow = perf.sum / perf.n > 0.025 ? perf.slow + 1 : 0;
      perf.sum = 0;
      perf.n = 0;
      if (perf.slow >= (perf.age < 6 ? 1 : 2)) {
        tier++;
        applyQuality(tiers[tier]);
        resize(size.w, size.h);
        Object.assign(perf, {age: 0, slow: 0});
      }
    }
  };

  // Position camera from spherical coordinates around (tx, ty, tz). az & el are in degrees.
  const setCamera = ({tx = 0, ty = 0.6, tz = 0, az = 35, el = 20, d = 4.2, sx = 0, sy = 0}) => {
    const azR = (az * Math.PI) / 180;
    const elR = (el * Math.PI) / 180;
    camera.position.set(
      tx + d * Math.cos(elR) * Math.sin(azR),
      ty + d * Math.sin(elR),
      tz + d * Math.cos(elR) * Math.cos(azR),
    );
    camera.lookAt(tx, ty, tz);
    if (sx || sy) {
      camera.setViewOffset(size.w, size.h, -sx, -sy, size.w, size.h);
    } else {
      camera.clearViewOffset();
    }
    camera.updateMatrixWorld();
  };

  const pv = new V3();
  const project = (worldPos) => {
    pv.copy(worldPos).project(camera);
    const visible = pv.z >= -1 && pv.z <= 1;
    return {
      x: (pv.x * 0.5 + 0.5) * size.w,
      y: (-pv.y * 0.5 + 0.5) * size.h,
      visible,
    };
  };

  const render = () => composer.render();
  const warm = () => warmComposer(renderer, composer, scene, camera);

  const dispose = () => {
    bgTex.dispose();
    envRT.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    sun.shadow.map?.dispose();
    gtao.dispose?.();
    composer.dispose();
    renderer.dispose();
  };

  return {
    renderer,
    scene,
    camera,
    composer,
    gtao,
    sun,
    floor,
    size,
    aoExcluded,
    get tier() {
      return tier;
    },
    setClippingPlane,
    applyQuality,
    observeFrame,
    resize,
    setCamera,
    project,
    render,
    warm,
    dispose,
  };
}
