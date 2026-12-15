// Platform-agnostic GLB / GLTF loader with optional Draco, Meshopt, and KTX2 support + auto-normalization.
// Works with URLs, File/Blob objects, ArrayBuffers, TypedArrays (including offset views), and base64 imports.

import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

function base64ToArrayBuffer(b64) {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Load a GLB/GLTF from a URL, "url:relative.glb" asset string, base64 string, ArrayBuffer,
 * TypedArray view, or File/Blob.
 *
 * Options:
 *   normalize: boolean (default true) — center on XZ, rest bottom on y = 0, scale largest dimension to targetSize
 *   targetSize: number in world units when normalize is true (default 2.0)
 *   castShadow: boolean (default true)
 *   receiveShadow: boolean (default true)
 *   dracoDecoderPath: optional string URL for DRACOLoader
 *   meshoptDecoder: optional MeshoptDecoder instance
 *   ktx2TranscoderPath: optional string URL for KTX2Loader (requires `renderer`)
 *   renderer: optional THREE.WebGLRenderer (used with ktx2TranscoderPath)
 */
export async function loadModel(source, opts = {}) {
  const {
    normalize = true,
    targetSize = 2.0,
    castShadow = true,
    receiveShadow = true,
    dracoDecoderPath = null,
    meshoptDecoder = null,
    ktx2TranscoderPath = null,
    renderer = null,
  } = opts;

  const loader = new GLTFLoader();
  let dracoLoader = null;
  let ktx2Loader = null;

  if (dracoDecoderPath) {
    const {DRACOLoader} = await import('three/addons/loaders/DRACOLoader.js');
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoDecoderPath);
    loader.setDRACOLoader(dracoLoader);
  }
  if (meshoptDecoder) {
    loader.setMeshoptDecoder(meshoptDecoder);
  }
  if (ktx2TranscoderPath && renderer) {
    const {KTX2Loader} = await import('three/addons/loaders/KTX2Loader.js');
    ktx2Loader = new KTX2Loader();
    ktx2Loader.setTranscoderPath(ktx2TranscoderPath).detectSupport(renderer);
    loader.setKTX2Loader(ktx2Loader);
  }

  let gltf;
  try {
    if (source instanceof ArrayBuffer) {
      gltf = await loader.parseAsync(source, '');
    } else if (ArrayBuffer.isView(source)) {
      const sliced = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
      gltf = await loader.parseAsync(sliced, '');
    } else if (typeof Blob !== 'undefined' && source instanceof Blob) {
      const buf = await source.arrayBuffer();
      gltf = await loader.parseAsync(buf, '');
    } else if (typeof source === 'string') {
      if (source.startsWith('url:')) {
        gltf = await loader.loadAsync(source.slice(4));
      } else if (
        source.startsWith('http://') ||
        source.startsWith('https://') ||
        source.startsWith('/') ||
        source.startsWith('./') ||
        source.startsWith('../') ||
        source.startsWith('blob:') ||
        source.startsWith('data:model/') ||
        /\.(glb|gltf)(\?.*)?$/i.test(source)
      ) {
        gltf = await loader.loadAsync(source);
      } else {
        // Raw base64 payload (e.g. from esbuild loader: { '.glb': 'base64' })
        gltf = await loader.parseAsync(base64ToArrayBuffer(source), '');
      }
    } else {
      throw new Error(
        'loadModel: unsupported source (pass a URL, ArrayBuffer, TypedArray, Blob/File, or base64 string)',
      );
    }
  } finally {
    dracoLoader?.dispose();
    ktx2Loader?.dispose();
  }

  const root = new THREE.Group();
  root.name = 'TeardownModelRoot';
  root.add(gltf.scene);

  gltf.scene.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  if (normalize) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
      const scale = targetSize / maxDim;
      gltf.scene.scale.multiplyScalar(scale);
      root.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(gltf.scene);
      const center = scaledBox.getCenter(new THREE.Vector3());
      gltf.scene.position.x -= center.x;
      gltf.scene.position.z -= center.z;
      gltf.scene.position.y -= scaledBox.min.y;
      root.updateMatrixWorld(true);
    }
  }

  return {
    root,
    scene: gltf.scene,
    animations: gltf.animations || [],
    gltf,
  };
}

/** Recursively dispose geometries, materials, and textures owned by a loaded model subtree. */
export function disposeModel(root) {
  if (!root) return;
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        for (const v of Object.values(m)) {
          if (v && v.isTexture) texs.add(v);
        }
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
}
