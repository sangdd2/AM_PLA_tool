// FBX-internal object ids (Unity 2022, ModelImporter fileIdsGeneration 2, internalIDToNameTable: []).
//
// Findings (docs/FIDELITY.md §1):
//  - Asset objects (Mesh) use fileID = int64(xxHash64("Type:Mesh->" + <node name> + <collision index>)), verified on every
//    referenced mesh id of the scene closure.
//  - The prefab root is constant: GameObject 919132149155446097, Transform -8679921383154817045.
//  - GameObject / Transform / MeshFilter / MeshRenderer ids of non-root nodes do NOT follow that formula (no candidate string,
//    hash or parent combination tested reproduces them). They are read from Unity's own import result instead: the imported
//    model artifact in Library/Artifacts (SerializedFile v22; pathID == fileID), matched to its FBX by the hashed mesh ids and
//    validated against the FBX node names. Without the Library the ids are matched structurally (see structuralTable).
import fs from 'node:fs';
import path from 'node:path';
import { xxh64, toSigned } from './hashes.mjs';
import { readSerialized, gameObjectInfo, transformInfo } from './unity_artifact.mjs';

export const ROOT_GO = '919132149155446097';
export const ROOT_T = '-8679921383154817045';
export const meshFileId = (name, index = 0) => toSigned(xxh64(Buffer.from(`Type:Mesh->${name}${index}`, 'utf8'))).toString();

// Index Library/Artifacts once: for every serialized artifact, the set of pathIDs (as strings). Cached on disk.
export function artifactIndex(unityRoot, cacheFile) {
  const dir = path.join(unityRoot, 'Library/Artifacts');
  if (!fs.existsSync(dir)) return null;
  let cache = {};
  if (cacheFile && fs.existsSync(cacheFile)) try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { cache = {}; }
  const out = {};
  for (const sub of fs.readdirSync(dir)) {
    const sd = path.join(dir, sub);
    if (!fs.statSync(sd).isDirectory()) continue;
    for (const f of fs.readdirSync(sd)) {
      if (f.includes('.')) continue;
      const p = path.join(sd, f);
      const st = fs.statSync(p);
      const key = `${sub}/${f}`;
      if (cache[key] && cache[key].size === st.size) { out[key] = cache[key]; continue; }
      let ent = { size: st.size, roots: false, meshes: [] };
      try {
        const head = fs.readFileSync(p);
        if (head.length > 48 && head.readUInt32BE(8) >= 22) {
          const s = readSerialized(p);
          ent.roots = s.objects.some((o) => String(o.pathID) === ROOT_GO);
          if (ent.roots) ent.meshes = s.objects.filter((o) => o.classID === 43).map((o) => String(o.pathID));
        }
      } catch { /* not a serialized file */ }
      out[key] = ent;
    }
  }
  if (cacheFile) fs.writeFileSync(cacheFile, JSON.stringify(out));
  return { dir, entries: out };
}

// FBX-internal objects as Unity imported them: Map(fileID -> {classID, name?, go?, father?, children?, pos, rot, scale, mesh?})
export function readModelArtifact(file) {
  const s = readSerialized(file);
  const objs = new Map();
  for (const o of s.objects) {
    const id = String(o.pathID);
    const e = { id, classID: o.classID };
    if (o.classID === 1) { const g = gameObjectInfo(o); e.name = g.name; e.components = g.components.map(String); }
    else if (o.classID === 4) {
      const t = transformInfo(o);
      Object.assign(e, { go: String(t.go), father: String(t.father), children: t.children.map(String), pos: t.pos, rot: t.rot, scale: t.scale });
    } else if (o.classID === 33 || o.classID === 23 || o.classID === 137) {
      const d = o.data; const le = o.le;
      e.go = String(le ? d.readBigInt64LE(44) : d.readBigInt64BE(44));
      if (o.classID === 33) e.mesh = String(le ? d.readBigInt64LE(56) : d.readBigInt64BE(56));
    }
    objs.set(id, e);
  }
  return objs;
}

// Find the artifact of one FBX: it holds the root ids and every hashed mesh id of the FBX's mesh nodes.
export function findModelArtifact(index, meshIds) {
  if (!index) return null;
  const want = meshIds;
  let best = null;
  for (const [key, e] of Object.entries(index.entries)) {
    if (!e.roots) continue;
    const have = new Set(e.meshes);
    const hit = want.filter((w) => have.has(w)).length;
    if (want.length && hit === want.length && have.size === want.length) {
      if (!best || fs.statSync(path.join(index.dir, key)).mtimeMs > best.mtime) best = { key, mtime: fs.statSync(path.join(index.dir, key)).mtimeMs };
    }
  }
  return best ? path.join(index.dir, best.key) : null;
}
