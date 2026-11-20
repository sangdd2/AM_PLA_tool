// Reference closure scan (read-only on the Unity project).
// Starts from Map1_Long.unity and Assets/Prefabs/*.prefab, follows every {fileID, guid} reference
// through .unity/.prefab/.asset/.mat files, and records every reachable leaf asset (mesh/texture/anim/font/...).
// Also joins MeshFilter + MeshRenderer per GameObject into "renderers" (mesh -> Unity materials).
// Output: pipeline/assets/scan_report.json (intermediate, not shipped).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGuidIndex, splitDocs, parseRef } from './guid_index.mjs';

const ROOT = 'C:/prj/LumberCity_Tool';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const gi = buildGuidIndex(ROOT);
const relA = (abs) => abs.slice(ROOT.length + 1); // "Assets/..."
const TRAVERSE = /\.(unity|prefab|asset|mat)$/;
const REF_RE = /\{fileID: (-?\d+), guid: ([0-9a-f]{32}), type: (\d)\}/g;

const category = (p) => {
  if (/\.(fbx|obj|mesh)$/i.test(p)) return 'mesh';
  if (/\.(png|tga|jpg|jpeg|psd|exr)$/i.test(p)) return 'texture';
  if (/\.(anim|controller|overrideController)$/i.test(p)) return 'anim';
  if (/\.(mat)$/i.test(p)) return 'material';
  if (/\.(shader|cginc|hlsl|cs)$/i.test(p)) return 'code';
  if (/\.(ttf|otf)$/i.test(p)) return 'font';
  if (/\.(prefab|unity|asset)$/i.test(p)) return 'asset';
  if (/\.(wav|mp3|ogg)$/i.test(p)) return 'audio';
  return 'other';
};

const reachable = new Map(); // abs -> { cat, from:Set }
const renderers = []; // joined MeshFilter+MeshRenderer records

const scalarIn = (body, key) => {
  const m = new RegExp('^\\s*' + key + ':\\s*(.*)$', 'm').exec(body);
  return m ? m[1].trim() : null;
};
const refIn = (body, key) => parseRef(new RegExp(key + ':\\s*(\\{[^}]*\\})').exec(body)?.[1]);

function materialsIn(body) {
  const block = /m_Materials:\s*\n((?:\s*-\s*\{[^\n]*\}\s*\n?)*)/.exec(body);
  if (!block) return [];
  return [...block[1].matchAll(/\{[^}]*\}/g)].map((m) => parseRef(m[0]));
}

function visit(abs, parentRel) {
  if (reachable.has(abs)) { reachable.get(abs).from.add(parentRel); return; }
  reachable.set(abs, { cat: category(abs), from: new Set([parentRel]) });
  if (!TRAVERSE.test(abs) || !fs.existsSync(abs)) return;
  const text = fs.readFileSync(abs, 'utf8');
  const children = new Set();
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text))) {
    const child = gi.get(m[2]);
    if (child && child.startsWith(ROOT + '/Assets/')) children.add(child);
  }
  // Join renderers inside this file (MeshFilter + MeshRenderer on same GameObject).
  const docs = splitDocs(text);
  const goName = new Map();
  for (const d of docs) if (d.classId === 1) goName.set(d.fileId, scalarIn(d.body, 'm_Name'));
  const perGo = new Map();
  for (const d of docs) {
    if (![33, 23, 137].includes(d.classId)) continue;
    const go = refIn(d.body, 'm_GameObject')?.fileID;
    const e = perGo.get(go) ?? (perGo.set(go, {}), perGo.get(go));
    if (d.classId === 33 || d.classId === 137) e.mesh = refIn(d.body, 'm_Mesh');
    if (d.classId === 23 || d.classId === 137) { e.mats = materialsIn(d.body); e.cls = d.classId; }
    if (d.classId === 33) e.cls ??= 33;
  }
  for (const [go, e] of perGo) {
    if (!e.mesh) continue;
    renderers.push({
      file: relA(abs),
      go: goName.get(go) ?? '?',
      cls: e.cls ?? 33,
      meshGuid: e.mesh.guid,
      meshFileID: e.mesh.fileID,
      mesh: e.mesh.guid ? relA(gi.get(e.mesh.guid) || 'MISSING') : 'builtin:' + e.mesh.fileID,
      materials: (e.mats ?? []).map((r) => (r.guid ? relA(gi.get(r.guid) || 'MISSING') : 'builtin:' + r.fileID)),
    });
  }
  edges.set(abs, children);
  for (const c of children) visit(c, relA(abs));
}
const edges = new Map();

const roots = [ROOT + '/Assets/Scenes/Map1_Long.unity'];
for (const f of fs.readdirSync(ROOT + '/Assets/Prefabs')) if (f.endsWith('.prefab')) roots.push(ROOT + '/Assets/Prefabs/' + f);
for (const r of roots) visit(r, 'ROOT:' + relA(r));

const byCat = {};
for (const [abs, v] of reachable) {
  if (v.cat === 'code') continue;
  (byCat[v.cat] ??= []).push({
    path: relA(abs),
    bytes: fs.existsSync(abs) ? fs.statSync(abs).size : 0,
    from: [...v.from].slice(0, 4),
  });
}
// Renderer summary: per (mesh, materials) combo, instance counts. Only from the scene file and reachable prefabs.
const combo = {};
for (const r of renderers) {
  const k = r.mesh + '#' + r.meshFileID + ' <- ' + r.materials.join(' | ');
  combo[k] ??= { mesh: r.mesh, meshFileID: r.meshFileID, materials: r.materials, names: new Set(), files: new Set() };
  combo[k].names.add(r.go);
  combo[k].files.add(r.file);
}
const comboOut = Object.values(combo).map((c) => ({ ...c, names: [...c.names].slice(0, 12), files: [...c.files] }));

const report = {
  generated: new Date().toISOString(),
  roots: roots.map(relA),
  counts: Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, v.length])),
  bytes: Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, v.reduce((a, b) => a + b.bytes, 0)])),
  leaves: byCat,
  renderers: comboOut,
};
fs.writeFileSync(path.join(HERE, 'scan_report.json'), JSON.stringify(report, null, 1));
console.log('counts', report.counts);
console.log('renderer combos', comboOut.length, 'renderer records', renderers.length);
