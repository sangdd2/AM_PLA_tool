// Goal / end-card celebration (events goal, end): two confetti cannons from the lower screen corners plus firework bursts, all
// spawned in front of the camera so they read over any scene. Runs `duration` seconds, then lets the pieces fall out.
import * as THREE from 'three';
import { params, rng, createSparks, createConfetti } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  duration: { value: 2.5, min: 0.5, max: 8, step: 0.1, label: L('Thời gian', 'Duration (s)') },
  cannons: { value: true, label: L('Pháo giấy hai góc', 'Corner confetti cannons') },
  confettiPerSec: { value: 70, min: 0, max: 200, step: 5, label: L('Giấy pháo / giây', 'Confetti per second') },
  fireworks: { value: 5, min: 0, max: 20, step: 1, label: L('Số pháo hoa', 'Fireworks') },
  distance: { value: 14, min: 4, max: 60, step: 1, label: L('Khoảng cách trước camera', 'Distance from camera (m)') },
};
export const BUDGET = { drawCalls: 2, confetti: 160, particles: 240, note: 'stays under 400 sprites even at 200 confetti/s (pool wraps)' };
const FW = [[0xff4d6d, 0xffc93c], [0x3ccfff, 0xffffff], [0x7cff6b, 0xfff3a0], [0xb06bff, 0xff9ad5]];

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts);
  const confetti = createConfetti(scene, { max: 160 }), sparks = createSparks(scene, { max: 240, gravity: -2.5, drag: 1.6, seed: 13 }), rnd = rng(29);
  let cam = null, t = 9, acc = 0, nextFw = 0, fwi = 0;
  const p = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3();
  const at = (sx, sy) => {                                            // screen fraction (-1..1) -> world point at `distance`
    cam.getWorldDirection(dir); right.set(1, 0, 0).applyQuaternion(cam.quaternion); up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const h = cam.isPerspectiveCamera ? Math.tan((cam.fov * Math.PI) / 360) * P.distance : (cam.top - cam.bottom) / 2 / cam.zoom;
    const hw = cam.isPerspectiveCamera ? h * cam.aspect : (cam.right - cam.left) / 2 / cam.zoom;
    return p.copy(cam.position).addScaledVector(dir, P.distance).addScaledVector(right, sx * hw).addScaledVector(up, sy * h);
  };
  function play(camera) { cam = camera; t = 0; acc = 0; nextFw = 0.15; fwi = 0; }
  function update(dt) {
    t += dt;
    if (cam && t < P.duration) {
      acc += dt * P.confettiPerSec;
      const n = Math.floor(acc); acc -= n;
      if (P.cannons && n) for (const sx of [-1, 1]) {
        up.set(0, 1, 0).applyQuaternion(cam.quaternion); right.set(-sx, 0, 0).applyQuaternion(cam.quaternion);
        d.copy(up).addScaledVector(right, 0.55);
        confetti.burst(Math.ceil(n / 2), o.copy(at(sx * 0.95, -0.95)), { dir: d, speed: [10, 16], spread: 0.35, size: 0.45, life: [2, 3] });
      }
      if (t >= nextFw && fwi < P.fireworks) {
        sparks.emit(40, o.copy(at((rnd() - 0.5) * 1.4, 0.15 + rnd() * 0.6)), { speed: [4, 8], spread: Math.PI, size: [0.35, 0.6], grow: 0.1, life: [0.7, 1.1], colors: FW[fwi % FW.length] });
        fwi++; nextFw += P.duration / Math.max(1, P.fireworks);
      }
    }
    confetti.update(dt); sparks.update(dt);
  }
  return { play, update, params: P, get busy() { return t < P.duration || confetti.alive > 0 || sparks.alive > 0; },
    dispose() { confetti.dispose(); sparks.dispose(); } };
}
