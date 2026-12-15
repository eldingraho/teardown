import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {createExploder, discoverParts, humanizeName} from '../lib/exploder.js';
import {GEAR_RATIO, SPEC, solveGearbox} from '../examples/mode2-full-chrome/kin.js';

function makeBoxMesh(name, pos, size = [0.2, 0.2, 0.2], mat = new THREE.MeshStandardMaterial()) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  m.name = name;
  m.position.set(...pos);
  return m;
}

test('humanizeName cleans snake_case, camelCase, alphanumeric tokens, and fallback names', () => {
  assert.equal(humanizeName('housing_front_01'), 'Housing Front 01');
  assert.equal(humanizeName('PlanetGear12T'), 'Planet Gear 12T');
  assert.equal(humanizeName('', 2), 'Part 3');
});

test('discoverParts unwraps single-child GLB wrapper chains', () => {
  const root = new THREE.Group();
  const w1 = new THREE.Group();
  const w2 = new THREE.Group();
  w2.add(makeBoxMesh('Cover', [0, 1, 0]));
  w2.add(makeBoxMesh('Core', [0, 0, 0]));
  w2.add(makeBoxMesh('Base', [0, -1, 0]));
  w1.add(w2);
  root.add(w1);

  const parts = discoverParts(root);
  assert.equal(parts.length, 3);
  assert.deepEqual(
    parts.map((p) => p.name),
    ['Cover', 'Core', 'Base'],
  );
});

test('createExploder respects nested parent rotation, scaling, and mirroring (scale.x = -1)', () => {
  const root = new THREE.Group();

  const scaledRotated = new THREE.Group();
  scaledRotated.scale.set(0.01, 0.01, 0.01);
  scaledRotated.rotation.y = Math.PI / 2;
  const partA = makeBoxMesh('OuterPart', [0, 0, 100]);
  scaledRotated.add(partA);

  const mirrored = new THREE.Group();
  mirrored.scale.set(-1, 1, 1);
  const partB = makeBoxMesh('MirroredPart', [1, 0, 0]); // world x = -1
  mirrored.add(partB);

  root.add(scaledRotated, mirrored);

  const exploder = createExploder(root, {
    parts: [
      {object: partA, dir: [1, 0, 0], dist: 0.5, delay: 0, span: 1},
      {object: partB, dir: [-1, 0, 0], dist: 0.4, delay: 0, span: 1},
    ],
  });

  root.updateMatrixWorld(true);
  const beforeA = new THREE.Vector3();
  const beforeB = new THREE.Vector3();
  partA.getWorldPosition(beforeA);
  partB.getWorldPosition(beforeB);

  exploder.setExplode(1);
  root.updateMatrixWorld(true);
  const afterA = new THREE.Vector3();
  const afterB = new THREE.Vector3();
  partA.getWorldPosition(afterA);
  partB.getWorldPosition(afterB);

  const dA = afterA.clone().sub(beforeA);
  const dB = afterB.clone().sub(beforeB);
  assert.ok(Math.abs(dA.x - 0.5) < 1e-4 && Math.abs(dA.y) < 1e-4 && Math.abs(dA.z) < 1e-4);
  assert.ok(Math.abs(dB.x - -0.4) < 1e-4 && Math.abs(dB.y) < 1e-4 && Math.abs(dB.z) < 1e-4);

  exploder.reset();
  root.updateMatrixWorld(true);
  partA.getWorldPosition(afterA);
  partB.getWorldPosition(afterB);
  assert.ok(afterA.distanceTo(beforeA) < 1e-5);
  assert.ok(afterB.distanceTo(beforeB) < 1e-5);
  exploder.dispose();
});

test('outer-first stagger moves enclosing shells before inner gears', () => {
  const root = new THREE.Group();
  // Enclosing housing centered right at origin around two inner gears
  const housing = makeBoxMesh('Housing', [0, 0, 0], [2.4, 2.4, 2.4]);
  const gearL = makeBoxMesh('GearL', [-0.35, 0, 0], [0.4, 0.4, 0.4]);
  const gearR = makeBoxMesh('GearR', [0.35, 0, 0], [0.4, 0.4, 0.4]);
  root.add(housing, gearL, gearR);

  const exploder = createExploder(root, {mode: 'radial', stagger: 0.4, distance: 1.0});
  const hPart = exploder.parts.find((p) => p.id === 'Housing');
  const gPart = exploder.parts.find((p) => p.id === 'GearL');
  assert.equal(hPart.delay, 0, 'enclosing shell must start moving immediately (delay 0)');
  assert.ok(gPart.delay > hPart.delay, 'inner gears must wait behind the enclosing shell');
  exploder.dispose();
});

test('axial mode sorts monotonically and never reorders inner past outer parts', () => {
  const root = new THREE.Group();
  // Intentionally pass outer part BEFORE inner part in array order
  const outer = makeBoxMesh('Outer', [0, 0, 0.15]);
  const inner = makeBoxMesh('Inner', [0, 0, 0.1]);
  const rear = makeBoxMesh('Rear', [0, 0, -0.15]);
  root.add(outer, inner, rear);

  const exploder = createExploder(root, {mode: 'axial', axis: [0, 0, 1], distance: 1.0});
  exploder.setExplode(1);
  assert.ok(
    outer.position.z > inner.position.z && inner.position.z > rear.position.z,
    `expected monotonic axial order, got rear=${rear.position.z} inner=${inner.position.z} outer=${outer.position.z}`,
  );
  exploder.dispose();
});

test('regex explicit matching skips descendants so nested multi-primitive nodes never double-move', () => {
  const root = new THREE.Group();
  const boltGroup = new THREE.Group();
  boltGroup.name = 'Bolt';
  const sub1 = makeBoxMesh('Bolt_1', [0, 0, 0]);
  const sub2 = makeBoxMesh('Bolt_2', [0, 0, 0.1]);
  boltGroup.add(sub1, sub2);
  root.add(boltGroup);

  const exploder = createExploder(root, {
    parts: [{match: /^Bolt/i, dir: [0, 0, 1], dist: 0.28, delay: 0, span: 1}],
  });
  assert.equal(exploder.parts.length, 1);

  exploder.setExplode(1);
  root.updateMatrixWorld(true);
  const wp = new THREE.Vector3();
  sub1.getWorldPosition(wp);
  assert.ok(Math.abs(wp.z - 0.28) < 1e-5, `expected z=0.28, got ${wp.z}`);
  exploder.dispose();
});

test('explicit delay clamps default span so full explode reaches 100% displacement', () => {
  const root = new THREE.Group();
  const p = makeBoxMesh('Delayed', [0, 0, 0]);
  root.add(p);

  const exploder = createExploder(root, {
    parts: [{object: p, dir: [1, 0, 0], dist: 1.0, delay: 0.6}],
  });
  exploder.setExplode(1);
  assert.ok(Math.abs(p.position.x - 1.0) < 1e-5, `expected full dist 1.0, got ${p.position.x}`);
  exploder.dispose();
});

test('duplicate part names get unique IDs so isolation targets the exact part', () => {
  const root = new THREE.Group();
  const m1 = new THREE.MeshStandardMaterial();
  const m2 = new THREE.MeshStandardMaterial();
  const b1 = makeBoxMesh('Bolt', [-1, 0, 0], [0.2, 0.2, 0.2], m1);
  const b2 = makeBoxMesh('Bolt', [1, 0, 0], [0.2, 0.2, 0.2], m2);
  root.add(b1, b2);

  const exploder = createExploder(root);
  assert.deepEqual(
    exploder.parts.map((p) => p.id),
    ['Bolt', 'Bolt#2'],
  );

  exploder.isolate('Bolt#2');
  assert.equal(b2.material, m2, 'second bolt should remain solid');
  assert.notEqual(b1.material, m1, 'first bolt should be ghosted');
  exploder.dispose();
});

test('section & isolate are strictly non-destructive to host materials and share live clipPlane', () => {
  const hostPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 5);
  const sharedMat = new THREE.MeshStandardMaterial({
    color: '#cccccc',
    alphaTest: 0.5,
    clippingPlanes: [hostPlane],
  });
  const outsideMesh = makeBoxMesh('OutsideHostMesh', [5, 0, 0], [0.2, 0.2, 0.2], sharedMat);

  const root = new THREE.Group();
  const a = makeBoxMesh('PartA', [-1, 0, 0], [0.2, 0.2, 0.2], sharedMat);
  const b = makeBoxMesh('PartB', [1, 0, 0], [0.2, 0.2, 0.2], sharedMat);
  root.add(a, b);

  let clipCalls = 0;
  const exploder = createExploder(root, {
    onClippingChange: () => {
      clipCalls++;
    },
  });

  // Enable section + isolate: host material must remain untouched, clones must share live clipPlane
  exploder.setCutaway('section');
  exploder.isolate('PartA');
  assert.equal(clipCalls, 1);
  assert.equal(outsideMesh.material, sharedMat);
  assert.deepEqual(sharedMat.clippingPlanes, [hostPlane]);
  assert.equal(sharedMat.userData.__tdOrigSide, undefined);

  // Both section and sectionGhost clones share the exact same live clipPlane instance and keep hostPlane
  assert.ok(a.material.clippingPlanes.includes(exploder.clipPlane));
  assert.ok(a.material.clippingPlanes.includes(hostPlane));
  assert.ok(b.material.clippingPlanes.includes(exploder.clipPlane));
  assert.equal(b.material.alphaTest, 0, 'ghost clone must clear alphaTest so MASK materials stay visible');

  // Moving section offset updates the shared live clipPlane without re-firing onClippingChange
  const prevConstant = exploder.clipPlane.constant;
  exploder.setSectionOffset(0.5);
  assert.notEqual(exploder.clipPlane.constant, prevConstant);
  assert.equal(clipCalls, 1);

  exploder.dispose();
  assert.equal(a.material, sharedMat);
  assert.equal(b.material, sharedMat);
  assert.deepEqual(sharedMat.clippingPlanes, [hostPlane]);
  assert.equal(clipCalls, 2);
});

test('pick ignores hidden, ghosted, and section-clipped geometry', () => {
  const root = new THREE.Group();
  const hiddenPart = makeBoxMesh('HiddenPart', [0, 0, 1]);
  hiddenPart.visible = false;
  const frontPart = makeBoxMesh('FrontPart', [0, 0, 0]);
  root.add(hiddenPart, frontPart);
  root.updateMatrixWorld(true);

  const exploder = createExploder(root);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));

  // Hidden mesh must be skipped
  const hit1 = exploder.pick(ray);
  assert.equal(hit1?.part.id, 'FrontPart');

  // When another part is isolated, ghosted frontPart is skipped by default
  exploder.isolate('HiddenPart');
  assert.equal(exploder.pick(ray), null);
  assert.equal(exploder.pick(ray, {includeGhosted: true})?.part.id, 'FrontPart');
  exploder.dispose();
});

test('tick smoothly converges toward explodeTarget', () => {
  const root = new THREE.Group();
  root.add(makeBoxMesh('A', [-1, 0, 0]), makeBoxMesh('B', [1, 0, 0]));
  const exploder = createExploder(root);
  exploder.setExplodeTarget(1);

  for (let i = 0; i < 60; i++) exploder.tick(1 / 60, 0.12);
  assert.ok(exploder.getState().explode > 0.99);
  exploder.dispose();
});

test('planetary gearbox kinematics obey Willis constraint', () => {
  assert.equal(SPEC.zSun + 2 * SPEC.zPlanet, SPEC.zRing);
  assert.equal((SPEC.zSun + SPEC.zRing) % SPEC.planets, 0);
  assert.ok(Math.abs(GEAR_RATIO - 60 / 18) < 1e-9);

  const s = solveGearbox(Math.PI, 120);
  assert.ok(Math.abs(s.carrierRad - Math.PI / GEAR_RATIO) < 1e-9);
  assert.ok(Math.abs(s.outputRpm - 36) < 1e-9);
  assert.ok(s.planetSpinRel < 0);
});
