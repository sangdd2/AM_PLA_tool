// Passenger boarding hop (events board_start -> board_done). Passengers (tiny capsule people, one InstancedMesh, colours from a
// palette) queue at the gate and hop one by one along a parabola into the plane door with squash & stretch; each landing
// pops a small sparkle, the last one fires onDone (board_done). If the gameplay renders its own passengers, use only hop():
//   hop(k, height) -> y offset, squash(k) -> [sxz, sy] for the host's meshes.
import * as THREE from 'three';
import { params, rng, createSparks } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  count: { value: 6, min: 1, max: 20, step: 1, label: L('Số khách', 'Passengers') },
  interval: { value: 0.18, min: 0.05, max: 1, step: 0.01, label: L('Cách nhau', 'Interval (s)') },
  hopTime: { value: 0.45, min: 0.15, max: 1.5, step: 0.05, label: L('Thời gian nhảy', 'Hop time (s)') },
  hopHeight: { value: 1.6, min: 0.2, max: 5, step: 0.1, label: L('Độ cao nhảy', 'Hop height (m)') },
  size: { value: 1.3, min: 0.3, max: 2, step: 0.05, label: L('Cỡ người', 'Passenger size (m)') },
  sparkle: { value: true, label: L('Lấp lánh khi vào', 'Sparkle at the door') },
};
export const BUDGET = { drawCalls: 2, instances: 20, particles: 48 };
export const hop = (k, h) => 4 * h * k * (1 - k);
export const squash = (k) => { const s = k < 0.12 ? 1 - k * 2.5 : k > 0.88 ? 1 - (1 - k) * 2.5 : 1 + 0.18 * Math.sin(k * Math.PI); return [1 / Math.sqrt(s), s]; };
const PAL = [0xff6b6b, 0x4dabf7, 0xffd43b, 0x69db7c, 0xda77f2, 0xff922b];

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts), MAX = 20;
  const geo = new THREE.CapsuleGeometry(0.22, 0.4, 4, 8).translate(0, 0.42, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
  for (let i = 0; i < MAX; i++) { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, c.set(PAL[i % PAL.length])); }
  scene.add(mesh);
  const sparks = createSparks(scene, { max: 48, gravity: -5, seed: 31 }), rnd = rng(41);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  let t = 9, n = 0, done = null, fired = 0;

  /** queue: world point where the line starts (gate), door: plane door (world); passengers line up from queue away from door */
  function board(queue, door, { count = P.count, onEach, onDone } = {}) {
    from.copy(queue); to.copy(door); n = Math.min(MAX, count); t = 0; fired = 0; done = onDone || null; mesh.userData.onEach = onEach;
    for (let i = 0; i < n; i++) mesh.setColorAt(i, c.set(PAL[(rnd() * PAL.length) | 0]));
    mesh.instanceColor.needsUpdate = true;
  }
  function update(dt) {
    if (t < 99) t += dt;
    const back = p.subVectors(from, to).setY(0).normalize();
    for (let i = 0; i < MAX; i++) {
      if (i >= n) { mesh.setMatrixAt(i, zero); continue; }
      const start = i * P.interval, k = (t - start) / P.hopTime;
      if (k >= 1) { mesh.setMatrixAt(i, zero); if (i >= fired) { fired = i + 1; if (P.sparkle) sparks.emit(6, to, { speed: [1.5, 3], size: [0.15, 0.3], life: [0.3, 0.5], colors: [0xffffff, 0xfff3a0] }); mesh.userData.onEach?.(i); if (fired === n && done) { const d = done; done = null; d(); } } continue; }
      const queuePos = s.copy(from).addScaledVector(back, i * 0.7);   // waiting in line, shuffling forward
      const kk = Math.max(0, k);
      const x = queuePos.x + (to.x - queuePos.x) * kk, z = queuePos.z + (to.z - queuePos.z) * kk, y = queuePos.y + (to.y - queuePos.y) * kk + (k > 0 ? hop(kk, P.hopHeight) : Math.abs(Math.sin(t * 9 + i)) * 0.08);
      const [sx, sy] = k > 0 ? squash(kk) : [1, 1];
      q.setFromAxisAngle(_up, Math.atan2(to.x - x, to.z - z));
      mesh.setMatrixAt(i, m.compose(_v.set(x, y, z), q, _s.set(sx * P.size, sy * P.size, sx * P.size)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    sparks.update(dt);
  }
  return { board, update, params: P, get busy() { return fired < n || sparks.alive > 0; },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose(); sparks.dispose(); } };
}
const _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _s = new THREE.Vector3();
