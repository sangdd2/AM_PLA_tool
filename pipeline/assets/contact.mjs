// Browser side of the contact-sheet renderer (loaded by contact.html in headless Edge).
// Each GLB gets one square cell: lit grey model, axes at its min corner (red X, green Y, blue Z), label with size.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const CELL = 360;
const LABEL_H = 34;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setScissorTest(true);
renderer.setClearColor(0xe4e4e4, 1);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));

// Unity material name for a GLB mesh: materials.json glbMaterialMap[model][fbxMat] ?? [model]['*'] (null = flat grey).
const unityMat = (map, model, fbxMat) => { const t = map[model] || {}; return fbxMat in t ? t[fbxMat] : t['*'] ?? null; };
const texCache = new Map();
const tex = async (url) => {
  if (!texCache.has(url)) {
    const t = await new THREE.TextureLoader().loadAsync(url);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    texCache.set(url, t);
  }
  return texCache.get(url);
};
// Texture when the material has one and the mesh has UVs, else the flat _Color (grey if unknown).
async function applyMaterials(model, root, mats) {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  let textured = 0;
  for (const o of meshes) {
    const node = o.name || o.parent?.name || '';
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const out = [];
    for (const m of src) {
      const d = mats.defs[unityMat(mats.map, model, m?.name || '')];
      const uv = !!o.geometry.attributes.uv && !mats.flat.includes(model + '|' + node);
      const map = d?.tex && uv ? (await tex(d.tex)).clone() : null;
      if (map) { map.repeat.set(...d.tiling); map.needsUpdate = true; textured++; }
      out.push(new THREE.MeshLambertMaterial({ color: map ? '#ffffff' : (d?.color || '#9a9a9a'), map, vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide }));
    }
    o.material = Array.isArray(o.material) ? out : out[0];
  }
  return textured;
}

// items: [{id, url}]; mats: {defs:{unityName:{color, tex, tiling}}, map: glbMaterialMap, flat: glbFlatNodes}; returns a PNG data URL of the sheet, with labels.
window.renderSheet = async (items, cols, title, mats) => {
  const rows = Math.ceil(items.length / cols);
  const W = cols * CELL, H = rows * CELL + LABEL_H;
  renderer.setSize(W, rows * CELL, false);
  const sheet = document.createElement('canvas');
  sheet.width = W; sheet.height = H;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
  const labels = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const col = i % cols, row = Math.floor(i / cols);
    const x = col * CELL, yTop = row * CELL;
    const y = rows * CELL - yTop - CELL; // GL origin is bottom-left
    let gltf;
    try { gltf = await load(it.url); } catch (e) { labels.push([x, yTop, `${it.id}  LOAD FAILED: ${e.message}`]); continue; }
    const nTex = await applyMaterials(it.id, gltf.scene, mats);
    const scene = new THREE.Scene();
    scene.add(gltf.scene);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(1, 2, 1.5);
    scene.add(key);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const maxD = Math.max(size.x, size.y, size.z, 0.01);
    const axes = new THREE.AxesHelper(maxD * 0.35);
    axes.position.copy(box.min);
    scene.add(axes);
    const cam = new THREE.PerspectiveCamera(35, 1, maxD * 0.01, maxD * 50);
    cam.position.copy(c).add(new THREE.Vector3(1, 0.8, 1.2).normalize().multiplyScalar(maxD * 1.6));
    cam.lookAt(c);
    renderer.setViewport(x, y, CELL, CELL);
    renderer.setScissor(x, y, CELL, CELL);
    renderer.setClearColor(0xe4e4e4, 1);
    renderer.clear();
    renderer.render(scene, cam);
    let meshes = 0, tris = 0;
    gltf.scene.traverse((o) => { if (o.isMesh) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    labels.push([x, yTop, `${it.id}  ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m  mesh ${meshes}  tri ${Math.round(tris)}  tex ${nTex}`]);
  }
  ctx.drawImage(renderer.domElement, 0, LABEL_H, W, rows * CELL);
  ctx.fillStyle = '#000'; ctx.font = '13px sans-serif';
  for (const [x, yTop, t] of labels) ctx.fillText(t, x + 4, LABEL_H + yTop + 16);
  ctx.font = 'bold 15px sans-serif'; ctx.fillText(title, 6, 22);
  return sheet.toDataURL('image/png');
};

window.ready = true;
