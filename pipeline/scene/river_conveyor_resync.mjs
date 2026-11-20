#!/usr/bin/env node
// Re-read the three scene conveyors (Asset_Map001/Conveyor_ ... sau khi nâng cấp: root, Creativemodel.110, Plane) from the Unity YAML
// (world TRS through the parent chain) and patch ONLY those entries of data/scene_river_unity_all.json (the runtime dump) and data/scene_river.json.
//   node pipeline/scene/river_conveyor_resync.mjs [--dry]   then: node pipeline/scene/river_runtime_sync.mjs? (not needed) ; node data/templates/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { parseUnityYaml } from './unity_yaml.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SCENE_FILE = path.resolve(ROOT, '../../Assets/Scenes/Map1_River.unity');
const dry = process.argv.includes('--dry');
const docs = parseUnityYaml(fs.readFileSync(SCENE_FILE, 'utf8'));
const go = new Map(), tr = new Map(), byGo = new Map();
for (const d of docs) { if (d.classId === 1) go.set(d.id, d.body); if (d.classId === 4 && d.body.m_GameObject) { tr.set(d.id, d.body); byGo.set(String(d.body.m_GameObject.fileID), d.id); } }
const unesc = (s) => s.replace(/\\(?:x([0-9A-Fa-f]{2})|u([0-9A-Fa-f]{4}))/g, (_, a, b) => String.fromCharCode(parseInt(a || b, 16)));
const nameOf = (tid) => unesc(go.get(String(tr.get(tid).m_GameObject.fileID)).m_Name);
const pathOf = (tid) => { const t = tr.get(tid), f = String(t.m_Father.fileID); return (f !== '0' && tr.has(f) ? pathOf(f) + '/' : '') + nameOf(tid); };
const local = (t) => ({ p: new THREE.Vector3(t.m_LocalPosition.x, t.m_LocalPosition.y, t.m_LocalPosition.z),
  q: new THREE.Quaternion(t.m_LocalRotation.x, t.m_LocalRotation.y, t.m_LocalRotation.z, t.m_LocalRotation.w),
  s: new THREE.Vector3(t.m_LocalScale.x, t.m_LocalScale.y, t.m_LocalScale.z) });
const worldM = (tid) => { const t = tr.get(tid), l = local(t), m = new THREE.Matrix4().compose(l.p, l.q, l.s); const f = String(t.m_Father.fileID); return f !== '0' && tr.has(f) ? worldM(f).multiply(m) : m; };
const r6 = (v) => +v.toFixed(6);
const out = {};
for (const [tid] of tr) {
  const p = pathOf(tid);
  if (!/^Asset_Map001\/Conveyor_ M.*(Creativemodel\.110|\/Plane)?$/.test(p) || !/Conveyor_/.test(p)) continue;
  const m = worldM(tid), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
  m.decompose(P, Q, S);
  const e = new THREE.Euler().setFromQuaternion(Q, 'YXZ');
  const deg = [e.x, e.y, e.z].map((v) => ((v * 180) / Math.PI + 360) % 360);
  const l = local(tr.get(tid)), le = new THREE.Euler().setFromQuaternion(l.q, 'YXZ');
  out[p] = { worldPosition: P.toArray().map(r6), worldRotation: Q.toArray().map(r6), worldEulerAngles: deg.map(r6), lossyScale: S.toArray().map(r6),
    localPosition: l.p.toArray().map(r6), localRotation: l.q.toArray().map(r6), localEulerAngles: [le.x, le.y, le.z].map((v) => r6(((v * 180) / Math.PI + 360) % 360)), localScale: l.s.toArray().map(r6) };
}
const paths = Object.keys(out); 
console.log(paths.length, 'conveyor transforms read from', SCENE_FILE);
const touched = [];
const keep = (o, n) => (o && o.length === n.length ? n.map((v, i) => (Math.abs(v - o[i]) < 5e-5 ? o[i] : v)) : n); // drop float noise: only real changes
const patch = (file, list, key) => {
  const f = path.join(ROOT, file), j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const o of j[list]) {
    const n = out[o.path]; if (!n) continue;
    const old = JSON.stringify(key ? o.world : [o.worldPosition, o.worldEulerAngles, o.lossyScale]);
    if (key) { const w = o.world; o.world = { ...w, pos: keep(w.pos, n.worldPosition), eulerDeg: keep(w.eulerDeg, n.worldEulerAngles), quat: keep(w.quat, n.worldRotation), scale: keep(w.scale, n.lossyScale) }; if (o.local) o.local = { ...o.local, pos: n.localPosition, eulerDeg: n.localEulerAngles, scale: n.localScale }; }
    else for (const k of Object.keys(n)) o[k] = keep(o[k], n[k]);
    touched.push(`${file} ${o.path.slice(10)} ${old} -> ${JSON.stringify(key ? o.world : [o.worldPosition, o.worldEulerAngles, o.lossyScale])}`);
  }
  if (!dry) fs.writeFileSync(f, JSON.stringify(j));
};
patch('data/scene_river_unity_all.json', 'objects', false);
patch('data/scene_river.json', 'objects', true);
console.log(touched.join('\n'));
