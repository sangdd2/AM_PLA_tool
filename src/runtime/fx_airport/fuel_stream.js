// Animated fuel hose and completion sparks. PlaneButton displays refuelling progress.
import * as THREE from 'three';
import { EASE, params, createSparks } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  color: { value: '#ffb21e', label: L('Màu xăng', 'Fuel colour') },
  flowSpeed: { value: 2.2, min: 0, max: 8, step: 0.1, label: L('Tốc độ chảy', 'Flow speed') },
  pulses: { value: 7, min: 1, max: 20, step: 1, label: L('Số nhịp trên ống', 'Pulses on the hose') },
  width: { value: 0.28, min: 0.04, max: 0.5, step: 0.01, label: L('Độ dày ống', 'Stream width (m)') },
  arc: { value: 1.6, min: 0, max: 6, step: 0.1, label: L('Độ cong', 'Arc height (m)') },
  donePop: { value: true, label: L('Lấp lánh khi đầy', 'Sparkle when full') },
};
export const BUDGET = { drawCalls: 2, triangles: 2200, particles: 64, note: 'one tube rebuilt only on start(); per frame = 3 uniforms' };

const TUBE_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TUBE_FS = `varying vec2 vUv; uniform float uTime, uGrow, uPulses, uAlpha; uniform vec3 uColor;
void main(){ if (vUv.x > uGrow) discard;
  float w = fract(vUv.x * uPulses - uTime); float pulse = smoothstep(0.0, 0.25, w) * (1.0 - smoothstep(0.55, 1.0, w));
  float rim = pow(abs(vUv.y - 0.5) * 2.0, 3.0);                                 // darker edge, bright core = round look
  vec3 c = mix(uColor * 0.7, vec3(1.0, 0.97, 0.8), pulse * 0.55) * (1.0 - rim * 0.45);
  gl_FragColor = vec4(c, uAlpha * (0.75 + pulse * 0.25)); }`;
export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts);
  const tubeMat = new THREE.ShaderMaterial({ vertexShader: TUBE_VS, fragmentShader: TUBE_FS, transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uPulses: { value: P.pulses }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(P.color).convertLinearToSRGB() } } });
  const sparks = createSparks(scene, { max: 64, gravity: -6 });
  let tube = null, state = 'idle', t = 0, sparkPos = new THREE.Vector3();

  /** from: nozzle (world), to: plane tank (world), origin: completion spark position (default = to) */
  function start(from, to, origin = to) {
    if (tube) { scene.remove(tube); tube.geometry.dispose(); }
    const mid = from.clone().lerp(to, 0.5); mid.y += P.arc;
    tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone()), 40, P.width, 8, false), tubeMat);
    tube.renderOrder = 9; scene.add(tube);
    sparkPos.copy(origin); sparkPos.y += 3.2;
    state = 'run'; t = 0;
  }
  /** fuel_done: stream retracts and sparks fade */
  function stop() { if (state !== 'run') return; state = 'done'; t = 0; if (P.donePop) sparks.emit(18, sparkPos, { speed: [2, 5], size: [0.2, 0.4], life: [0.4, 0.8], colors: [0x7cff6b, 0xffffff, 0xfff3a0] }); }
  function update(dt) {
    tubeMat.uniforms.uTime.value += dt * P.flowSpeed;
    t += dt;
    if (state === 'run') { tubeMat.uniforms.uGrow.value = EASE.outCubic(Math.min(1, t / 0.35)); tubeMat.uniforms.uAlpha.value = 1; }
    else if (state === 'done') {
      tubeMat.uniforms.uGrow.value = 1 - EASE.inQuad(Math.min(1, t / 0.3));
      if (t > 1.0) { state = 'idle'; if (tube) tube.visible = false; }
    }
    sparks.update(dt);
  }
  return { start, stop, update, params: P, get state() { return state; },
    dispose() { if (tube) { scene.remove(tube); tube.geometry.dispose(); } tubeMat.dispose(); sparks.dispose(); } };
}
