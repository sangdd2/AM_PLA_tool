// Browser entry for airport_shot.mjs (esbuild bundle): Map4 scene graph drawn by the studio runtime (createWorld, edit
// mode = scene as authored) from the Unity gameplay camera of data/airport_layout.json (perspective, vertical FOV).
import * as THREE from 'three';
import { loadAssets, createWorld } from '../../src/runtime/index.js';
import { unityTRS } from '../../src/runtime/world.js';

const get = (f) => fetch(f).then((r) => r.json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();

window.__ready = (async () => {
  const [pack, env, layout] = await Promise.all(['/pack.json', '/env.json', '/layout.json'].map(get));
  const bank = await loadAssets(pack);
  const world = createWorld({ scene, level: {}, bank, mode: 'edit', env });
  // Unity camera clearFlags 1 = Skybox (default procedural sky); the gameplay view looks down at the ground, so a flat
  // sky-horizon colour stands in for it. shortcut: no procedural skybox; upgrade if the sky becomes visible in a shot.
  scene.background = new THREE.Color().setRGB(0.62, 0.78, 0.92, THREE.SRGBColorSpace);
  window.__shot = ({ w, h, view = 'gameplay', fov, pos }) => {
    canvas.width = w; canvas.height = h;
    renderer.setSize(w, h, false);
    const v = { ...layout.camera[view], ...(fov ? { fov } : {}), ...(pos ? { pos } : {}) };
    const c = new THREE.PerspectiveCamera(v.fov, w / h, layout.camera.start.near, layout.camera.start.far);
    c.matrixAutoUpdate = false;
    c.matrix.copy(unityTRS(v.pos, v.rot));
    c.updateMatrixWorld(true);
    renderer.render(scene, c);
    return canvas.toDataURL('image/png');
  };
  let meshes = 0, tris = 0; scene.traverse((o) => { if (o.isMesh && o.visible) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  window.__stats = { nodes: world.nodeIds().length, meshes, tris: Math.round(tris), lighting: world.lighting.info && Object.keys(world.lighting.info) };
  return true;
})();
