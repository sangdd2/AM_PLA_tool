// Browser side of river_thumbs.mjs (served by that driver). Renders one library item to a transparent PNG.
// Materials resolve like the runtime: GLB material name -> glbMaterialMap[model] -> materials.json def (texture or colour).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texCache = new Map();
const tex = (url) => {
  if (!texCache.has(url)) {
    texCache.set(url, new THREE.TextureLoader().loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    }));
  }
  return texCache.get(url);
};

// ctx = { model, glbMap, defs, flat } ; defs[unityName] = { color, tex (url|null), tiling }
async function skin(root, ctx) {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const node = o.name || o.parent?.name || '';
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const out = [];
    for (const m of src) {
      const t = ctx.glbMap || {};
      const fbx = m?.name || '';
      const unity = fbx in t ? t[fbx] : t['*'] ?? null;
      const d = unity ? ctx.defs[unity] : null;
      const uv = !!o.geometry.attributes.uv && !ctx.flat.includes(ctx.model + '|' + node);
      const map = d?.tex && uv ? (await tex(d.tex)).clone() : null;
      if (map) { map.repeat.set(...(d.tiling || [1, 1])); map.needsUpdate = true; }
      out.push(new THREE.MeshLambertMaterial({ color: map ? '#ffffff' : (d?.color || '#9a9a9a'), map, vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide }));
    }
    o.material = Array.isArray(o.material) ? out : out[0];
  }
}

// item: { url, node?, ctx }; size px; returns a PNG data URL (transparent background)
window.renderThumb = async (item, size) => {
  const gltf = await new Promise((res, rej) => loader.load(item.url, res, undefined, rej));
  let obj = gltf.scene;
  if (item.node) {
    let found = null;
    obj.traverse((o) => { if (!found && o.name === item.node) found = o; });
    if (found) obj = found;
  }
  // keep only the item (or node) and frame it
  const holder = new THREE.Group();
  holder.add(obj);
  // 953 of 1280 triangles of BezierCurve.013 face down: draw both faces so the thumbnail shows them
  obj.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m) m.side = THREE.DoubleSide; }); });
  await skin(holder, item.ctx);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y, s.z, 1e-3) / 2;
  renderer.setSize(size, size, false);
  const dist = r / Math.tan((30 * Math.PI) / 360) * 1.25;
  // far plane must cover the framing distance: 600 m layout planes were clipped at 1000 (blank thumbs)
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, Math.max(1000, dist * 4));
  // flat or thin pieces (min bbox axis < 2% of max) are framed top-down on their largest face: an oblique view shows a sliver
  const mx = Math.max(s.x, s.y, s.z, 1e-3);
  const thin = Math.min(s.x, s.y, s.z) < 0.02 * mx;
  if (thin) {
    const face = Math.max(s.x, s.z, 1e-3) / 2;
    const topDist = face / Math.tan((30 * Math.PI) / 360) * 1.25;
    cam.far = Math.max(cam.far, topDist * 4);
    cam.updateProjectionMatrix();
    cam.position.set(c.x, c.y + topDist, c.z);
    cam.up.set(0, 0, -1);
    cam.lookAt(c);
  } else {
    cam.position.set(c.x + dist * 0.7, c.y + dist * 0.55, c.z + dist * 0.7);
    cam.lookAt(c);
  }
  const scene = new THREE.Scene();
  scene.add(holder);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8068, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(c.x + 3 * r, c.y + 5 * r, c.z + 2 * r);
  scene.add(sun);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};
window.thumbsReady = true;
