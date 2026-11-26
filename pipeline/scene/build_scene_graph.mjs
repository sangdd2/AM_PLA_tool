#!/usr/bin/env node
// data/scene_graph.json (CONTRACTS_V2 §1.3): every renderer of Map1_Long as a node with Unity-exact transforms.
//   node pipeline/scene/build_scene_graph.mjs [--report]       (env UNITY_ROOT, default C:/prj/LumberCity_Tool)
// Steps (docs/FIDELITY.md):
//   1. expand the scene + prefabs (expand.mjs) with FBX instances expanded into Unity's imported objects (fbx_model.mjs:
//      exact fileIDs from the import artifact; mesh ids = xxHash64("Type:Mesh->name+i")).
//   2. local TRS from YAML after prefab modifications; world = parent ∘ local in Unity space (matrices).
//   3. renderer -> GLB model/node; per model node a mesh matrix (three space) placing the GLB geometry in the Unity
//      node's local frame: L = conv(F)^-1 · Ry(180°) · G   (F = FBX node frame from the import, G = GLB node world).
//   4. entities linked from data/level_studio_default.json, layers, world bounds; oracle report vs the Luna dump.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { buildProjectIndex } from './unity_yaml.mjs';
import { createState, expandScene } from './expand.mjs';
import { fbxModel } from './fbx_model.mjs';
import { glbNodes } from './glb_nodes.mjs';
import { ROOT_GO, ROOT_T } from './fbx_ids.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const SCENE = process.env.SCENE || 'Assets/Scenes/Map4.unity';
const CACHE = path.join(HERE, '.cache');
// OUT_DIR (map2+): graph/report/new sprite materials go there; data/materials.json and existing data/textures stay untouched
const OUT_DIR = process.env.OUT_DIR ? path.resolve(ROOT, process.env.OUT_DIR) : null;
const OUT = OUT_DIR ? path.join(OUT_DIR, 'scene_graph.json') : path.join(ROOT, 'data/scene_graph.json');
const REPORT = OUT_DIR ? path.join(OUT_DIR, 'scene_graph_report.json') : path.join(HERE, 'scene_graph_report.json');
if (OUT_DIR) fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

// ThoMoc Map4: the inactive Map_3 root (old map left in the scene, never shown) is not part of the graph
const EXCLUDE = new RegExp(process.env.EXCLUDE_ROOTS ?? '^Map_3(/|$)');
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const arr = (a) => a.map(r5);
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number(v));
const V = (v, d = 0) => new THREE.Vector3(num(v?.x, d), num(v?.y, d), num(v?.z, d));
const Q = (v) => { const q = new THREE.Quaternion(num(v?.x), num(v?.y), num(v?.z), num(v?.w, 1)); return q.lengthSq() > 0 ? q.normalize() : q.set(0, 0, 0, 1); };
const C = new THREE.Matrix4().makeScale(1, 1, -1);
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const conv = (m) => new THREE.Matrix4().multiplyMatrices(C, m).multiply(C); // Unity matrix -> three matrix
const trsOf = (m) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return { pos: arr(p.toArray()), rot: arr(q.toArray()), scale: arr(s.toArray()) }; };
const BUILTIN = { 10202: 'Cube', 10206: 'Cylinder', 10207: 'Sphere', 10208: 'Capsule', 10209: 'Plane', 10210: 'Quad' };

// ---- 1. expand ------------------------------------------------------------------------------------------
const index = buildProjectIndex(UNITY);
const S = createState(index, { fbx: { cacheDir: CACHE } });
expandScene(S, path.join(UNITY, SCENE));
const N = S.nodes;
const isT = (n) => n && (n.classId === 4 || n.classId === 224);
const tOfGo = new Map();
for (const [k, n] of N) if (isT(n) && n.goKey && !n.removed) tOfGo.set(n.goKey, k);
const goOfT = (tk) => N.get(tk)?.goKey || null;

// ---- 2. transforms ----------------------------------------------------------------------------------------
const localM = (tk) => { const b = N.get(tk)?.body || {}; return new THREE.Matrix4().compose(V(b.m_LocalPosition), Q(b.m_LocalRotation), V(b.m_LocalScale, 1)); };
const memo = new Map();
function worldM(tk, d = 0) {
  if (!tk) return new THREE.Matrix4();
  if (memo.has(tk)) return memo.get(tk);
  if (d > 300) throw new Error('transform cycle at ' + tk);
  const n = N.get(tk);
  const m = new THREE.Matrix4().multiplyMatrices(worldM(n.parentKey, d + 1), localM(tk));
  memo.set(tk, m);
  return m;
}
// GameObjects removed by a prefab instance (m_RemovedGameObjects) and everything below them do not exist in Unity
function removedInHierarchy(tk) {
  for (let k = tk, d = 0; k && d < 300; d++) { const g = goOfT(k); if (g && N.get(g)?.removedGameObject) return true; k = N.get(k)?.parentKey; }
  return false;
}
const activeSelf = (goKey) => { const b = N.get(goKey)?.body; return !b || b.m_IsActive === undefined || num(b.m_IsActive, 1) !== 0; };
function activeInHierarchy(tk) {
  for (let k = tk, d = 0; k && d < 300; d++) { const g = goOfT(k); if (g && !activeSelf(g)) return false; k = N.get(k)?.parentKey; }
  return true;
}
const nameOf = (goKey) => String(N.get(goKey)?.body?.m_Name ?? '');
function goPath(goKey) {
  const names = [];
  for (let k = tOfGo.get(goKey), d = 0; k && d < 300; d++) { const g = goOfT(k); if (g) names.unshift(nameOf(g)); k = N.get(k)?.parentKey; }
  return names.join('/');
}

// ---- 3. models ----------------------------------------------------------------------------------------------
const modelIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
// map2+: models_additions.json = new GLBs; an entry with supplementOf (same FBX as an existing model, other keep-list) is only a fallback for nodes the primary GLB lacks
const suppByGuid = new Map();
if (OUT_DIR && fs.existsSync(path.join(OUT_DIR, 'models_additions.json'))) { const have = new Set(modelIndex.models.map((m) => m.id)); for (const m of JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'models_additions.json'), 'utf8'))) if (!have.has(m.id)) { if (m.supplementOf) suppByGuid.set(m.guid, [...(suppByGuid.get(m.guid) || []), m]); else modelIndex.models.push(m); } }
const md5 = (p) => crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
const modelByGuid = new Map(modelIndex.models.map((m) => [m.guid, m]));
const modelByHash = new Map();
for (const m of modelIndex.models) { const p = path.join(UNITY, m.unity); if (fs.existsSync(p)) modelByHash.set(md5(p), m); }
function modelForGuid(guid) {
  if (modelByGuid.has(guid)) return modelByGuid.get(guid);
  const rel = index.guidToPath.get(guid);
  if (!rel || !/\.fbx$/i.test(rel)) return null;
  const m = modelByHash.get(md5(path.join(UNITY, rel))) || null; // byte-identical copy (3D/Assets_Map.fbx)
  if (m) modelByGuid.set(guid, m);
  return m;
}
const glbCache = new Map();
const glbOf = (id) => { if (!glbCache.has(id)) glbCache.set(id, glbNodes(path.join(ROOT, 'data/models', id + '.glb'))); return glbCache.get(id); };

// Model-space frame of an FBX node as Unity imported it (artifact transforms, root included).
function fbxFrame(model, meshName) {
  const rel = model.unity;
  const M = fbxModel(UNITY, rel, CACHE);
  let tId = null;
  for (const o of M.objects.values()) {
    if (o.classID !== 33 || M.meshName.get(o.mesh) !== meshName) continue;
    const go = M.objects.get(o.go);
    tId = go?.components.find((c) => M.objects.get(c)?.classID === 4) || null;
    break;
  }
  if (!tId) return null;
  const m = new THREE.Matrix4();
  const chain = [];
  for (let t = tId, d = 0; t && t !== '0' && d < 100; d++) { const o = M.objects.get(t); if (!o) break; chain.unshift(o); t = o.father; }
  for (const o of chain) m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...o.pos), new THREE.Quaternion(...o.rot), new THREE.Vector3(...o.scale)));
  return m;
}
const meshMatrices = {}; // "model|node" -> three column-major 16 (geometry -> Unity node local, three axes)
const meshStats = { maxRotDeg: 0, worst: null };
function meshMatrix(model, meshName) {
  const key = `${model.id}|${meshName}`;
  if (key in meshMatrices) return meshMatrices[key] ? key : null;
  const g = glbOf(model.id).filter((x) => x.name === meshName);
  const F = fbxFrame(model, meshName);
  if (!g.length || !F) { meshMatrices[key] = null; return null; }
  const L = conv(F).invert().multiply(FLIP).multiply(g[0].G);
  // oracle: L must be Ry(180°)·(dequantisation scale+offset) when three's FBX hierarchy equals Unity's import
  const q = new THREE.Quaternion(); new THREE.Matrix4().copy(FLIP).invert().multiply(L).decompose(new THREE.Vector3(), q, new THREE.Vector3());
  const deg = 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI;
  if (deg > meshStats.maxRotDeg) { meshStats.maxRotDeg = deg; meshStats.worst = key; }
  meshMatrices[key] = L.toArray().map((v) => Math.round(v * 1e6) / 1e6);
  g[0].used = true;
  return key;
}

// ---- renderers --------------------------------------------------------------------------------------------
const matName = (ref) => {
  if (!ref) return null;
  if (ref.$fbxMaterial) return { fbx: ref.$fbxMaterial };
  if (ref.$asset) { const p = ref.path || index.guidToPath.get(ref.$asset) || ''; return { name: path.basename(p).replace(/\.mat$/, ''), path: p }; }
  return null;
};
const renderers = [];
const exceptions = [];
for (const [k, n] of N) {
  if ((n.classId !== 23 && n.classId !== 137) || n.removed || !n.goKey || !N.has(n.goKey)) continue;
  const go = n.goKey;
  const tk = tOfGo.get(go);
  if (!tk || removedInHierarchy(tk) || EXCLUDE.test(goPath(go))) continue;
  let meshRef = null;
  if (n.classId === 137) {
    meshRef = n.body.m_Mesh;
    // skinned renderer imported from an FBX: the mesh is named after its node
    if (!meshRef && n.fbx) { const rel = index.guidToPath.get(n.file); const M = fbxModel(UNITY, rel, CACHE); const nm = nameOf(go); const id = [...M.meshName].find(([, v]) => v === nm)?.[0]; if (id) meshRef = { $asset: n.file, fileID: id, meshName: nm }; }
  }
  else for (const ck of N.get(go).componentKeys || []) { const c = N.get(ck); if (c && c.classId === 33 && !c.removed) meshRef = c.body.m_Mesh; }
  if (!meshRef) for (const [k2, c] of N) if (c.classId === 33 && c.goKey === go && !c.removed) { meshRef = c.body.m_Mesh; break; }
  const enabled = num(n.body.m_Enabled, 1) !== 0;
  const active = activeInHierarchy(tk);
  const r = { key: k, go, tk, classId: n.classId, enabled, active, materials: (n.body.m_Materials || []).map(matName), mesh: null, model: null, node: null, issue: null };
  if (!meshRef || !meshRef.$asset) r.issue = 'no mesh';
  else {
    const guid = meshRef.$asset, fid = String(meshRef.fileID);
    const rel = index.guidToPath.get(guid) || '';
    if (/^0{16}e0{15}$/.test(guid) || guid === '0000000000000000e000000000000000') {
      r.mesh = { builtin: BUILTIN[fid] || fid }; r.model = 'builtin:' + (BUILTIN[fid] || fid);
    } else if (/\.fbx$/i.test(rel)) {
      const M = fbxModel(UNITY, rel, CACHE);
      const mn = meshRef.meshName ?? M.meshName.get(fid) ?? null;
      r.mesh = { fbx: rel, fileID: fid, name: mn };
      if (!mn) r.issue = 'stale mesh id (not in the FBX: Unity draws nothing)';
      else {
        const model = modelForGuid(guid);
        if (!model) r.issue = 'FBX not converted: ' + rel;
        else {
          r.model = model.id; r.node = mn;
          if (n.classId === 23) {
            let mk = meshMatrix(model, mn);
            if (!mk) for (const sm of suppByGuid.get(guid) || []) if ((mk = meshMatrix(sm, mn))) { r.model = sm.id; break; }
            if (!mk) r.issue = 'GLB node missing: ' + mn;
          }
        }
      }
    } else if (modelByGuid.get(guid)?.space === 'unity') {
      // Unity .mesh asset converted by pipeline/assets/convert_unity_mesh.mjs: vertices already in Unity space
      const model = modelByGuid.get(guid);
      const g0 = glbOf(model.id)[0];
      r.model = model.id; r.node = g0.name; r.mesh = { asset: rel, fileID: fid };
      const key = `${model.id}|${g0.name}`;
      meshMatrices[key] = C.clone().multiply(g0.G).toArray();
    } else { r.mesh = { asset: rel, fileID: fid }; r.issue = 'mesh asset not converted: ' + rel; }
  }
  renderers.push(r);
}
const visible = renderers.filter((r) => r.enabled && r.active && !(r.issue && /stale|no mesh/.test(r.issue)));

// ---- sprite renderers (world-space SpriteRenderer: billboard pictures, lock / parking icons) ---------------------
// Simple draw mode: quad = texture size / spritePixelsToUnits around spritePivot, Sprites-Default (unlit, alpha
// blended, two-sided). Textures -> data/textures/sprite_<name>.webp + a 'sprite:<name>' entry in materials.json.
const sharp = (await import('sharp')).default;
const sprites = [];
const spriteMats = new Map();
for (const [k, n] of N) {
  if (n.classId !== 212 || n.removed || !n.goKey || !tOfGo.get(n.goKey) || removedInHierarchy(tOfGo.get(n.goKey)) || EXCLUDE.test(goPath(n.goKey))) continue;
  const ref = n.body.m_Sprite;
  const rel = ref?.$asset ? index.guidToPath.get(ref.$asset) : null;
  if (!rel || !/\.(png|jpg|tga|psd)$/i.test(rel)) continue;
  const base = path.basename(rel).replace(/\.\w+$/, '');
  const meta = fs.readFileSync(path.join(UNITY, rel + '.meta'), 'utf8');
  const ppu = Number((/spritePixelsToUnits: ([\d.]+)/.exec(meta) || [])[1] || 100);
  const piv = /spritePivot: \{x: ([\d.-]+), y: ([\d.-]+)\}/.exec(meta);
  const info = await sharp(path.join(UNITY, rel)).metadata();
  const id = 'sprite:' + base;
  if (!spriteMats.has(id)) {
    const file = 'sprite_' + base.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '.webp';
    const max = 512;
    if (!(OUT_DIR && fs.existsSync(path.join(ROOT, 'data/textures', file)))) await sharp(path.join(UNITY, rel)).resize({ width: Math.min(info.width, max), height: Math.min(info.height, max), fit: 'inside' }).webp({ quality: 85, alphaQuality: 90 }).toFile(path.join(ROOT, 'data/textures', file));
    spriteMats.set(id, { name: id, unity: rel, shader: 'builtin:Sprites-Default', shaderClass: 'transparent', renderMode: 'transparent', color: '#ffffff', alpha: 1,
      texture: { unity: rel, tiling: [1, 1], offset: [0, 0], file: 'data/textures/' + file }, shading: { kind: 'sprite', shader: 'Sprites/Default', color: '#ffffff', map: true } });
  }
  const c = n.body.m_Color || {};
  sprites.push({ go: n.goKey, tk: tOfGo.get(n.goKey), enabled: num(n.body.m_Enabled, 1) !== 0, active: activeInHierarchy(tOfGo.get(n.goKey)), material: id,
    sprite: { size: [r5(info.width / ppu), r5(info.height / ppu)], pivot: [piv ? Number(piv[1]) : 0.5, piv ? Number(piv[2]) : 0.5],
      color: [num(c.r, 1), num(c.g, 1), num(c.b, 1), num(c.a, 1)], flip: [num(n.body.m_FlipX), num(n.body.m_FlipY)], order: num(n.body.m_SortingOrder) } });
}
{
  const MJ = path.join(ROOT, 'data/materials.json');
  const mj = JSON.parse(fs.readFileSync(MJ, 'utf8'));
  if (OUT_DIR) { const have = new Set(mj.materials.map((m) => m.name)); fs.writeFileSync(path.join(OUT_DIR, 'materials_additions.json'), JSON.stringify([...spriteMats.values()].filter((m) => !have.has(m.name)), null, 1)); }
  else { mj.materials = mj.materials.filter((m) => !String(m.name).startsWith('sprite:')).concat([...spriteMats.values()]); fs.writeFileSync(MJ, JSON.stringify(mj, null, 1)); }
}
const spriteByGo = new Map(sprites.map((s) => [s.go, s]));

// ---- nodes -----------------------------------------------------------------------------------------------
// ThoMoc: no LumberCity level; airport gameplay anchors live in data/airport_layout.json (pipeline/scene/airport_layout.mjs)
const LEVEL_FILE = path.join(ROOT, 'data/level_studio_default.json');
const level = fs.existsSync(LEVEL_FILE) ? JSON.parse(fs.readFileSync(LEVEL_FILE, 'utf8')) : {};
const entityOf = new Map(); // go key -> {kind,id}
const link = (kind, e) => { if (e && typeof e.id === 'string' && N.has(e.id)) entityOf.set(e.id, { kind, id: e.id }); };
for (const t of level.trees || []) link('tree', t);
for (const f of level.forklifts || []) link('forklift', f);
for (const s of level.truckSlots || []) link('truckSlot', s);
for (const s of level.storage || []) link('storage', s);
for (const m of level.machines || []) link('machine', m);
link('logger', level.logger);
link('logSource', level.logSource);
link('truckManager', level.truckManager);
const goByPath = new Map();
for (const [k, n] of N) if (n.classId === 1 && !n.removed) { const p = goPath(k); if (!goByPath.has(p)) goByPath.set(p, k); }
if (level.trucks?.controllerGo && goByPath.has(level.trucks.controllerGo)) entityOf.set(goByPath.get(level.trucks.controllerGo), { kind: 'truck', id: level.trucks.controllerGo });

const keep = new Set();
const addChain = (go) => { for (let tk = tOfGo.get(go), d = 0; tk && d < 300; d++) { const g = goOfT(tk); if (g) keep.add(g); tk = N.get(tk)?.parentKey; } };
for (const r of renderers) if (!r.issue || r.model) addChain(r.go);
for (const s of sprites) addChain(s.go);
for (const g of entityOf.keys()) addChain(g);
const parentGo = (go) => { for (let tk = N.get(tOfGo.get(go))?.parentKey, d = 0; tk && d < 300; d++) { const g = goOfT(tk); if (g && keep.has(g)) return g; tk = N.get(tk)?.parentKey; } return null; };
const rByGo = new Map();
for (const r of renderers) if (!rByGo.has(r.go)) rByGo.set(r.go, r);

const entityAncestor = (go) => { for (let g = go; g; g = parentGo(g)) if (entityOf.has(g)) return entityOf.get(g); return null; };
function layerOf(go, r) {
  // ThoMoc Map4 (airport). gameplay = plane template, parking slots, gas-station gates (PABoardingGate) and their workers
  const ent = entityAncestor(go);
  const p = goPath(go);
  const m = r?.model || '';
  if (ent || /^(Bot_1|ParkingSlot|Map4Flow)(\/|$| \()/.test(p) || /^Asset_Map[0-9]*\/BuildingManager\/Gas\/body\/Slot\//.test(p)) return 'gameplay';
  if (/^m4_(ground|road|road_text)$/.test(m)) return /Water/.test(p) ? 'ground' : /Road/i.test(r?.node || '') ? 'road' : 'ground';
  if (/^bld_/.test(m)) return 'buildings';
  if (/Tree/i.test(p)) return 'trees';
  return 'props';
}

const nodeId = (k) => (/^#-?d+$/.test(k) ? k : '#h' + crypto.createHash('sha1').update(k).digest('hex').slice(0, 10));
const box3 = new THREE.Box3();
const nodes = [];
const ids = [...keep];
for (const go of ids) {
  const tk = tOfGo.get(go);
  const W = worldM(tk);
  const r = rByGo.get(go);
  const parent = parentGo(go);
  const PW = parent ? worldM(tOfGo.get(parent)) : new THREE.Matrix4();
  const L = new THREE.Matrix4().copy(PW).invert().multiply(W); // local relative to the kept parent (skips dropped GOs)
  const ent = entityOf.get(go) || null;
  // node id: '#<fileID>' for scene objects, '#h<sha1(expand key)[0..10)>' for objects inside prefab/FBX instances;
  // entity.id keeps the level entity id (the expand key); unityKey = expand key (debugging, docs/FIDELITY.md)
  const node = { id: nodeId(go), name: nameOf(go), parentId: parent ? nodeId(parent) : null, kind: ent ? 'entity' : 'env', unityKey: go };
  if (ent) node.entity = ent;
  const sp = spriteByGo.get(go);
  if (sp && !(r && r.model)) {
    node.model = 'sprite'; node.sprite = sp.sprite; node.materials = [sp.material];
    if (!sp.enabled) node.rendererEnabled = false;
  }
  if (r && r.model) {
    node.model = r.model; node.node = r.node;
    if (r.issue) node.mesh = r.mesh;
    if (r.model && !r.model.startsWith('builtin:') && r.classId === 23) node.meshMatrix = `${r.model}|${r.node}`;
    if (r.classId === 137) node.skinned = true;
    node.materials = r.materials.map((m) => (m ? (m.name ?? 'fbx:' + m.fbx) : null));
    if (!r.enabled) node.rendererEnabled = false;
    // ThoMoc: renderers whose material slots are all empty (Map4: 24 builtin 'Transfer' spheres, gizmo-style markers) are
    // not drawn (decision for the playable; the Unity editor would show them magenta)
    if (!node.materials.some(Boolean)) { node.rendererEnabled = false; node.noMaterial = true; }
  }
  node.world = trsOf(W);
  node.local = trsOf(L);
  node.active = activeSelf(go);
  if (!activeInHierarchy(tk)) node.hidden = true;
  node.layer = layerOf(go, r);
  if (r && r.model && node.meshMatrix && meshMatrices[node.meshMatrix]) {
    const g = glbOf(r.model).find((x) => x.name === r.node);
    if (g) {
      const b = g.box.clone().applyMatrix4(new THREE.Matrix4().fromArray(meshMatrices[node.meshMatrix])).applyMatrix4(conv(W));
      node.bounds = { min: arr(b.min.toArray()), max: arr(b.max.toArray()) }; // three space
    }
  }
  nodes.push(node);
}
// gameplay markers that are positions, not GameObjects
const tm = level.truckManager || {};
for (const [id, kind, p] of [['entity:truckSpawn', 'truckSpawn', tm.spawnPoint], ['entity:exit', 'exit', tm.finalExitPoint]]) {
  if (!p) continue;
  nodes.push({ id, name: kind, parentId: null, kind: 'entity', entity: { kind, id: kind === 'truckSpawn' ? 'spawn' : 'exit' },
    world: { pos: p, rot: [0, 0, 0, 1], scale: [1, 1, 1] }, local: { pos: p, rot: [0, 0, 0, 1], scale: [1, 1, 1] }, active: true, layer: 'gameplay' });
}
if (new Set(nodes.map((n) => n.id)).size !== nodes.length) throw new Error('node id collision');
// stable order: parents before children, then by id
const depth = new Map();
const dOf = (n) => { if (depth.has(n.id)) return depth.get(n.id); const d = n.parentId ? dOf(byId.get(n.parentId)) + 1 : 0; depth.set(n.id, d); return d; };
const byId = new Map(nodes.map((n) => [n.id, n]));
nodes.sort((a, b) => dOf(a) - dOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

// ---- environment: camera, light, ambient, fog (Unity values) ---------------------------------------------------
const sceneDocs = (await import('./unity_yaml.mjs')).readDocs(path.join(UNITY, SCENE));
const rs = sceneDocs.find((d) => d.cls === 'RenderSettings')?.body || {};
const lights = [];
for (const [k, n] of N) if (n.classId === 108 && !n.removed) {
  const tk = tOfGo.get(n.goKey); const W = worldM(tk); const b = n.body;
  lights.push({ id: n.goKey, name: nameOf(n.goKey), type: num(b.m_Type), color: [num(b.m_Color?.r, 1), num(b.m_Color?.g, 1), num(b.m_Color?.b, 1)],
    intensity: num(b.m_Intensity, 1), shadows: num(b.m_Shadows?.m_Type), enabled: num(b.m_Enabled, 1) !== 0 && activeInHierarchy(tk), world: trsOf(W) });
}
const cams = [];
for (const [k, n] of N) if (n.classId === 20 && !n.removed) {
  const tk = tOfGo.get(n.goKey); const b = n.body;
  cams.push({ id: n.goKey, name: nameOf(n.goKey), orthographic: num(b.orthographic) === 1, orthographicSize: num(b['orthographic size'], 5),
    fov: num(b['field of view'], 60), near: num(b['near clip plane'], 0.3), far: num(b['far clip plane'], 1000),
    clearFlags: num(b.m_ClearFlags), background: [num(b.m_BackGroundColor?.r), num(b.m_BackGroundColor?.g), num(b.m_BackGroundColor?.b)], world: trsOf(worldM(tk)) });
}
const col = (c) => [num(c?.r), num(c?.g), num(c?.b)];
// Ambient probe (skybox ambient, m_AmbientMode 0): Unity bakes it into LightingData; the Luna export carries the
// SphericalHarmonicsL2 coefficients (27 = 9 per channel, Unity basis order) when present.
let ambientProbe = null;
const lunaScene = path.join(UNITY, 'LunaTemp/stage1/assets/scenes/0.json');
let luna = null;
// ThoMoc LunaTemp is a Map3 build: off by default (LUNA=1 to enable)
if (process.env.LUNA === '1' && fs.existsSync(lunaScene)) { luna = JSON.parse(fs.readFileSync(lunaScene, 'utf8')); const sh = luna.render_settings?.data?.find((x) => Array.isArray(x) && x.length === 27); if (sh) ambientProbe = sh; }
const gs = fs.readFileSync(path.join(UNITY, 'ProjectSettings/GraphicsSettings.asset'), 'utf8');
const ps = fs.readFileSync(path.join(UNITY, 'ProjectSettings/ProjectSettings.asset'), 'utf8');
const environment = {
  colorSpace: /m_ActiveColorSpace: 1/.test(ps) ? 'linear' : 'gamma',
  // GraphicsSettings.lightsUseLinearIntensity false (default): Unity converts (color * intensity) from gamma to linear
  lightsUseLinearIntensity: /m_LightsUseLinearIntensity: 1/.test(gs),
  camera: cams.find((c) => /Main Camera/.test(c.name)) || cams[0] || null,
  lights,
  ambient: { mode: num(rs.m_AmbientMode), sky: col(rs.m_AmbientSkyColor), equator: col(rs.m_AmbientEquatorColor), ground: col(rs.m_AmbientGroundColor),
    intensity: num(rs.m_AmbientIntensity, 1), probe: ambientProbe, probeSource: ambientProbe ? 'LunaTemp ambient probe (RenderSettings.ambientProbe)' : null },
  fog: { enabled: num(rs.m_Fog) === 1, color: col(rs.m_FogColor), mode: num(rs.m_FogMode), density: num(rs.m_FogDensity), start: num(rs.m_LinearFogStart), end: num(rs.m_LinearFogEnd) },
};

// ---- oracle: FBX-internal id resolution over the scene closure -----------------------------------------------
const fbxRefs = { total: 0, resolved: 0, stale: [], unresolved: [], staleByKind: {} }; // stale = id not in Unity's import result
{
  const files = new Set([SCENE]);
  for (const i of S.instances) if (i.sourcePath && /\.(prefab|unity)$/.test(i.sourcePath)) files.add(i.sourcePath);
  for (const f of files) {
    const txt = fs.readFileSync(path.join(UNITY, f), 'utf8');
    for (const m of txt.matchAll(/fileID: (-?\d+), guid: ([0-9a-f]{32})/g)) {
      const rel = index.guidToPath.get(m[2]) || '';
      if (!/\.fbx$/i.test(rel)) continue;
      const id = m[1];
      if (id === '100100000') continue; // the FBX prefab asset itself
      fbxRefs.total++;
      const M = fbxModel(UNITY, rel, CACHE);
      if (M.objects.has(id) || M.meshName.has(id) || M.allIds?.has(id) || id === ROOT_GO || id === ROOT_T) fbxRefs.resolved++;
      else if (M.source === 'artifact') {
        const before = txt.slice(Math.max(0, m.index - 40), m.index);
        const field = (/(\w+): \{$/.exec(before) || [])[1] || '?';
        const after = field === 'target' ? (/propertyPath: (\S+)/.exec(txt.slice(m.index, m.index + 200)) || [])[1] : '';
        const k = `${path.basename(f)} -> ${path.basename(rel)} ${field}${after ? ' ' + after.replace(/\.Array.*|\.[xyzw]$/, '') : ''}`;
        fbxRefs.staleByKind[k] = (fbxRefs.staleByKind[k] || 0) + 1;
        fbxRefs.stale.push(`${f} -> ${rel} ${id} (absent from Unity's own import: stale, ignored by Unity)`);
      }
      else {
        const what = `${f} -> ${rel} ${id}`;
        // a mesh id whose node no longer exists in the FBX (renderer draws nothing in Unity)
        (/m_Mesh/.test(txt.slice(Math.max(0, m.index - 30), m.index)) ? fbxRefs.stale : fbxRefs.unresolved).push(what);
      }
    }
  }
}

// ---- oracle: Luna dump (Unity's own resolved scene, exported by the Luna plugin) ------------------------------
let lunaCheck = null;
if (luna) {
  // Luna assigns transform data in load order: children before their parent (post-order), RectTransforms excluded.
  const objs = [];
  let ti = 0;
  const localOf = new Map();
  const post = (o) => {
    for (const c of o.children || []) post(c);
    if (!(o.components || []).some((c) => c.type === 13)) {
      const p = luna.local_positions.slice(ti * 3, ti * 3 + 3), q = luna.local_rotations.slice(ti * 4, ti * 4 + 4), s = luna.local_scales.slice(ti * 3, ti * 3 + 3);
      ti++;
      localOf.set(o, new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion(...q), new THREE.Vector3(...s)));
    }
  };
  for (const o of luna.objects) post(o);
  const lw = (o, parentM, parentPath, act) => {
    const m = localOf.has(o) ? new THREE.Matrix4().multiplyMatrices(parentM, localOf.get(o)) : parentM;
    const pth = parentPath ? `${parentPath}/${o.data[0]}` : o.data[0];
    const active = act && o.data[2] === 1;
    const mr = (o.components || []).find((c) => c.type === 11 || c.type === 60);
    if (mr) objs.push({ path: pth, pos: new THREE.Vector3().setFromMatrixPosition(m), m, active });
    for (const c of o.children || []) lw(c, m, pth, active);
  };
  for (const o of luna.objects) lw(o, new THREE.Matrix4(), '', true);
  const byPath = new Map();
  for (const o of objs) { if (!byPath.has(o.path)) byPath.set(o.path, []); byPath.get(o.path).push(o); }
  let matched = 0, maxErr = 0, sumErr = 0, maxMatErr = 0; const far = []; const missing = [];
  const used = new Set();
  // global greedy assignment by distance within each identical GameObject path (duplicates are common)
  const pairs = [];
  const ours = renderers.filter((r) => !(r.issue && /no mesh/.test(r.issue)));
  const ourPos = new Map(ours.map((r) => [r, new THREE.Vector3().setFromMatrixPosition(worldM(r.tk))]));
  for (const r of ours) for (const c of byPath.get(goPath(r.go)) || []) pairs.push([ourPos.get(r).distanceTo(c.pos), r, c]);
  pairs.sort((x, y) => x[0] - y[0]);
  const done = new Set();
  for (const [d, r, c] of pairs) {
    if (done.has(r) || used.has(c)) continue;
    done.add(r); used.add(c); matched++; sumErr += d; maxErr = Math.max(maxErr, d);
    const we = worldM(r.tk).elements, le = c.m.elements; let md = 0; for (let i = 0; i < 16; i++) md = Math.max(md, Math.abs(we[i] - le[i]));
    maxMatErr = Math.max(maxMatErr, md);
    if (d > 0.01) far.push({ path: goPath(r.go), err: r5(d) });
  }
  for (const r of ours) if (!done.has(r)) missing.push(goPath(r.go));
  const unmatchedWhy = {}; for (const r of ours) if (!done.has(r)) { const k = r.issue ? r.issue.split(':')[0] : (!r.active ? 'inactive in hierarchy' : !r.enabled ? 'renderer disabled' : 'other'); unmatchedWhy[k] = (unmatchedWhy[k] || 0) + 1; if (k === 'other') (unmatchedWhy.otherPaths ||= []).push(goPath(r.go)); }
  lunaCheck = { maxWorldMatrixElementErr: r5(maxMatErr), unmatchedWhy, lunaRenderers: objs.length, ourRenderers: renderers.length, matched, maxErrM: r5(maxErr), meanErrM: r5(sumErr / Math.max(1, matched)),
    over1cm: far.length, over1cmSample: far.sort((a, b) => b.err - a.err).slice(0, 15), unmatchedOurs: missing.length, unmatchedSample: missing.slice(0, 20),
    unmatchedLuna: objs.filter((o) => !used.has(o)).map((o) => o.path).slice(0, 20), unmatchedLunaCount: objs.filter((o) => !used.has(o)).length };
}

// ---- entity check vs level positions ----------------------------------------------------------------------------
const entityCheck = [];
for (const n of nodes) if (n.entity) {
  const e = [...(level.trees || []), ...(level.forklifts || []), ...(level.truckSlots || []), ...(level.storage || []), ...(level.machines || []), level.logger, level.logSource, level.truckManager]
    .find((x) => x && x.id === n.entity.id);
  if (!e || !Array.isArray(e.pos)) continue;
  const d = Math.hypot(e.pos[0] - n.world.pos[0], e.pos[1] - n.world.pos[1], e.pos[2] - n.world.pos[2]);
  entityCheck.push({ id: n.id, kind: n.entity.kind, name: n.name, levelPos: e.pos, nodePos: n.world.pos, errM: r5(d) });
}

const fbxSources = [...(S.fbxSources?.values() || [])];
const stats = {
  nodes: nodes.length, renderers: renderers.length, visibleRenderers: visible.length,
  rendererNodes: nodes.filter((n) => n.model).length,
  rendererExceptions: renderers.filter((r) => r.issue).length,
  meshMatrices: Object.values(meshMatrices).filter(Boolean).length, meshMatrixMaxRotDeg: r5(meshStats.maxRotDeg), meshMatrixWorst: meshStats.worst,
  fbxIds: { total: fbxRefs.total, resolved: fbxRefs.resolved, stale: fbxRefs.stale.length, unresolved: fbxRefs.unresolved.length },
  fbxSources: fbxSources.map((s) => `${s.rel}: ${s.source}`),
  sprites: sprites.length, visibleSprites: sprites.filter((s) => s.enabled && s.active).length,
  layers: nodes.reduce((a, n) => ((a[n.layer] = (a[n.layer] || 0) + 1), a), {}),
  entities: nodes.filter((n) => n.entity).length,
  expand: S.stats,
};
const graph = {
  schema: 'lumbercity.scenegraph/1', generated: 'pipeline/scene/build_scene_graph.mjs', source: SCENE,
  space: 'unity (left-handed, metres); quaternions [x,y,z,w]; bounds and meshMatrices in three space (x, y, -z)',
  nodes, meshMatrices: Object.fromEntries(Object.entries(meshMatrices).filter(([, v]) => v)), environment, stats,
  // renderers Unity draws that the graph cannot draw (full list incl. stale/hidden ones: pipeline/scene/scene_graph_report.json)
  unresolved: renderers.filter((r) => r.issue && r.enabled && r.active && !/stale|no mesh/.test(r.issue)).map((r) => ({ id: r.go, path: goPath(r.go), issue: r.issue })),
};
fs.writeFileSync(OUT, JSON.stringify(graph));
const allExceptions = renderers.filter((r) => r.issue).map((r) => ({ id: r.go, path: goPath(r.go), issue: r.issue, visibleInUnity: r.enabled && r.active && !/stale|no mesh/.test(r.issue) }));
// material assets + GLB nodes the graph draws (pipeline/assets/scan_materials.mjs, optimize_glb.mjs keep-list)
const materialPaths = [...new Set(renderers.flatMap((r) => r.materials.map((m) => m?.path)).filter(Boolean))].sort();
const usedNodes = {}; for (const r of renderers) if (r.model && r.node && !r.model.startsWith('builtin:')) (usedNodes[r.model] ||= new Set()).add(r.node);
const report = { materialPaths, usedNodes: Object.fromEntries(Object.entries(usedNodes).map(([k, v]) => [k, [...v].sort()])), stats, fbxRefs: { ...fbxRefs, stale: fbxRefs.stale.slice(0, 50), unresolved: fbxRefs.unresolved.slice(0, 50) }, luna: lunaCheck,
  entityCheck, exceptions: allExceptions };
fs.writeFileSync(REPORT, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...stats, luna: lunaCheck && { ...lunaCheck, over1cmSample: lunaCheck.over1cmSample.slice(0, 5), unmatchedSample: lunaCheck.unmatchedSample.slice(0, 8), unmatchedLuna: lunaCheck.unmatchedLuna.slice(0, 8) } }, null, 1));
console.log('wrote', path.relative(ROOT, OUT), fs.statSync(OUT).size, 'bytes; report', path.relative(ROOT, REPORT));
