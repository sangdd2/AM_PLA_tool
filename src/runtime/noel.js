// Noel (Christmas) decoration of Map_02_Noel. VIEW ONLY: the sim never reads level.noel (docs/MAP2_NOEL.md).
// world.js calls buildNoel() after every buildAll (snow, tree lights, building hats) and fillProp() for `noel:*` added nodes;
// the airport view calls decoratePlane() on every plane actor and blink() each frame.
import * as THREE from 'three';

export const NOEL_DEFAULTS = {
  enabled: true,
  snow: { enabled: true, count: 900, size: 2, speed: 16, wind: [3, 1], radius: 230, height: 150, alpha: 0.95 },
  trees: { enabled: true, star: true },
  buildings: { enabled: true },
  planes: { enabled: true },
  workers: { enabled: true },
  warm: { enabled: true, sun: 0xffb27a, sunIntensity: 0.9, ambient: 0xffc89a, ambientIntensity: 0.45 }, // warm light over the whole scene (view only)
};
/** level.noel -> merged config, or null when Noel is off for this level. */
export function noelConfig(level) {
  const n = level && level.noel;
  if (!n || n.enabled === false) return null;
  const out = {};
  for (const k of Object.keys(NOEL_DEFAULTS)) out[k] = k === 'enabled' ? true : (n[k] && n[k].enabled === false ? null : { ...NOEL_DEFAULTS[k], ...(n[k] || {}) });
  return out;
}

// ---- shared materials / geometry -----------------------------------------------------------------------------------
const LIGHT_COLORS = [0xff3030, 0x30ff50, 0xffd040, 0x40a0ff];
const lightMats = LIGHT_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
/** Blink the shared bulb materials (cheap: 4 colours). t in seconds. */
export function blink(t) {
  lightMats.forEach((m, i) => m.color.setHex(LIGHT_COLORS[i]).multiplyScalar(0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.7))));
}
const lam = (c, e = 0.3) => new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(e) });
const M = { red: lam(0xd8202a), white: lam(0xffffff, 0.6), green: lam(0x1f7a3a), gold: new THREE.MeshBasicMaterial({ color: 0xffd23c }), brown: lam(0x6b4423), orange: lam(0xff7a1a), black: lam(0x202020, 0) };
const G = {
  sphere: new THREE.SphereGeometry(1, 8, 6),
  star: new THREE.OctahedronGeometry(1, 0),
  cone: new THREE.ConeGeometry(0.5, 1, 12).translate(0, 0.5, 0),
  brim: new THREE.CylinderGeometry(0.6, 0.6, 0.16, 14).translate(0, 0.08, 0),
  box: new THREE.BoxGeometry(1, 1, 1),
};
const mesh = (g, m, parent, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
};
/** Santa hat, base diameter 1 and height 1 at the origin (pointing +y). */
function makeHat() {
  const g = new THREE.Group();
  const cone = mesh(G.cone, M.red, g, 0, 0.08);
  cone.rotation.z = 0.12;
  mesh(G.brim, M.white, g);
  mesh(G.sphere, M.white, g, -0.07, 1.05, 0, 0.14);
  return g;
}

// ---- hats -----------------------------------------------------------------------------------------------------------
const ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);
const meshesOf = (root, skip) => {
  const out = [];
  root.traverse((o) => { if (o.isMesh && o.visible && !(skip && skip.test(o.parent?.name || ''))) out.push(o); });
  return out;
};
const boxOf = (meshes) => {
  const b = new THREE.Box3();
  for (const m of meshes) { m.geometry.boundingBox || m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
  return b;
};
/** Put a hat on `parent` at world (x, topY(x,z), z); size = base diameter (world units). */
function placeHat(parent, meshes, x, z, box, size) {
  ray.set(new THREE.Vector3(x, box.max.y + 50, z), DOWN);
  const hit = ray.intersectObjects(meshes, false)[0];
  const y = hit ? hit.point.y : box.max.y;
  const hat = makeHat();
  parent.updateWorldMatrix(true, false);
  const world = new THREE.Matrix4().compose(new THREE.Vector3(x, y - size * 0.05, z), new THREE.Quaternion(), new THREE.Vector3(size, size * 0.9, size));
  hat.matrixAutoUpdate = false;
  hat.matrix.copy(new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(world));
  parent.add(hat);
  return hat;
}

// ---- building light strings ---------------------------------------------------------------------------------------
function hull(pts) { // Andrew monotone chain on [x, z]
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
const hullArea = (h) => { let a = 0; for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
const wireMat = new THREE.LineBasicMaterial({ color: 0x1f9a4a });
/** Blinking bulb string around the eaves of a building: the footprint hull of the widest slab in the upper part of its meshes. */
function lightRing(parent, ms, box) {
  const H = box.max.y - box.min.y, SL = 16, slabs = Array.from({ length: SL }, () => []);
  const v = new THREE.Vector3();
  for (const m of ms) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const k = Math.floor(((v.y - box.min.y) / H) * SL);
      if (k >= 0 && k < SL) slabs[k].push([v.x, v.z]);
    }
  }
  let best = null, bestA = 0, by = 0;
  for (let k = Math.ceil(SL * 0.3); k < Math.floor(SL * 0.9); k++) {
    if (slabs[k].length < 8) continue;
    const h = hull(slabs[k]), a = hullArea(h);
    if (h.length >= 3 && a > bestA * 1.02) { best = h; bestA = a; by = box.min.y + ((k + 0.5) / SL) * H; }
  }
  if (!best) return;
  const c = best.reduce((q, p) => [q[0] + p[0] / best.length, q[1] + p[1] / best.length], [0, 0]);
  const ring = best.map((p) => { const dx = p[0] - c[0], dz = p[1] - c[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (dx / l) * 0.4, p[1] + (dz / l) * 0.4]; });
  let perim = 0;
  for (let i = 0; i < ring.length; i++) { const q = ring[(i + 1) % ring.length]; perim += Math.hypot(q[0] - ring[i][0], q[1] - ring[i][1]); }
  const step = Math.max(2.2, perim / 140), pos = [];
  let carry = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]);
    for (let d = carry; d < len; d += step) pos.push([a[0] + ((q[0] - a[0]) * d) / len, a[1] + ((q[1] - a[1]) * d) / len]);
    carry = ((carry - len) % step + step) % step;
  }
  parent.updateWorldMatrix(true, false);
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  g.matrix.copy(parent.matrixWorld).invert(); // children are written in world coordinates
  const t = new THREE.Object3D(), by4 = [[], [], [], []];
  pos.forEach((p, i) => by4[i % 4].push(p));
  by4.forEach((list, c) => {
    const im = new THREE.InstancedMesh(G.sphere, lightMats[c], list.length);
    list.forEach((p, i) => { t.position.set(p[0], by, p[1]); t.scale.setScalar(0.5); t.updateMatrix(); im.setMatrixAt(i, t.matrix); });
    im.frustumCulled = false;
    g.add(im);
  });
  const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring.map((p) => new THREE.Vector3(p[0], by, p[1]))), wireMat);
  line.frustumCulled = false;
  g.add(line);
  parent.add(g);
}

// ---- planes ---------------------------------------------------------------------------------------------------------
/** Santa hat on the cockpit + red/green blinking wing-tip bulbs. `actor` = the plane Object3D (nose at -z, up +y). */
export function decoratePlane(actor, cfg) {
  if (!cfg || !cfg.planes) return;
  actor.updateMatrixWorld(true);
  const ms = meshesOf(actor);
  if (!ms.length) return;
  const box = boxOf(ms);
  const len = box.max.z - box.min.z, span = box.max.x - box.min.x;
  const cx = (box.min.x + box.max.x) / 2;
  placeHat(actor, ms, cx, box.min.z + len * 0.3, box, Math.min(len, span) * 0.22);
  // wing tips = the vertices with the extreme x
  const v = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
  let minX = Infinity, maxX = -Infinity;
  for (const m of ms) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      if (v.x < minX) { minX = v.x; lo.copy(v); }
      if (v.x > maxX) { maxX = v.x; hi.copy(v); }
    }
  }
  const inv = new THREE.Matrix4().copy(actor.matrixWorld).invert();
  planePattern(actor, ms, box, inv, len, span, cx);
  [[lo, 0], [hi, 1]].forEach(([w, k]) => { const l = w.clone().applyMatrix4(inv); mesh(G.sphere, lightMats[k], actor, l.x, l.y + len * 0.02, l.z, len * 0.035); });
}

/** Candy-cane stripes (red rings round the fuselage), a red bow on the nose and snow caps on wings/tail. Children of the actor, so they follow it. */
const SNOWM = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x666666 });
function planePattern(actor, ms, box, inv, len, span, cx) {
  const dn = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0), at = (x, y, z) => new THREE.Vector3(x, y, z);
  const hitY = (x, z, from, dir) => { ray.set(at(x, from, z), dir); const h = ray.intersectObjects(ms, false)[0]; return h ? h.point.y : null; };
  const loc = (v) => v.clone().applyMatrix4(inv);
  const top = (x, z) => hitY(x, z, box.max.y + 50, dn), bot = (x, z) => hitY(x, z, box.min.y - 50, up);
  // fuselage stripes
  [0.46, 0.56, 0.66].forEach((f) => {
    const z = box.min.z + len * f, t = top(cx, z), b = bot(cx, z);
    if (t == null || b == null) return;
    const r = loc(at(cx, (t + b) / 2, z));
    const ring = mesh(G2.ring, M.red, actor, r.x, r.y, r.z, (t - b) * 1.05, (t - b) * 1.05, (t - b) * 1.6);
    // torus lies in the xy plane = a ring round the z-axis fuselage
    ring.userData.noelPattern = 'stripe';
  });
  // bow on the top of the fuselage, behind the hat
  const zb = box.min.z + len * 0.4, tb = top(cx, zb);
  if (tb != null) {
    const p = loc(at(cx, tb, zb)), s = len * 0.05;
    [-1, 1].forEach((k) => { const w = mesh(G.sphere, M.red, actor, p.x + k * s * 1.1, p.y + s * 0.4, p.z, s * 1.1, s * 0.7, s * 0.8); w.userData.noelPattern = 'bow'; });
    mesh(G.sphere, M.gold, actor, p.x, p.y + s * 0.4, p.z, s * 0.5).userData.noelPattern = 'bow';
  }
  // snow caps: wings (both sides) + tail
  [[-0.3, 0.55], [0.3, 0.55], [-0.2, 0.55], [0.2, 0.55], [0, 0.92]].forEach(([fx, fz]) => {
    const x = cx + fx * span, z = box.min.z + len * fz, t = top(x, z);
    if (t == null) return;
    const p = loc(at(x, t, z)), s = len * 0.045;
    mesh(G.sphere, SNOWM, actor, p.x, p.y, p.z, s * 1.6, s * 0.4, s).userData.noelPattern = 'snow';
  });
}

// ---- snow -----------------------------------------------------------------------------------------------------------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** One draw call: instanced billboards falling inside a box that follows the point the camera looks at on the ground. */
function createSnow(s) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.PlaneGeometry(1, 1).getAttribute('position'));
  geo.setIndex(new THREE.PlaneGeometry(1, 1).getIndex());
  const r = rng(20261212), seed = new Float32Array(s.count * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = r();
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
  geo.instanceCount = s.count;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, size: { value: s.size }, speed: { value: s.speed }, radius: { value: s.radius },
      height: { value: s.height }, wind: { value: new THREE.Vector2(...s.wind) }, alpha: { value: s.alpha } },
    vertexShader: `attribute vec3 seed; uniform float time,size,speed,radius,height; uniform vec2 wind; uniform vec3 center; varying vec2 vUv; varying float vA;
      float wrap(float v, float c, float R){ return c + mod(v - c + R, 2.0*R) - R; }
      void main(){
        float fy = fract(seed.y - speed*time/height);
        vec3 p = vec3(wrap(seed.x*2.0*radius + wind.x*time + sin(time*0.8+seed.z*40.0)*1.5, center.x, radius), fy*height,
                      wrap(seed.z*2.0*radius + wind.y*time, center.z, radius));
        vec4 mv = viewMatrix*vec4(p,1.0);
        mv.xy += position.xy*size*(0.6+0.8*fract(seed.x*13.7));
        gl_Position = projectionMatrix*mv; vUv = position.xy*2.0;
        vA = smoothstep(0.0,0.08,fy)*smoothstep(1.0,0.9,fy);
      }`,
    fragmentShader: `uniform float alpha; varying vec2 vUv; varying float vA;
      void main(){ float d = length(vUv); if (d>1.0) discard;
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.55,0.74,1.0), smoothstep(0.5,1.0,d)), vA*alpha*(1.0-smoothstep(0.8,1.0,d))); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'noel-snow';
  m.frustumCulled = false;
  m.renderOrder = 100;
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  m.onBeforeRender = (renderer, scene, camera) => {
    camera.getWorldPosition(p); camera.getWorldDirection(d);
    const k = d.y < -0.05 ? -p.y / d.y : 0;
    mat.uniforms.center.value.set(p.x + d.x * k, 0, p.z + d.z * k);
    mat.uniforms.time.value = performance.now() / 1000;
    blink(mat.uniforms.time.value);
  };
  return m;
}

// ---- trees ----------------------------------------------------------------------------------------------------------
// bulbs on a unit tree (height 1, radius 1 at the base): [x, y, z, colour]
const BULBS = [];
[5, 4, 3, 3].forEach((n, j) => { const y = 0.18 + 0.2 * j; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + j * 0.9; const r = 0.85 * (1 - y); BULBS.push([Math.cos(a) * r, y, Math.sin(a) * r, (i + j) % 4]); } });
const _m = new THREE.Matrix4(), _f = new THREE.Matrix4(), _s = new THREE.Matrix4();

function createTrees(trees, star) {
  const group = new THREE.Group();
  group.name = 'noel-trees';
  const per = BULBS.filter((b) => b[3] === 0).length + 1; // upper bound of bulbs per colour per tree
  const meshes = lightMats.map((m) => { const im = new THREE.InstancedMesh(G.sphere, m, trees.length * per); im.frustumCulled = false; group.add(im); return im; });
  const stars = star ? new THREE.InstancedMesh(G.star, M.gold, trees.length) : null;
  if (stars) { stars.frustumCulled = false; group.add(stars); }
  const sync = () => {
    const n = [0, 0, 0, 0];
    let ns = 0;
    trees.forEach((t) => {
      let vis = true;
      for (let o = t.obj; o; o = o.parent) if (!o.visible) { vis = false; break; }
      if (!vis) return;
      t.obj.updateWorldMatrix(true, false);
      const { cx, cz, y0, H, R } = t.fit;
      const base = _f.copy(t.obj.matrixWorld).multiply(_m.makeTranslation(cx, y0, cz));
      const rr = Math.max(0.35, H * 0.022);
      for (const [x, y, z, c] of BULBS) meshes[c].setMatrixAt(n[c]++, _m.copy(base).multiply(_s.makeTranslation(x * R, y * H, z * R)).multiply(_s.makeScale(rr, rr, rr)));
      if (stars) stars.setMatrixAt(ns++, _m.copy(base).multiply(_s.makeTranslation(0, H * 1.02, 0)).multiply(_s.makeScale(rr * 1.4, rr * 2, rr * 1.4)));
    });
    meshes.forEach((im, c) => { im.count = n[c]; im.instanceMatrix.needsUpdate = true; });
    if (stars) { stars.count = ns; stars.instanceMatrix.needsUpdate = true; }
  };
  return { group, sync };
}

// ---- build ----------------------------------------------------------------------------------------------------------
const BUILDING = /^Building_.*M4(_\d)?( \(\d+\))?$/;
/**
 * buildNoel({ level, N, sceneRoot, root }) -> { tick(t), markDirty(), dispose() } | null
 * N = world node map (id -> {def, obj, meshes, children}); hats are children of the building node, so they follow moves/hides.
 */
export function buildNoel({ level, N, root }) {
  const cfg = noelConfig(level);
  if (!cfg) return null;
  const group = new THREE.Group();
  group.name = 'noel';
  root.add(group);
  root.updateMatrixWorld(true);
  const handles = [...N.values()];
  let trees = null, dirty = true;
  if (cfg.snow) group.add(createSnow(cfg.snow));
  if (cfg.warm) { // warm key light + soft warm ambient: lifts the cold blue-violet cast without yellowing the snow (intensities kept low)
    const w = cfg.warm, sun = new THREE.DirectionalLight(w.sun, w.sunIntensity);
    sun.position.set(-80, 100, 60); sun.name = 'noel-warm-sun';
    const amb = new THREE.AmbientLight(w.ambient, w.ambientIntensity); amb.name = 'noel-warm-ambient';
    group.add(sun, amb);
  }
  if (cfg.trees) {
    const list = [];
    for (const h of handles) {
      if (!/^M5_Tree_\d/.test(h.def.name) || !h.meshes.length) continue;
      const b = new THREE.Box3();
      for (const m of h.meshes) { m.geometry.boundingBox || m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix)); }
      const H = b.max.y - b.min.y;
      if (H < 0.5) continue;
      list.push({ obj: h.obj, fit: { cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, y0: b.min.y, H, R: Math.min(b.max.x - b.min.x, b.max.z - b.min.z) * 0.5 } });
    }
    if (list.length) { trees = createTrees(list, cfg.trees.star); group.add(trees.group); }
  }
  if (cfg.buildings) {
    const hasBuildingKid = (h) => h.children.some((c) => BUILDING.test(c.def.name) || hasBuildingKid(c));
    for (const h of handles) {
      if (!BUILDING.test(h.def.name) || /break/i.test(h.def.name) || hasBuildingKid(h)) continue;
      const ms = meshesOf(h.obj, /break/i);
      if (!ms.length) continue;
      const box = boxOf(ms);
      const w = Math.min(box.max.x - box.min.x, box.max.z - box.min.z);
      placeHat(h.obj, ms, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, box, Math.min(10, Math.max(3, w * 0.35)));
      lightRing(h.obj, ms, box);
    }
  }
  return {
    tick(t) { blink(t); if (dirty && trees) { trees.sync(); dirty = false; } },
    markDirty() { dirty = true; },
    dispose() { group.removeFromParent(); },
  };
}

// ---- props (level.addedNodes with model `noel:*`) ----------------------------------------------------------------
export const NOEL_PROPS = ['noel:gifts', 'noel:bigtree', 'noel:snowman', 'noel:sign'];
const GIFT = [0xd8202a, 0x1f9a4a, 0x2a6fd8, 0xf0b020, 0xc83aa8, 0x20b8c8, 0xff7a1a, 0x8a3ad8].map((c) => lam(c, 0.3));
const RIBBON = [M.gold, M.white, M.red];
const G2 = {
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  ring: new THREE.TorusGeometry(0.5, 0.07, 6, 18),
  disc: new THREE.CylinderGeometry(1, 1, 0.04, 28),
  starShape: (() => {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    return new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false }).translate(0, 0, -0.2);
  })(),
};
G2.glowBall = new THREE.SphereGeometry(1, 20, 14);
const glowMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });

/** One gift (box / tall box / round box / ornament ball) with ribbon and bow; s = size (world units), base on the ground. */
function gift(holder, r, x, z, s) {
  const mat = GIFT[Math.floor(r() * GIFT.length)], rib = RIBBON[Math.floor(r() * 2)];
  const kind = Math.floor(r() * 4);
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = r() * 6.28;
  holder.add(g);
  let top;
  if (kind === 2) { // round box
    mesh(G2.cyl, mat, g, 0, s * 0.35, 0, s, s * 0.7, s);
    mesh(G2.ring, rib, g, 0, s * 0.35, 0, s * 1.0, s * 1.0, s * 0.7).rotation.x = Math.PI / 2;
    top = s * 0.7;
  } else if (kind === 3) { // ornament ball
    mesh(G.sphere, mat, g, 0, s * 0.5, 0, s * 0.5);
    mesh(G2.cyl, M.gold, g, 0, s * 1.0, 0, s * 0.18, s * 0.14, s * 0.18);
    top = s * 1.05;
  } else {
    const h = kind === 1 ? s * 1.3 : s * (0.6 + r() * 0.3), w = s * (0.8 + r() * 0.4);
    mesh(G.box, mat, g, 0, h / 2, 0, w, h, w);
    mesh(G.box, rib, g, 0, h / 2, 0, w * 1.04, h * 1.01, w * 0.16);
    mesh(G.box, rib, g, 0, h / 2, 0, w * 0.16, h * 1.01, w * 1.04);
    top = h;
  }
  if (kind !== 3) { // bow
    mesh(G.sphere, rib, g, -s * 0.16, top + s * 0.07, 0, s * 0.17, s * 0.1, s * 0.1);
    mesh(G.sphere, rib, g, s * 0.16, top + s * 0.07, 0, s * 0.17, s * 0.1, s * 0.1);
    mesh(G.sphere, rib, g, 0, top + s * 0.06, 0, s * 0.08);
  }
}

/** Big Christmas tree (reference look): 5 chunky green tiers, big glossy baubles, gold-bead swags with red/blinking beads,
 *  white tip + glowing 3D star, large gifts around the base. All decoration sits OUTSIDE the foliage. */
function bigTree(holder, r, H, giftCount) {
  const tiers = 5, tierR = (i) => H * 0.37 * (1 - i * 0.15), tierY = (i) => H * (0.07 + i * 0.175), tierH = H * 0.27;
  const env = (y) => { let m = 0; for (let i = 0; i < tiers; i++) { const t = (y - tierY(i)) / tierH; if (t >= 0 && t <= 1) m = Math.max(m, tierR(i) * (1 - t)); } return m; };
  mesh(G2.cyl, M.brown, holder, 0, H * 0.05, 0, H * 0.1, H * 0.1, H * 0.1);
  for (let i = 0; i < tiers; i++) {
    const lo = new THREE.Color(0x1f8a3c), hi = new THREE.Color(0x4cc45a), c = lo.lerp(hi, i / (tiers - 1));
    mesh(G.cone, new THREE.MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(0.3) }), holder, 0, tierY(i), 0, tierR(i) * 2, tierH, tierR(i) * 2);
  }
  const top = tierY(tiers - 1) + tierH, tmp = new THREE.Object3D();
  const outAt = (y, a, extra) => { const rad = env(y) + extra; return [Math.cos(a) * rad, y, Math.sin(a) * rad]; };
  // gold-bead swags along the rim of each tier; every 4th bead red, every 7th a blinking bulb
  const gold = [], red = [], bulbs = lightMats.map(() => []);
  const bs = H * 0.013;
  for (let i = 0; i < tiers; i++) {
    const R = tierR(i), y0 = tierY(i) + tierH * 0.05, n = 8 - Math.floor(i * 0.5), m = 14;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 + i * 0.6, a1 = ((k + 1) / n) * Math.PI * 2 + i * 0.6;
      for (let j = 0; j <= m; j++) {
        const t = j / m, a = a0 + (a1 - a0) * t, y = y0 - Math.sin(t * Math.PI) * H * 0.04, rad = R * (1 - (y - tierY(i)) / tierH) + bs * 1.5;
        const p = [Math.cos(a) * rad, y, Math.sin(a) * rad];
        (j % 7 === 3 ? bulbs[(k + i) % 4] : j % 4 === 2 ? red : gold).push(p);
      }
    }
  }
  const inst = (list, mat, sc) => {
    const im = new THREE.InstancedMesh(G2.glowBall, mat, list.length);
    list.forEach((p, i) => { tmp.position.set(...p); tmp.scale.setScalar(sc); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
    im.frustumCulled = false;
    holder.add(im);
  };
  inst(gold, M.gold, bs * 0.6);
  inst(red, lam(0xe0202c, 0.6), bs * 0.75);
  bulbs.forEach((l, c) => inst(l, lightMats[c], bs * 1.1));
  // big glossy baubles: spread over the tree, denser near the rims
  const gl = (c) => new THREE.MeshPhongMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(0.35), shininess: 90, specular: 0xffffff });
  const bm = [gl(0x2f7df0), gl(0xe0202c), gl(0xffc928), gl(0xf2f2ff), gl(0x34c24a)];
  const slots = [];
  for (let i = 0; i < tiers; i++) { const n = 5 + (tiers - i); for (let k = 0; k < n; k++) slots.push([tierY(i) + tierH * (0.06 + r() * 0.22), (k / n) * Math.PI * 2 + r() * 0.5]); }
  slots.forEach(([y, a], k) => { const rr = H * (0.034 + r() * 0.016), p = outAt(y, a, rr * 0.55); mesh(G2.glowBall, bm[k % bm.length], holder, p[0], p[1], p[2], rr); });
  // white tip + 3D star with a soft glow
  mesh(G2.glowBall, M.white, holder, 0, top + H * 0.005, 0, H * 0.045);
  const star = mesh(G2.starShape, M.gold, holder, 0, top + H * 0.06, 0, H * 0.085, H * 0.085, H * 0.085 * 1.2);
  star.name = 'noel-star';
  mesh(G2.glowBall, glowMat(), holder, 0, top + H * 0.06, 0, H * 0.12);
  // large gifts around the base
  for (let i = 0; i < Math.min(giftCount, 18); i++) { const an = (i / Math.min(giftCount, 18)) * Math.PI * 2 + r() * 0.4, d = H * (0.3 + r() * 0.2); gift(holder, r, Math.cos(an) * d, Math.sin(an) * d, H * (0.07 + r() * 0.07)); }
}

/** Fill `holder` for an added node a ({model, count?, height?}); returns true when a is a noel prop. Random layout is seeded by a.id. */
export function fillProp(a, holder) {
  if (!a || !NOEL_PROPS.includes(a.model)) return false;
  const r = rng([...String(a.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  if (a.model === 'noel:gifts') {
    for (let i = 0, n = a.count || 10; i < n; i++) gift(holder, r, (r() - 0.5) * 11, (r() - 0.5) * 11, 1.8 + r() * 3.2);
  } else if (a.model === 'noel:snowman') {
    const H = a.height || 7;
    mesh(G.sphere, M.white, holder, 0, H * 0.22, 0, H * 0.22);
    mesh(G.sphere, M.white, holder, 0, H * 0.55, 0, H * 0.17);
    mesh(G.sphere, M.white, holder, 0, H * 0.8, 0, H * 0.12);
    const nose = mesh(G.cone, M.orange, holder, 0, H * 0.8, H * 0.12, H * 0.03, H * 0.12, H * 0.03);
    nose.rotation.x = Math.PI / 2;
    const hat = makeHat(); hat.position.set(0, H * 0.9, 0); hat.scale.set(H * 0.16, H * 0.16, H * 0.16); holder.add(hat);
    mesh(G.sphere, M.black, holder, -H * 0.04, H * 0.83, H * 0.105, H * 0.012);
    mesh(G.sphere, M.black, holder, H * 0.04, H * 0.83, H * 0.105, H * 0.012);
  } else if (a.model === 'noel:sign') {
    // "Merry Christmas" board on two posts (canvas texture, one draw call per face); front faces +z, height a.height
    const H = a.height || 9, W = H * 2.2, B = H * 0.45;
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#b3202a'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 116);
    x.fillStyle = '#fff'; x.font = 'bold 66px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Merry Christmas', 256, 68, 480);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-0.4, 0.4]) mesh(G.box, M.brown, holder, W * sx, H * 0.3, 0, H * 0.06, H * 0.6, H * 0.06);
    const tilt = new THREE.Group(); tilt.position.set(0, H * 0.6, 0); tilt.rotation.x = 0.9; holder.add(tilt); // leaned back so the gameplay (top-down) camera reads the text
    mesh(G.box, [M.brown, M.brown, M.brown, M.brown, new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex })], tilt, 0, B / 2, 0, W, B, H * 0.05);
  } else bigTree(holder, r, a.height || 30, a.count || 22); // noel:bigtree
  holder.traverse((o) => { if (o.isMesh) o.userData.node = a.id; });
  return true;
}

// ---- Santa workers --------------------------------------------------------------------------------------------------
// The worker GLB has one 1024 texture (blue overalls + cap, orange shirt): recolour blue -> red and orange -> white at runtime
// (once per source texture), then add a Santa hat and a white beard to the head bone.
const santaMats = new WeakMap();
function rgb2hsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb(h, s, l) {
  const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (!s) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)];
}
function santaTexture(src) {
  const im = src.image, w = im.width, h = im.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    let [hh, ss, ll] = rgb2hsl(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255);
    if (hh > 0.55 && hh < 0.72 && ss > 0.25) { hh = 0.995; ss = Math.min(1, ss * 1.1); ll = Math.min(0.6, ll * 1.05); } // blue -> Santa red
    else if (hh > 0.04 && hh < 0.14 && ss > 0.8 && ll > 0.4 && ll < 0.75) { ss *= 0.1; ll = 0.9 + (ll - 0.5) * 0.15; } // orange -> white
    else continue;
    const o = hsl2rgb(hh, ss, ll);
    px[i] = o[0] * 255; px[i + 1] = o[1] * 255; px[i + 2] = o[2] * 255;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = src.flipY; t.colorSpace = src.colorSpace; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.channel = src.channel; t.anisotropy = src.anisotropy;
  return t;
}
/** Santa costume for a worker rig (skinned GLB, bind pose): red/white clothes, Santa hat, beard. No-op unless cfg.workers. */
export function santaWorker(rig, cfg) {
  if (!cfg || !cfg.workers || !rig) return;
  rig.traverse((o) => {
    if (!o.isSkinnedMesh || !o.material.map || !o.material.map.image) return;
    const m = o.material;
    if (!santaMats.has(m)) { const c = m.clone(); c.map = santaTexture(m.map); santaMats.set(m, c); }
    o.material = santaMats.get(m);
  });
  const head = rig.getObjectByName('Head_M');
  if (!head) return;
  rig.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(rig.matrixWorld).invert();
  const c = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld).applyMatrix4(inv);
  const R = c.y * 0.12; // head radius in rig units (Head_M sits at the neck: y ~ 1.16 for a ~1.35 tall rig)
  const g = new THREE.Group();
  g.position.copy(c).y += R * 0.8; // head centre
  mesh(G.sphere, M.white, g, 0, -R * 0.55, R * 0.55, R * 0.8, R * 0.85, R * 0.5); // beard
  mesh(G.sphere, M.white, g, 0, -R * 0.1, R * 0.85, R * 0.5, R * 0.18, R * 0.22); // moustache
  const hat = makeHat();
  hat.position.set(0, R * 0.55, 0);
  hat.scale.set(R * 2.3, R * 2.0, R * 2.3);
  g.add(hat);
  rig.add(g);
  rig.updateMatrixWorld(true); // attach() reads g.matrixWorld
  head.attach(g); // keeps the world pose, then follows the head bone
}
if (typeof window !== 'undefined') window.__noel = { santaWorker }; // test hook (tools/_scratch/noel_worker_shot.mjs)
