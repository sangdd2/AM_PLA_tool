// River variant of extract_scene.mjs (Map1_River.unity). Writes data/scene_river_raw.json and data/scene_river_renderers_raw.json.
// Map1_Long.unity (and every prefab it instantiates, via expand.mjs).
// Writes data/scene.json and data/scene_renderers.json.
//
// Usage:  node pipeline/scene/extract_scene.mjs
// Env:    UNITY_ROOT  Unity project root (default C:/prj/LumberCity_Tool). Only read.
// Output: <tool>/data/scene.json, <tool>/data/scene_renderers.json
// Oracle: exits non-zero if expansion raises any BUG warning, if the scene's
//         GameObject count differs from the .unity file, or if no scene camera exists.
// Known gaps: FBX sub-mesh names are not in YAML or .meta (recorded by fileID only);
//             world scale under rotation is approximated per component.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProjectIndex, readDocs } from './unity_yaml.mjs';
import { createState, expandScene } from './expand.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.resolve(HERE, '../..');
const OUT = path.join(TOOL, 'data');
const CACHE = path.join(HERE, '.cache');
fs.mkdirSync(CACHE, { recursive: true });
const UNITY_ROOT = (process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool').replace(/\\/g, '/');
const SCENE_REL = 'Assets/Scenes/Map1_River.unity';

const r4 = (n) => Math.round(n * 1e4) / 1e4;
const V = (v) => (v && typeof v === 'object' ? { x: +v.x || 0, y: +v.y || 0, z: +v.z || 0 } : { x: 0, y: 0, z: 0 });
const Q = (v) => (v && typeof v === 'object' ? { x: +v.x || 0, y: +v.y || 0, z: +v.z || 0, w: v.w === undefined ? 1 : +v.w } : { x: 0, y: 0, z: 0, w: 1 });
const IDQ = { x: 0, y: 0, z: 0, w: 1 };

// Hamilton product (Unity quaternion multiply) and vector rotation.
function qmul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function qrot(q, v) {
  const r = qmul(qmul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return { x: r.x, y: r.y, z: r.z };
}
// Unity euler order: R = Ry * Rx * Rz. Returns degrees in [0, 360).
function toEuler(q) {
  const { x, y, z, w } = q;
  const R = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
  const s = Math.max(-1, Math.min(1, -R[1][2]));
  let ex = Math.asin(s), ey, ez;
  if (Math.abs(s) < 0.99999) { ey = Math.atan2(R[0][2], R[2][2]); ez = Math.atan2(R[1][0], R[1][1]); }
  else { ey = Math.atan2(-R[2][0], R[0][0]); ez = 0; } // gimbal lock: z fixed to 0
  const deg = (r) => r4((((r * 180) / Math.PI) % 360 + 360) % 360);
  return [deg(ex), deg(ey), deg(ez)];
}

// ---- expand ----
const sceneDocs = readDocs(path.join(UNITY_ROOT, SCENE_REL));
const S = createState(buildProjectIndex(UNITY_ROOT), { fbx: { cacheDir: path.join(HERE, '.cache') } });
expandScene(S, path.join(UNITY_ROOT, SCENE_REL));
// shortcut: expand.mjs leaves the root transform of a PrefabInstance nested in another prefab (m_TransformParent 0 inside its
// source) unparented, so Slot pads and their children were read in Asset_Map001-local space. Attach such roots to the parent
// of the outer scene instance. Only depth-2 ctx chains are handled (true for Map1_River); deeper chains would need the chain walk.
{
  const topParent = new Map();
  for (const d of sceneDocs) if (d.classId === 1001 && !d.stripped) {
    const tp = d.body.m_Modification && d.body.m_Modification.m_TransformParent;
    if (tp && String(tp.fileID) !== '0') topParent.set(String(d.id), '#' + String(tp.fileID));
  }
  for (const n of S.nodes.values()) {
    if ((n.classId !== 4 && n.classId !== 224) || n.parentKey || !n.ctx) continue;
    const parts = n.ctx.split('/').filter(Boolean);
    if (parts.length !== 2) continue;
    const pk = topParent.get(parts[0]);
    if (pk && S.nodes.has(pk)) n.parentKey = pk;
  }
}
const N = S.nodes;

// ---- oracle checks ----
const bugs = S.warnings.filter((w) => w.startsWith('BUG'));
const sceneGoDocs = sceneDocs.filter((d) => d.classId === 1 && !d.stripped).length;
const sceneGos = [...N.values()].filter((n) => n.classId === 1 && n.ctx === '').length;
const sceneCams = [...N.values()].filter((n) => n.cls === 'Camera' && n.ctx === '').length;
const checks = { noBugWarnings: bugs.length === 0, sceneGameObjectsMatchFile: sceneGos === sceneGoDocs, sceneHasCamera: sceneCams >= 1 };
if (!Object.values(checks).every(Boolean)) {
  for (const b of bugs.slice(0, 20)) console.error(b);
  console.error(`oracle failed: sceneGos=${sceneGos} fileGos=${sceneGoDocs} cams=${sceneCams}`);
  process.exit(1);
}

// ---- hierarchy helpers ----
const isT = (n) => !!n && (n.classId === 4 || n.classId === 224);
const transformOf = new Map(); // goKey -> transform key
for (const [k, n] of N) if (isT(n) && n.goKey) transformOf.set(n.goKey, k);

const memo = new Map();
function worldOf(tk, depth = 0) {
  if (memo.has(tk)) return memo.get(tk);
  if (depth > 200) throw new Error('transform cycle at ' + tk);
  const n = N.get(tk);
  const lp = V(n.body.m_LocalPosition), lr = Q(n.body.m_LocalRotation);
  const ls = n.body.m_LocalScale ? V(n.body.m_LocalScale) : { x: 1, y: 1, z: 1 };
  const pn = n.parentKey && isT(N.get(n.parentKey)) ? n.parentKey : null;
  let w;
  if (!pn) w = { pos: lp, rot: lr, scale: ls };
  else {
    const p = worldOf(pn, depth + 1);
    const rp = qrot(p.rot, { x: p.scale.x * lp.x, y: p.scale.y * lp.y, z: p.scale.z * lp.z });
    w = {
      pos: { x: p.pos.x + rp.x, y: p.pos.y + rp.y, z: p.pos.z + rp.z },
      rot: qmul(p.rot, lr),
      scale: { x: p.scale.x * ls.x, y: p.scale.y * ls.y, z: p.scale.z * ls.z },
    };
  }
  memo.set(tk, w);
  return w;
}
const goParent = (gk) => { const tk = transformOf.get(gk); const pk = tk && N.get(tk).parentKey; return pk && N.get(pk) ? N.get(pk).goKey || null : null; };
const actMemo = new Map();
function activeInH(gk) {
  if (actMemo.has(gk)) return actMemo.get(gk);
  let a = Number(N.get(gk).body.m_IsActive) === 1;
  const pg = goParent(gk);
  if (a && pg) a = activeInH(pg);
  actMemo.set(gk, a);
  return a;
}
function pathOf(gk) {
  const names = [];
  for (let k = gk, g = 0; k && g < 200; k = goParent(k), g++) names.unshift(String(N.get(k).body.m_Name ?? ''));
  return names.join('/');
}
const labelOf = (k) => {
  const n = N.get(k);
  if (!n) return String(k);
  if (n.classId === 1) return n.body.m_Name ?? '';
  const owner = N.get(n.goKey);
  return `${owner ? owner.body.m_Name : '?'}:${n.cls}`;
};

const goIdOf = (k) => { const n = N.get(k); return !n ? null : n.classId === 1 ? k : n.goKey || null; };

// Serialized refs -> readable form. $key = expanded node (key), go = owning GameObject id.
function plain(v) {
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') {
    if ('$key' in v) return { ref: labelOf(v.$key), key: v.$key, go: goIdOf(v.$key) };
    if ('$asset' in v) return { asset: v.path || null, guid: v.$asset, fileID: v.fileID };
    if ('$unresolved' in v) return { unresolved: v.$unresolved };
    if ('$instance' in v) return { instance: v.$instance };
    const o = {};
    for (const k of Object.keys(v)) o[k] = plain(v[k]);
    return o;
  }
  return v;
}
// Serialized fields only (Unity internals m_* are dropped).
const KEEP_M = new Set(['m_text', 'm_fontSize', 'm_Size', 'm_Center', 'm_Radius', 'm_Height', 'm_IsTrigger', 'm_Direction']); // river: collider + TMP text
const fieldsOf = (body) => Object.fromEntries(Object.entries(body).filter(([k]) => !k.startsWith('m_') || KEEP_M.has(k)).map(([k, v]) => [k, plain(v)]));

function componentRec(c) {
  const rec = { type: c.cls };
  if (c.classId === 114) {
    const sp = c.body.m_Script || {};
    rec.script = sp.path ? path.basename(sp.path, '.cs') : null;
    rec.scriptPath = sp.path || null;
    rec.enabled = Number(c.body.m_Enabled) === 1;
  }
  rec.fields = fieldsOf(c.body);
  return rec;
}

// ---- entities, route curves, routes ----
const scriptOf = (c) => (c && c.classId === 114 && c.body.m_Script && c.body.m_Script.path ? path.basename(c.body.m_Script.path, '.cs') : null);
// Gameplay entities that renderers are attributed to (nearest ancestor GameObject carrying one of these).
const ENTITY = new Set(['PATreeController', 'PALoggingSourceController', 'PALoggerController', 'PAForkliftController',
  'PATruckParkingSlot', 'PATruckController', 'StackSlot']);
// Components by GameObject, built from the nodes themselves: components added on prefab instances
// (m_AddedComponents) are absent from the source prefab's m_Component list, so componentKeys misses them.
const compsOf = new Map();
for (const n of N.values()) {
  if (!n.goKey || n.removed || isT(n) || n.classId === 1) continue;
  if (!compsOf.has(n.goKey)) compsOf.set(n.goKey, []);
  compsOf.get(n.goKey).push(n);
}
const entityOf = (gk) => {
  for (let k = gk, g = 0; k && g < 200; k = goParent(k), g++) {
    if ((compsOf.get(k) || []).some((c) => ENTITY.has(scriptOf(c)))) return k;
  }
  return null;
};
const localOf = (ek, gk) => {
  const E = worldOf(transformOf.get(ek)), R = worldOf(transformOf.get(gk));
  const inv = { x: -E.rot.x, y: -E.rot.y, z: -E.rot.z, w: E.rot.w };
  const p = qrot(inv, { x: R.pos.x - E.pos.x, y: R.pos.y - E.pos.y, z: R.pos.z - E.pos.z });
  return { pos: [p.x / E.scale.x, p.y / E.scale.y, p.z / E.scale.z].map(r4), rot: toEuler(qmul(inv, R.rot)),
    scale: [R.scale.x / E.scale.x, R.scale.y / E.scale.y, R.scale.z / E.scale.z].map(r4) };
};

// PAWaypointCurve per GameObject. Defaults mirror the C# field initialisers.
const SEG_SAMPLES = 48; // = PAWaypointCurve.SegmentSamples
const curveOf = new Map();
for (const [, c] of N) {
  if (scriptOf(c) !== 'PAWaypointCurve' || !c.goKey || c.removed) continue;
  curveOf.set(c.goKey, {
    enabled: Number(c.body.m_Enabled) === 1,
    useCurve: c.body.useCurve === undefined ? true : Number(c.body.useCurve) === 1,
    strength: c.body.curveStrength === undefined ? 1 : +c.body.curveStrength,
    inH: c.body.incomingHandle ? V(c.body.incomingHandle) : { x: 0, y: 0, z: -2 },
    outH: c.body.outgoingHandle ? V(c.body.outgoingHandle) : { x: 0, y: 0, z: 2 },
  });
}
const sc = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const tvec = (W, v) => qrot(W.rot, { x: W.scale.x * v.x, y: W.scale.y * v.y, z: W.scale.z * v.z }); // Transform.TransformVector
const bez = (s, c1, c2, e, t) => {
  const u = 1 - t;
  return { x: u * u * u * s.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * e.x,
    y: u * u * u * s.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * e.y,
    z: u * u * u * s.z + 3 * u * u * t * c1.z + 3 * u * t * t * c2.z + t * t * t * e.z };
};
// Bezier segment a->b, same control rules as PAWaypointCurve.TryGetControls. Length by polyline of SEG_SAMPLES.
function segment(aKey, bKey) {
  const A = worldOf(aKey), B = worldOf(bKey);
  const ca = curveOf.get(N.get(aKey).goKey), cb = curveOf.get(N.get(bKey).goKey);
  const cs = !!ca && ca.enabled && ca.useCurve, ce = !!cb && cb.enabled && cb.useCurve;
  const s = A.pos, e = B.pos;
  const c1 = cs ? add(s, tvec(A, sc(ca.outH, ca.strength))) : lerp(s, e, 1 / 3);
  const c2 = ce ? add(e, tvec(B, sc(cb.inH, cb.strength))) : lerp(s, e, 2 / 3);
  let len = 0, prev = s;
  for (let i = 1; i <= SEG_SAMPLES; i++) {
    const p = i === SEG_SAMPLES ? e : bez(s, c1, c2, e, i / SEG_SAMPLES);
    len += dist(prev, p);
    prev = p;
  }
  return { len, curved: cs || ce };
}

// A route = any non-empty serialized array whose elements are all Transform refs (ordered waypoints).
const routes = [];
for (const [, c] of N) {
  const script = scriptOf(c);
  if (!script || c.removed || !c.goKey) continue; // no owner GameObject: orphan, listed in orphanComponents
  for (const [field, val] of Object.entries(c.body)) {
    if (field.startsWith('m_') || !Array.isArray(val) || !val.length) continue;
    // null = serialized {fileID: 0} hole (empty slot in the list); holes are counted and skipped, not dropped
    if (!val.every((x) => x === null || (x && x.$key && isT(N.get(x.$key))))) continue;
    const pts = val.filter(Boolean).map((x) => x.$key);
    if (!pts.length) continue;
    let len = 0, curved = 0;
    for (let i = 1; i < pts.length; i++) { const sg = segment(pts[i - 1], pts[i]); len += sg.len; if (sg.curved) curved++; }
    const owner = { go: c.goKey, path: pathOf(c.goKey) };
    routes.push({
      id: `${c.goKey}.${script}.${field}`, name: `${owner.path} / ${script}.${field}`, script, field, owner,
      holes: val.length - pts.length,
      pointCount: pts.length, segments: pts.length - 1, curvedSegments: curved, lengthM: r4(len),
      points: pts.map((tk) => { const W = worldOf(tk); return { go: N.get(tk).goKey, name: N.get(N.get(tk).goKey).body.m_Name ?? '', pos: [W.pos.x, W.pos.y, W.pos.z].map(r4) }; }),
    });
  }
}

// ---- GameObjects ----
const gameObjects = [];
for (const [gk, g] of N) {
  if (g.classId !== 1 || g.removed) continue;
  const tk = transformOf.get(gk);
  const w = tk ? worldOf(tk) : { pos: { x: 0, y: 0, z: 0 }, rot: IDQ, scale: { x: 1, y: 1, z: 1 } };
  const tn = tk ? N.get(tk) : null;
  const rec = {
    id: gk, name: g.body.m_Name ?? '', path: pathOf(gk), ctx: g.ctx,
    selfActive: Number(g.body.m_IsActive) === 1, active: activeInH(gk), parent: goParent(gk),
    layer: Number(g.body.m_Layer) || 0,
    pos: [w.pos.x, w.pos.y, w.pos.z].map(r4), rot: toEuler(w.rot), scale: [w.scale.x, w.scale.y, w.scale.z].map(r4),
    rotQ: [w.rot.x, w.rot.y, w.rot.z, w.rot.w].map((v) => Math.round(v * 1e6) / 1e6),
    components: (compsOf.get(gk) || []).map(componentRec),
  };
  if (tn && tn.classId === 224) {
    rec.rect = { anchorMin: [V(tn.body.m_AnchorMin).x, V(tn.body.m_AnchorMin).y], anchorMax: [V(tn.body.m_AnchorMax).x, V(tn.body.m_AnchorMax).y],
      anchoredPosition: [V(tn.body.m_AnchoredPosition).x, V(tn.body.m_AnchoredPosition).y], sizeDelta: [V(tn.body.m_SizeDelta).x, V(tn.body.m_SizeDelta).y],
      pivot: [V(tn.body.m_Pivot).x, V(tn.body.m_Pivot).y] };
  }
  gameObjects.push(rec);
}

// ---- renderers ----
const mfByGo = new Map();
for (const n of N.values()) if (n.classId === 33 && n.goKey && !n.removed) mfByGo.set(n.goKey, n);

const matMemo = new Map();
function shaderOf(s) {
  if (!s || typeof s !== 'object') return null;
  return S.index.guidToPath.get(s.guid) || `builtin:${s.fileID}`;
}
function readMat(guid) {
  if (matMemo.has(guid)) return matMemo.get(guid);
  const rel = S.index.guidToPath.get(guid) || null;
  let rec = { guid, path: rel, name: null, shader: null, albedo: null, mainTexture: null };
  if (rel && rel.endsWith('.mat')) {
    const d = readDocs(path.join(UNITY_ROOT, rel)).find((x) => x.classId === 21);
    if (d) {
      const sp = d.body.m_SavedProperties || {};
      const tex = Object.assign({}, ...(sp.m_TexEnvs || []));
      const col = Object.assign({}, ...(sp.m_Colors || []));
      const t = tex._BaseMap || tex._MainTex;
      const c = col._BaseColor || col._Color;
      rec = {
        ...rec, name: d.body.m_Name ?? null, shader: shaderOf(d.body.m_Shader),
        albedo: c ? [c.r, c.g, c.b, c.a] : null,
        mainTexture: t && t.m_Texture && t.m_Texture.guid ? S.index.guidToPath.get(t.m_Texture.guid) || null : null,
      };
    }
  }
  matMemo.set(guid, rec);
  return rec;
}

const renderers = [];
let hidden = 0;
for (const n of N.values()) {
  if (n.classId !== 23 || !n.goKey || n.removed) continue;
  const g = N.get(n.goKey);
  const mf = mfByGo.get(n.goKey);
  const visible = Number(n.body.m_Enabled) === 1 && activeInH(n.goKey) && !!mf;
  if (!visible) { hidden++; continue; }
  const tk = transformOf.get(n.goKey);
  const w = tk ? worldOf(tk) : { pos: { x: 0, y: 0, z: 0 } };
  const meshRef = mf.body.m_Mesh;
  renderers.push({
    id: n.goKey, name: g.body.m_Name ?? '', path: pathOf(n.goKey), ctx: n.ctx,
    pos: [w.pos.x, w.pos.y, w.pos.z].map(r4),
    entity: entityOf(n.goKey), entityLocal: entityOf(n.goKey) ? localOf(entityOf(n.goKey), n.goKey) : null,
    mesh: meshRef && meshRef.$asset ? { guid: meshRef.$asset, path: meshRef.path || null } : null,
    // FBX sub-mesh names are not in YAML/.meta; fileID is the stable handle, GameObject name the fallback.
    subMesh: { name: null, fileID: meshRef ? String(meshRef.fileID) : null, fallbackName: g.body.m_Name ?? '' },
    materials: (n.body.m_Materials || []).map((m) => (m && m.$asset ? readMat(m.$asset) : null)),
  });
}

// ---- write ----

// Unity writes non-ASCII m_Modifications strings as YAML escapes ("Sông", "Vùng nạp"); decode them here.
const unesc = (s) => s.replace(/\\x([0-9A-Fa-f]{2})|\\u([0-9A-Fa-f]{4})/g, (m, a, b) => String.fromCodePoint(parseInt(a || b, 16)));
const fixDeep = (v) => (typeof v === 'string' ? unesc(v) : Array.isArray(v) ? v.map(fixDeep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixDeep(x)])) : v);
const countBy = (items, f) => items.reduce((acc, x) => { const k = f(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
const sceneCounts = countBy(sceneDocs.filter((d) => !d.stripped), (d) => d.cls);
const nodeCounts = countBy([...N.values()], (n) => n.cls);

const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
for (const r of renderers) for (let i = 0; i < 3; i++) { bounds.min[i] = Math.min(bounds.min[i], r.pos[i]); bounds.max[i] = Math.max(bounds.max[i], r.pos[i]); }

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(CACHE, 'scene_river_raw.json'), JSON.stringify(fixDeep({
  source: SCENE_REL, generator: 'pipeline/scene/extract_scene.mjs',
  units: 'metres, Unity world space', handedness: 'left-handed (Unity); runtime maps three.z = -unity.z',
  rotation: 'world euler degrees, Unity order (R = Ry * Rx * Rz), range [0,360)',
  counts: { sceneFileDocs: sceneCounts, expandedNodesByClass: nodeCounts },
  worldBoundsOfVisibleRenderers: { note: 'renderer transform pivots, not mesh bounds', min: bounds.min.map(r4), max: bounds.max.map(r4) },
  gameObjectCount: gameObjects.length,
  gameObjects,
  routeCount: routes.length,
  routes,
  // MonoBehaviours whose m_GameObject is a stripped alias with no source object in its prefab (Unity shows them as missing).
  orphanComponents: [...N.values()].filter((n) => n.classId === 114 && !n.goKey && !n.removed)
    .map((n) => ({ id: n.key, ctx: n.ctx, script: scriptOf(n), reason: 'GameObject reference unresolved' })),
}), null, 1) + '\n');
// FBX-internal renderers: sub-objects of an FBX-sourced prefab instance. No YAML body, so no transform;
// they belong to the owning instance's model file. Materials come from PrefabInstance overrides.
const instSource = new Map(S.instances.map((i) => [`${i.ctx}/${i.id}`, i.sourcePath]));
const fbxInternalRenderers = [...N.values()]
  .filter((n) => n.classId === 23 && n.synthetic && !n.goKey && !n.removed)
  .map((n) => ({
    id: n.key, ctx: n.ctx, fbxObjectFileID: n.id, owner: instSource.get(n.ctx) || null,
    materials: (Array.isArray(n.body.m_Materials) ? n.body.m_Materials : []).map((m) => (m && m.$asset ? readMat(m.$asset) : null)),
  }));

fs.writeFileSync(path.join(CACHE, 'scene_river_renderers_raw.json'), JSON.stringify(fixDeep({
  source: SCENE_REL, generator: 'pipeline/scene/extract_scene.mjs',
  note: 'visible = MeshRenderer enabled, GameObject active in hierarchy, MeshFilter present. fbxInternalRenderers have no transform (FBX binary); place them via their owning model file.',
  visibleCount: renderers.length, hiddenCount: hidden, renderers,
  fbxInternalCount: fbxInternalRenderers.length, fbxInternalRenderers,
}), null, 1) + '\n');

console.log(JSON.stringify({ gameObjects: gameObjects.length, visibleRenderers: renderers.length, hiddenRenderers: hidden, checks }));
