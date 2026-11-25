// Browser entry for plane_shot.mjs: each cloned actor model (planes + worker) lit by the studio scene lighting, close-up.
import * as THREE from 'three';
import { loadAssets, createWorld } from '../../src/runtime/index.js';

import { liftPlane } from '../../src/games/airport/plane_models.js';
const get = (f) => fetch(f).then((r) => r.json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
window.__ready = (async () => {
  const [pack, env] = await Promise.all(['/pack.json', '/env.json'].map(get));
  const bank = await loadAssets(pack);
  createWorld({ scene, level: {}, bank, mode: 'edit', env }); // adds the scene lighting; terrain is out of frame
  scene.background = new THREE.Color().setRGB(0.62, 0.78, 0.92, THREE.SRGBColorSpace);
  window.__shot = (id) => {
    const rig = bank.cloneScene(id); if (id.startsWith('plane_')) liftPlane(rig);
    const g = new THREE.Group(); g.add(rig); g.position.set(0, 5000, 0); scene.add(g); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100000);
    cam.position.copy(c).add(new THREE.Vector3(0.6, 0.9, -0.8).normalize().multiplyScalar(r * 1.3)); cam.lookAt(c);
    canvas.width = canvas.height = 800; renderer.setSize(800, 800, false); renderer.render(scene, cam);
    scene.remove(g);
    return canvas.toDataURL('image/png');
  };
  return true;
})();
