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
  [[lo, 0], [hi, 1]].forEach(([w, k]) => { const l = w.clone().applyMatrix4(inv); mesh(G.sphere, lightMats[k], actor, l.x, l.y + len * 0.02, l.z, len * 0.035); });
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
    }
  }
  return {
    tick(t) { blink(t); if (dirty && trees) { trees.sync(); dirty = false; } },
    markDirty() { dirty = true; },
    dispose() { group.removeFromParent(); },
  };
}

// ---- props (level.addedNodes with model `noel:*`) ----------------------------------------------------------------
export const NOEL_PROPS = ['noel:gifts', 'noel:bigtree', 'noel:snowman'];
const GIFT = [0xd8202a, 0x1f9a4a, 0x2a6fd8, 0xf0b020, 0xc83aa8].map((c) => lam(c, 0.25));
/** Fill `holder` for an added node a ({model, count?, height?}); returns true when a is a noel prop. Random layout is seeded by a.id. */
export function fillProp(a, holder) {
  if (!a || !NOEL_PROPS.includes(a.model)) return false;
  const r = rng([...String(a.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  const gift = (x, z, s) => {
    const b = mesh(G.box, GIFT[Math.floor(r() * GIFT.length)], holder, x, s * 0.5, z, s, s * (0.7 + r() * 0.4), s * (0.8 + r() * 0.5));
    b.rotation.y = r() * 3;
    mesh(G.box, M.gold, b, 0, 0, 0, 1.04, 1.01, 0.16);
    mesh(G.box, M.gold, b, 0, 0, 0, 0.16, 1.01, 1.04);
  };
  if (a.model === 'noel:gifts') {
    for (let i = 0, n = a.count || 6; i < n; i++) gift((r() - 0.5) * 8, (r() - 0.5) * 8, 2.2 + r() * 2.2);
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
  } else { // noel:bigtree
    const H = a.height || 30;
    mesh(G.box, M.brown, holder, 0, H * 0.05, 0, H * 0.08, H * 0.1, H * 0.08);
    for (let i = 0; i < 5; i++) {
      const rad = H * 0.3 * (1 - i * 0.17), y = H * (0.08 + i * 0.17);
      mesh(G.cone, M.green, holder, 0, y, 0, rad * 2, H * 0.3, rad * 2);
      mesh(G.cone, M.white, holder, 0, y + H * 0.12, 0, rad * 1.2, H * 0.18, rad * 1.2); // snow cap
      for (let k = 0; k < 6; k++) { const an = (k / 6) * Math.PI * 2 + i; mesh(G.sphere, lightMats[(k + i) % 4], holder, Math.cos(an) * rad * 0.8, y + H * 0.06, Math.sin(an) * rad * 0.8, H * 0.018); }
    }
    mesh(G.star, M.gold, holder, 0, H * 1.0, 0, H * 0.045, H * 0.065, H * 0.045);
    for (let i = 0; i < 12; i++) { const an = r() * 6.28, d = H * (0.3 + r() * 0.2); gift(Math.cos(an) * d, Math.sin(an) * d, H * (0.06 + r() * 0.05)); }
  }
  holder.traverse((o) => { if (o.isMesh) o.userData.node = a.id; });
  return true;
}
