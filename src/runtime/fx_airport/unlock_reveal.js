// Unlock reveal (event unlock: parking slot / gate bought): ground shockwave ring, rising light pillar, confetti burst, sparkles,
// and an elastic scale pop of the unlocked object (pass it to play()). Replaces Unity's empty PAGateUIBridge.unlockEffect.
import * as THREE from 'three';
import { EASE, params, createSparks, createConfetti, createTweens, popScale } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  ringColor: { value: '#fff1a8', label: L('Màu vòng sóng', 'Shockwave colour') },
  ringRadius: { value: 7, min: 1, max: 20, step: 0.5, label: L('Bán kính sóng', 'Shockwave radius (m)') },
  pillar: { value: true, label: L('Cột sáng', 'Light pillar') },
  pillarHeight: { value: 14, min: 2, max: 40, step: 1, label: L('Độ cao cột sáng', 'Pillar height (m)') },
  confetti: { value: 60, min: 0, max: 160, step: 5, label: L('Số giấy pháo', 'Confetti pieces') },
  pop: { value: true, label: L('Nảy vật thể', 'Pop the object') },
  duration: { value: 1.2, min: 0.4, max: 3, step: 0.1, label: L('Thời gian', 'Duration (s)') },
};
export const BUDGET = { drawCalls: 4, particles: 60, confetti: 160, note: 'ring + pillar are 2 meshes reused for every unlock (one at a time)' };

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FS = `varying vec2 vUv; uniform float uT; uniform vec3 uColor;
void main(){ float r = length(vUv * 2.0 - 1.0); float w = 0.08 + 0.12 * (1.0 - uT);
  float a = smoothstep(uT - w, uT, r) * (1.0 - smoothstep(uT, uT + 0.02, r)); gl_FragColor = vec4(uColor, a * (1.0 - uT)); }`;
const PILLAR_FS = `varying vec2 vUv; uniform float uT; uniform vec3 uColor;
void main(){ float a = (1.0 - vUv.y) * (1.0 - vUv.y) * sin(3.14159 * uT) * (0.6 + 0.4 * sin(vUv.x * 6.2831 * 3.0 + uT * 20.0));
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.4), a); }`;

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts), color = new THREE.Color(P.ringColor).convertLinearToSRGB();   // raw shader output
  const ringMat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uColor: { value: color } } });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ringMat);
  const pilMat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: PILLAR_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uColor: { value: color } } });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.4, 1, 24, 1, true).translate(0, 0.5, 0), pilMat);
  ring.visible = pillar.visible = false; ring.renderOrder = pillar.renderOrder = 14;
  scene.add(ring, pillar);
  const sparks = createSparks(scene, { max: 96, gravity: -3, seed: 21 }), confetti = createConfetti(scene, { max: 160 }), tweens = createTweens();
  let t = 9;

  /** at: world point on the ground; obj: optional Object3D to pop in */
  function play(at, obj) {
    t = 0;
    ring.position.copy(at); ring.position.y += 0.05; ring.scale.setScalar(P.ringRadius); ring.visible = true;
    pillar.position.copy(at); pillar.scale.set(1.6, P.pillarHeight, 1.6); pillar.visible = P.pillar;
    if (P.confetti) confetti.burst(P.confetti, _p.copy(at).setY(at.y + 1), { speed: [7, 13], spread: 0.6 });
    sparks.emit(36, _p.copy(at).setY(at.y + 0.5), { speed: [3, 8], spread: 1.0, size: [0.25, 0.5], life: [0.5, 1], colors: [0xfff3a0, 0xffffff, 0xffd34d] });
    if (obj && P.pop) popScale(tweens, obj, { from: 0.2, dur: 0.7 });
  }
  function update(dt) {
    t += dt;
    const k = Math.min(1, t / P.duration);
    ringMat.uniforms.uT.value = EASE.outCubic(Math.min(1, t / (P.duration * 0.6)));
    pilMat.uniforms.uT.value = k;
    if (k >= 1) ring.visible = pillar.visible = false;
    sparks.update(dt); confetti.update(dt); tweens.update(dt);
  }
  return { play, update, params: P, get busy() { return t < P.duration || confetti.alive > 0; },
    dispose() { scene.remove(ring, pillar); ring.geometry.dispose(); pillar.geometry.dispose(); ringMat.dispose(); pilMat.dispose(); sparks.dispose(); confetti.dispose(); } };
}
const _p = new THREE.Vector3();
