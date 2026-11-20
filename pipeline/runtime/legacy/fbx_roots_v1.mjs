// World transforms of FBX model instances and of objects parented under FBX-internal nodes (SCENE.md gaps 1/5).
// The scene extractor leaves those at the origin. Here:
//   FBX instance root (fileID -8679921383154817045, Unity's constant root Transform id) world =
//     world(m_TransformParent) * local(root modifications)
//   FBX-internal node used as a parent (e.g. -9167195302609776507 in Machine_Sawmill_M1) world =
//     world(instance root) * local(its modifications)
//   shortcut: internal nodes are treated as direct children of the root and components that the instance
//   does not override default to 0 / identity / 1 (the FBX binary defaults are not read).
// Parents that the expander could not resolve (64-bit prefab-instance ids lose precision when parsed as numbers)
// are resolved here from the raw scene text, where the ids are exact strings.
// Output space: Unity (left-handed, metres). pos [x,y,z], quat [x,y,z,w], scale [x,y,z].
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { buildProjectIndex } from '../../scene/unity_yaml.mjs';
import { createState, expandScene } from '../../scene/expand.mjs';

const ROOT_T = '-8679921383154817045';
const ROOT_GO = '919132149155446097';

export function fbxPlacement(unityRoot, sceneRel) {
  const scenePath = path.join(unityRoot, sceneRel);
  const S = createState(buildProjectIndex(unityRoot));
  expandScene(S, scenePath);
  const N = S.nodes;
  const raw = fs.readFileSync(scenePath, 'utf8');

  // raw: stripped docs and prefab instance parents with exact ids
  const strippedRaw = new Map(); // id -> {pi, fid, guid}
  for (const m of raw.matchAll(/^--- !u!4 &(\d+) stripped\r?\nTransform:\r?\n\s+m_CorrespondingSourceObject: \{fileID: (-?\d+), guid: (\w+)[^\n]*\r?\n\s+m_PrefabInstance: \{fileID: (\d+)\}/gm)) {
    strippedRaw.set(m[1], { fid: m[2], guid: m[3], pi: m[4] });
  }
  const instParentRaw = new Map();
  for (const m of raw.matchAll(/^--- !u!1001 &(\d+)\r?\nPrefabInstance:[\s\S]*?m_TransformParent: \{fileID: (-?\d+)\}/gm)) instParentRaw.set(m[1], m[2]);

  const V = (v, d = 0) => new THREE.Vector3(v?.x !== undefined ? +v.x : d, v?.y !== undefined ? +v.y : d, v?.z !== undefined ? +v.z : d);
  const Q = (v) => new THREE.Quaternion(+(v?.x ?? 0), +(v?.y ?? 0), +(v?.z ?? 0), v?.w === undefined ? 1 : +v.w).normalize();
  const local = (b) => new THREE.Matrix4().compose(V(b?.m_LocalPosition), Q(b?.m_LocalRotation), V(b?.m_LocalScale, 1));
  const isT = (n) => n && (n.classId === 4 || n.classId === 224);

  const instByCtx = new Map(); // "<ctx>/<id>" -> instance
  for (const i of S.instances) instByCtx.set(`${i.ctx}/${i.id}`, i);

  // key of the expanded node for a stripped scene transform (fallback for unresolved parents)
  function strippedKey(fid) {
    const s = strippedRaw.get(String(fid));
    if (!s) return null;
    const ictx = `/${s.pi}`;
    if (s.fid === ROOT_T || /\.fbx$/i.test(S.index.guidToPath.get(s.guid) || '')) return `${ictx}#fbx:${s.fid}`;
    return nestedKey(ictx, s.fid, 0);
  }
  // Objects of nested prefabs are referenced from the outer file as (nestedInstanceId ^ sourceFileId) & 2^63-1.
  const childCtx = new Map(); // ctx -> Set(nested instance ids)
  for (const k of N.keys()) {
    const m = /^(.*)\/(\d+)#/.exec(k);
    if (!m) continue;
    if (!childCtx.has(m[1])) childCtx.set(m[1], new Set());
    childCtx.get(m[1]).add(m[2]);
  }
  const MASK = (1n << 63n) - 1n;
  function nestedKey(ctx, fid, depth) {
    if (N.has(`${ctx}#${fid}`)) return `${ctx}#${fid}`;
    if (N.has(`${ctx}#fbx:${fid}`)) return `${ctx}#fbx:${fid}`;
    if (depth > 4) return null;
    for (const p of childCtx.get(ctx) || []) {
      const f = ((BigInt(fid) ^ BigInt(p)) & MASK).toString();
      const k = nestedKey(`${ctx}/${p}`, f, depth + 1);
      if (k) return k;
    }
    return null;
  }
  function instParentKey(inst) {
    if (inst.parentKey) return inst.parentKey;
    if (inst.ctx !== '') return null;
    const p = instParentRaw.get(String(inst.id));
    return p && p !== '0' ? strippedKey(p) : null;
  }

  const memo = new Map();
  function world(key, depth = 0) {
    if (!key) return new THREE.Matrix4();
    if (memo.has(key)) return memo.get(key);
    if (depth > 200) throw new Error('cycle ' + key);
    let w;
    const fm = /^(.*)#fbx:(-?\d+)$/.exec(key);
    if (fm) {
      const inst = instByCtx.get(fm[1]);
      const rootKey = `${fm[1]}#fbx:${ROOT_T}`;
      const rb = N.get(rootKey)?.body;
      const rootW = new THREE.Matrix4().multiplyMatrices(world(inst ? instParentKey(inst) : null, depth + 1), local(rb));
      w = fm[2] === ROOT_T ? rootW : new THREE.Matrix4().multiplyMatrices(rootW, local(N.get(key)?.body));
    } else {
      const n = N.get(key);
      if (!n || !isT(n)) w = new THREE.Matrix4();
      else w = new THREE.Matrix4().multiplyMatrices(world(n.parentKey, depth + 1), local(n.body));
    }
    memo.set(key, w);
    return w;
  }
  const trs = (m) => {
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(p, q, s);
    const r = (v) => +v.toFixed(5);
    return { pos: p.toArray().map(r), quat: q.toArray().map(r), scale: s.toArray().map(r) };
  };
  const transformOf = new Map();
  for (const [k, n] of N) if (isT(n) && n.goKey) transformOf.set(n.goKey, k);

  // active in hierarchy, following FBX roots up to their instance parent
  function activeT(tk, depth = 0) {
    if (!tk || depth > 200) return true;
    const fm = /^(.*)#fbx:(-?\d+)$/.exec(tk);
    if (fm) {
      const g = N.get(`${fm[1]}#fbx:${ROOT_GO}`);
      if (g && g.body.m_IsActive !== undefined && Number(g.body.m_IsActive) === 0) return false;
      const inst = instByCtx.get(fm[1]);
      return activeT(inst ? instParentKey(inst) : null, depth + 1);
    }
    const n = N.get(tk);
    if (!n) return true;
    const go = n.goKey && N.get(n.goKey);
    if (go && Number(go.body.m_IsActive) === 0) return false;
    return activeT(n.parentKey, depth + 1);
  }
  const goOfT = (tk) => (tk && !tk.includes('#fbx:') ? N.get(tk)?.goKey || null : null);
  // nearest ancestor GameObject (key) of a transform key, skipping FBX-internal nodes
  function ancestors(tk) {
    const out = [];
    for (let k = tk, d = 0; k && d < 200; d++) {
      const fm = /^(.*)#fbx:(-?\d+)$/.exec(k);
      if (fm) { const inst = instByCtx.get(fm[1]); k = inst ? instParentKey(inst) : null; }
      else { const g = goOfT(k); if (g) out.push(g); k = N.get(k)?.parentKey || null; }
    }
    return out;
  }

  const instances = [];
  for (const inst of S.instances) {
    if (!/\.fbx$/i.test(inst.sourcePath || '')) continue;
    const ictx = `${inst.ctx}/${inst.id}`;
    const rootKey = `${ictx}#fbx:${ROOT_T}`;
    const name = N.get(`${ictx}#fbx:${ROOT_GO}`)?.body.m_Name ?? path.basename(inst.sourcePath, '.fbx');
    const pk = instParentKey(inst);
    instances.push({
      key: ictx, name: String(name), source: inst.sourcePath,
      unresolved: !pk && (inst.ctx !== '' || (instParentRaw.get(String(inst.id)) || '0') !== '0'),
      active: activeT(rootKey), ancestors: ancestors(pk), world: trs(world(rootKey)), m: world(rootKey),
    });
  }
  // every GameObject: world TRS with the FBX fix (only needed for objects below FBX nodes)
  const goWorld = (goKey) => { const tk = transformOf.get(goKey); return tk ? { ...trs(world(tk)), m: world(tk), active: activeT(tk) } : null; };
  const goAncestors = (goKey) => ancestors(transformOf.get(goKey));
  // FBX instance (ctx key) a GameObject hangs under, first FBX node met walking up
  function ownerInstance(goKey) {
    for (let k = transformOf.get(goKey), d = 0; k && d < 200; d++) {
      const fm = /^(.*)#fbx:(-?\d+)$/.exec(k);
      if (fm) return fm[1];
      k = N.get(k)?.parentKey || null;
    }
    return null;
  }
  return { instances, goWorld, goAncestors, ownerInstance, N, trs, transformOf };
}
