// Browser entry for contact_final.mjs: every model of the pack with its final runtime materials (world.addNode), and
// the scene graph per layer, each fitted in a tile with the Unity gameplay camera rotation.
import * as THREE from 'three';
import { loadAssets, createWorld } from '../../src/runtime/index.js';
import { unityTRS } from '../../src/runtime/world.js';

const get = (f) => fetch(f).then((r) => r.json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const T = 320;
canvas.width = T; canvas.height = T;
renderer.setSize(T, T, false);

window.__ready = (async () => {
  const [pack, level, env] = await Promise.all(['/pack.json', '/level.json', '/env.json'].map(get));
  const bank = await loadAssets(pack);
  const cam = env.graph.environment.camera;
  const q = new THREE.Quaternion().setFromRotationMatrix(unityTRS(cam.world.pos, cam.world.rot));
  const fit = (scene, obj, label) => {
    const box = new THREE.Box3();
    obj.traverse((o) => { if (o.isMesh && o.visible) { let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) box.expandByObject(o); } });
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    const oc = new THREE.OrthographicCamera(-r, r, r, -r, 0.01, r * 20 + 10);
    oc.quaternion.copy(q);
    oc.position.copy(c).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(q), r * 5 + 2);
    oc.updateMatrixWorld(true);
    renderer.render(scene, oc);
    return { label, url: canvas.toDataURL('image/png') };
  };
  const out = [];
  for (const m of pack.index.models) {
    if (!pack.models[m.id]) continue;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#9fb8c8');
    const w = createWorld({ scene, level: null, bank, mode: 'edit', env: { graph: { nodes: [], meshMatrices: {}, environment: env.graph.environment } } });
    const obj = w.addNode({ id: 'm:' + m.id, model: m.id, pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] });
    const r = obj && fit(scene, obj, m.id);
    if (r) out.push(r);
    w.dispose();
  }
  // scene graph by layer (edit mode, everything as authored)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fb8c8');
  const world = createWorld({ scene, level, bank, mode: 'edit', env });
  const layerOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData.layer) return p.userData.layer; return null; };
  const meshes = []; world.root.traverse((o) => { if (o.isMesh) meshes.push([o, o.visible, layerOf(o)]); });
  for (const L of ['ground', 'road', 'trees', 'buildings', 'props', 'gameplay']) {
    for (const [o, v, l] of meshes) o.visible = v && l === L;
    const r = fit(scene, world.root, 'layer:' + L);
    if (r) out.push(r);
  }
  return out;
})();
