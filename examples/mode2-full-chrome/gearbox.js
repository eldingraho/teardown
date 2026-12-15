// Procedural Three.js planetary gearbox built directly from kin.js dimensions (mm -> metres).

import * as THREE from 'three';
import {R_CARRIER, R_PLANET, R_RING, R_SUN, SPEC, solveGearbox} from './kin.js';

const MM = 0.001;

function spurGearGeo(teeth, moduleMm, widthMm, holeMm = 0) {
  const rp = (teeth * moduleMm) / 2;
  const ra = rp + moduleMm * 0.85;
  const rr = rp - moduleMm * 1.1;
  const sh = new THREE.Shape();
  const da = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * da;
    const pts = [
      [rr, a0],
      [rr, a0 + da * 0.18],
      [ra, a0 + da * 0.34],
      [ra, a0 + da * 0.6],
      [rr, a0 + da * 0.76],
    ];
    pts.forEach(([r, a], k) => {
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      if (i === 0 && k === 0) sh.moveTo(x, y);
      else sh.lineTo(x, y);
    });
  }
  sh.closePath();
  if (holeMm > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeMm, 0, Math.PI * 2, true);
    sh.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: widthMm,
    bevelEnabled: true,
    bevelThickness: 0.9,
    bevelSize: 0.7,
    bevelSegments: 1,
    curveSegments: 6,
  });
  g.translate(0, 0, -widthMm / 2);
  g.scale(MM, MM, MM);
  return g;
}

function ringGearGeo(teeth, moduleMm, outerMm, widthMm) {
  const rp = (teeth * moduleMm) / 2;
  const rRoot = rp + moduleMm * 1.1; // internal tooth valley
  const rTip = rp - moduleMm * 0.85; // internal tooth tip

  const sh = new THREE.Shape();
  sh.absarc(0, 0, outerMm, 0, Math.PI * 2, false);

  const hole = new THREE.Path();
  const da = (Math.PI * 2) / teeth;
  for (let i = teeth - 1; i >= 0; i--) {
    const a0 = i * da;
    const pts = [
      [rRoot, a0 + da * 0.76],
      [rTip, a0 + da * 0.6],
      [rTip, a0 + da * 0.34],
      [rRoot, a0 + da * 0.18],
      [rRoot, a0],
    ];
    pts.forEach(([r, a], k) => {
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      if (i === teeth - 1 && k === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    });
  }
  hole.closePath();
  sh.holes.push(hole);

  const g = new THREE.ExtrudeGeometry(sh, {
    depth: widthMm,
    bevelEnabled: true,
    bevelThickness: 0.9,
    bevelSize: 0.7,
    bevelSegments: 1,
    curveSegments: 48,
  });
  g.translate(0, 0, -widthMm / 2);
  g.scale(MM, MM, MM);
  return g;
}

function flangeCoverGeo(outerMm, boreMm, thickMm) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, outerMm, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, boreMm, 0, Math.PI * 2, true);
  sh.holes.push(bore);
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: thickMm,
    bevelEnabled: true,
    bevelThickness: 1.2,
    bevelSize: 1.0,
    bevelSegments: 2,
    curveSegments: 56,
  });
  g.translate(0, 0, -thickMm / 2);
  g.scale(MM, MM, MM);
  return g;
}

export function buildPlanetaryGearbox() {
  const root = new THREE.Group();
  root.name = 'PlanetaryGearbox';
  // Lift assembly so the bottom of the outer housing rests flush on the studio floor (y = 0)
  root.position.y = SPEC.housingR * MM;

  const mats = {
    housing: new THREE.MeshPhysicalMaterial({color: '#252931', roughness: 0.45, metalness: 0.25, clearcoat: 0.35}),
    steel: new THREE.MeshStandardMaterial({color: '#cfd4dc', roughness: 0.28, metalness: 0.88}),
    sunAccent: new THREE.MeshPhysicalMaterial({color: '#d63626', roughness: 0.34, metalness: 0.2, clearcoat: 0.45}),
    brass: new THREE.MeshStandardMaterial({color: '#c29447', roughness: 0.32, metalness: 0.85}),
    carrier: new THREE.MeshStandardMaterial({color: '#4f5866', roughness: 0.42, metalness: 0.65}),
    bolt: new THREE.MeshStandardMaterial({color: '#9aa2ad', roughness: 0.3, metalness: 0.9}),
  };

  const add = (parent, geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // 1. Rear Housing
  const rearHousing = new THREE.Group();
  rearHousing.name = 'RearHousing';
  rearHousing.position.z = -24 * MM;
  add(rearHousing, flangeCoverGeo(SPEC.housingR, 22, 14), mats.housing);
  root.add(rearHousing);

  // 2. Internal Ring Gear (42T, fixed to housing)
  const ringGear = new THREE.Group();
  ringGear.name = 'RingGear42T';
  add(ringGear, ringGearGeo(SPEC.zRing, SPEC.moduleMm, SPEC.housingR, SPEC.faceWidthMm), mats.steel);
  root.add(ringGear);

  // 3. Sun Gear (18T) + Input Shaft
  const sunGroup = new THREE.Group();
  sunGroup.name = 'SunGear18T';
  const sunRotor = new THREE.Group();
  sunGroup.add(sunRotor);
  add(sunRotor, spurGearGeo(SPEC.zSun, SPEC.moduleMm, SPEC.faceWidthMm, 12), mats.sunAccent);
  const inShaft = add(sunRotor, new THREE.CylinderGeometry(12 * MM, 12 * MM, 125 * MM, 28), mats.steel);
  inShaft.rotation.x = Math.PI / 2;
  inShaft.position.z = -38 * MM;
  root.add(sunGroup);

  // 4. Planet Carrier + Output Shaft
  const carrierGroup = new THREE.Group();
  carrierGroup.name = 'PlanetCarrier';
  const carrierRotor = new THREE.Group();
  carrierGroup.add(carrierRotor);
  const spider = add(carrierRotor, flangeCoverGeo(R_CARRIER + 14, 18, 9), mats.carrier);
  spider.position.z = 20 * MM;
  const outShaft = add(carrierRotor, new THREE.CylinderGeometry(17 * MM, 17 * MM, 84 * MM, 28), mats.steel);
  outShaft.rotation.x = Math.PI / 2;
  outShaft.position.z = 62 * MM;
  for (let i = 0; i < SPEC.planets; i++) {
    const a = (i / SPEC.planets) * Math.PI * 2;
    const pin = add(carrierRotor, new THREE.CylinderGeometry(8 * MM, 8 * MM, 36 * MM, 20), mats.brass);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(Math.cos(a) * R_CARRIER * MM, Math.sin(a) * R_CARRIER * MM, 4 * MM);
  }
  root.add(carrierGroup);

  // 5. Three Planet Gears (12T) — separate explodable group so they slide cleanly off the carrier pins
  const planetsGroup = new THREE.Group();
  planetsGroup.name = 'PlanetGears12T';
  const planetsRotor = new THREE.Group();
  planetsGroup.add(planetsRotor);
  const planetGearGeo = spurGearGeo(SPEC.zPlanet, SPEC.moduleMm, SPEC.faceWidthMm - 2, 8.2);
  const planetMeshes = [];
  for (let i = 0; i < SPEC.planets; i++) {
    const a = (i / SPEC.planets) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * R_CARRIER * MM, Math.sin(a) * R_CARRIER * MM, 0);
    // Align tooth phase cleanly with sun gear
    const mesh = add(pivot, planetGearGeo, mats.brass);
    const phaseOffset = Math.PI / SPEC.zPlanet;
    mesh.rotation.z = phaseOffset;
    planetsRotor.add(pivot);
    planetMeshes.push({mesh, phaseOffset});
  }
  root.add(planetsGroup);

  // 6. Front Cover Plate
  const frontCover = new THREE.Group();
  frontCover.name = 'FrontCover';
  frontCover.position.z = 32 * MM;
  add(frontCover, flangeCoverGeo(SPEC.housingR, 26, 10), mats.housing);
  root.add(frontCover);

  // 7. Housing Bolts (6× perimeter fasteners)
  const boltsGroup = new THREE.Group();
  boltsGroup.name = 'HousingBolts';
  const boltGeo = new THREE.CylinderGeometry(5.2 * MM, 5.2 * MM, 72 * MM, 6);
  boltGeo.rotateX(Math.PI / 2);
  const headGeo = new THREE.CylinderGeometry(9.2 * MM, 9.2 * MM, 7 * MM, 6);
  headGeo.rotateX(Math.PI / 2);
  const boltR = (SPEC.housingR - 11) * MM;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(a) * boltR;
    const y = Math.sin(a) * boltR;
    const shank = add(boltsGroup, boltGeo, mats.bolt);
    shank.position.set(x, y, 4 * MM);
    const head = add(boltsGroup, headGeo, mats.bolt);
    head.position.set(x, y, 40 * MM);
  }
  root.add(boltsGroup);

  // Explicit staged outer-to-inner explode specs for createExploder()
  const explodeSpecs = [
    {object: boltsGroup, label: 'Housing Bolts (6×)', dir: [0, 0, 1], dist: 0.28, delay: 0.0, span: 0.38},
    {object: frontCover, label: 'Front Cover', dir: [0, 0, 1], dist: 0.2, delay: 0.08, span: 0.44},
    {object: carrierGroup, label: 'Planet Carrier (Output)', dir: [0, 0, 1], dist: 0.13, delay: 0.2, span: 0.48},
    {object: planetsGroup, label: 'Planet Gears (3× 12T)', dir: [0, 0, 1], dist: 0.06, delay: 0.32, span: 0.48},
    {object: ringGear, label: 'Internal Ring Gear (42T)', dir: [0, 0, 0], dist: 0, fixed: true},
    {object: sunGroup, label: 'Sun Gear (18T · Input)', dir: [0, 0, -1], dist: 0.13, delay: 0.25, span: 0.5},
    {object: rearHousing, label: 'Rear Housing', dir: [0, 0, -1], dist: 0.23, delay: 0.1, span: 0.45},
  ];

  function update(sunRad, inputRpm) {
    const state = solveGearbox(sunRad, inputRpm);
    sunRotor.rotation.z = state.sunRad;
    carrierRotor.rotation.z = state.carrierRad;
    planetsRotor.rotation.z = state.carrierRad;
    for (const p of planetMeshes) {
      p.mesh.rotation.z = p.phaseOffset + state.planetSpinRel;
    }
    return state;
  }

  return {
    root,
    explodeSpecs,
    parts: {rearHousing, ringGear, sunGroup, carrierGroup, planetsGroup, frontCover, boltsGroup},
    update,
  };
}
