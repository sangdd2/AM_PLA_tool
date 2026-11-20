// Plane take-off juice (event takeoff): dust puffs under the wheels, white speed lines streaming past the fuselage, two wing-tip
// contrails, and a decaying camera nudge the host adds to its camera position (cam.position.add(fx.cameraOffset)).
// follow(plane) tracks the plane Object3D while it accelerates; the FX stops emitting after `duration`.
import * as THREE from 'three';
import { params, rng, createSparks } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  duration: { value: 1.6, min: 0.3, max: 4, step: 0.1, label: L('Thời gian hiệu ứng', 'Duration (s)') },
  dust: { value: 26, min: 0, max: 80, step: 1, label: L('Bụi khi lăn bánh', 'Dust puffs') },
  dustColor: { value: '#d9c7a3', label: L('Màu bụi', 'Dust colour') },
  speedLines: { value: 14, min: 0, max: 40, step: 1, label: L('Vệt tốc độ', 'Speed lines') },
  lineLength: { value: 3.5, min: 0.5, max: 10, step: 0.1, label: L('Độ dài vệt', 'Line length (m)') },
  contrail: { value: true, label: L('Vệt khói đầu cánh', 'Wing-tip contrails') },
  wingSpan: { value: 3.2, min: 0.5, max: 10, step: 0.1, label: L('Sải cánh (vệt khói)', 'Wing span (m)') },
  shake: { value: 0.25, min: 0, max: 1.5, step: 0.05, label: L('Rung camera', 'Camera nudge (m)') },
};
export const BUDGET = { drawCalls: 3, particles: 220, lines: 40, note: 'emission capped per frame; nothing allocated after create()' };

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts), MAXL = 40;
  const dust = createSparks(scene, { max: 96, additive: false, gravity: 0.6, drag: 2.2, seed: 5 });
  const trail = createSparks(scene, { max: 160, additive: false, gravity: 0.2, drag: 0.8, seed: 9 });
  const lgeo = new THREE.BoxGeometry(0.05, 0.05, 1); lgeo.translate(0, 0, -0.5);
  const lmat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const lines = new THREE.InstancedMesh(lgeo, lmat, MAXL);
  lines.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lines.frustumCulled = false; lines.renderOrder = 13;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < MAXL; i++) lines.setMatrixAt(i, zero);
  scene.add(lines);
  const LS = Array.from({ length: MAXL }, () => ({ life: 0, off: new THREE.Vector3(), len: 1 }));
  const rnd = rng(17), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const cameraOffset = new THREE.Vector3(), last = new THREE.Vector3(), vel = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  let plane = null, t = 0, acc = 0, li = 0, shakeT = 9;

  /** start on a plane Object3D (its -Z or +Z is irrelevant: direction comes from its motion) */
  function follow(obj) {
    plane = obj; t = 0; acc = 0; shakeT = 0; last.copy(obj.position); vel.set(0, 0, 0);
    dust.emit(Math.round(P.dust * 0.5), obj.position, { speed: [1.5, 4], spread: 1.4, size: [0.8, 1.5], grow: 2.2, life: [0.6, 1.1], color: P.dustColor, jitter: 2 });
  }
  function update(dt) {
    t += dt;
    if (plane && t < P.duration && dt > 0) {
      vel.subVectors(plane.position, last).divideScalar(dt); last.copy(plane.position);
      const speed = vel.length();
      if (speed > 0.01) fwd.copy(vel).normalize(); else fwd.set(0, 0, 1).applyQuaternion(plane.quaternion);
      right.crossVectors(fwd, _up).normalize();
      acc += dt;
      while (acc > 0.05) {                                             // 20 emissions / s
        acc -= 0.05;
        if (plane.position.y < 1.5) dust.emit(Math.ceil(P.dust / 20), plane.position, { speed: [0.5, 2], spread: 1.5, size: [0.6, 1.2], grow: 2.5, life: [0.5, 0.9], color: P.dustColor, jitter: 1.2 });
        if (P.contrail && plane.position.y > 0.6)
          for (const sgn of [-1, 1]) trail.emit(1, p.copy(plane.position).addScaledVector(right, sgn * P.wingSpan * 0.5), { speed: [0, 0.2], size: [0.35, 0.45], grow: 2.5, life: [0.9, 1.3], color: 0xffffff, alpha: 0.8 });
        for (let k = 0; k < Math.ceil(P.speedLines / 20); k++) {
          const l = LS[li]; li = (li + 1) % MAXL;
          l.life = 0.25; l.len = P.lineLength * (0.6 + rnd() * 0.8);
          l.off.set((rnd() - 0.5) * 4, (rnd() - 0.2) * 2.2, (rnd() - 0.5) * 4);
        }
      }
    }
    // speed lines: ride with the plane, oriented along -velocity, shrink out
    if (plane) q.setFromUnitVectors(_z, fwd);
    for (let i = 0; i < MAXL; i++) {
      const l = LS[i];
      if (l.life <= 0) { lines.setMatrixAt(i, zero); continue; }
      l.life -= dt; const k = Math.max(0, l.life / 0.25);
      p.copy(plane.position).add(l.off).addScaledVector(fwd, -l.len * (1 - k) * 0.5);
      lines.setMatrixAt(i, m.compose(p, q, s.set(k, k, l.len * k)));
    }
    lines.instanceMatrix.needsUpdate = true;
    // camera nudge: damped spring kick (strong at release, gone after ~0.6 s)
    shakeT += dt;
    const a = P.shake * Math.exp(-shakeT * 6);
    cameraOffset.set(Math.sin(shakeT * 47) * a, Math.sin(shakeT * 61 + 1) * a * 0.6, Math.sin(shakeT * 53 + 2) * a * 0.4);
    dust.update(dt); trail.update(dt);
  }
  return { follow, update, cameraOffset, params: P, get busy() { return t < P.duration || dust.alive > 0 || trail.alive > 0; },
    dispose() { scene.remove(lines); lgeo.dispose(); lmat.dispose(); lines.dispose(); dust.dispose(); trail.dispose(); } };
}
const _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);
