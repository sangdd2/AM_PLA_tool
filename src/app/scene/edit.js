// Scene edits (SCENE). Every function = ONE studio undo step through M.commit; level data is Unity space.
// Node moves go through the shared moveNode/resetNode/setNodeFlags (src/shared/scene_ops.js): entity anchors and the
// attached route ends move with the node, interior route points stay, broken links come back as warnings.
// SHELL (ThoMoc): scene-graph nodes only (sceneOverrides / addedNodes) and the cameras; the sawmill routes, trunks and
// Bézier knots were removed with the sawmill gameplay. Airport anchors (slots, gates, trunks) live in level.layout.
import { M } from '../store.js';
import { moveNode, resetNode, setNodeFlags, quatFromEuler, eulerFromQuat } from '../../shared/scene_ops.js';
import { sceneModel, opsGraph, addedById, nodeName } from './graph.js';
import { ts } from './i18n.js';
import { outroAnchor } from '../../shared/outro.js'; // OUTROLOGIC: outro anchor (view.camera.outro)

export const ctx = { vp: null, env: null, warnings: [], warnT: 0, listeners: new Set() };
const model = () => sceneModel(ctx.env);
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
export const ATTACH = 2;

function emitWarn(list) {
  ctx.warnings = list;
  ctx.warnT = Date.now();
  for (const fn of ctx.listeners) fn(list);
  M.emit();
}
export function clearWarnings() { if (ctx.warnings.length) emitWarn([]); }

// current Unity world TRS of a node (graph or added)
export function worldOf(id) {
  const a = addedById(M.level, id);
  if (a) return { pos: a.pos.slice(), rot: (a.rot || [0, 0, 0, 1]).slice(), scale: (a.scale || [1, 1, 1]).slice() };
  const info = ctx.vp?.world?.nodeInfo(id);
  if (info) return info.world;
  const n = model().byId.get(id);
  return n ? n.world : null;
}

// list = [{id, pos?, rot?, scale?, from?}] (Unity WORLD) -> one undo step. Returns the warnings.
// from = the node's world TRS before a live preview (gizmo/move tool already moved the drawn object).
export function setTransforms(list, label = 'scene.move', key) {
  if (!list.length) return [];
  const cur = {};
  for (const it of list) { const w = it.from || worldOf(it.id); if (w) cur[it.id] = w; }
  const graph = opsGraph(model(), cur);
  const detail = list.length === 1 ? nodeName(model(), M.level, list[0].id) : `${list.length}`;
  M.commit(ts(label), (l) => {
    let L = l;
    for (const it of list) {
      const a = (L.addedNodes || []).find((x) => x.id === it.id);
      if (a) {
        if (it.pos) a.pos = it.pos.map(r4);
        if (it.rot) a.rot = it.rot.map(r6);
        if (it.scale) a.scale = it.scale.map(r4);
        continue;
      }
      const trs = {};
      if (it.pos) trs.pos = it.pos;
      if (it.rot) trs.rot = it.rot;
      if (it.scale) trs.scale = it.scale;
      L = moveNode(L, graph, it.id, trs).level;
    }
    return L;
  }, { key, detail });
  return [];
}
// warnings were route links of the sawmill; kept as no-ops for callers
export function refreshWarnings() {}
export function fixRoute() {}
export function fixAll() { clearWarnings(); }

export function resetNodes(ids, label = 'scene.reset') {
  const m = model();
  const ord = ids.slice().sort((a, b) => (m.byId.get(b)?.index ?? 0) - (m.byId.get(a)?.index ?? 0));
  const cur = {};
  for (const id of ord) { const w = worldOf(id); if (w) cur[id] = w; }
  const graph = opsGraph(m, cur);
  const ok = M.commit(ts(label), (l) => {
    let L = l;
    for (const id of ord) {
      const a = (L.addedNodes || []).find((x) => x.id === id);
      if (a) { a.rot = [0, 0, 0, 1]; a.scale = [1, 1, 1]; continue; }
      L = resetNode(L, id, graph).level;
    }
    cleanOverrides(L);
    return L;
  }, { detail: ids.length === 1 ? nodeName(m, M.level, ids[0]) : `${ids.length}` });
  clearWarnings();
  return ok;
}

// "Reset all": every override (transform, hidden, locked) removed, anchors restored.
export function resetAll() {
  const ids = Object.keys(M.level.sceneOverrides || {});
  if (!ids.length) return false;
  const m = model();
  const ord = ids.slice().sort((a, b) => (m.byId.get(b)?.index ?? 0) - (m.byId.get(a)?.index ?? 0));
  const cur = {};
  for (const id of ord) { const w = worldOf(id); if (w) cur[id] = w; }
  const graph = opsGraph(m, cur);
  const ok = M.commit(ts('scene.resetAll'), (l) => {
    let L = l;
    for (const id of ord) L = resetNode(L, id, graph).level;
    L.sceneOverrides = {};
    return L;
  });
  clearWarnings();
  return ok;
}

function cleanOverrides(L) {
  const o = L.sceneOverrides || {};
  for (const k of Object.keys(o)) {
    const e = o[k];
    if (e.hidden === false) delete e.hidden;
    if (e.locked === false) delete e.locked;
    if (!Object.keys(e).length) delete o[k];
  }
  return L;
}

export function setFlags(ids, flags, label) {
  const added = ids.filter((id) => addedById(M.level, id));
  return M.commit(ts(label || (flags.hidden !== undefined ? (flags.hidden ? 'scene.hide' : 'scene.show') : (flags.locked ? 'scene.lock' : 'scene.unlock'))), (l) => {
    let L = l;
    for (const id of ids) {
      if (added.includes(id)) { const a = L.addedNodes.find((x) => x.id === id); Object.assign(a, flags); for (const k of Object.keys(flags)) if (flags[k] === false) delete a[k]; continue; }
      L = setNodeFlags(L, id, flags);
    }
    return cleanOverrides(L);
  }, { detail: ids.length === 1 ? nodeName(model(), M.level, ids[0]) : `${ids.length}` });
}

// Delete key: original nodes are hidden (never deleted), added nodes are removed.
export function deleteNodes(ids) {
  const added = ids.filter((id) => addedById(M.level, id));
  const orig = ids.filter((id) => !added.includes(id));
  return M.commit(ts(added.length && !orig.length ? 'scene.deleteAdded' : 'scene.hide'), (l) => {
    let L = l;
    for (const id of orig) L = setNodeFlags(L, id, { hidden: true });
    if (added.length) {
      L.addedNodes = (L.addedNodes || []).filter((a) => !added.includes(a.id));
      for (const id of added) if (L.sceneOverrides) delete L.sceneOverrides[id];
    }
    return L;
  }, { detail: ids.length === 1 ? nodeName(model(), M.level, ids[0]) : `${ids.length}` });
}

let addSeq = 0;
export function addAsset(modelId, pos, name) {
  const used = new Set((M.level.addedNodes || []).map((a) => a.id));
  let id;
  do { id = `added:${modelId}:${Date.now().toString(36)}${(addSeq++).toString(36)}`; } while (used.has(id));
  const n = (M.level.addedNodes || []).filter((a) => a.model === modelId).length + 1;
  M.commit(ts('scene.addAsset'), (l) => {
    l.addedNodes = l.addedNodes || [];
    l.addedNodes.push({ id, name: name || `${modelId} ${n}`, model: modelId, parentId: null, pos: pos.map(r4), rot: [0, 0, 0, 1], scale: [1, 1, 1] });
  }, { detail: modelId });
  return id;
}

export function renameAdded(id, name) {
  return M.commit(ts('scene.rename'), (l) => { const a = (l.addedNodes || []).find((x) => x.id === id); if (a) a.name = name; }, { key: 'rename:' + id });
}

// ---------- camera (level.view.camera + view.layouts) ----------
// Unity camera forward for euler degrees (R = Ry*Rx*Rz): f = R * (0,0,1)
export function camForward(rot) {
  const q = quatFromEuler(rot || [0, 0, 0]);
  const [x, y, z, w] = q;
  return [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
}
export function groundHit(pos, rot) {
  const f = camForward(rot);
  if (f[1] > -1e-4) return null;
  const t = -pos[1] / f[1];
  return [pos[0] + f[0] * t, 0, pos[2] + f[2] * t];
}
export function setCameraPose(pose, { pos, rot }, label = 'scene.camera') {
  return M.commit(ts(label), (l) => {
    const c = l.view.camera;
    if (pose === 'gameplay') {
      const g = c.gameplay;
      const before = groundHit(g.pos, g.rot);
      if (pos) g.pos = pos.map(r4);
      if (rot) g.rot = rot.map(r4);
      const after = groundHit(g.pos, g.rot);
      if (before && after) for (const o of Object.keys(l.view.layouts || {})) {
        const f = l.view.layouts[o].focus;
        l.view.layouts[o].focus = [r4(f[0] + after[0] - before[0]), r4(f[1] + after[2] - before[2])];
      }
      if (c.intro && Array.isArray(c.intro.gameplayPoint) && pos) c.intro.gameplayPoint = g.pos.slice();
    } else if (pose === 'intro' && pos) c.intro = { ...c.intro, startPoint: pos.map(r4) };
    else if (pose === 'outro' && pos) { // OUTROLOGIC: an edited outro anchor is 'custom' (stored fields win over the parking default)
      const a = outroAnchor(l), o = c.outro || {};
      c.outro = { ...o, anchorKind: 'custom', point: pos.map(r4), rot: Array.isArray(o.rot) ? o.rot : a.rot.slice(), orthographicSize: o.orthographicSize > 0 ? o.orthographicSize : a.orthographicSize, moveDuration: o.moveDuration ?? a.moveDuration, ease: o.ease ?? a.ease };
    }
  }, { detail: pose });
}
export { quatFromEuler, eulerFromQuat, ts };

