// Asset Library thumbnails (SCENE): each model of data/models/index.json is rendered ONCE offscreen (render target on
// the viewport's WebGL renderer, no extra context), converted to a PNG data URL and cached in memory + IndexedDB
// (persist.js kv, key "scene:thumb:<THUMB_V>:<model>").
import * as THREE from 'three';
import { kvGet, kvSet } from '../persist.js';

export const THUMB_V = 2;
const SIZE = 128;
const mem = new Map();
const pending = new Map();
export const thumbStats = { rendered: 0, fromCache: 0, ms: 0 };

function materialsFor(bank, model, root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const fm = (Array.isArray(o.material) ? o.material[0] : o.material)?.name || '';
    const nm = bank.mapFbxMaterial ? bank.mapFbxMaterial(model, fm) : null;
    try {
      o.material = bank.unityMaterial ? bank.unityMaterial(nm, { hasUv: !!o.geometry.attributes.uv, model, node: o.name }) : bank.material(nm);
    } catch { /* keep the GLB material */ }
    o.frustumCulled = false;
  });
}

function renderOne(renderer, bank, model) {
  const t0 = performance.now();
  const rig = bank.cloneScene ? bank.cloneScene(model) : null;
  if (!rig) return null;
  materialsFor(bank, model, rig);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2232);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  scene.add(rig);
  rig.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig);
  if (box.isEmpty()) return null;
  const c = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  const cam = new THREE.PerspectiveCamera(30, 1, r / 50, r * 20);
  const dir = new THREE.Vector3(1, 0.75, 1.2).normalize();
  cam.position.copy(c).addScaledVector(dir, r / Math.sin(15 * Math.PI / 180) * 1.02);
  cam.lookAt(c);
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  const px = new Uint8Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, px);
  renderer.setRenderTarget(prev);
  rt.dispose();
  // render targets hold linear values: encode to sRGB, flip Y
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const g = cv.getContext('2d');
  const img = g.createImageData(SIZE, SIZE);
  const enc = (v) => { const x = v / 255; return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); };
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) lut[i] = enc(i);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const s = ((SIZE - 1 - y) * SIZE + x) * 4, d = (y * SIZE + x) * 4;
      img.data[d] = lut[px[s]]; img.data[d + 1] = lut[px[s + 1]]; img.data[d + 2] = lut[px[s + 2]]; img.data[d + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  thumbStats.rendered++;
  thumbStats.ms += performance.now() - t0;
  return cv.toDataURL('image/png');
}

// Promise<dataURL|null>; renders at most once per model per THUMB_V.
export function thumbnail(renderer, bank, model) {
  if (mem.has(model)) return Promise.resolve(mem.get(model));
  if (pending.has(model)) return pending.get(model);
  const key = `scene:thumb:${THUMB_V}:${model}`;
  const p = (async () => {
    let url = null;
    try { url = await kvGet(key); } catch { url = null; }
    if (url) thumbStats.fromCache++;
    else {
      await new Promise((r) => setTimeout(r, 0));
      try { url = renderOne(renderer, bank, model); } catch (e) { console.warn('thumbnail', model, e && e.message); url = null; }
      if (url) { try { await kvSet(key, url); } catch { /* memory only */ } }
    }
    mem.set(model, url);
    pending.delete(model);
    return url;
  })();
  pending.set(model, p);
  return p;
}
