// Mode 1 example: attaching createExploder + mountExplodeControls to an existing webpage's
// Three.js scene and OrbitControls without rewriting the host UI.

import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createExploder} from 'teardown-lib/exploder.js';
import {mountExplodeControls} from 'teardown-lib/controls.js';
import {disposeModel, loadModel} from 'teardown-lib/glb.js';

// Build a clean multi-part procedural assembly standing in for a loaded GLB model.
function buildSampleValve() {
  const root = new THREE.Group();
  root.name = 'ValveAssembly';

  const steel = new THREE.MeshStandardMaterial({color: '#c9ced6', roughness: 0.28, metalness: 0.85});
  const bodyMat = new THREE.MeshStandardMaterial({color: '#2e3440', roughness: 0.48, metalness: 0.25});
  const brass = new THREE.MeshStandardMaterial({color: '#c89b44', roughness: 0.3, metalness: 0.85});
  const accent = new THREE.MeshStandardMaterial({color: '#d94e28', roughness: 0.35, metalness: 0.1});

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.72, 40), bodyMat);
  body.name = 'ValveBody';
  body.position.y = 0.55;
  root.add(body);

  const leftFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 32), steel);
  leftFlange.name = 'InletFlange';
  leftFlange.rotation.z = Math.PI / 2;
  leftFlange.position.set(-0.56, 0.55, 0);
  root.add(leftFlange);

  const rightFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 32), steel);
  rightFlange.name = 'OutletFlange';
  rightFlange.rotation.z = Math.PI / 2;
  rightFlange.position.set(0.56, 0.55, 0);
  root.add(rightFlange);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 24), brass);
  core.name = 'BrassBallCore';
  core.position.y = 0.55;
  root.add(core);

  const seal = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 16, 40), accent);
  seal.name = 'SealRing';
  seal.rotation.x = Math.PI / 2;
  seal.position.y = 0.93;
  root.add(seal);

  const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.24, 32), steel);
  bonnet.name = 'TopBonnet';
  bonnet.position.y = 1.07;
  root.add(bonnet);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 20), brass);
  stem.name = 'ControlStem';
  stem.position.y = 1.38;
  root.add(stem);

  const wheel = new THREE.Group();
  wheel.name = 'Handwheel';
  wheel.position.y = 1.62;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 16, 48), accent);
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 12), accent);
    const a = (i / 3) * Math.PI * 2;
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = a;
    spoke.position.set(Math.cos(a) * 0.21, 0, -Math.sin(a) * 0.21);
    wheel.add(spoke);
  }
  root.add(wheel);

  return root;
}

// --- Existing host page Three.js setup ---
const container = document.getElementById('viewer');
const canvas = document.getElementById('host-canvas');
const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.localClippingEnabled = true; // needed for 'section' cutaway

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
camera.position.set(2.4, 2.0, 2.8);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 0.85, 0);

scene.add(new THREE.HemisphereLight('#ffffff', '#c5ccd8', 1.2));
const key = new THREE.DirectionalLight('#ffffff', 2.0);
key.position.set(3, 5, 4);
scene.add(key);

// --- Mode 1 integration: attach exploder + floating Shadow-DOM bar ---
let modelRoot = buildSampleValve();
scene.add(modelRoot);

let exploder = createExploder(modelRoot, {mode: 'radial', distance: 0.9, stagger: 0.35});
let bar = mountExplodeControls(container, exploder, {theme: 'light', damped: true});

// Optional: allow dropping any .glb/.gltf file onto the host viewer box (load before swapping!)
container.addEventListener('dragover', (e) => e.preventDefault());
container.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = [...(e.dataTransfer?.files || [])].find((f) => /\.(glb|gltf)$/i.test(f.name));
  if (!file) return;
  try {
    const loaded = await loadModel(file, {normalize: true, targetSize: 1.8});
    const oldRoot = modelRoot;
    bar.dispose();
    exploder.dispose();
    scene.remove(oldRoot);
    disposeModel(oldRoot);
    modelRoot = loaded.root;
    scene.add(modelRoot);
    exploder = createExploder(modelRoot, {mode: 'radial', distance: 0.9, stagger: 0.35});
    bar = mountExplodeControls(container, exploder, {theme: 'light', damped: true});
  } catch (err) {
    console.error('Failed to load dropped model:', err);
  }
});

function resize() {
  const w = container.clientWidth || 640;
  const h = container.clientHeight || 480;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  exploder.tick(dt);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
