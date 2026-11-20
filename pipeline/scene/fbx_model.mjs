// The objects Unity creates when it imports one FBX (GameObjects, Transforms, MeshFilters, MeshRenderers), keyed by their
// fileID, with the import result (Unity space: x mirrored, file units applied, single root collapsed, axis conversion on
// the root). Source of ids/values, in order:
//   1. Unity's own import artifact (Library/Artifacts, see fbx_ids.mjs): exact ids and transforms.
//   2. Structural fallback from the FBX file (fbx_parse.mjs): root ids are constant, mesh ids are hashed exactly; other
//      ids cannot be derived, so those objects get synthetic ids "fbxnode:<path>" and scene references to them stay
//      unresolved (reported). Transforms follow the importer rules documented in docs/FIDELITY.md §2.
import fs from 'node:fs';
import path from 'node:path';
import { readFbx } from '../assets/fbx_parse.mjs';
import { ROOT_GO, ROOT_T, meshFileId, artifactIndex, findModelArtifact } from './fbx_ids.mjs';
import { readSerialized, gameObjectInfo, transformInfo } from './unity_artifact.mjs';

const cache = new Map();
let INDEX;

function readArtifactObjects(file) {
  const s = readSerialized(file);
  const out = new Map();
  out.allIds = new Set(s.objects.map((o) => String(o.pathID)));
  const big = (d, o, le) => String(le ? d.readBigInt64LE(o) : d.readBigInt64BE(o));
  const mats = new Map();
  for (const o of s.objects) if (o.classID === 21) {
    const d = o.data; const n = d.readInt32LE(40); mats.set(String(o.pathID), d.toString('utf8', 44, 44 + n));
  }
  for (const o of s.objects) {
    const id = String(o.pathID), d = o.data, le = o.le;
    if (o.classID === 1) { const g = gameObjectInfo(o); out.set(id, { id, classID: 1, name: g.name, components: g.components.map(String) }); }
    else if (o.classID === 4) {
      const t = transformInfo(o);
      out.set(id, { id, classID: 4, go: String(t.go), father: String(t.father), children: t.children.map(String), pos: t.pos, rot: t.rot, scale: t.scale });
    } else if (o.classID === 33) out.set(id, { id, classID: 33, go: big(d, 44, le), mesh: big(d, 56, le) });
    else if (o.classID === 23 || o.classID === 137) {
      const n = d.readInt32LE(72); const materials = [];
      for (let i = 0; i < n; i++) { const pid = big(d, 80 + i * 12, le); materials.push(mats.get(pid) ?? null); }
      out.set(id, { id, classID: o.classID, go: big(d, 44, le), enabled: d[52] !== 0, materials });
    }
  }
  return out;
}

// FBX node name -> local TRS in Unity space (structural fallback): mirror x, unit scale on translations.
function structural(fbx) {
  const out = new Map();
  const unit = (fbx.settings.unitScaleFactor ?? 1) / 100;
  const roots = fbx.roots.map((u) => fbx.models.get(u));
  const deg = Math.PI / 180;
  const quat = (r) => { // FBX euler XYZ (R = Rz*Ry*Rx), then x-mirror: (x,-y,-z,w)
    const [x, y, z] = r.map((v) => v * deg / 2);
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const q = [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
    return [q[0], -q[1], -q[2], q[3]];
  };
  const trs = (m) => ({ pos: [-m.t[0] * unit, m.t[1] * unit, m.t[2] * unit], rot: quat(m.r), scale: m.s.slice() });
  const add = (id, o) => out.set(id, { id, ...o });
  const single = roots.length === 1;
  const rootT = single ? trs(roots[0]) : { pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] };
  add(ROOT_GO, { classID: 1, name: null, components: [ROOT_T] });
  add(ROOT_T, { classID: 4, go: ROOT_GO, father: '0', children: [], ...rootT });
  const visit = (m, fatherT, pathStr) => {
    const p = pathStr ? `${pathStr}/${m.name}` : m.name;
    const goId = `fbxnode:${p}`, tId = `fbxnode:${p}#T`;
    add(goId, { classID: 1, name: m.name, components: [tId] });
    add(tId, { classID: 4, go: goId, father: fatherT, children: [], ...trs(m) });
    out.get(fatherT).children.push(tId);
    if (m.mesh) {
      add(`${goId}#MF`, { classID: 33, go: goId, mesh: meshFileId(m.name) });
      add(`${goId}#MR`, { classID: 23, go: goId, enabled: true, materials: m.materials.slice() });
    }
    for (const c of m.children) visit(fbx.models.get(c), tId, p);
  };
  if (single) { for (const c of roots[0].children) visit(fbx.models.get(c), ROOT_T, ''); }
  else for (const r of roots) visit(r, ROOT_T, '');
  return out;
}

// Returns {source:'artifact'|'structural', objects: Map(id -> obj), meshName: Map(meshId -> node name), fbx, artifact}
export function fbxModel(unityRoot, rel, cacheDir) {
  if (cache.has(rel)) return cache.get(rel);
  const abs = path.join(unityRoot, rel);
  let res = null;
  try {
    const fbx = readFbx(abs);
    const meshNodes = [...fbx.models.values()].filter((m) => m.mesh);
    const meshName = new Map();
    const seen = new Map();
    for (const m of meshNodes) { const i = seen.get(m.name) || 0; seen.set(m.name, i + 1); meshName.set(meshFileId(m.name, i), m.name); }
    if (INDEX === undefined) INDEX = artifactIndex(unityRoot, cacheDir ? path.join(cacheDir, 'artifacts.json') : null);
    const art = findModelArtifact(INDEX, [...meshName.keys()]);
    let objects = null, source = 'structural', allIds = null;
    if (art) {
      objects = readArtifactObjects(art);
      // validate: artifact GameObject names == FBX node names (+ root)
      const names = new Set([...objects.values()].filter((o) => o.classID === 1 && o.id !== ROOT_GO).map((o) => o.name));
      const fbxNames = new Set([...fbx.models.values()].map((m) => m.name));
      const missing = [...names].filter((n) => !fbxNames.has(n));
      if (missing.length) objects = null; else source = 'artifact';
      if (objects) allIds = objects.allIds;
    }
    if (!objects) objects = structural(fbx);
    // default materials: FBX material names per node slot, remapped through the .meta externalObjects (name -> guid)
    const ext = new Map();
    const meta = fs.readFileSync(abs + '.meta', 'utf8');
    for (const m of meta.matchAll(/type: UnityEngine:Material\r?\n\s+assembly: [^\n]*\n\s+name: ([^\r\n]*)\r?\n\s+second: \{fileID: -?\d+, guid: (\w+)/g)) ext.set(m[1].trim(), m[2]);
    const byName = new Map([...fbx.models.values()].map((m) => [m.name, m]));
    for (const o of objects.values()) {
      if (o.classID !== 23 && o.classID !== 137) continue;
      const goName = objects.get(o.go)?.name;
      const fm = (byName.get(goName) || (fbx.roots.length === 1 ? fbx.models.get(fbx.roots[0]) : null))?.materials || [];
      const n = Math.max(o.materials.length, fm.length);
      o.materials = Array.from({ length: n }, (_, i) => { const nm = (typeof o.materials[i] === 'string' ? o.materials[i] : null) ?? fm[i] ?? null; return nm ? { fbx: nm, guid: ext.get(nm) || null } : null; });
    }
    res = { rel, source, objects, allIds, meshName, fbx, artifact: art && source === 'artifact' ? path.relative(unityRoot, art) : null };
  } catch (e) {
    res = { rel, source: 'error', error: e.message, objects: new Map(), meshName: new Map() };
  }
  cache.set(rel, res);
  return res;
}
