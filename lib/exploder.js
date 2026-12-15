// Mode 1 core: framework-agnostic Three.js & GLB model exploder, part isolator, and cutaway controller.
// Non-destructive: never mutates original host materials, preserves shared & multi-material meshes,
// handles nested parent transforms/scales/mirroring, outer-first staged explosion, and pure apply().

import * as THREE from 'three';

const V3 = THREE.Vector3;
const M3 = THREE.Matrix3;
const M4 = THREE.Matrix4;
const BOX = THREE.Box3;

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

export const smootherstep = (x) => {
  const u = clamp(x, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};

/** Turn a GLTF node name like "housing_front_01" or "PlanetGear12T" into a clean display label. */
export function humanizeName(name, fallbackIndex = 0) {
  if (!name || !String(name).trim()) return `Part ${fallbackIndex + 1}`;
  return String(name)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function hasMesh(obj) {
  if (obj.isMesh && obj.geometry) return true;
  for (const child of obj.children) {
    if (hasMesh(child)) return true;
  }
  return false;
}

function collectMeshes(obj, out = []) {
  if (obj.isMesh && obj.geometry) out.push(obj);
  for (const child of obj.children) collectMeshes(child, out);
  return out;
}

function isObjectVisible(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function isDescendantOfAny(obj, ancestorSet) {
  let cur = obj.parent;
  while (cur) {
    if (ancestorSet.has(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function computeBoxInRootSpace(obj, rootInvMatrix) {
  const box = new BOX();
  const meshBox = new BOX();
  const relMatrix = new M4();
  const corners = Array.from({length: 8}, () => new V3());

  for (const mesh of collectMeshes(obj)) {
    let srcBox = null;
    if (mesh.isInstancedMesh) {
      if (!mesh.boundingBox) mesh.computeBoundingBox();
      srcBox = mesh.boundingBox;
    } else {
      const geom = mesh.geometry;
      if (!geom.boundingBox) geom.computeBoundingBox();
      srcBox = geom.boundingBox;
    }
    if (!srcBox || srcBox.isEmpty()) continue;

    meshBox.copy(srcBox);
    relMatrix.multiplyMatrices(rootInvMatrix, mesh.matrixWorld);

    const {min, max} = meshBox;
    corners[0].set(min.x, min.y, min.z);
    corners[1].set(min.x, min.y, max.z);
    corners[2].set(min.x, max.y, min.z);
    corners[3].set(min.x, max.y, max.z);
    corners[4].set(max.x, min.y, min.z);
    corners[5].set(max.x, min.y, max.z);
    corners[6].set(max.x, max.y, min.z);
    corners[7].set(max.x, max.y, max.z);

    for (const c of corners) {
      c.applyMatrix4(relMatrix);
      box.expandByPoint(c);
    }
  }
  return box;
}

function maxCornerDistance(box, center) {
  if (box.isEmpty()) return 0;
  const {min, max} = box;
  const dx = Math.max(Math.abs(min.x - center.x), Math.abs(max.x - center.x));
  const dy = Math.max(Math.abs(min.y - center.y), Math.abs(max.y - center.y));
  const dz = Math.max(Math.abs(min.z - center.z), Math.abs(max.z - center.z));
  return Math.hypot(dx, dy, dz);
}

/**
 * Discover disjoint explodable subtrees inside any Three.js Object3D / gltf.scene.
 * Automatically unwraps single-child GLTF wrapper chains (e.g. Sketchfab_model -> root -> Scene)
 * and never returns both a parent and its descendant.
 */
export function discoverParts(root, opts = {}) {
  const {granularity = 'auto', filter = null, maxAutoParts = 64} = opts;

  if (granularity === 'mesh') {
    const meshes = collectMeshes(root);
    const filtered = filter ? meshes.filter(filter) : meshes;
    const selected = new Set();
    const disjoint = [];
    for (const m of filtered) {
      if (!isDescendantOfAny(m, selected)) {
        selected.add(m);
        disjoint.push(m);
      }
    }
    return disjoint;
  }

  // Unwrap single-child container chains until we hit branching mesh-bearing children.
  let node = root;
  while (true) {
    const meshChildren = node.children.filter((c) => hasMesh(c));
    if (meshChildren.length === 1 && !node.isMesh) {
      const only = meshChildren[0];
      if (!only.isMesh && only.children.some((c) => hasMesh(c))) {
        node = only;
        continue;
      }
    }
    break;
  }

  let candidates = node.children.filter((c) => hasMesh(c));
  if (candidates.length <= 1) {
    const meshes = collectMeshes(root);
    const selected = new Set();
    candidates = [];
    for (const m of meshes) {
      if (!isDescendantOfAny(m, selected)) {
        selected.add(m);
        candidates.push(m);
      }
    }
  } else if (granularity === 'auto' && candidates.length < 3) {
    const expanded = [];
    for (const c of candidates) {
      const sub = c.children.filter((k) => hasMesh(k));
      if (!c.isMesh && sub.length >= 2) expanded.push(...sub);
      else expanded.push(c);
    }
    if (expanded.length <= maxAutoParts) candidates = expanded;
  }

  return filter ? candidates.filter(filter) : candidates;
}

function matchSpec(obj, spec) {
  if (!spec) return false;
  if (spec.object) return spec.object === obj;
  if (typeof spec.match === 'function') return !!spec.match(obj);
  if (spec.match instanceof RegExp) return spec.match.test(obj.name || '');
  if (typeof spec.match === 'string') return (obj.name || '') === spec.match;
  return false;
}

function toVec3(v) {
  if (!v) return null;
  if (v.isVector3) return v.clone();
  if (Array.isArray(v)) return new V3(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  return new V3(v.x ?? 0, v.y ?? 0, v.z ?? 0);
}

/**
 * Create a teardown exploder controller for any Three.js Object3D or loaded GLB scene.
 *
 * Options:
 *   mode: 'radial' | 'axial' | 'planar' (default 'radial')
 *   axis: [x,y,z] | Vector3 (used by 'axial' and as fallback direction, default [0, 1, 0])
 *   distance: multiplier of assembly radius for auto-explode distance (default 0.85)
 *   stagger: 0..0.7 outer-first stagger fraction so shells clear before inner parts move (default 0.35)
 *   granularity: 'auto' | 'group' | 'mesh' (default 'auto')
 *   parts: optional array of explicit part objects or specs:
 *          { object | match, dir?, dist?, delay?, span?, label?, group?, fixed? }
 *          (note: dist is in root-local units)
 *   filter: optional (obj) => boolean predicate for auto-discovered parts
 *   ghostOpacity: opacity of non-isolated parts during isolate() (default 0.14)
 *   xrayOpacity: opacity of all parts in 'xray' cutaway mode (default 0.24)
 *   floorY: optional minimum Y in root-local space to clamp auto-exploded parts above floor
 *   onClippingChange: optional (plane | null) => void hook (e.g. to sync GTAO normalMaterial)
 */
export function createExploder(root, opts = {}) {
  const {
    mode = 'radial',
    axis = [0, 1, 0],
    distance = 0.85,
    stagger = 0.35,
    granularity = 'auto',
    parts: explicitParts = null,
    filter = null,
    ghostOpacity = 0.14,
    xrayOpacity = 0.24,
    floorY = null,
    onClippingChange = null,
  } = opts;

  const axisVec = toVec3(axis).normalize();
  if (axisVec.lengthSq() < 1e-8) axisVec.set(0, 1, 0);

  root.updateMatrixWorld(true);
  const rootWorld = root.matrixWorld.clone();
  const rootInv = rootWorld.clone().invert();

  // Resolve disjoint objects + optional specs (never select both parent and descendant).
  let entries = [];
  if (Array.isArray(explicitParts) && explicitParts.length > 0) {
    const allNodes = [];
    root.traverse((o) => {
      if (o !== root && hasMesh(o)) allNodes.push(o);
    });
    const selected = new Set();
    for (const item of explicitParts) {
      if (item && item.isObject3D) {
        if (!selected.has(item) && !isDescendantOfAny(item, selected)) {
          selected.add(item);
          entries.push({obj: item, spec: {}});
        }
        continue;
      }
      const matched = item?.object
        ? [item.object]
        : allNodes.filter((o) => !selected.has(o) && matchSpec(o, item));
      let addedCount = 0;
      for (const obj of matched) {
        if (selected.has(obj) || isDescendantOfAny(obj, selected)) continue;
        // If an earlier match was a descendant of this newly matched parent, skip to keep trees disjoint.
        selected.add(obj);
        entries.push({obj, spec: item});
        addedCount++;
      }
      if (addedCount === 0 && item && !item.object) {
        console.warn(`[teardown] explicit part spec matched 0 objects:`, item.match ?? item);
      }
    }
    if (entries.length === 0) {
      console.warn('[teardown] explicit parts specs matched 0 objects under root.');
    }
  } else {
    const objects = discoverParts(root, {granularity, filter});
    entries = objects.map((obj) => ({obj, spec: {}}));
    if (entries.length <= 1) {
      console.warn(
        `[teardown] discovered ${entries.length} part under root. Single-mesh/merged GLBs cannot separate into subparts until split in a 3D editor.`,
      );
    }
  }

  // Compute bounding boxes in root-local space.
  const assemblyBox = new BOX();
  const partBoxes = entries.map(({obj}) => {
    const box = computeBoxInRootSpace(obj, rootInv);
    if (!box.isEmpty()) assemblyBox.union(box);
    return box;
  });

  if (assemblyBox.isEmpty()) {
    assemblyBox.setFromCenterAndSize(new V3(0, 0, 0), new V3(1, 1, 1));
  }
  const assemblyCenter = assemblyBox.getCenter(new V3());
  const assemblySize = assemblyBox.getSize(new V3());
  const assemblyRadius = Math.max(1e-4, assemblySize.length() * 0.5);

  const partCenters = partBoxes.map((box, idx) =>
    box.isEmpty() ? entries[idx].obj.position.clone() : box.getCenter(new V3()),
  );

  // Measure outer extent + enclosure so enclosing shells/housings rank strictly OUTERMOST (delay 0),
  // even when their bounding-box center sits right at assemblyCenter.
  const partExtents = partBoxes.map((box) => maxCornerDistance(box, assemblyCenter));
  const maxExtent = Math.max(1e-4, ...partExtents);

  const enclosedCounts = partBoxes.map((box, i) => {
    if (box.isEmpty()) return 0;
    let count = 0;
    for (let j = 0; j < partCenters.length; j++) {
      if (i === j) continue;
      if (box.containsPoint(partCenters[j])) count++;
    }
    return count;
  });
  const maxEnclosed = Math.max(0, ...enclosedCounts);

  // For axial mode, pre-sort indices by signed projection along axisVec so parts never overtake each other.
  const axialProjs = partCenters.map((c) => c.clone().sub(assemblyCenter).dot(axisVec));
  const maxAbsAxial = Math.max(1e-4, ...axialProjs.map((p) => Math.abs(p)));
  const axialOrder = entries.map((_, idx) => idx).sort((a, b) => axialProjs[a] - axialProjs[b]);
  const axialRankMap = new Map();
  const midIdx = (axialOrder.length - 1) / 2;
  axialOrder.forEach((origIdx, sortedPos) => {
    axialRankMap.set(origIdx, axialOrder.length > 1 ? (sortedPos - midIdx) / Math.max(1, midIdx) : 0);
  });

  // Track all meshes and their untouched original materials.
  const allMeshes = new Set();
  const origMaterials = new Map(); // mesh -> original material or material[]
  const matCache = {
    ghost: new Map(),
    xray: new Map(),
    section: new Map(),
    sectionGhost: new Map(),
    sectionXray: new Map(),
  };

  const rememberMesh = (mesh) => {
    if (allMeshes.has(mesh)) return;
    allMeshes.add(mesh);
    origMaterials.set(mesh, mesh.material);
  };

  const usedIds = new Map();
  const parts = entries.map(({obj, spec}, index) => {
    const meshes = collectMeshes(obj);
    for (const m of meshes) rememberMesh(m);

    const box = partBoxes[index];
    const center = partCenters[index];
    const rel = center.clone().sub(assemblyCenter);

    let dirRoot;
    let distRoot;

    if (spec.fixed || (entries.length <= 1 && !spec.dir)) {
      dirRoot = new V3(0, 0, 0);
      distRoot = 0;
    } else if (spec.dir) {
      dirRoot = toVec3(spec.dir);
      const len = dirRoot.length();
      if (len > 1e-8) {
        dirRoot.divideScalar(len);
        distRoot = spec.dist !== undefined ? spec.dist : len * assemblyRadius * distance;
      } else {
        dirRoot.set(0, 0, 0);
        distRoot = 0;
      }
    } else if (mode === 'axial') {
      // Strictly monotonic ordering along axisVec based on sorted axial rank + projection.
      const signedRank = axialRankMap.get(index) ?? 0; // -1..+1
      const sign = Math.abs(signedRank) > 1e-6 ? Math.sign(signedRank) : 1;
      dirRoot = axisVec.clone().multiplyScalar(sign);
      distRoot =
        spec.dist !== undefined
          ? spec.dist
          : Math.abs(signedRank) * assemblyRadius * 1.15 * distance;
    } else if (mode === 'planar') {
      dirRoot = new V3(rel.x, 0, rel.z);
      if (dirRoot.lengthSq() < 1e-6) {
        const a = (index / Math.max(1, entries.length)) * Math.PI * 2;
        dirRoot.set(Math.cos(a), 0, Math.sin(a));
      } else {
        dirRoot.normalize();
      }
      const extentNorm = partExtents[index] / maxExtent;
      distRoot =
        spec.dist !== undefined
          ? spec.dist
          : (0.4 + 0.8 * extentNorm) * assemblyRadius * distance;
    } else {
      // Default: 'radial' outward from assembly centroid with deterministic Fibonacci tie-breaker.
      dirRoot = rel.clone();
      if (dirRoot.lengthSq() < 1e-6) {
        const phi = Math.acos(1 - (2 * (index + 0.5)) / Math.max(1, entries.length));
        const theta = Math.PI * (1 + Math.sqrt(5)) * index;
        dirRoot.set(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta),
        );
      } else {
        dirRoot.normalize();
      }
      const extentNorm = partExtents[index] / maxExtent;
      distRoot =
        spec.dist !== undefined
          ? spec.dist
          : (0.4 + 0.8 * extentNorm) * assemblyRadius * distance;
    }

    const dispRoot = dirRoot.clone().multiplyScalar(distRoot);

    // Optional floor clearance clamp (useful when a studio floor sits at floorY in root space).
    if (floorY !== null && !spec.dir && !box.isEmpty()) {
      const targetMinY = box.min.y + dispRoot.y;
      if (targetMinY < floorY) {
        dispRoot.y += floorY - targetMinY;
      }
    }

    // Convert displacement from root-local space into obj.parent's local space (handles nested rotation/scale/mirroring).
    let dispLocal = dispRoot.clone();
    if (obj.parent && obj.parent !== root) {
      const rootToParent = obj.parent.matrixWorld.clone().invert().multiply(rootWorld);
      const lin = new M3().setFromMatrix4(rootToParent);
      dispLocal = dispRoot.clone().applyMatrix3(lin);
    }

    // Outer-first stagger: enclosing shells & largest outer extent depart first (delay -> 0).
    let outerRank;
    if (mode === 'axial') {
      outerRank = clamp(Math.abs(axialProjs[index]) / maxAbsAxial, 0, 1);
    } else {
      const extentRank = clamp(partExtents[index] / maxExtent, 0, 1);
      const encloseBoost = maxEnclosed > 0 && enclosedCounts[index] > 0 ? 1.0 : 0.0;
      outerRank = Math.max(extentRank, encloseBoost);
    }

    const stag = clamp(stagger, 0, 0.75);
    const delay = spec.delay !== undefined ? clamp(spec.delay, 0, 0.9) : (1 - outerRank) * stag;
    const maxSpan = Math.max(0.05, 1 - delay);
    const span =
      spec.span !== undefined
        ? clamp(spec.span, 0.05, maxSpan)
        : Math.min(Math.max(0.15, 1 - stag), maxSpan);

    // Deduplicate IDs so duplicate GLTF node names (e.g. multiple "Bolt" meshes) never collide.
    const baseId = spec.id || obj.name || `part-${index}`;
    const seenCount = usedIds.get(baseId) || 0;
    usedIds.set(baseId, seenCount + 1);
    const id = seenCount === 0 ? baseId : `${baseId}#${seenCount + 1}`;
    const baseLabel = spec.label || humanizeName(obj.name, index);
    const label = seenCount === 0 || spec.label ? baseLabel : `${baseLabel} (${seenCount + 1})`;

    return {
      id,
      index,
      label,
      group: spec.group || null,
      object: obj,
      meshes,
      box,
      restPosition: obj.position.clone(),
      restCenterRoot: center.clone(),
      dirRoot,
      distRoot,
      dispRoot,
      dispLocal,
      delay,
      span,
    };
  });

  for (const m of collectMeshes(root)) rememberMesh(m);

  // Live clipping plane shared by reference across all section clones (never mutated on host originals).
  const clipPlane = new THREE.Plane(new V3(-1, 0, 0), 0);
  const sectionAxisVec = new V3(-1, 0, 0);

  // Lazy non-destructive material variant factory.
  // CRITICAL: Always assign `clippingPlanes = [clipPlane]` AFTER `.clone()` so every clone shares
  // the exact live `clipPlane` instance and host original materials are NEVER mutated.
  const getVariantMaterial = (orig, kind) => {
    if (!orig) return orig;
    if (Array.isArray(orig)) return orig.map((m) => getVariantMaterial(m, kind));
    const cache = matCache[kind];
    let cloned = cache.get(orig);
    if (!cloned) {
      cloned = orig.clone();
      if (kind === 'ghost' || kind === 'sectionGhost') {
        cloned.transparent = true;
        cloned.opacity = Math.min(orig.transparent ? orig.opacity : 1, ghostOpacity);
        cloned.depthWrite = false;
        // Prevent glTF MASK materials from vanishing when opacity drops below alphaTest.
        cloned.alphaTest = 0;
      } else if (kind === 'xray' || kind === 'sectionXray') {
        cloned.transparent = true;
        cloned.opacity = Math.min(orig.transparent ? orig.opacity : 1, xrayOpacity);
        cloned.depthWrite = false;
        cloned.alphaTest = 0;
      }
      if (kind === 'section' || kind === 'sectionGhost' || kind === 'sectionXray') {
        const hostPlanes = Array.isArray(orig.clippingPlanes) ? orig.clippingPlanes : [];
        cloned.clippingPlanes = [...hostPlanes, clipPlane];
        cloned.side = THREE.DoubleSide;
      }
      cache.set(orig, cloned);
    }
    return cloned;
  };

  const state = {
    explode: 0,
    explodeTarget: 0,
    isolatedId: null,
    cutaway: 'none', // 'none' | 'xray' | 'section'
    sectionOffset: 0, // -1..1 across assembly bounding box along sectionAxis
    sectionAxis: 'x', // 'x' | 'y' | 'z' | [nx, ny, nz]
  };

  let appliedClippingOn = false;
  const listeners = new Set();
  const emit = () => {
    const snap = getState();
    for (const fn of listeners) fn(snap);
  };

  function updateSectionPlane() {
    root.updateMatrixWorld(true);
    const a = state.sectionAxis;
    if (a === 'x') sectionAxisVec.set(-1, 0, 0);
    else if (a === 'y') sectionAxisVec.set(0, -1, 0);
    else if (a === 'z') sectionAxisVec.set(0, 0, -1);
    else sectionAxisVec.copy(toVec3(a)).normalize();

    const half =
      Math.abs(sectionAxisVec.x) * assemblySize.x * 0.5 +
      Math.abs(sectionAxisVec.y) * assemblySize.y * 0.5 +
      Math.abs(sectionAxisVec.z) * assemblySize.z * 0.5;
    const localPoint = assemblyCenter
      .clone()
      .addScaledVector(sectionAxisVec, -state.sectionOffset * half);
    const worldPoint = localPoint.applyMatrix4(root.matrixWorld);
    const worldNormal = sectionAxisVec.clone().transformDirection(root.matrixWorld).normalize();
    clipPlane.setFromNormalAndCoplanarPoint(worldNormal, worldPoint);
  }

  function applyMaterials() {
    const wantClip = state.cutaway === 'section';
    const wantXray = state.cutaway === 'xray';
    const isolatedPart = state.isolatedId
      ? parts.find((p) => p.id === state.isolatedId) || null
      : null;
    const isolatedMeshes = isolatedPart ? new Set(isolatedPart.meshes) : null;

    for (const mesh of allMeshes) {
      const orig = origMaterials.get(mesh);
      const isGhost = !!(isolatedMeshes && !isolatedMeshes.has(mesh));
      let next = orig;
      if (wantClip) {
        next = getVariantMaterial(orig, isGhost ? 'sectionGhost' : 'section');
      } else if (isGhost) {
        next = getVariantMaterial(orig, 'ghost');
      } else if (wantXray) {
        next = getVariantMaterial(orig, 'xray');
      }
      if (mesh.material !== next) mesh.material = next;
    }

    if (wantClip !== appliedClippingOn) {
      appliedClippingOn = wantClip;
      onClippingChange?.(wantClip ? clipPlane : null);
    }

    if (wantClip) updateSectionPlane();
  }

  function applyPositions(k) {
    const kk = clamp(k, 0, 1);
    for (const p of parts) {
      const u = smootherstep((kk - p.delay) / p.span);
      p.object.position.copy(p.restPosition).addScaledVector(p.dispLocal, u);
      if (!p.object.matrixAutoUpdate) p.object.updateMatrix();
    }
  }

  /** Pure, deterministic state application (safe for both real-time loops and frame-accurate capture). */
  function apply(next = {}) {
    if (next.explode !== undefined) {
      state.explode = clamp(next.explode, 0, 1);
      state.explodeTarget = state.explode;
    }
    if (next.isolatedId !== undefined) state.isolatedId = next.isolatedId;
    if (next.cutaway !== undefined) state.cutaway = next.cutaway;
    if (next.sectionOffset !== undefined) state.sectionOffset = clamp(next.sectionOffset, -1, 1);
    if (next.sectionAxis !== undefined) state.sectionAxis = next.sectionAxis;
    applyPositions(state.explode);
    applyMaterials();
    emit();
  }

  function setExplode(k) {
    state.explode = clamp(k, 0, 1);
    state.explodeTarget = state.explode;
    applyPositions(state.explode);
    emit();
  }

  function setExplodeTarget(k) {
    state.explodeTarget = clamp(k, 0, 1);
    emit();
  }

  /** Advance smooth damping toward explodeTarget & keep section plane synced if root moved. */
  function tick(dt, tau = 0.16) {
    if (state.cutaway === 'section') updateSectionPlane();
    const diff = state.explodeTarget - state.explode;
    if (Math.abs(diff) < 1e-4) {
      if (state.explode !== state.explodeTarget) {
        state.explode = state.explodeTarget;
        applyPositions(state.explode);
      }
      return false;
    }
    const alpha = 1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, tau));
    state.explode += diff * alpha;
    applyPositions(state.explode);
    return true;
  }

  function isolate(idOrObj) {
    if (!idOrObj) {
      state.isolatedId = null;
    } else if (typeof idOrObj === 'string') {
      state.isolatedId = parts.some((p) => p.id === idOrObj) ? idOrObj : null;
    } else if (idOrObj.isObject3D) {
      const found = parts.find((p) => p.object === idOrObj || p.meshes.includes(idOrObj));
      state.isolatedId = found ? found.id : null;
    }
    applyMaterials();
    emit();
  }

  function setCutaway(nextMode, options = {}) {
    state.cutaway = nextMode === 'xray' || nextMode === 'section' ? nextMode : 'none';
    if (options.offset !== undefined) state.sectionOffset = clamp(options.offset, -1, 1);
    if (options.axis !== undefined) state.sectionAxis = options.axis;
    applyMaterials();
    emit();
  }

  function setSectionOffset(offset) {
    state.sectionOffset = clamp(offset, -1, 1);
    if (state.cutaway === 'section') updateSectionPlane();
    emit();
  }

  /**
   * Re-snapshot current mesh materials if the host app swapped materials after createExploder().
   * Restores current cutaway/isolation overlays onto the newly captured materials.
   */
  function refresh() {
    const variantSet = new Set();
    for (const cache of Object.values(matCache)) {
      for (const m of cache.values()) variantSet.add(m);
    }
    for (const mesh of allMeshes) {
      const cur = mesh.material;
      const isOurClone = Array.isArray(cur)
        ? cur.some((m) => variantSet.has(m))
        : variantSet.has(cur);
      if (!isOurClone) origMaterials.set(mesh, cur);
    }
    applyMaterials();
  }

  /**
   * Raycast against managed meshes and return the nearest visible, non-clipped part hit.
   * Pass { includeGhosted: true } to also pick ghosted parts while isolated.
   */
  function pick(raycaster, options = {}) {
    const {includeGhosted = false} = options;
    const isolatedPart = state.isolatedId
      ? parts.find((p) => p.id === state.isolatedId) || null
      : null;
    const isolatedMeshes = isolatedPart ? new Set(isolatedPart.meshes) : null;

    const candidates = [];
    for (const m of allMeshes) {
      if (!isObjectVisible(m)) continue;
      if (!includeGhosted && isolatedMeshes && !isolatedMeshes.has(m)) continue;
      candidates.push(m);
    }

    if (state.cutaway === 'section') updateSectionPlane();
    const hits = raycaster.intersectObjects(candidates, false);
    for (const hit of hits) {
      if (state.cutaway === 'section' && clipPlane.distanceToPoint(hit.point) < -1e-5) {
        continue;
      }
      const part = parts.find((p) => p.meshes.includes(hit.object));
      if (part) return {part, hit};
    }
    return null;
  }

  /** Bounding box of the assembly at a given explode factor (0..1) in root-local space. */
  function getExplodedBox(k = 1) {
    const box = new BOX();
    const shift = new V3();
    const pBox = new BOX();
    const kk = clamp(k, 0, 1);
    for (const p of parts) {
      if (p.box.isEmpty()) continue;
      const u = smootherstep((kk - p.delay) / p.span);
      shift.copy(p.dispRoot).multiplyScalar(u);
      pBox.copy(p.box).translate(shift);
      box.union(pBox);
    }
    return box.isEmpty() ? assemblyBox.clone() : box;
  }

  /** Current world-space bounding-box center of a part (moves with explosion). */
  function getPartWorldCenter(id, target = new V3()) {
    const part = parts.find((p) => p.id === id);
    if (!part) return null;
    part.object.updateMatrixWorld(true);
    const box = new BOX().setFromObject(part.object);
    if (box.isEmpty()) return part.object.getWorldPosition(target);
    return box.getCenter(target);
  }

  function getState() {
    return {
      explode: state.explode,
      explodeTarget: state.explodeTarget,
      isolatedId: state.isolatedId,
      cutaway: state.cutaway,
      sectionOffset: state.sectionOffset,
      sectionAxis: state.sectionAxis,
    };
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function reset() {
    apply({explode: 0, isolatedId: null, cutaway: 'none', sectionOffset: 0});
  }

  function dispose() {
    reset();
    for (const cache of Object.values(matCache)) {
      for (const m of cache.values()) m.dispose();
      cache.clear();
    }
    listeners.clear();
  }

  return {
    root,
    parts,
    assemblyBox,
    assemblyCenter,
    assemblySize,
    assemblyRadius,
    clipPlane,
    apply,
    setExplode,
    setExplodeTarget,
    tick,
    isolate,
    setCutaway,
    setSectionOffset,
    updateSectionPlane,
    refresh,
    pick,
    getExplodedBox,
    getPartWorldCenter,
    getState,
    onChange,
    reset,
    dispose,
  };
}
