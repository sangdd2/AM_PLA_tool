// Fuel hose stream + radial gauge over the plane (events fuel_start -> fuel_done). The hose is a bezier tube whose shader scrolls
// glossy liquid pulses toward the plane and grows from the nozzle on start; the gauge is a camera-facing ring that fills clockwise
// red -> yellow -> green (setProgress = PABoardingGate.Progress) and pops + sparkles when full. 2 draw calls + sparks.
import * as THREE from 'three';
import { EASE, params, createSparks } from './core.js';

const L = (vi, en) => ({ vi, en });
export const DEFAULTS = {
  color: { value: '#ffb21e', label: L('Màu xăng', 'Fuel colour') },
  flowSpeed: { value: 2.2, min: 0, max: 8, step: 0.1, label: L('Tốc độ chảy', 'Flow speed') },
  pulses: { value: 7, min: 1, max: 20, step: 1, label: L('Số nhịp trên ống', 'Pulses on the hose') },
  width: { value: 0.28, min: 0.04, max: 0.5, step: 0.01, label: L('Độ dày ống', 'Stream width (m)') },
  arc: { value: 1.6, min: 0, max: 6, step: 0.1, label: L('Độ cong', 'Arc height (m)') },
  gaugeSize: { value: 2.6, min: 0.4, max: 4, step: 0.1, label: L('Cỡ đồng hồ', 'Gauge size (m)') },
  gaugeOffsetY: { value: 3.2, min: 0, max: 12, step: 0.1, label: L('Độ cao đồng hồ', 'Gauge height (m)') },
  donePop: { value: true, label: L('Nảy + lấp lánh khi đầy', 'Pop + sparkle when full') },
};
export const BUDGET = { drawCalls: 3, triangles: 2200, particles: 64, note: 'one tube rebuilt only on start(); per frame = 3 uniforms' };

const TUBE_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TUBE_FS = `varying vec2 vUv; uniform float uTime, uGrow, uPulses, uAlpha; uniform vec3 uColor;
void main(){ if (vUv.x > uGrow) discard;
  float w = fract(vUv.x * uPulses - uTime); float pulse = smoothstep(0.0, 0.25, w) * (1.0 - smoothstep(0.55, 1.0, w));
  float rim = pow(abs(vUv.y - 0.5) * 2.0, 3.0);                                 // darker edge, bright core = round look
  vec3 c = mix(uColor * 0.7, vec3(1.0, 0.97, 0.8), pulse * 0.55) * (1.0 - rim * 0.45);
  gl_FragColor = vec4(c, uAlpha * (0.75 + pulse * 0.25)); }`;
const RING_VS = TUBE_VS;
const RING_FS = `varying vec2 vUv; uniform float uP, uPop;
void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0 || r < 0.62) discard;
  float a = fract(atan(p.x, p.y) / 6.2831853 + 1.0);                            // 0 at 12 o'clock, clockwise
  vec3 col = uP < 0.5 ? mix(vec3(1.0, 0.25, 0.2), vec3(1.0, 0.85, 0.2), uP * 2.0) : mix(vec3(1.0, 0.85, 0.2), vec3(0.35, 1.0, 0.35), uP * 2.0 - 1.0);
  float edge = smoothstep(1.0, 0.95, r) * smoothstep(0.62, 0.67, r);
  vec3 c = a < uP ? col + uPop * 0.6 : vec3(0.08, 0.1, 0.16);
  gl_FragColor = vec4(c, edge * (a < uP ? 1.0 : 0.55)); }`;

export function create(scene, opts = {}) {
  const P = params(DEFAULTS, opts);
  const tubeMat = new THREE.ShaderMaterial({ vertexShader: TUBE_VS, fragmentShader: TUBE_FS, transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uPulses: { value: P.pulses }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(P.color).convertLinearToSRGB() } } });
  const ringMat = new THREE.ShaderMaterial({ vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uP: { value: 0 }, uPop: { value: 0 } } });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMat);
  ring.visible = false; ring.renderOrder = 20; scene.add(ring);
  const sparks = createSparks(scene, { max: 64, gravity: -6 });
  let tube = null, state = 'idle', t = 0, progress = 0, popT = 0, gaugePos = new THREE.Vector3();

  /** from: nozzle (world), to: plane tank (world), gauge: world point the gauge floats above (default = to) */
  function start(from, to, gauge = to) {
    if (tube) { scene.remove(tube); tube.geometry.dispose(); }
    const mid = from.clone().lerp(to, 0.5); mid.y += P.arc;
    tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone()), 40, P.width, 8, false), tubeMat);
    tube.renderOrder = 9; scene.add(tube);
    gaugePos.copy(gauge); gaugePos.y += P.gaugeOffsetY;
    state = 'run'; t = 0; progress = 0; popT = 0; ring.visible = true;
  }
  const setProgress = (p) => { progress = Math.max(0, Math.min(1, p)); };
  /** fuel_done: stream retracts, gauge pops green and fades */
  function stop() { if (state !== 'run') return; state = 'done'; t = 0; progress = 1; if (P.donePop) sparks.emit(18, gaugePos, { speed: [2, 5], size: [0.2, 0.4], life: [0.4, 0.8], colors: [0x7cff6b, 0xffffff, 0xfff3a0] }); }
  function update(dt, camera) {
    tubeMat.uniforms.uTime.value += dt * P.flowSpeed;
    t += dt;
    if (state === 'run') { tubeMat.uniforms.uGrow.value = EASE.outCubic(Math.min(1, t / 0.35)); tubeMat.uniforms.uAlpha.value = 1; }
    else if (state === 'done') {
      tubeMat.uniforms.uGrow.value = 1 - EASE.inQuad(Math.min(1, t / 0.3));
      popT = Math.min(1, t / 0.7);
      if (t > 1.0) { state = 'idle'; ring.visible = false; if (tube) tube.visible = false; }
    }
    ringMat.uniforms.uP.value += (progress - ringMat.uniforms.uP.value) * Math.min(1, dt * 10);   // smooth fill
    ringMat.uniforms.uPop.value = state === 'done' ? Math.sin(popT * Math.PI) : 0;
    if (ring.visible) {
      const s = P.gaugeSize * (state === 'done' ? 1 + 0.35 * Math.sin(Math.min(1, t / 0.25) * Math.PI) - 0.9 * EASE.inBack(Math.max(0, (t - 0.6) / 0.4)) : EASE.outBack(Math.min(1, t / 0.3)));
      ring.position.copy(gaugePos); ring.scale.setScalar(Math.max(0.0001, s));
      if (camera) ring.quaternion.copy(camera.quaternion);
    }
    sparks.update(dt);
  }
  return { start, setProgress, stop, update, params: P, get state() { return state; },
    dispose() { if (tube) { scene.remove(tube); tube.geometry.dispose(); } scene.remove(ring); ring.geometry.dispose(); ringMat.dispose(); tubeMat.dispose(); sparks.dispose(); } };
}
