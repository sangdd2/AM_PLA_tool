// Browser entry for fidelity_shots.mjs (bundled by esbuild): the edit-mode world rendered from the Unity Main Camera
// pose (scene graph environment.camera) and close-ups, exactly as the runtime draws it (renderer defaults:
// sRGB output, no tone mapping, like Unity built-in without post-processing).
import * as THREE from 'three';
import { loadAssets, createWorld } from '../../src/runtime/index.js';
import { unityTRS } from '../../src/runtime/world.js';

const get = (f) => fetch(f).then((r) => r.json());
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb8c8');

window.__ready = (async () => {
  const [pack, level, env] = await Promise.all(['/pack.json', '/level.json', '/env.json'].map(get));
  const bank = await loadAssets(pack);
  const mode = new URLSearchParams(location.search).get('mode') || 'edit';
  const world = createWorld({ scene, level, bank, mode, env });
  const cam = env.graph.environment.camera;
  window.__shot = (spec) => {
    const { w, h } = spec;
    canvas.width = w; canvas.height = h;
    renderer.setSize(w, h, false);
    const size = spec.orthoSize ?? cam.orthographicSize;
    const aspect = w / h;
    const c = new THREE.OrthographicCamera(-size * aspect, size * aspect, size, -size, cam.near, cam.far);
    c.matrixAutoUpdate = false;
    const M = unityTRS(cam.world.pos, cam.world.rot);
    if (spec.focus) { // keep the Unity camera rotation, look at a Unity point from far away
      const q = new THREE.Quaternion().setFromRotationMatrix(M);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const p = new THREE.Vector3(spec.focus[0], spec.focus[1], -spec.focus[2]).addScaledVector(fwd, -300);
      M.compose(p, q, new THREE.Vector3(1, 1, 1));
      c.near = 1; c.far = 2000;
    }
    c.matrix.copy(M);
    c.updateMatrixWorld(true);
    c.updateProjectionMatrix();
    renderer.render(scene, c);
    return canvas.toDataURL('image/png');
  };
  const anchor = (id) => { const v = world.anchorOf(id); return v ? [v.x, v.y, -v.z] : null; };
  window.__anchors = {
    truck: (() => { const t = world.pickables().find((p) => p.userData.entity.kind === 'truck'); if (!t) return null; t.updateMatrixWorld(true); const v = new THREE.Vector3().setFromMatrixPosition(t.matrixWorld); return [v.x, v.y, -v.z]; })(),
    forklift: anchor(level.forklifts[0]?.id),
    sawmill: anchor(level.machines[0]?.id),
    logger: anchor(level.logger?.id),
    source: anchor((level.storage || []).find((s) => s.name === level.logSource?.sourceStorage)?.id),
  };
  let draws = 0; scene.traverse((o) => { if (o.isMesh && o.visible) draws++; });
  window.__stats = { nodes: world.nodeIds().length, pickables: world.pickables().length, meshes: draws, lighting: world.lighting.info };
  return true;
})();
