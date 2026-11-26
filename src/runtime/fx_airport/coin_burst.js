// Cash (banknote) burst -> arc to the wallet (events cash_spawn -> cash_collect). Port of PAMoneyWalletUI.PlayCoinFly in world space:
// each coin jumps out to a random point in a disk (explode), punches, waits, then flies (InBack) to target() and calls onArrive.
// One InstancedMesh (flat green banknote, 1 draw call) + sparkles on arrival. target() returns a world point (e.g. the HUD coin icon
// unprojected at 2 m in front of the camera), so coins visibly fly into the wallet.
import * as THREE from 'three';
import { EASE, params, rng, createSparks } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  count: { value: 10, min: 1, max: 30, step: 1, label: L('Số tờ tiền', 'Banknotes') },              // Unity coinCount 10
  radius: { value: 2.2, min: 0.5, max: 6, step: 0.1, label: L('Bán kính bung', 'Burst radius (m)') },
  jumpPower: { value: 2.0, min: 0, max: 6, step: 0.1, label: L('Độ nảy', 'Jump height (m)') },
  explodeDuration: { value: 0.35, min: 0.1, max: 1, step: 0.05, label: L('Thời gian bung', 'Burst time (s)') },
  delayBeforeFly: { value: 0.15, min: 0, max: 1, step: 0.05, label: L('Chờ trước khi bay', 'Hold (s)') },
  flyDuration: { value: 0.6, min: 0.2, max: 1.5, step: 0.05, label: L('Thời gian bay', 'Fly time (s)') },
  stagger: { value: 0.03, min: 0, max: 0.2, step: 0.01, label: L('Lệch nhịp', 'Stagger (s)') },
  coinSize: { value: 0.9, min: 0.3, max: 2, step: 0.05, label: L('Cỡ tờ tiền', 'Note size (m)') },
  spin: { value: 9, min: 0, max: 30, step: 1, label: L('Tốc độ xoay', 'Spin (rad/s)') },
  sparkle: { value: true, label: L('Lấp lánh khi tới ví', 'Sparkle on arrival') },
  color: { value: '#ffffff', label: L('Sắc tiền (trắng = xanh Unity)', 'Cash tint (white = Unity green)') },
};
export const BUDGET = { drawCalls: 2, maxInstances: 60, particles: 120, note: 'no allocation per frame; ~0.05 ms CPU for 30 coins' };

// small procedural banknote (64x36, no asset): green note, light frame, seal, bundle band feel via the stripe
function noteTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d');
  g.fillStyle = '#4fae3a'; g.fillRect(0, 0, 64, 36); g.strokeStyle = '#a6e38a'; g.lineWidth = 2; g.strokeRect(4, 4, 56, 28);
  g.fillStyle = '#c9f2a8'; g.beginPath(); g.arc(32, 18, 9, 0, 7); g.fill();
  g.fillStyle = '#2f8a2b'; g.fillRect(30, 12, 4, 12); g.fillStyle = '#ffc83a'; g.fillRect(0, 15, 6, 6); g.fillRect(58, 15, 6, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts), MAX = 60;
  const geo = new THREE.BoxGeometry(1, 0.1, 0.55);
  const mat = new THREE.MeshStandardMaterial({ color: P.color, map: noteTexture(), metalness: 0.05, roughness: 0.6, emissive: new THREE.Color('#2f8a2b'), emissiveIntensity: 0.25 });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = 12;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, zero);
  scene.add(mesh);
  const sparks = createSparks(scene, { max: 128, gravity: -4 });
  const rnd = rng(3), coins = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let slot = 0;

  /** burst at a world point; target: () => Vector3 (read every frame), onArrive(i, n) per coin (counter bump / sound) */
  function burst(origin, { target, onArrive, count = P.count } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * P.radius;
      coins.push({ i: slot, n: count, k: i, t: -i * P.stagger, o: origin.clone(), x: new THREE.Vector3(origin.x + Math.cos(a) * r, origin.y + 0.4, origin.z + Math.sin(a) * r),
        tilt: (rnd() - 0.5) * 1.2, from: new THREE.Vector3(), target, onArrive, spin: (rnd() * 0.5 + 0.75) * P.spin });
      slot = (slot + 1) % MAX;
    }
  }
  const T1 = () => P.explodeDuration, T2 = () => P.explodeDuration + 0.2 + P.delayBeforeFly, T3 = () => T2() + P.flyDuration;
  function update(dt) {
    for (let j = coins.length - 1; j >= 0; j--) {
      const c = coins[j]; c.t += dt;
      if (c.t < 0) continue;
      let sc = P.coinSize;
      if (c.t < T1()) {                                              // explode: jump arc + OutBack scale
        const k = c.t / T1(), ke = EASE.outQuad(k);
        p.lerpVectors(c.o, c.x, ke); p.y += Math.sin(Math.PI * k) * P.jumpPower; sc *= EASE.outBack(k);
      } else if (c.t < T2()) {                                       // punch + hold
        const k = (c.t - T1()) / 0.2;
        p.copy(c.x); sc *= 1 + (k < 1 ? Math.sin(k * Math.PI * 3) * 0.15 * (1 - k) : 0);
        c.from.copy(c.x);
      } else {                                                      // fly to the wallet (InBack)
        const k = Math.min(1, (c.t - T2()) / P.flyDuration), ke = EASE.inBack(k), tg = c.target ? c.target() : c.o;
        p.lerpVectors(c.from, tg, ke); sc *= 1 - 0.5 * EASE.inQuad(k);   // shrinks into the icon (it nears the camera, so it still reads bigger)
        if (k >= 1) {
          if (P.sparkle) sparks.emit(4, tg, { speed: [1, 3], size: [0.15, 0.3], life: [0.25, 0.45], colors: [0xfff3a0, 0xffd34d, 0xffffff] });
          if (c.onArrive) c.onArrive(c.k, c.n);
          mesh.setMatrixAt(c.i, zero); coins.splice(j, 1); continue;
        }
      }
      q.setFromEuler(e.set(c.tilt, c.t * c.spin, 0));
      mesh.setMatrixAt(c.i, m.compose(p, q, s.set(sc, sc, sc)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    sparks.update(dt);
  }
  return { burst, update, get busy() { return coins.length > 0 || sparks.alive > 0; }, params: P,
    dispose() { scene.remove(mesh); geo.dispose(); if (mat.map) mat.map.dispose(); mat.dispose(); mesh.dispose(); sparks.dispose(); } };
}
