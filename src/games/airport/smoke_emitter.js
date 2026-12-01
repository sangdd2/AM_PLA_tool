// CPU particle emitter for VFX_Smoke_Washing.prefab (Unity: 3 ParticleSystems "VFX_Smoke_Washing", "Ball", "explode"; docs/MAP4.md "Khoi son").
// Stateless: every particle is a pure function of (source.t0 + index, t), so it follows the sim/preview clock and seeks without breaking.
// 3 draw calls for ALL sources (one InstancedBufferGeometry quad mesh per system), no render target, no network; textures embedded (smoke_tex.js).
import { SMOKE_TEX } from './smoke_tex.js';

const hash = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const lerp = (a, b, u) => a + (b - a) * u;
const SIZE_BOOST = 1.25; // owner asked for 2.5x larger smoke than the first port (which was 2x): keep the on-screen size
const G = 9.81;
// Unity values read from the prefab YAML; S = emitter scale (hierarchy scaling mode, local simulation space) multiplies size, speed and shape.
const SMOKE = { life: [1, 2], rate: 2.5, speed: [0.2, 0.5], size: [4, 6], rot: [0, 6.283185], grav: 0, tiles: 2,
  // colorOverLifetime alpha keys (time, a): 0->0, 0.295->0.6, 0.725->0.6157, 1->0; sizeOverLifetime 0.504 -> 1
  alpha: (u) => (u < 0.295 ? 0.6 * u / 0.295 : u < 0.725 ? lerp(0.6, 0.6157, (u - 0.295) / 0.43) : 0.6157 * (1 - (u - 0.725) / 0.275)), grow: (u) => lerp(0.504, 1, u) };
const BALL = { life: [1, 3], rate: 2, speed: [1, 3], size: [1, 2.5], grav: -0.2, alpha: () => 0.38431373 }; // startColor alpha 0.384, no over-lifetime modules
const BURST = { n: 5, life: [0.1, 0.2], speed: [2, 3], size: [0.1, 0.3], radius: 2, lengthScale: 2, velScale: 0.2 }; // sub-emitter on Ball death, sphere surface, alpha 1->0, size 1->0, additive stretched
const CAP = { smoke: 10, ball: 13, burst: 5 * 4 };

const VS = `attribute vec3 aPos; attribute vec3 aVel; attribute vec2 aSize; attribute float aRot; attribute vec4 aCol; attribute float aFrame;
uniform float uStretch, uTiles, uFlip; varying vec2 vUv; varying vec4 vCol;
void main(){ vec4 mv = modelViewMatrix * vec4(aPos, 1.0); vec2 c = position.xy, off;
  if (uStretch > 0.5) { vec2 d = (modelViewMatrix * vec4(aVel, 0.0)).xy; float l = length(d); d = l > 1e-5 ? d / l : vec2(1.0, 0.0); off = d * c.x * aSize.y + vec2(-d.y, d.x) * c.y * aSize.x; }
  else { float cs = cos(aRot), sn = sin(aRot); off = vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y) * aSize.x; }
  mv.xy += off; gl_Position = projectionMatrix * mv;
  vec2 q = uv; if (uFlip > 0.5) q.x = 1.0 - q.x; float col = mod(aFrame, uTiles), row = floor(aFrame / uTiles);
  vUv = vec2(q.x + col, q.y + (uTiles - 1.0 - row)) / uTiles; vCol = aCol; }`;
const FS = `uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb * vCol.rgb, t.a * vCol.a); }`;

export function createSmokeEmitter({ THREE, scene, maxSources = 8 }) {
  const mkTex = (b64) => {
    const img = globalThis.Image && globalThis.document ? new globalThis.Image() : null;
    if (!img) return new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.NoColorSpace;
    img.onload = () => { tex.needsUpdate = true; };
    img.src = `data:image/webp;base64,${b64}`;
    return tex;
  };
  const mkSys = (cap, tex, { tiles = 1, stretch = 0, flip = 0, additive = false, order }) => {
    const base = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    const n = cap * maxSources, A = {};
    for (const [k, sz] of [['aPos', 3], ['aVel', 3], ['aSize', 2], ['aRot', 1], ['aCol', 4], ['aFrame', 1]]) {
      A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * sz), sz); A[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, A[k]);
    }
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { map: { value: tex }, uStretch: { value: stretch }, uTiles: { value: tiles }, uFlip: { value: flip } } });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; scene.add(mesh);
    return { mesh, A, n: 0, cap: n, tex };
  };
  const sm = mkSys(CAP.smoke, mkTex(SMOKE_TEX.cloud), { tiles: 2, order: 20 });
  const ba = mkSys(CAP.ball, mkTex(SMOKE_TEX.ball), { order: 21 });
  const bu = mkSys(CAP.burst, mkTex(SMOKE_TEX.ray), { stretch: 1, flip: 1, additive: true, order: 22 });
  const put = (s, pos, vel, w, l, rot, r, g, b, a, frame) => {
    if (s.n >= s.cap) return;
    const i = s.n++, A = s.A;
    A.aPos.setXYZ(i, pos[0], pos[1], pos[2]); A.aVel.setXYZ(i, vel[0], vel[1], vel[2]); A.aSize.setXY(i, w, l); A.aRot.setX(i, rot); A.aCol.setXYZW(i, r, g, b, a); A.aFrame.setX(i, frame);
  };
  // random unit direction from 3 hashes (Unity sphere shape: velocity points away from the centre)
  const dirOf = (h1, h2) => { const z = 2 * h1 - 1, a = 6.283185 * h2, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; };
  // enumerate emitted particles of a continuous system: spawn time ts, age, life, random seeds
  const each = (C, src, t, fn, tail = 0) => {
    const el = t - src.t0, k1 = Math.floor(el * C.rate), k0 = Math.max(0, Math.floor((el - C.life[1] - tail) * C.rate) - 1);
    for (let k = k0; k <= k1; k++) {
      const ts = src.t0 + (k + hash(src.seed + k * 3.1 + 0.5)) / C.rate, age = t - ts;
      if (age < 0 || ts > src.t1) continue;
      const base = src.seed * 17 + k * 11, life = lerp(C.life[0], C.life[1], hash(base + 1));
      if (age < life + tail) fn(ts, age, age / life, life, base);
    }
  };
  return {
    // sources: [{ pos:[x,y,z] three space, S: emitter scale, t0, t1 (Infinity while painting), seed }]
    update(t, sources) {
      sm.n = ba.n = bu.n = 0;
      for (const src of sources) {
        const [px, py, pz] = src.pos, S = src.S;
        each(SMOKE, src, t, (ts, age, u, life, b) => {
          const d = dirOf(hash(b + 2), hash(b + 3)), r = Math.cbrt(hash(b + 4)) * S, v = lerp(...SMOKE.speed, hash(b + 5)) * S;
          const w = lerp(...SMOKE.size, hash(b + 6)) * S * SMOKE.grow(u) * SIZE_BOOST;
          put(sm, [px + d[0] * (r + v * age), py + d[1] * (r + v * age), pz + d[2] * (r + v * age)], [0, 0, 0], w, w, lerp(...SMOKE.rot, hash(b + 7)), 1, 1, 1, SMOKE.alpha(u), Math.floor(hash(b + 8) * 3.9999));
        });
        each(BALL, src, t, (ts, age, u, life, b) => {
          const d = dirOf(hash(b + 2), hash(b + 3)), r = Math.cbrt(hash(b + 4)) * S, v = lerp(...BALL.speed, hash(b + 5)) * S;
          const pos = (a) => [px + d[0] * (r + v * a), py + d[1] * (r + v * a) + 0.5 * -BALL.grav * G * a * a, pz + d[2] * (r + v * a)];
          const w = lerp(...BALL.size, hash(b + 6)) * S * SIZE_BOOST;
          if (age < life) put(ba, pos(age), [0, 0, 0], w, w, 0, 1, 1, 1, BALL.alpha(u), 0); // gravityModifier < 0 accelerates upward
          else { // sub-emitter "explode" (type Death): burst at the Ball's death position
            const ad = age - life, o = pos(life);
            for (let j = 0; j < BURST.n; j++) {
              const e = b * 5 + j, bl = lerp(...BURST.life, hash(e + 1));
              if (ad >= bl) continue;
              const dd = dirOf(hash(e + 2), hash(e + 3)), sp = lerp(...BURST.speed, hash(e + 4)) * S, uu = ad / bl, w2 = lerp(...BURST.size, hash(e + 5)) * S * SIZE_BOOST * (1 - uu);
              const st = (BURST.radius * S + sp * ad); // surface start (radiusThickness 0) then outward
              put(bu, [o[0] + dd[0] * st, o[1] + dd[1] * st, o[2] + dd[2] * st], [dd[0] * sp, dd[1] * sp, dd[2] * sp], w2, w2 * BURST.lengthScale + sp * BURST.velScale, 0, 1, 1, 1, 1 - uu, 0);
            }
          }
        }, BURST.life[1]);
      }
      for (const s of [sm, ba, bu]) {
        s.mesh.visible = s.n > 0; s.mesh.geometry.instanceCount = s.n;
        for (const a of Object.values(s.A)) a.needsUpdate = true;
      }
    },
    stats: () => ({ smoke: sm.n, ball: ba.n, burst: bu.n }),
    dispose() { for (const s of [sm, ba, bu]) { s.mesh.removeFromParent(); s.mesh.geometry.dispose(); s.mesh.material.dispose(); s.tex.dispose(); } },
  };
}
