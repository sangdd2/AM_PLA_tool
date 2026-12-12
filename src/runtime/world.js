// World = the Unity scene graph (data/env.json `graph`, built from data/scene_graph.json by
// pipeline/runtime/build_env.mjs) drawn node by node. SHELL (ThoMoc): gameplay-neutral; the gameplay actors (planes, attendant)
// are drawn by the gameplay view (src/games/<id>/view*.js) on top of this world (update() is a no-op kept for callers).
// FIDELITY (docs/FIDELITY.md):
//  - every node is one Object3D whose LOCAL matrix is the Unity local TRS converted once:
//      p' = (x, y, -z), q' = (-qx, -qy, qz, qw), s' = s      (= C·M·C with C = diag(1,1,-1))
//    so world = parent ∘ local exactly as in Unity (non-uniform parent scale included);
//  - a renderer node holds its GLB geometry through graph.meshMatrices[model|node] (= Ry(180°)·dequantisation,
//    computed and verified by the pipeline against Unity's own import), materials from the Unity renderer;
//  - level.sceneOverrides[id] = {pos, rot, scale (Unity WORLD), hidden} and level.addedNodes are applied on build;
//  - userData.node = node id on every node object, userData.entity = {kind, id, name} on entity nodes.
// API (CONTRACTS V1 §3 + V2): createWorld({scene, level, bank, mode, env}) -> { root, mode, update(snapshot, dt),
//   setLevel, pickables(), anchorOf(id), truckAnchor(id), dispose, setNodeTransform(id, trs, {space}),
//   getNodeObject(id), nodeIds(), nodeInfo(id), lighting }
import { createCoastalWater } from './coastal_water.js';
import { createMap4Water } from './waterfall.js';
import * as THREE from 'three';
import { createLighting } from './lighting.js';
import { buildNoel, fillProp } from './noel.js';

const D2R = Math.PI / 180;
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Unity position + euler degrees (R = Ry*Rx*Rz) + scale -> three matrix
export function unityMatrix(pos, rot = [0, 0, 0], scale = [1, 1, 1]) {
  const q = new THREE.Quaternion().setFromAxisAngle(AY, -rot[1] * D2R)
    .multiply(new THREE.Quaternion().setFromAxisAngle(AX, -rot[0] * D2R))
    .multiply(new THREE.Quaternion().setFromAxisAngle(AZ, rot[2] * D2R));
  return new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], -pos[2]), q, new THREE.Vector3(...scale));
}
// Unity TRS (pos [x,y,z], quaternion [x,y,z,w], scale) -> three matrix
export function unityTRS(pos = [0, 0, 0], rot = [0, 0, 0, 1], scale = [1, 1, 1]) {
  return new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], -pos[2]),
    new THREE.Quaternion(-rot[0], -rot[1], rot[2], rot[3]).normalize(), new THREE.Vector3(...scale));
}
export function unityMatrix10(a) { return unityTRS(a.slice(0, 3), a.slice(3, 7), a.slice(7, 10)); }
// three matrix -> Unity TRS
export function toUnityTRS(m) {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s);
  return { pos: [p.x, p.y, -p.z], rot: [-q.x, -q.y, q.z, q.w], scale: [s.x, s.y, s.z] };
}

// env.graph (compact, env.json v2) or a full scene graph (data/scene_graph.json) -> uniform node list
export function decodeGraph(env) {
  const g = env?.graph || env?.sceneGraph || (env?.schema === 'lumbercity.scenegraph/1' ? env : null);
  if (!g || !Array.isArray(g.nodes)) return null;
  const full = g.nodes.length && 'local' in g.nodes[0];
  const nodes = full
    ? g.nodes.map((n) => ({ id: n.id, name: n.name, parentId: n.parentId, local: n.local, model: n.model || null, node: n.node || null,
      materials: n.materials || [], entity: n.entity || null, layer: n.layer || 'props', active: n.active !== false,
      rendererEnabled: n.rendererEnabled !== false, skinned: !!n.skinned, meshMatrix: n.meshMatrix || null, sprite: n.sprite || null, unityKey: n.unityKey || null }))
    : g.nodes.map((n) => {
      const [m, k] = n.r !== undefined ? g.renderers[n.r].split('|') : [n.m || null, n.k || null];
      const mats = (n.x || []).map((x) => (typeof x === 'number' ? (x < 0 ? null : g.materialNames[x]) : x));
      return { id: n.i, name: n.n, parentId: n.p >= 0 ? g.nodes[n.p].i : null,
        local: { pos: n.t.slice(0, 3), rot: n.t.length >= 7 ? n.t.slice(3, 7) : [0, 0, 0, 1], scale: n.t.length >= 10 ? n.t.slice(7, 10) : [1, 1, 1] },
        model: m || null, node: k || null, materials: mats, entity: n.e || null, layer: (g.layers && g.layers[n.l]) || n.l || 'props',
        active: n.a !== 0, rendererEnabled: n.d !== 1, skinned: n.s === 1, sprite: n.sp || null, unityKey: n.u || null,
        meshMatrix: m && !m.startsWith('builtin:') && m !== 'sprite' ? `${m}|${k}` : null };
    });
  return { nodes, meshMatrices: g.meshMatrices || {}, environment: g.environment || env?.environment || null };
}

const BUILTIN_GEO = {
  Cube: () => new THREE.BoxGeometry(1, 1, 1),
  Cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 2, 20),
  Sphere: () => new THREE.SphereGeometry(0.5, 20, 12),
  Capsule: () => new THREE.CapsuleGeometry(0.5, 1, 6, 16),
  Plane: () => new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
  Quad: () => new THREE.PlaneGeometry(1, 1),
};
const KIND_COLOR = {
  tree: 0x2e7d32, storage: 0xef6c00, forklift: 0xfdd835, machine: 0x8e24aa, truckSlot: 0x1e88e5,
  truckSpawn: 0xffffff, exit: 0x000000, logSource: 0x6d4c41, logger: 0xe53935,
};
const LOG_MODEL = 'log_wood';

export function createWorld({ scene, level, bank, mode = 'edit', env, machineFx = true }) {
  const root = new THREE.Group();
  root.name = 'lumbercity-world';
  const graph = decodeGraph(env);
  const lighting = createLighting(graph?.environment);
  root.add(lighting.group);
  const sceneRoot = new THREE.Group();
  sceneRoot.name = 'scene-graph';
  const actorGroup = new THREE.Group();
  actorGroup.name = 'actors';
  root.add(sceneRoot, actorGroup);
  if (scene) scene.add(root);

  const markerGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const markerMats = {};
  const marker = (kind) => (markerMats[kind] ??= new THREE.MeshLambertMaterial({ color: KIND_COLOR[kind] ?? 0xff00ff }));
  const builtinGeo = {};
  const meshMats = new Map(Object.entries(graph?.meshMatrices || {}).map(([k, v]) => [k, new THREE.Matrix4().fromArray(v)]));

  let N = new Map();      // node id -> {def, obj, meshes:[], children:[], home}
  let EN = new Map();     // level entity id -> node handle (node ids differ from level ids inside prefab instances)
  const E = (id) => EN.get(id) || N.get(id);
  let pickables = [];
  let A = null;           // actor handles for update()

  // ---- materials ---------------------------------------------------------------------------------------------
  function materialFor(def, part, i) {
    let name = def.materials[i] ?? def.materials[def.materials.length - 1] ?? null;
    if (name && name.startsWith('fbx:')) name = bank.mapFbxMaterial ? bank.mapFbxMaterial(def.model, name.slice(4)) : null;
    if (!name && bank.mapFbxMaterial) name = bank.mapFbxMaterial(def.model, part?.fbxMat || '');
    if (bank.unityMaterial) return bank.unityMaterial(name, { hasUv: part ? part.hasUv : true, model: def.model, node: def.node });
    return bank.material(name, { model: def.model, node: def.node });
  }

  // ---- build ----------------------------------------------------------------------------------------------------
  function attachRenderer(h) {
    const { def, obj } = h;
    if (!def.model || def.skinned) return;
    if (def.model === 'sprite' && def.sprite) { // SpriteRenderer: quad in the local XY plane around the pivot
      const [w, hgt] = def.sprite.size, [px, py] = def.sprite.pivot;
      const geo = new THREE.PlaneGeometry(w, hgt).translate((0.5 - px) * w, (0.5 - py) * hgt, 0);
      const mat = materialFor(def, { hasUv: true }, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 10 + (def.sprite.order || 0);
      mesh.userData.node = def.id;
      if (def.rendererEnabled === false) mesh.visible = false;
      obj.add(mesh);
      h.meshes.push(mesh);
      return;
    }
    if (def.model.startsWith('builtin:')) {
      const k = def.model.slice(8);
      const geo = builtinGeo[k] ??= (BUILTIN_GEO[k] || BUILTIN_GEO.Cube)();
      const mesh = new THREE.Mesh(geo, materialFor(def, null, 0));
      mesh.userData.node = def.id;
      obj.add(mesh);
      h.meshes.push(mesh);
      return;
    }
    const M = meshMats.get(def.meshMatrix);
    const parts = bank.meshParts ? bank.meshParts(def.model, def.node) : [];
    if (!M || !parts.length) return;
    parts.forEach((p, i) => {
      const mesh = new THREE.Mesh(p.geometry, materialFor(def, p, i));
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(M, p.matrix);
      mesh.userData.node = def.id;
      mesh.userData.base = mesh.matrix.clone();
      if (def.rendererEnabled === false) mesh.visible = false;
      obj.add(mesh);
      h.meshes.push(mesh);
    });
  }
  const setLocal = (obj, m) => { obj.matrix.copy(m); obj.matrixWorldNeedsUpdate = true; };
  function setWorld(h, worldM) {
    const parent = h.obj.parent;
    parent.updateMatrixWorld(true);
    setLocal(h.obj, new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(worldM));
  }
  function levelEntityPose(def, lv) {
    // V1 editors move entities by level pos/rot (no override written): honour it for movable kinds
    const e = def.entity; if (!e) return null;
    const list = { tree: lv.trees, forklift: lv.forklifts, truckSlot: lv.truckSlots }[e.kind] || (e.kind === 'logger' ? [lv.logger] : null);
    const ent = list?.find((x) => x && x.id === e.id);
    return ent && Array.isArray(ent.pos) ? ent : null;
  }

  function build(lv) {
    N = new Map();
    EN = new Map();
    pickables = [];
    for (const c of [...sceneRoot.children]) sceneRoot.remove(c);
    if (!graph) return;
    const overrides = lv?.sceneOverrides || {};
    for (const def of graph.nodes) {
      const obj = new THREE.Group();
      obj.name = def.name;
      obj.matrixAutoUpdate = false;
      obj.userData.node = def.id;
      obj.userData.layer = def.layer;
      const L = def.local;
      obj.matrix.copy(unityTRS(L.pos, L.rot, L.scale));
      obj.visible = def.active;
      const h = { def, obj, meshes: [], children: [], home: null };
      const parent = def.parentId ? N.get(def.parentId) : null;
      (parent ? parent.obj : sceneRoot).add(obj);
      if (parent) parent.children.push(h);
      N.set(def.id, h);
      if (def.unityKey) EN.set(def.unityKey, h);
      attachRenderer(h);
      if (def.entity) {
        obj.userData.entity = { kind: def.entity.kind, id: def.entity.id, name: def.name };
        EN.set(def.entity.id, h);
        pickables.push(obj);
      }
    }
    for (const a of lv?.addedNodes || []) addNode(a);
    // overrides (Unity WORLD transforms), parents first (graph order)
    sceneRoot.updateMatrixWorld(true);
    for (const def of graph.nodes) {
      const h = N.get(def.id);
      const o = overrides[def.id] || (def.entity ? overrides[def.entity.id] : null);
      if (o && (o.pos || o.rot || o.scale)) {
        const cur = toUnityTRS(h.obj.matrixWorld);
        setWorld(h, unityTRS(o.pos || cur.pos, o.rot || cur.rot, o.scale || cur.scale));
      } else if (lv) {
        const ent = levelEntityPose(def, lv);
        if (ent) {
          const cur = toUnityTRS(h.obj.matrixWorld);
          const d = Math.hypot(ent.pos[0] - cur.pos[0], ent.pos[1] - cur.pos[1], ent.pos[2] - cur.pos[2]);
          if (d > 0.01) {
            const q = new THREE.Quaternion().setFromRotationMatrix(unityMatrix([0, 0, 0], ent.rot || [0, 0, 0]));
            setWorld(h, new THREE.Matrix4().compose(new THREE.Vector3(ent.pos[0], ent.pos[1], -ent.pos[2]), q, new THREE.Vector3(...cur.scale)));
          }
        }
      }
      if (o && o.hidden) h.obj.visible = false;
      h.obj.updateMatrixWorld(true);
    }
    for (const h of N.values()) h.home = h.obj.matrix.clone();
    // gameplay markers without geometry (spawn / exit / log source points) are small boxes in edit mode
    if (mode === 'edit') for (const p of pickables) { const h = N.get(p.userData.node); if (h && !hasGeometry(h)) addMarker(p, p.userData.entity.kind); }
  }
  const hasGeometry = (h) => h.meshes.length > 0 || h.children.some(hasGeometry);
  function addMarker(obj, kind) {
    const mk = new THREE.Mesh(markerGeo, marker(kind));
    mk.position.set(0, 0.3, 0);
    mk.userData.marker = true;
    obj.add(mk);
  }
  // asset-library object (level.addedNodes entry {id, name, model, node?, parentId, pos, rot, scale, hidden?}):
  // the whole GLB, or only the FBX node \`node\` (its geometry around its own pivot, original rotation/scale kept),
  // materials remapped to the Unity names (materials.json glbMaterialMap).
  function addNode(a) {
    if (!a || !a.id || N.has(a.id)) return null;
    const obj = new THREE.Group();
    obj.name = a.name || a.node || a.model;
    obj.matrixAutoUpdate = false;
    obj.userData.node = a.id;
    obj.userData.added = true;
    obj.matrix.copy(unityTRS(a.pos, a.rot, a.scale));
    const parent = a.parentId ? E(a.parentId) : null;
    (parent ? parent.obj : sceneRoot).add(obj);
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.copy(FLIP);
    const meshes = [];
    if (fillProp(a, holder)) holder.traverse((o) => { if (o.isMesh) meshes.push(o); }); // Noel props: procedural, no GLB
    const remap = (o, fm) => {
      const nm = bank.mapFbxMaterial ? bank.mapFbxMaterial(a.model, fm) : null;
      o.material = materialFor({ model: a.model, node: a.node || o.name, materials: [nm] }, { hasUv: !!o.geometry.attributes.uv }, 0);
      o.userData.node = a.id;
      meshes.push(o);
    };
    if (meshes.length) { /* noel prop */ } else if (a.node) {
      const parts = bank.meshParts ? bank.meshParts(a.model, a.node) : [];
      const frame = parts.nodeMatrix ? parts.nodeMatrix.clone().setPosition(0, 0, 0) : new THREE.Matrix4();
      for (const p of parts) {
        const mesh = new THREE.Mesh(p.geometry);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.multiplyMatrices(frame, p.matrix);
        remap(mesh, p.fbxMat);
        holder.add(mesh);
      }
    } else {
      const rig = bank.cloneScene ? bank.cloneScene(a.model) : null;
      if (rig) {
        rig.traverse((o) => { if (o.isMesh) remap(o, (Array.isArray(o.material) ? o.material[0] : o.material)?.name || ''); });
        holder.add(rig);
      }
    }
    if (!meshes.length) addMarker(obj, 'added');
    obj.add(holder);
    if (a.hidden) obj.visible = false;
    const h = { def: { id: a.id, name: obj.name, parentId: a.parentId || null, model: a.model, node: a.node || null, materials: [], entity: null, layer: 'props', added: true, active: true, src: { ...a } },
      obj, meshes, children: [], home: obj.matrix.clone() };
    if (parent) parent.children.push(h);
    N.set(a.id, h);
    obj.updateMatrixWorld(true);
    return obj;
  }
  function removeNode(id) {
    const h = E(id);
    if (!h) return false;
    const drop = (x) => { for (const c of x.children) drop(c); N.delete(x.def.id); if (x.def.entity) EN.delete(x.def.entity.id); };
    drop(h);
    const parent = h.def.parentId ? N.get(h.def.parentId) : null;
    if (parent) parent.children = parent.children.filter((c) => c !== h);
    h.obj.removeFromParent();
    pickables = pickables.filter((p) => N.has(p.userData.node));
    return true;
  }
  // added node changed: transform/name/hidden in place; model, GLB node or parent change -> rebuilt (this node only)
  function updateNode(a) {
    const h = a && N.get(a.id);
    if (!h || !h.def.added) return addNode(a);
    const s = h.def.src || {};
    if (s.model !== a.model || (s.node || null) !== (a.node || null) || (s.parentId || null) !== (a.parentId || null)) { removeNode(a.id); return addNode(a); }
    setLocal(h.obj, unityTRS(a.pos, a.rot, a.scale));
    h.obj.name = a.name || h.obj.name;
    h.obj.visible = !a.hidden;
    h.def.src = { ...a };
    h.home = h.obj.matrix.clone();
    h.obj.updateMatrixWorld(true);
    return h.obj;
  }

  let sea = null, falls = null, noel = null;
  function update(time) { if (Number.isFinite(time)) { sea?.update(time); falls?.update(time); noel?.tick(time); } }

  function buildAll(lv) {
    for (const c of [...actorGroup.children]) actorGroup.remove(c);
    sea?.dispose(); falls?.dispose(); falls = null;
    noel?.dispose(); noel = null;
    build(lv);
    if (!graph) { // no scene graph in env (old env.json): entity markers only
      for (const [kind, list] of [['tree', lv?.trees], ['forklift', lv?.forklifts], ['truckSlot', lv?.truckSlots]]) {
        for (const e of list || []) {
          const g = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(unityMatrix(e.pos, e.rot));
          g.userData.entity = { kind, id: e.id, name: e.name }; addMarker(g, kind); sceneRoot.add(g); pickables.push(g);
        }
      }
    }
    sceneRoot.updateMatrixWorld(true);
    const oceanMeshes = [...N.values()].filter(h => /^m[469]_ground$/.test(h.def.model) && h.def.node === 'Water').flatMap(h => h.meshes);
    sea = createCoastalWater(sceneRoot, oceanMeshes, N);
    falls = createMap4Water(sceneRoot, N);
    noel = buildNoel({ level: lv, N, root });
    noel?.tick(0);
  }
  buildAll(level);

  return {
    root,
    mode,
    lighting,
    update,
    setLevel(next) { level = next; buildAll(next); },
    fallTiers: () => falls?.tiers() || [],
    refreshWaterline() { sea?.refresh(); falls?.refresh(); },
    pickables: () => pickables.slice(),
    anchorOf(id) {
      const g = pickables.find((p) => p.userData.entity.id === id) || E(id)?.obj;
      if (!g) return null;
      g.updateMatrixWorld(true);
      return new THREE.Vector3().setFromMatrixPosition(g.matrixWorld);
    },
    // node API (CONTRACTS V2 §3, editor gizmos): trs in Unity space, WORLD by default (= sceneOverrides convention)
    setNodeTransform(id, trs, { space = 'world' } = {}) {
      const h = E(id);
      if (!h) return false;
      if (space === 'local') {
        const cur = toUnityTRS(h.obj.matrix);
        setLocal(h.obj, unityTRS(trs.pos || cur.pos, trs.rot || cur.rot, trs.scale || cur.scale));
      } else if (trs.pos || trs.rot || trs.scale) {
        h.obj.updateMatrixWorld(true);
        const cur = toUnityTRS(h.obj.matrixWorld);
        setWorld(h, unityTRS(trs.pos || cur.pos, trs.rot || cur.rot, trs.scale || cur.scale));
      }
      if (typeof trs.hidden === 'boolean') h.obj.visible = !trs.hidden && h.def.active !== false;
      h.home = h.obj.matrix.clone();
      h.obj.updateMatrixWorld(true);
      noel?.markDirty(); // decorated trees follow their tree
      return true;
    },
    getNodeObject: (id) => E(id)?.obj || null,
    addNode: (a) => addNode(a),
    removeNode: (id) => removeNode(id),
    updateNode: (a) => updateNode(a),
    nodeIds: () => [...N.keys()],
    nodeInfo(id) {
      const h = E(id);
      if (!h) return null;
      h.obj.updateMatrixWorld(true);
      return { id, name: h.def.name, parentId: h.def.parentId ?? null, model: h.def.model || null, node: h.def.node || null, layer: h.def.layer,
        entity: h.def.entity || null, world: toUnityTRS(h.obj.matrixWorld), local: toUnityTRS(h.obj.matrix), visible: h.obj.visible };
    },
    dispose() {
      sea?.dispose(); falls?.dispose(); noel?.dispose();
      root.removeFromParent();
      for (const c of [...actorGroup.children]) actorGroup.remove(c);
    },
  };
}
