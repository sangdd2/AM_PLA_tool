// Pure editor helpers (no DOM, no THREE): route point ops, route anchors/actors, entity move targets,
// config field groups, HUD element ids. Every function that changes a level works on the object it is given
// (the store passes a clone inside commit()).

// UIBTN: no 'dispatch' (the global send/collect button is replaced by per-truck world buttons, docs/UI.md §10)
export const HUD_ELEMENTS = ['money', 'unlock.0', 'unlock.1', 'unlock.2', 'unlock.3', 'unlock.4',
  'hand', 'tutorialText', 'timer', 'endcard', 'cta'];

export const ORIENTATIONS = ['portrait', 'landscape'];

// Config fields grouped like the C# headers of PAPlayableConfig. Nested objects are machineLevel1/2.
export const CONFIG_GROUPS = [
  { id: 'economy', keys: ['startingCash', 'playableDuration', 'orderReward', 'machineUpgradeCost', 'secondForkliftCost'] },
  { id: 'trees', keys: ['logsPerTree', 'treeChopDuration', 'treeFallDuration', 'treeRegrowDuration', 'sourceStorageCapacity'] },
  { id: 'logger', keys: ['loggerMoveSpeed', 'loggerTurnSpeed', 'loggerCarryCapacity', 'loggerDeliverDuration'] },
  { id: 'forklift', keys: ['forkliftMoveSpeed', 'forkliftTurnSpeed', 'forkliftCarryCapacity', 'forkliftLoadDuration', 'forkliftUnloadDuration'] },
  { id: 'sawmill', keys: ['machineInputStorageCapacity', 'logsPerOrder', 'outputPerLog', 'machineLevel1', 'machineLevel2', 'finalTransferDuration', 'finalTransferTimeout'] },
  { id: 'trucks', keys: ['maxActiveTrucks', 'truckSpawnInterval', 'truckMoveSpeed', 'truckTurnSpeed'] },
  { id: 'timeouts', keys: ['moveTimeout'] },
];
export const AD_KEYS = ['storeUrlIos', 'storeUrlAndroid', 'ctaText', 'autoEndCardOnTimer', 'showTutorial'];
export const MACHINE_LEVEL_KEYS = ['level', 'laneCount', 'processDurationPerLog', 'orderReward'];

// Unit shown next to a config field (tooltip and suffix).
export function unitOf(key) {
  if (/Turn/.test(key) && /Speed$/.test(key)) return 'deg/s';
  if (/Speed$/.test(key)) return 'm/s';
  if (/Duration|Timeout|Interval/.test(key) || /^processDuration/.test(key)) return 's';
  if (/Cash|Cost|Reward/.test(key)) return 'coin';
  if (/Capacity|Count|Carry|logs|Logs|laneCount|maxActive|Output|outputPer/.test(key)) return 'pcs';
  return '';
}

// ---------- routes ----------

export const findRoute = (level, id) => (level.routes || []).find((r) => r.id === id) || null;

export function polylineLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].pos;
    const b = points[i].pos;
    len += Math.hypot(b[0] - a[0], b[2] - a[2]);
  }
  return len;
}

// Keeps a route's pointCount/lengthM and every route reference to it (entity.route.* objects) in sync.
export function refreshRoute(level, route) {
  route.pointCount = route.points.length;
  route.lengthM = Math.round(polylineLength(route.points) * 10000) / 10000;
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.id === route.id && 'lengthM' in node) node.lengthM = route.lengthM;
    for (const k of Object.keys(node)) visit(node[k]);
  };
  for (const k of Object.keys(level)) if (k !== 'routes') visit(level[k]);
  return route;
}

export function appendPoint(route, pos) { route.points.push({ pos: pos.slice() }); }
export function insertPoint(route, index, pos) { route.points.splice(index, 0, { pos: pos.slice() }); }
export function movePoint(route, index, pos) { route.points[index].pos = pos.slice(); }
export function deletePoint(route, index) { route.points.splice(index, 1); }
export function clearPoints(route) { route.points.length = 0; }

// Index of the segment (i -> i+1) nearest to (x,z), and the projected point on it. Used by alt-click insert.
export function nearestSegment(points, x, z) {
  let best = null;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i].pos;
    const b = points[i + 1].pos;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2));
    const px = a[0] + dx * t;
    const pz = a[2] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.dist) best = { index: i + 1, dist: d, pos: [px, a[1] + (b[1] - a[1]) * t, pz] };
  }
  return best;
}

// Anchors = the owning entity's point for a route end. Route ids come from the entity refs, so walk the entities.
// Returns Map routeId -> { actor, owner, role, start:[x,y,z]|null, end:[x,y,z]|null }.
// actor: 'logger' | 'forklift' | 'truck'. Used for grouping in the Routes panel, colour, and endpoint snapping.
export function routeIndex(level) {
  const map = new Map();
  const put = (ref, actor, owner, role, start, end) => {
    if (!ref || !ref.id) return;
    map.set(ref.id, { actor, owner, role, start: start || null, end: end || null });
  };
  const ls = level.logSource || {};
  const tm = level.truckManager || {};
  const slots = level.truckSlots || [];
  const G2 = level.logger2, pool2 = new Set((G2 && G2.trees) || []); // MAP3 2-logger: lane-2 trees anchor to logger 2's points
  for (const t of level.trees || []) {
    const owner = t.name;
    if (G2 && pool2.has(t.id)) { // gated: only levels with level.logger2
      const o = `Logger 2 · ${String(owner || '').split('/').pop().trim()}`;
      put(t.route && t.route.toTree, 'logger', o, 'toTree', G2.originPoint, t.standPoint);
      put(t.route && t.route.fromTreeToSource, 'logger', o, 'fromTreeToSource', t.standPoint, G2.riverPoint || G2.deliveryPoint);
      for (const ref of [t.route && t.route.toTree, t.route && t.route.fromTreeToSource]) if (ref && map.get(ref.id)) map.get(ref.id).lane = 2;
      continue;
    }
    put(t.route && t.route.toTree, 'logger', owner, 'toTree', ls.loggerOriginPoint, t.standPoint);
    put(t.route && t.route.fromTreeToSource, 'logger', owner, 'fromTreeToSource', t.standPoint, ls.loggerDeliveryPoint);
  }
  ((level.river && level.river.pathRoutes) || []).forEach((id, k) => { // lane-1 river polylines (Unity PARiver.waypoints), own group; gated on river.pathRoutes
    if (id) map.set(id, { actor: 'river1', owner: 'Waypoints 1', role: 'path', title: `Waypoints 1 · ${k + 1}`, k, start: null, end: null });
  });
  if (G2) (G2.pathRoutes || []).forEach((id, k) => { // lane-2 river polylines (Unity PARiver.waypoints2), own group
    if (id) map.set(id, { actor: 'river2', owner: 'Waypoints 2', role: 'path', title: `Waypoints 2 · ${k + 1}`, lane: 2, k, start: null, end: null });
  });
  for (const f of level.forklifts || []) {
    put(f.routeToSource, 'forklift', f.name, 'routeToSource', f.homePoint, ls.forkliftServicePoint);
  }
  for (const m of level.machines || []) {
    const r = m.routes || {};
    put(r.fromSourceToMachine, 'forklift', m.name, 'fromSourceToMachine', ls.forkliftServicePoint, m.forkliftUnloadPoint);
    put(r.returnFromMachineToSource, 'forklift', m.name, 'returnFromMachineToSource', m.forkliftUnloadPoint, ls.forkliftServicePoint);
    put(r.toExit, 'truck', m.name, 'toExit', null, level.truckManager?.finalExitPoint || null);
  }
  for (const s of slots) {
    const r = s.routes || {};
    for (const k of ['toMachine1', 'toMachine2', 'toMachine3']) put(r[k], 'truck', s.name, k, s.pos, null);
  }
  const tr = tm.routes || {};
  const slotIds = ['spawnToSlot1', 'spawnToSlot2', 'spawnToSlot3'];
  slotIds.forEach((k, i) => put(tr[k], 'truck', tm.name, k, tm.spawnPoint, slots[i] ? slots[i].pos : null));
  put(tr.spawnToFinalExit, 'truck', tm.name, 'spawnToFinalExit', tm.spawnPoint, tm.finalExitPoint);
  return map;
}

export const ACTORS = ['logger', 'forklift', 'truck'];

// Snap a moved route end to the owning entity when it is within `radius` metres.
export function snapToAnchors(route, index, pos, anchors, radius = 1) {
  const info = anchors && anchors.get(route.id);
  if (!info) return pos;
  const n = route.points.length;
  const cands = [];
  if (index === 0 && info.start) cands.push(info.start);
  if (index === n - 1 && info.end) cands.push(info.end);
  for (const c of cands) if (Math.hypot(c[0] - pos[0], c[2] - pos[2]) <= radius) return [c[0], c[1], c[2]];
  return pos;
}

// ---------- entities (move gizmo targets) ----------

export function findEntity(level, kind, id) {
  const pick = (arr) => (arr || []).find((e) => e.id === id) || null;
  switch (kind) {
    case 'tree': return pick(level.trees);
    case 'storage': return pick(level.storage);
    case 'logger': return level.logger && level.logger.id === id ? level.logger : null;
    case 'forklift': return pick(level.forklifts);
    case 'machine': return pick(level.machines);
    case 'truckSlot': return pick(level.truckSlots);
    case 'logSource': return level.logSource && level.logSource.id === id ? level.logSource : null;
    case 'spawn':
    case 'exit':
      // the world tags these markers with id 'spawn' / 'exit'; the level has one truckManager
      return level.truckManager || null;
    default: return null;
  }
}

// Entity "anchor" in XZ that the move gizmo grabs, and a setter that moves the entity (and its dependent point).
export function moveTarget(level, kind, id, orientation) {
  const e = findEntity(level, kind, id);
  if (kind === 'focus') {
    const lay = level.view.layouts[orientation];
    return { anchor: lay.focus.slice(), set(l, xz) { l.view.layouts[orientation].focus = xz.slice(); } };
  }
  if (!e) return null;
  const xzOf = (p) => [p[0], p[2]];
  const shift = (obj, key, xz) => {
    const cur = obj[key];
    obj[key] = [xz[0], cur[1], xz[1]];
  };
  switch (kind) {
    case 'tree':
      return {
        anchor: xzOf(e.standPoint), set(l, xz) {
          const t = findEntity(l, kind, id);
          const dx = xz[0] - t.standPoint[0];
          const dz = xz[1] - t.standPoint[2];
          t.standPoint = [t.standPoint[0] + dx, t.standPoint[1], t.standPoint[2] + dz];
          t.pos = [t.pos[0] + dx, t.pos[1], t.pos[2] + dz];
        },
      };
    case 'forklift':
      return {
        anchor: xzOf(e.homePoint), set(l, xz) {
          const f = findEntity(l, kind, id);
          const dx = xz[0] - f.homePoint[0];
          const dz = xz[1] - f.homePoint[2];
          f.homePoint = [f.homePoint[0] + dx, f.homePoint[1], f.homePoint[2] + dz];
          f.pos = [f.pos[0] + dx, f.pos[1], f.pos[2] + dz];
        },
      };
    case 'machine':
      return { anchor: xzOf(e.forkliftUnloadPoint), set(l, xz) { shift(findEntity(l, kind, id), 'forkliftUnloadPoint', xz); } };
    case 'truckSlot':
      return { anchor: xzOf(e.pos), set(l, xz) { shift(findEntity(l, kind, id), 'pos', xz); } };
    case 'storage':
      return { anchor: xzOf(e.pos), set(l, xz) { shift(findEntity(l, kind, id), 'pos', xz); } };
    case 'logger':
      return { anchor: xzOf(e.pos), set(l, xz) { shift(findEntity(l, kind, id), 'pos', xz); } };
    case 'spawn':
      return { anchor: xzOf(e.spawnPoint), set(l, xz) { shift(findEntity(l, kind, id), 'spawnPoint', xz); } };
    case 'exit':
      return { anchor: xzOf(e.finalExitPoint), set(l, xz) { shift(findEntity(l, kind, id), 'finalExitPoint', xz); } };
    default: return null;
  }
}

// ---------- layouts ----------

export function clampAnchor(v) { return Math.max(0, Math.min(1, Math.round(v * 1000) / 1000)); }

// Level-level helpers used by the Routes panel/inspector.
export function routesByActor(level) {
  const idx = routeIndex(level);
  const groups = { logger: [], forklift: [], truck: [], other: [], river1: [], river2: [] };
  for (const r of level.routes || []) {
    const info = idx.get(r.id);
    (info ? groups[info.actor] : groups.other).push(r);
  }
  for (const a of ['river1', 'river2']) groups[a].sort((x, y) => idx.get(x.id).k - idx.get(y.id).k); // Waypoints in index order
  return { groups, idx };
}


// Dotted-path access for inspector/layout fields, e.g. 'config.machineLevel1.laneCount'.
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((o, k) => o[k], obj);
  parent[last] = value;
  return obj;
}
