// Parallel shader warm-up before a live page's first frame (KHR_parallel_shader_compile via compileAsync).
// Compiles scene materials AND post-processing pass materials (GTAO, bloom, output) against their real
// render targets so the page never stalls on first draw.

import * as THREE from 'three';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const MESH = new THREE.PlaneGeometry(1, 1);

const materialsOf = (pass) =>
  Object.values(pass).flatMap((v) =>
    v?.isMaterial ? [v] : Array.isArray(v) ? v.filter((m) => m?.isMaterial) : [],
  );

const isOverride = (m) =>
  m.isMeshNormalMaterial || m.isMeshDepthMaterial || m.isMeshDistanceMaterial;

/**
 * Compile shader programs in parallel before the first rendered frame.
 * jobs: [{scene, target}] or [{materials, target, lights, override}]
 */
export function warmUp(renderer, camera, jobs) {
  if (renderer.shadowMap.type === THREE.PCFSoftShadowMap) {
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const prev = renderer.getRenderTarget();
  const waits = jobs.map(({scene, materials = [], target = null, lights = null, override = false}) => {
    let root = scene;
    if (!root) {
      if (!materials.length) return Promise.resolve();
      root = new THREE.Scene();
      for (const m of materials) root.add(new THREE.Mesh(override || isOverride(m) ? MESH : TRI, m));
    }
    renderer.setRenderTarget(target);
    return renderer.compileAsync(root, camera, lights);
  });
  renderer.setRenderTarget(prev);
  return Promise.all(waits);
}

/** Warm a scene and every enabled pass of an EffectComposer. */
export function warmComposer(renderer, composer, scene, camera, jobs = []) {
  const target = composer.renderTarget1;
  const passes = composer.passes.filter((p) => p.enabled);
  const last = composer.renderToScreen ? passes[passes.length - 1] : null;

  for (const p of passes.filter((x) => x.isOutputPass)) {
    const quad = p._fsQuad;
    p._fsQuad = {render() {}};
    p.render(renderer, composer.renderTarget2, composer.renderTarget1);
    p._fsQuad = quad;
  }

  const mats = passes.filter((p) => p !== last).flatMap(materialsOf);
  return warmUp(renderer, camera, [
    {scene, target},
    {materials: mats.filter((m) => !isOverride(m)), target},
    {materials: mats.filter(isOverride), target, lights: scene},
    {materials: last ? materialsOf(last) : [], target: null},
    ...jobs,
  ]);
}
