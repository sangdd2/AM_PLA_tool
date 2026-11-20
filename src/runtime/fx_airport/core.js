// fx_airport core (owner UI/AUDIO/FX, docs/FX_PLAN.md): pooled sparks (one THREE.Points, soft round sprite drawn in the shader)
// and confetti (one InstancedMesh). No textures, no per-frame allocation, one draw call each.
import * as THREE from 'three';

export const EASE = {
  linear: (t) => t, outQuad: (t) => t * (2 - t), inQuad: (t) => t * t, outCubic: (t) => 1 - (1 - t) ** 3,
  inBack: (t) => 2.70158 * t * t * t - 1.70158 * t * t, outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  outElastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1),
};
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** studio params: DEFAULTS = {key: {value, min, max, step, label}} -> plain {key: value} merged with opts */
export const params = (defaults, opts = {}) => Object.fromEntries(Object.entries(defaults).map(([k, d]) => [k, opts[k] ?? d.value]));
// deterministic random (repeatable screenshots / tests)
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const SPARK_VS = `attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale; uniform float uOrtho;
void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uOrtho > 0.5 ? aSize * uScale : aSize * uScale / max(0.001, -mv.z); gl_Position = projectionMatrix * mv; }`;
const SPARK_FS = `varying vec4 vColor; uniform float uSoft;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard;
  float a = mix(1.0 - smoothstep(0.75, 1.0, d), (1.0 - d) * (1.0 - d), uSoft); gl_FragColor = vec4(vColor.rgb, vColor.a * a); }`;

/** sparks / dust / droplets. emit(n, origin, o) o = {dir, spread(rad), speed:[a,b], up, color|colors, size:[a,b], grow, life:[a,b], gravity, drag} */
export function createSparks(scene, { max = 256, additive = true, soft = true, gravity = -9.8, drag = 1.2, seed = 7 } = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
  const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max), s0 = new Float32Array(max), s1 = new Float32Array(max), g = new Float32Array(max), dr = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({ vertexShader: SPARK_VS, fragmentShader: SPARK_FS, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: { value: 400 }, uOrtho: { value: 0 }, uSoft: { value: soft ? 1 : 0 } } });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 10;
  pts.onBeforeRender = (r, s, cam) => {
    const h = r.getDrawingBufferSize(_v2).y * pts.matrixWorld.getMaxScaleOnAxis();   // sizes are in local units (scaled FX root)
    if (cam.isOrthographicCamera) { mat.uniforms.uOrtho.value = 1; mat.uniforms.uScale.value = (h * cam.zoom) / (cam.top - cam.bottom); }
    else { mat.uniforms.uOrtho.value = 0; mat.uniforms.uScale.value = h / (2 * Math.tan((cam.fov * Math.PI) / 360)); }
  };
  scene.add(pts);
  const rnd = rng(seed), c = new THREE.Color();
  let next = 0, alive = 0;
  const range = (v, d) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * rnd() : v ?? d);
  function emit(n, origin, o = {}) {
    const dir = o.dir || _up, spread = o.spread ?? Math.PI, cols = o.colors || [o.color ?? 0xffffff];
    for (let k = 0; k < n; k++) {
      const i = next; next = (next + 1) % max;
      // random direction inside a cone around dir
      const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * (1 - Math.cos(spread)));
      _a.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      _q.setFromUnitVectors(_up, _b.copy(dir).normalize()); _a.applyQuaternion(_q);
      const sp = range(o.speed, 3);
      vel[i * 3] = _a.x * sp; vel[i * 3 + 1] = _a.y * sp + (o.up || 0); vel[i * 3 + 2] = _a.z * sp;
      const jr = o.jitter || 0;
      pos[i * 3] = origin.x + (rnd() - 0.5) * jr; pos[i * 3 + 1] = origin.y + (rnd() - 0.5) * jr * 0.3; pos[i * 3 + 2] = origin.z + (rnd() - 0.5) * jr;
      // raw ShaderMaterial output (no colorspace chunk): store sRGB values
      c.set(cols[(rnd() * cols.length) | 0]).convertLinearToSRGB(); col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = o.alpha ?? 1;
      s0[i] = range(o.size, 0.3); s1[i] = s0[i] * (o.grow ?? 0.2);
      maxLife[i] = life[i] = range(o.life, 0.8); g[i] = o.gravity ?? gravity; dr[i] = o.drag ?? drag;
    }
    alive = Math.min(max, alive + n);
  }
  function update(dt) {
    if (!alive) return;
    let any = 0;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) { size[i] = 0; continue; }
      life[i] -= dt; any++;
      const t = 1 - Math.max(0, life[i]) / maxLife[i], k = Math.exp(-dr[i] * dt);
      vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k + g[i] * dt; vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] = life[i] > 0 ? s0[i] + (s1[i] - s0[i]) * t : 0;
      col[i * 4 + 3] = life[i] > 0 ? Math.min(1, (1 - t) * 1.6) : 0;
    }
    alive = any;
    geo.attributes.position.needsUpdate = geo.attributes.aColor.needsUpdate = geo.attributes.aSize.needsUpdate = true;
  }
  return { points: pts, emit, update, get alive() { return alive; }, dispose() { scene.remove(pts); geo.dispose(); mat.dispose(); } };
}

/** confetti: tumbling coloured cards. burst(n, origin, o) o = {dir, spread, speed:[a,b], colors, size, life:[a,b]} */
export function createConfetti(scene, { max = 160, seed = 11 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 0.55);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = 11; mesh.count = max;
  mesh.setColorAt(0, new THREE.Color()); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const P = new Float32Array(max * 3), V = new Float32Array(max * 3), A = new Float32Array(max * 3), W = new Float32Array(max * 3), L = new Float32Array(max), S = new Float32Array(max), ML = new Float32Array(max);
  const rnd = rng(seed), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < max; i++) mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
  scene.add(mesh);
  let next = 0, alive = 0;
  const COLORS = [0xff4d6d, 0xffc93c, 0x3ccfff, 0x7cff6b, 0xb06bff, 0xffffff];
  function burst(n, origin, o = {}) {
    const dir = o.dir || _up, spread = o.spread ?? 0.7, cols = o.colors || COLORS, sz = o.size ?? 0.35;
    for (let k = 0; k < n; k++) {
      const i = next; next = (next + 1) % max;
      const th = rnd() * Math.PI * 2, ph = rnd() * spread;
      _a.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)).applyQuaternion(_q.setFromUnitVectors(_up, _b.copy(dir).normalize()));
      const sp = Array.isArray(o.speed) ? o.speed[0] + (o.speed[1] - o.speed[0]) * rnd() : o.speed ?? 9;
      P[i * 3] = origin.x; P[i * 3 + 1] = origin.y; P[i * 3 + 2] = origin.z;
      V[i * 3] = _a.x * sp; V[i * 3 + 1] = _a.y * sp; V[i * 3 + 2] = _a.z * sp;
      for (let j = 0; j < 3; j++) { A[i * 3 + j] = rnd() * 6.28; W[i * 3 + j] = (rnd() - 0.5) * 14; }
      ML[i] = L[i] = Array.isArray(o.life) ? o.life[0] + (o.life[1] - o.life[0]) * rnd() : o.life ?? 2.2; S[i] = sz * (0.7 + rnd() * 0.6);
      mesh.setColorAt(i, c.set(cols[(rnd() * cols.length) | 0]));
    }
    alive = Math.min(max, alive + n); mesh.instanceColor.needsUpdate = true;
  }
  function update(dt) {
    if (!alive) return;
    let any = 0;
    for (let i = 0; i < max; i++) {
      if (L[i] <= 0) continue;
      L[i] -= dt; any++;
      const k = Math.exp(-2.2 * dt);                                   // air drag: confetti floats down
      V[i * 3] = V[i * 3] * k + Math.sin(L[i] * 5 + i) * 1.5 * dt; V[i * 3 + 1] = V[i * 3 + 1] * k - 9.8 * 0.35 * dt; V[i * 3 + 2] *= k;
      for (let j = 0; j < 3; j++) { P[i * 3 + j] += V[i * 3 + j] * dt; A[i * 3 + j] += W[i * 3 + j] * dt; }
      const f = L[i] > 0 ? Math.min(1, L[i] / (ML[i] * 0.25)) * S[i] : 0;   // shrink out over the last quarter
      mesh.setMatrixAt(i, m.compose(p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), q.setFromEuler(e.set(A[i * 3], A[i * 3 + 1], A[i * 3 + 2])), s.set(f, f, f)));
    }
    alive = any; mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, burst, update, get alive() { return alive; }, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose(); } };
}

/** tiny tween runner for scale pops / hops on host objects (fixed pool, no closures per frame) */
export function createTweens(max = 32) {
  const T = [];
  return {
    add(dur, fn, delay = 0) { if (T.length < max) T.push({ t: -delay, dur, fn }); },
    update(dt) { for (let i = T.length - 1; i >= 0; i--) { const w = T[i]; w.t += dt; if (w.t < 0) continue; const k = Math.min(1, w.t / w.dur); w.fn(k); if (k >= 1) T.splice(i, 1); } },
    get busy() { return T.length > 0; }, clear() { T.length = 0; },
  };
}
/** elastic scale pop of any Object3D (unlock reveal, upgrade): from s0 to its current scale */
export function popScale(tweens, obj, { from = 0, dur = 0.6, delay = 0 } = {}) {
  const base = obj.scale.clone();
  obj.scale.multiplyScalar(from || 0.0001);
  tweens.add(dur, (k) => obj.scale.copy(base).multiplyScalar(from + (1 - from) * EASE.outElastic(k)), delay);
}

const _up = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _v2 = new THREE.Vector2();
