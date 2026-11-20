// Prefab-instance expansion for Unity scene/prefab files.
// Every object gets a global key "<ctx>#<localId>", where ctx is the chain of
// PrefabInstance ids that leads to the file (scene ctx = "").
// Stripped docs are aliases to the nested object they stand for.
// Modifications of an instance are applied to the nested subtree, targeted by
// "<guid>:<fileID>" (fallback: the immediate source guid).
import path from 'node:path';
import { readDocs } from './unity_yaml.mjs';
import { fbxModel } from './fbx_model.mjs';

// opts.fbx = {cacheDir}: expand FBX instances into Unity's real imported objects (fbx_model.mjs) instead of synthetic nodes.
export function createState(index, opts = {}) {
  return { index, opts, nodes: new Map(), instances: [], warnings: [], cache: new Map(),
    idCache: new Map(), docIds: new Map(), fbxStripped: new Set(), staleStripped: new Set(), instIds: new Set(),
    stats: { staleMods: 0, bugMods: 0, staleRefs: 0, bugRefs: 0, staleStripped: 0, bugStripped: 0,
      fbxInternalStripped: 0, fbxInternalRefs: 0 } };
}

// All local fileIDs reachable from a prefab guid through its nested PrefabInstances.
export function chainIds(S, guid) {
  if (!guid) return new Set();
  if (S.idCache.has(guid)) return S.idCache.get(guid);
  const out = new Set();
  const seen = new Set([guid]);
  const stack = [guid];
  while (stack.length) {
    const g = stack.pop();
    const f = fileByGuid(S, g);
    if (!f) continue;
    for (const d of f.docs) {
      out.add(String(d.id));
      if (d.classId === 1001 && !d.stripped && d.body.m_SourcePrefab) {
        const ng = d.body.m_SourcePrefab.guid;
        if (ng && !seen.has(ng)) { seen.add(ng); stack.push(ng); }
      }
    }
  }
  S.idCache.set(guid, out);
  return out;
}

function fileByGuid(S, guid) {
  if (!guid) return null;
  if (S.cache.has(guid)) return S.cache.get(guid);
  const rel = S.index.guidToPath.get(guid);
  let f = null;
  if (rel && /\.(prefab|unity)$/.test(rel)) {
    f = { guid, path: rel, docs: readDocs(path.join(S.index.unityRoot, rel)) };
  }
  S.cache.set(guid, f);
  return f;
}

const isRefObj = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'fileID' in v &&
  Object.keys(v).every((k) => ['fileID', 'guid', 'type'].includes(k));

// Convert serialized refs to {$key} (internal), {$asset} (other guid), or null.
export function convertRefs(S, v, localMap, fileGuid) {
  if (Array.isArray(v)) return v.map((x) => convertRefs(S, x, localMap, fileGuid));
  if (isRefObj(v)) {
    const fid = String(v.fileID);
    if (fid === '0') return null;
    if (!v.guid || v.guid === fileGuid) {
      const k = localMap.get(fid);
      if (k) return { $key: k };
      // PrefabInstance docs are not nodes; refs to them (e.g. SceneRoots.m_Roots) are resolved by id
      if (S.instIds.has(`${fileGuid || 'scene'}:${fid}`)) return { $instance: fid };
      // Bug if the id exists in this very file; otherwise a dangling (stale) reference.
      const own = S.docIds.get(fileGuid || 'scene');
      if (S.fbxStripped.has(`${fileGuid || 'scene'}:${fid}`)) S.stats.fbxInternalRefs++;
      else if (S.staleStripped.has(`${fileGuid || 'scene'}:${fid}`)) S.stats.staleRefs++;
      else if (own && own.has(fid)) { S.stats.bugRefs++; S.warnings.push(`BUG unresolved internal ref ${fid} in ${fileGuid || 'scene'}`); }
      else S.stats.staleRefs++;
      return { $unresolved: fid };
    }
    return { $asset: v.guid, fileID: fid, path: S.index.guidToPath.get(v.guid) || null };
  }
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) o[k] = convertRefs(S, v[k], localMap, fileGuid);
    return o;
  }
  return v;
}

// Apply a Unity propertyPath ("m_Materials.Array.data[0]", "m_LocalPosition.x") to a body.
export function setPath(obj, p, v) {
  const toks = p.split('.');
  let cur = obj;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const last = i === toks.length - 1;
    if (t === 'Array' || t === 'size') continue;
    let m = /^data\[(\d+)\]$/.exec(t);
    let key = null, idx = null;
    if (m) idx = Number(m[1]);
    else if ((m = /^(.*)\[(\d+)\]$/.exec(t))) { key = m[1]; idx = Number(m[2]); }
    if (idx !== null) {
      if (key !== null) { if (!Array.isArray(cur[key])) cur[key] = []; cur = cur[key]; }
      if (!Array.isArray(cur)) return false;
      if (last) { cur[idx] = v; return true; }
      if (!cur[idx] || typeof cur[idx] !== 'object') cur[idx] = {};
      cur = cur[idx];
      continue;
    }
    if (last) { cur[t] = v; return true; }
    // "x.Array.data[N]" targets a list: create it, else data[N] on a plain object is silently dropped
    if (toks[i + 1] === 'Array') { if (!Array.isArray(cur[t])) cur[t] = []; }
    else if (!cur[t] || typeof cur[t] !== 'object') cur[t] = {};
    cur = cur[t];
  }
  return true;
}

// shortcut: FBX-internal hierarchy is not in YAML; one synthetic node per
// modification target, first transform-class target = instance root.
// Upgrade when FBX node names are parsed from the binary/.meta tables.
function synthFbx(S, inst, srcGuid, ctx) {
  const idx = new Map();
  const roots = [];
  const mods = (inst.body.m_Modification && inst.body.m_Modification.m_Modifications) || [];
  for (const m of mods) {
    const t = m.target;
    if (!t) continue;
    const fid = String(t.fileID);
    if (idx.has(`${srcGuid}:${fid}`)) continue;
    const p = m.propertyPath || '';
    const classId = /^m_Local/.test(p) ? 4 : p === 'm_Name' || p === 'm_IsActive' ? 1 : /^m_Materials/.test(p) ? 23 : 0;
    const key = `${ctx}#fbx:${fid}`;
    S.nodes.set(key, { key, classId, cls: 'FBXObject', file: srcGuid, id: fid, ctx, body: {},
      parentKey: null, goKey: null, componentKeys: [], removed: false, synthetic: true });
    idx.set(`${srcGuid}:${fid}`, key);
    if (classId === 4 && roots.length === 0) roots.push(key);
  }
  return { idx, roots };
}

// FBX instance with the objects Unity imports (ids exact when the import artifact exists). Bodies use the YAML shapes.
const MASK = (1n << 63n) - 1n;
function realFbx(S, inst, srcGuid, ctx) {
  const rel = S.index.guidToPath.get(srcGuid);
  const M = fbxModel(S.index.unityRoot, rel, S.opts.fbx.cacheDir);
  S.fbxSources = S.fbxSources || new Map();
  S.fbxSources.set(srcGuid, { rel, source: M.source, artifact: M.artifact || null, error: M.error || null });
  const idx = new Map();
  const keyOf = (id) => `${ctx}#fbx:${id}`;
  const xyz = (a) => ({ x: a[0], y: a[1], z: a[2] });
  for (const o of M.objects.values()) {
    const key = keyOf(o.id);
    let body = {};
    if (o.classID === 1) body = { m_Name: o.name ?? rel.split('/').pop().replace(/.fbx$/i, ''), m_IsActive: 1, m_Component: o.components.map((c) => ({ component: { $key: keyOf(c) } })) };
    else if (o.classID === 4) body = { m_GameObject: { $key: keyOf(o.go) }, m_LocalPosition: xyz(o.pos), m_LocalRotation: { x: o.rot[0], y: o.rot[1], z: o.rot[2], w: o.rot[3] }, m_LocalScale: xyz(o.scale), m_Father: o.father && o.father !== '0' ? { $key: keyOf(o.father) } : null };
    else if (o.classID === 33) body = { m_GameObject: { $key: keyOf(o.go) }, m_Mesh: { $asset: srcGuid, fileID: o.mesh, path: rel, meshName: M.meshName.get(o.mesh) ?? null } };
    else if (o.classID === 23 || o.classID === 137) body = { m_GameObject: { $key: keyOf(o.go) }, m_Enabled: o.enabled ? 1 : 0, m_Materials: o.materials.map((n) => (!n ? null : n.guid ? { $asset: n.guid, fileID: '2100000', path: S.index.guidToPath.get(n.guid) || null } : { $fbxMaterial: n.fbx, fbx: rel })) };
    else continue;
    const cls = { 1: 'GameObject', 4: 'Transform', 33: 'MeshFilter', 23: 'MeshRenderer', 137: 'SkinnedMeshRenderer' }[o.classID];
    S.nodes.set(key, { key, classId: o.classID, cls, file: srcGuid, id: o.id, ctx, body, parentKey: null, goKey: null, componentKeys: [],
      removed: false, fbx: true, fbxSource: M.source });
    idx.set(`${srcGuid}:${o.id}`, key);
  }
  for (const key of idx.values()) {
    const n = S.nodes.get(key);
    if (n.classId === 1) n.componentKeys = n.body.m_Component.map((c) => c.component.$key).filter((k) => S.nodes.has(k));
    else { n.goKey = n.body.m_GameObject?.$key || null; if (n.classId === 4) n.parentKey = n.body.m_Father?.$key || null; }
  }
  const rootKey = keyOf('-8679921383154817045');
  return { idx, roots: S.nodes.has(rootKey) ? [rootKey] : [] };
}

function addCombined(sub, instId, fileKey, idx) {
  const p = BigInt(instId);
  const pre = sub.srcGuid + ':';
  for (const [k, v] of [...sub.idx]) {
    if (!k.startsWith(pre)) continue;
    const f = BigInt(k.slice(pre.length).replace(/^fbxnode:.*/, '0') || '0');
    if (f === 0n) continue;
    const c = `${fileKey}:${((p ^ f) & MASK).toString()}`;
    if (!idx.has(c)) idx.set(c, v);
    if (!sub.idx.has(c)) sub.idx.set(c, v);
  }
}

// Expand one file (scene or prefab) at context ctx. Returns
// { idx: Map("guid:fileID" -> key), localMap, roots: [keys], srcGuid }.
export function expandFile(S, file, ctx) {
  const fg = file.guid || null;
  const fileKey = fg || 'scene';
  if (!S.docIds.has(fileKey)) S.docIds.set(fileKey, new Set(file.docs.map((d) => String(d.id))));
  const localMap = new Map();
  const idx = new Map();
  const created = [];
  const instDocs = [];
  const stripped = [];

  for (const d of file.docs) {
    if (d.classId === 1001 && !d.stripped) { instDocs.push(d); S.instIds.add(`${fileKey}:${d.id}`); continue; }
    if (d.stripped) { stripped.push(d); continue; }
    const key = `${ctx}#${d.id}`;
    S.nodes.set(key, { key, classId: d.classId, cls: d.cls, file: fileKey, id: String(d.id), ctx,
      body: d.body, parentKey: null, goKey: null, componentKeys: [], removed: false, instanceChain: ctx });
    localMap.set(String(d.id), key);
    idx.set(`${fileKey}:${d.id}`, key);
    created.push(key);
  }

  // 1. expand nested instances recursively
  const subs = new Map();
  for (const inst of instDocs) {
    const instId = String(inst.id);
    const srcGuid = inst.body.m_SourcePrefab && inst.body.m_SourcePrefab.guid;
    const srcFile = fileByGuid(S, srcGuid);
    if (!srcFile) {
      const rel = S.index.guidToPath.get(srcGuid) || '';
      if (/\.fbx$/i.test(rel) && S.opts.fbx) {
        const r = realFbx(S, inst, srcGuid, `${ctx}/${instId}`);
        subs.set(instId, { ...r, srcGuid, missing: false, fbx: true });
        for (const [k, v] of r.idx) idx.set(k, v);
        continue;
      }
      if (/\.fbx$/i.test(rel)) {
        // FBX internals are binary: approximate with one synthetic node per mod target.
        subs.set(instId, { ...synthFbx(S, inst, srcGuid, `${ctx}/${instId}`), srcGuid, missing: false, synthetic: true });
        for (const [k, v] of subs.get(instId).idx) idx.set(k, v);
        continue;
      }
      S.warnings.push(`missing source prefab guid ${srcGuid} for instance ${instId} in ${fileKey}`);
      subs.set(instId, { idx: new Map(), roots: [], srcGuid, missing: true });
      continue;
    }
    const sub = expandFile(S, srcFile, `${ctx}/${instId}`);
    subs.set(instId, { ...sub, srcGuid, missing: false });
    for (const [k, v] of sub.idx) idx.set(k, v);
    if (S.opts.fbx) addCombined(subs.get(instId), instId, fileKey, idx);
  }

  // FBX subs: combined ids as well
  if (S.opts.fbx) for (const [instId, sub] of subs) if (sub.fbx) addCombined(sub, instId, fileKey, idx);

  // 2. stripped docs alias into nested subtrees
  for (const s of stripped) {
    const sub = subs.get(String(s.body.m_PrefabInstance && s.body.m_PrefabInstance.fileID));
    const c = s.body.m_CorrespondingSourceObject;
    const k = sub && c ? sub.idx.get(`${c.guid}:${c.fileID}`) : undefined;
    if (k) { localMap.set(String(s.id), k); idx.set(`${fileKey}:${s.id}`, k); }
    else if (sub && sub.synthetic) { S.stats.fbxInternalStripped++; S.fbxStripped.add(`${fileKey}:${s.id}`); }
    else if (c && (/\.fbx$/i.test(S.index.guidToPath.get(c.guid) || '') || S.fbxStripped.has(`${c.guid}:${c.fileID}`))) {
      // object lives inside an FBX (binary, no YAML body), directly or via a nested prefab's FBX-internal stripped doc
      S.stats.fbxInternalStripped++; S.fbxStripped.add(`${fileKey}:${s.id}`);
    }
    else if (sub && c && chainIds(S, sub.srcGuid).has(String(c.fileID))) {
      S.stats.bugStripped++; S.warnings.push(`BUG unresolved stripped doc ${s.id} (${s.cls}) in ${fileKey}`);
    } else { S.stats.staleStripped++; S.staleStripped.add(`${fileKey}:${s.id}`); }
  }

  // 3. convert refs of own nodes, derive parent/goKey/components
  const roots = [];
  for (const key of created) {
    const n = S.nodes.get(key);
    n.body = convertRefs(S, n.body, localMap, fg);
    const b = n.body;
    if (n.classId === 4 || n.classId === 224) {
      n.parentKey = b.m_Father ? b.m_Father.$key || null : null;
      if (!n.parentKey) roots.push(key);
      n.goKey = b.m_GameObject ? b.m_GameObject.$key || null : null;
    } else if (n.classId === 1) {
      n.componentKeys = (b.m_Component || []).map((c) => c && c.component && c.component.$key).filter(Boolean);
    } else {
      n.goKey = b.m_GameObject ? b.m_GameObject.$key || null : null;
    }
  }

  // 4. attach instance roots and apply modifications (values resolved in this file's space)
  for (const inst of instDocs) {
    const instId = String(inst.id);
    const sub = subs.get(instId);
    const mod = inst.body.m_Modification || {};
    const tp = convertRefs(S, mod.m_TransformParent || null, localMap, fg);
    const parentKey = tp && tp.$key ? tp.$key : null;
    for (const rk of sub.roots) S.nodes.get(rk).parentKey = parentKey;
    // opt-in (Map_4, LC_NESTED_ROOTS=1): a prefab whose root IS a nested instance (Asset_Slot.prefab = Asset_Slot.fbx) has no own roots; its parent-less nested roots must count as roots of the prefab, else the outer instance cannot attach it (Map4 QueueSlot pads floated at the origin)
    if (process.env.LC_NESTED_ROOTS && !parentKey) roots.push(...sub.roots);
    const applied = { modified: 0, unresolvedTargets: 0 };
    for (const m of mod.m_Modifications || []) {
      const t = m.target;
      if (!t) continue;
      const k = sub.idx.get(`${t.guid}:${t.fileID}`) || sub.idx.get(`${sub.srcGuid}:${t.fileID}`);
      if (!k) {
        // Stale override: target fileID no longer exists in the source chain (Unity ignores it).
        // Anything else is a parser/expansion bug and is reported as such.
        applied.unresolvedTargets++;
        const stale = !chainIds(S, sub.srcGuid).has(String(t.fileID));
        S.stats[stale ? 'staleMods' : 'bugMods']++;
        if (!stale) S.warnings.push(`BUG unresolved mod target ${t.fileID} ${m.propertyPath} in ${fileKey}`);
        continue;
      }
      let value = m.value;
      if (isRefObj(m.objectReference) && String(m.objectReference.fileID) !== '0') value = convertRefs(S, m.objectReference, localMap, fg);
      setPath(S.nodes.get(k).body, m.propertyPath, value);
      applied.modified++;
    }
    for (const rc of mod.m_RemovedComponents || []) {
      const ref = rc.component || rc.target || rc;
      const k = ref && ref.fileID != null ? sub.idx.get(`${ref.guid || sub.srcGuid}:${ref.fileID}`) : null;
      if (k) S.nodes.get(k).removed = true;
    }
    // m_RemovedGameObjects: the GameObject (and its whole subtree, resolved later through the transforms) is gone
    for (const rg of mod.m_RemovedGameObjects || []) {
      const k = rg && rg.fileID != null ? sub.idx.get(`${rg.guid || sub.srcGuid}:${rg.fileID}`) : null;
      if (k) { S.nodes.get(k).removedGameObject = true; (S.removedGameObjects ||= new Set()).add(k); }
    }
    S.instances.push({
      ctx, id: instId, sourceGuid: sub.srcGuid, sourcePath: S.index.guidToPath.get(sub.srcGuid) || null,
      parentKey, rootKeys: sub.roots, modifications: applied.modified, unresolvedTargets: applied.unresolvedTargets,
      missing: !!sub.missing,
    });
  }

  return { idx, localMap, roots, srcGuid: fg };
}

// Entry point: expand the scene file. Returns the state with all nodes.
export function expandScene(S, scenePath) {
  const scene = { guid: null, path: scenePath, docs: readDocs(scenePath) };
  const res = expandFile(S, scene, '');
  return { ...S, sceneIdx: res.idx, sceneLocalMap: res.localMap };
}
