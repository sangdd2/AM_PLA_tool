// Moving scene nodes and the gameplay anchors attached to them (CONTRACTS_V2 §1.4). Pure.
// All data is Unity space (left-handed, metres); quaternions are Unity [x,y,z,w]; entity `rot` fields are Unity euler
// degrees (R = Ry * Rx * Rz). sceneOverrides[nodeId] = {pos, rot, scale} are WORLD transforms of that node (children
// follow through their local transforms) plus `base` = the world transform before the first move (used by resetNode).
//
// graph = data/scene_graph.json ({nodes:[{id, parentId, world:{pos,rot,scale}}]}) or null.
// SHELL (ThoMoc): gameplay-neutral. Gameplay anchors (airport slots, gate...) are edited by the gameplay's own panels.

export const ATTACH_DIST = 2; // m: a route end within this distance of an anchor moves with it

// ---- math (Unity conventions) --------------------------------------------------------------------------------------
const D2R = Math.PI / 180;
export function quatFromEuler([x = 0, y = 0, z = 0]) { // q = qY * qX * qZ (Unity order Z, X, Y)
  const qx = [Math.sin(x * D2R / 2), 0, 0, Math.cos(x * D2R / 2)];
  const qy = [0, Math.sin(y * D2R / 2), 0, Math.cos(y * D2R / 2)];
  const qz = [0, 0, Math.sin(z * D2R / 2), Math.cos(z * D2R / 2)];
  return qmul(qmul(qy, qx), qz);
}
export function eulerFromQuat(q) {
  const [x, y, z, w] = q;
  // rotation matrix (column vectors)
  const m00 = 1 - 2 * (y * y + z * z), m02 = 2 * (x * z + y * w);
  const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
  const m20 = 2 * (x * z - y * w), m22 = 1 - 2 * (x * x + y * y);
  const sx = Math.max(-1, Math.min(1, -m12));
  const ex = Math.asin(sx);
  let ey, ez;
  if (Math.abs(sx) < 0.99999) { ey = Math.atan2(m02, m22); ez = Math.atan2(m10, m11); } else { ey = Math.atan2(-m20, m00); ez = 0; }
  const deg = (r) => { const d = ((r / D2R) % 360 + 360) % 360; return Math.round(d * 1e4) / 1e4; };
  return [deg(ex), deg(ey), deg(ez)];
}
export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const qinv = (q) => { const n = q[0] ** 2 + q[1] ** 2 + q[2] ** 2 + q[3] ** 2 || 1; return [-q[0] / n, -q[1] / n, -q[2] / n, q[3] / n]; };
export function qrot(q, v) { // q * v * q^-1
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q));
  return [p[0], p[1], p[2]];
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const sub = (a, b) => [a[0] - b[0], (a[1] ?? 0) - (b[1] ?? 0), a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const distXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// Rigid (+ scale) map from the old world TRS to the new one: p' = P1 + R1 * (S1 / S0 * (R0^-1 * (p - P0)))
export function trsMap(from, to) {
  const P0 = from.pos, R0 = from.rot || [0, 0, 0, 1], S0 = from.scale || [1, 1, 1];
  const P1 = to.pos, R1 = to.rot || [0, 0, 0, 1], S1 = to.scale || [1, 1, 1];
  const iR0 = qinv(R0);
  const k = [S1[0] / (S0[0] || 1), S1[1] / (S0[1] || 1), S1[2] / (S0[2] || 1)];
  const dq = qmul(R1, iR0);
  return {
    point(p) {
      const l = qrot(iR0, sub(p, P0));
      return add(P1, qrot(R1, [l[0] * k[0], l[1] * k[1], l[2] * k[2]])).map(r4);
    },
    rotate(q) { return qmul(dq, q); },
    identity: same(P0, P1) && same(R0, R1) && same(S0, S1),
  };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- anchors -------------------------------------------------------------------------------------------------------
// Anchor = a point in the level owned by a node: {nodeId, kind, id, field, get(level), set(level, p)}.

// Current world TRS of a node: override, else graph world, else entity origin.
export function nodeWorld(level, graph, nodeId) {
  const o = level.sceneOverrides?.[nodeId];
  const g = graph?.nodes?.find((n) => n.id === nodeId);
  const base = g && g.world ? { pos: g.world.pos, rot: g.world.rot, scale: g.world.scale } : o?.base || null;
  if (!base) return null;
  return { pos: (o?.pos || base.pos).slice(), rot: (o?.rot || base.rot || [0, 0, 0, 1]).slice(), scale: (o?.scale || base.scale || [1, 1, 1]).slice() };
}

// moveNode(level, graph, nodeId, {pos?, rot?, scale?}) -> {level, changed:[{kind,id,field}], warnings:[Issue]}
// Pure: returns a new level. rot is a Unity quaternion [x,y,z,w].
export function moveNode(level, graph, nodeId, trs = {}) {
  const L = JSON.parse(JSON.stringify(level));
  L.sceneOverrides = L.sceneOverrides || {};
  const cur = nodeWorld(L, graph, nodeId);
  if (!cur) return { level: L, changed: [], warnings: [{ id: `scene.unknown_node:${nodeId}`, severity: 'warn', code: 'scene.unknown_node', message: `Unknown node ${nodeId}`, ref: { kind: 'node', id: nodeId } }] };
  const next = { pos: (trs.pos || cur.pos).map(Number), rot: (trs.rot || cur.rot).map(Number), scale: (trs.scale || cur.scale).map(Number) };
  const prev = L.sceneOverrides[nodeId];
  L.sceneOverrides[nodeId] = { ...(prev || {}), pos: next.pos.map(r4), rot: next.rot.map((v) => Math.round(v * 1e6) / 1e6), scale: next.scale.map(r4), base: prev?.base || cur };
  return { level: L, changed: [{ kind: 'node', id: nodeId, field: 'sceneOverrides' }], warnings: [] };
}

// resetNode(level, nodeId, graph?) -> {level, changed, warnings}: anchors go back with the node, override removed.
export function resetNode(level, nodeId, graph = null) {
  const o = level.sceneOverrides?.[nodeId];
  if (!o) return { level: JSON.parse(JSON.stringify(level)), changed: [], warnings: [] };
  const L = JSON.parse(JSON.stringify(level));
  const changed = [{ kind: 'node', id: nodeId, field: 'sceneOverrides' }];
  const warnings = [];
  const keep = { ...L.sceneOverrides[nodeId] };
  delete keep.pos; delete keep.rot; delete keep.scale; delete keep.base;
  if (Object.keys(keep).length) L.sceneOverrides[nodeId] = keep; else delete L.sceneOverrides[nodeId];
  return { level: L, changed, warnings };
}

// setNodeFlags(level, nodeId, {hidden?, locked?}) -> level (pure)
export function setNodeFlags(level, nodeId, flags) {
  const L = JSON.parse(JSON.stringify(level));
  L.sceneOverrides = L.sceneOverrides || {};
  L.sceneOverrides[nodeId] = { ...(L.sceneOverrides[nodeId] || {}), ...flags };
  return L;
}

