// Plane routes of the airport layout, edited by the studio's "Đường đi" tab and used IDENTICALLY by the sim, Preview and export.
// Source of truth = layout.points[name] ({pos, curve:{inControl,outControl,incomingHandle,outgoingHandle}}) + the name lists
// (entryTrunkNames, serviceTrunkNames, slot.entry/join.pointNames, gate.branch/exitBranch.pointNames). rebuildLayout() derives
// everything the sim reads (trunk points, branch points, junction/boost/emoji indexes, routes, routesSampled) from them, the same
// way pipeline/scene/airport_layout.mjs does. Pure ESM, no DOM. Doc: docs/ROUTES.md.
const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const ROUTE_GROUPS = ['trunk', 'toSlot', 'slotToGate', 'gateToExit', 'bypass'];
export const GROUP_LABEL = { trunk: 'Đường lớn (trục chính)', toSlot: 'Vào chỗ đỗ', slotToGate: 'Chỗ đỗ → cổng', gateToExit: 'Cổng → cất cánh', bypass: 'Đi vòng (hết chỗ)' };
export const hasNames = (lo) => !!(lo && lo.points && lo.entryTrunkNames && lo.serviceTrunkNames && lo.roadNetwork && lo.planes);

const shiftPoint = (pt, d) => {
  pt.pos = pt.pos.map((v, i) => r4(v + d[i]));
  if (pt.curve) for (const k of ['inControl', 'outControl']) pt.curve[k] = pt.curve[k].map((v, i) => r4(v + d[i]));
};
const exitName = (lo) => lo.roadNetwork?.exitPoint;

// slots / gates / exit own their terminal points: moving them in the 'Sân bay' tab moves the route end with its curve controls
function syncTerminals(lo) {
  const t = [...lo.slots.map((s) => [s.parkingPoint, s.pos]), ...lo.gates.map((g) => [g.servicePoint, g.pos]), [exitName(lo), lo.exit]];
  for (const [n, pos] of t) {
    const pt = lo.points[n];
    if (pt && pos && pt.pos.some((v, i) => v !== pos[i])) shiftPoint(pt, pos.map((v, i) => v - pt.pos[i]));
  }
}
export function terminalNames(lo) {
  return new Set([...lo.slots.map((s) => s.parkingPoint), ...lo.gates.map((g) => g.servicePoint), exitName(lo), lo.planes?.finalExitPoint]);
}

export function sampleNames(lo, names) {
  const P = lo.points;
  const out = [P[names[0]].pos];
  for (let i = 1; i < names.length; i++) {
    const a = P[names[i - 1]], b = P[names[i]];
    if (!a.curve && !b.curve) { out.push(b.pos); continue; }
    const A = a.pos, B = b.pos;
    const c1 = a.curve ? a.curve.outControl : A.map((v, k) => v + (B[k] - v) / 3), c2 = b.curve ? b.curve.inControl : A.map((v, k) => v + ((B[k] - v) * 2) / 3);
    for (let k = 1; k <= 48; k++) {
      const t = k / 48, u = 1 - t;
      out.push([0, 1, 2].map((j) => r4(A[j] * (u * u * u) + c1[j] * (3 * u * u * t) + c2[j] * (3 * u * t * t) + B[j] * (t * t * t))));
    }
  }
  return out;
}

const slice = (arr, from, to) => { const o = []; for (let i = from; ; i += to >= from ? 1 : -1) { o.push(arr[i]); if (i === to) break; } return o; };

// route name lists, same composition as level.js routeToSlot / routeSlotToGate / routeGateToExit / bypassRoute
export function routeNames(lo) {
  const en = lo.entryTrunkNames, sn = lo.serviceTrunkNames, R = { toSlot: {}, slotToGate: {}, gateToExit: {}, bypass: [...en] };
  lo.slots.forEach((s, i) => { R.toSlot[i] = [...slice(en, 0, en.indexOf(s.entry.junctionName)), ...s.entry.pointNames]; });
  lo.slots.forEach((s, i) => lo.gates.forEach((g, j) => {
    R.slotToGate[`${i}>${j}`] = [s.parkingPoint, ...s.join.pointNames, ...slice(sn, sn.indexOf(s.join.junctionName), sn.indexOf(g.branch.junctionName)), ...g.branch.pointNames];
  }));
  lo.gates.forEach((g, j) => { R.gateToExit[j] = [g.servicePoint, ...g.exitBranch.pointNames, ...slice(sn, sn.indexOf(g.exitBranch.junctionName), sn.length - 1)]; });
  return R;
}

// Recompute every derived field of the layout IN PLACE and return it.
export function rebuildLayout(lo) {
  syncTerminals(lo);
  const P = lo.points, pos = (n) => P[n].pos, en = lo.entryTrunkNames, sn = lo.serviceTrunkNames;
  lo.entryTrunk = en.map(pos); lo.serviceTrunk = sn.map(pos);
  lo.entryBoostIndex = en.indexOf(lo.roadNetwork.entryTrunkBoostPoint);
  lo.serviceBoostIndex = sn.indexOf(lo.roadNetwork.serviceTrunkBoostPoint);
  lo.emojiStopIndex = en.indexOf(lo.planes.emojiStopPoint);
  const br = (b, trunk) => { b.junction = trunk.indexOf(b.junctionName); b.points = b.pointNames.map(pos); };
  for (const s of lo.slots) { br(s.entry, en); br(s.join, sn); }
  for (const g of lo.gates) { br(g.branch, sn); br(g.exitBranch, sn); }
  const R = routeNames(lo), S = { toSlot: {}, slotToGate: {}, gateToExit: {} };
  for (const [k, v] of Object.entries(R.toSlot)) S.toSlot[k] = sampleNames(lo, [...v, lo.slots[+k].parkingPoint]);
  for (const [k, v] of Object.entries(R.slotToGate)) S.slotToGate[k] = sampleNames(lo, [...v, lo.gates[+k.split('>')[1]].servicePoint]);
  for (const [k, v] of Object.entries(R.gateToExit)) S.gateToExit[k] = sampleNames(lo, [...v, exitName(lo)]);
  S.bypass = sampleNames(lo, R.bypass);
  lo.routes = { ...R, gateToExit: Object.fromEntries(Object.entries(R.gateToExit).map(([k, v]) => [k, v.slice(1)])), ...(lo.routes?.terminals ? { terminals: lo.routes.terminals } : {}) }; // Unity shape: gateToExit without the gate point
  lo.routesSampled = S;
  return lo;
}

// ---- route list for the UI: [{id, group, slot, gate, label, items:[{name, arr, i, fixed}], gaps:[{arr, at}]}] ----
// items = the waypoints in travel order; arr/i = the name list that owns it (null = fixed terminal); gaps[k] = where a new point
// between items[k] and items[k+1] is inserted (owner list + index).
export function routeLayout(lo, id) {
  const [group, key] = id.split(':'), items = [], gaps = [];
  const trunkOf = (arr) => arr === lo.entryTrunkNames || arr === lo.serviceTrunkNames;
  const parts = [];
  const term = (n) => parts.push({ t: n });
  const trunk = (arr, a, b) => parts.push({ arr, from: a, to: b });
  const branch = (arr) => parts.push({ arr, branch: true });
  const en = lo.entryTrunkNames, sn = lo.serviceTrunkNames;
  if (group === 'toSlot') { const s = lo.slots[+key]; trunk(en, 0, en.indexOf(s.entry.junctionName)); branch(s.entry.pointNames); term(s.parkingPoint); }
  else if (group === 'slotToGate') { const [i, j] = key.split('>').map(Number), s = lo.slots[i], g = lo.gates[j]; term(s.parkingPoint); branch(s.join.pointNames); trunk(sn, sn.indexOf(s.join.junctionName), sn.indexOf(g.branch.junctionName)); branch(g.branch.pointNames); term(g.servicePoint); }
  else if (group === 'gateToExit') { const g = lo.gates[+key]; term(g.servicePoint); branch(g.exitBranch.pointNames); trunk(sn, sn.indexOf(g.exitBranch.junctionName), sn.length - 1); term(exitName(lo)); }
  else if (group === 'trunk' && key === 'service') trunk(sn, 0, sn.length - 1);
  else trunk(en, 0, en.length - 1); // bypass:0 and trunk:entry
  const emptyAt = new Map(); // gate index -> branch list, for a branch with no points
  for (const p of parts) {
    if (p.t) items.push({ name: p.t, arr: null, i: -1, fixed: true });
    else if (p.branch) { if (!p.arr.length) emptyAt.set(items.length - 1, p.arr); p.arr.forEach((n, i) => items.push({ name: n, arr: p.arr, i })); }
    else slice(p.arr, p.from, p.to).forEach((n) => items.push({ name: n, arr: p.arr, i: p.arr.indexOf(n) }));
  }
  for (let k = 0; k < items.length - 1; k++) {
    const a = items[k], b = items[k + 1];
    if (emptyAt.has(k)) gaps.push({ arr: emptyAt.get(k), at: 0 });
    else if (a.arr && a.arr === b.arr) gaps.push({ arr: a.arr, at: Math.max(a.i, b.i) });
    else if (b.arr && !trunkOf(b.arr)) gaps.push({ arr: b.arr, at: b.i });
    else if (a.arr && !trunkOf(a.arr)) gaps.push({ arr: a.arr, at: a.i + 1 });
    else gaps.push(null);
  }
  return { id, group, items, gaps };
}

export function routeIds(lo) {
  return [...lo.slots.map((_, i) => `toSlot:${i}`), ...lo.slots.flatMap((_, i) => lo.gates.map((__, j) => `slotToGate:${i}>${j}`)), ...lo.gates.map((_, j) => `gateToExit:${j}`), 'bypass:0', 'trunk:entry', 'trunk:service'];
}
// sampled polyline of any route id (the trunks 'trunk:*' are not in routesSampled: sampled here from the names)
export function routeSampled(lo, id) {
  const [g, k] = id.split(':');
  if (g === 'trunk') return sampleNames(lo, k === 'service' ? lo.serviceTrunkNames : lo.entryTrunkNames);
  return g === 'bypass' ? lo.routesSampled.bypass : lo.routesSampled[g]?.[k];
}
export function routeLabel(id) {
  const [g, k] = id.split(':');
  if (g === 'trunk') return k === 'service' ? 'Đường lớn: dịch vụ (→ cất cánh)' : 'Đường lớn: vào (spawn)';
  if (g === 'toSlot') return `Vào → Chỗ đỗ ${+k + 1}`;
  if (g === 'slotToGate') { const [i, j] = k.split('>').map(Number); return `Chỗ đỗ ${i + 1} → Cổng ${j + 1}`; }
  if (g === 'gateToExit') return `Cổng ${+k + 1} → Cất cánh`;
  return 'Đi vòng khi hết chỗ';
}

// ---- edit ops (mutate the layout in place, then rebuild) ----
export function protectedNames(lo) {
  const s = new Set([lo.entryTrunkNames[0], lo.entryTrunkNames.at(-1), lo.serviceTrunkNames[0], lo.serviceTrunkNames.at(-1), lo.roadNetwork.entryTrunkBoostPoint, lo.roadNetwork.serviceTrunkBoostPoint, lo.planes.emojiStopPoint, ...terminalNames(lo)]);
  for (const sl of lo.slots) { s.add(sl.entry.junctionName); s.add(sl.join.junctionName); }
  for (const g of lo.gates) { s.add(g.branch.junctionName); s.add(g.exitBranch.junctionName); }
  return s;
}
export function movePoint(lo, name, pos) {
  const pt = lo.points[name];
  if (!pt || terminalNames(lo).has(name)) return false;
  shiftPoint(pt, pos.map((v, i) => v - pt.pos[i]));
  rebuildLayout(lo); return true;
}
// which: 'in' | 'out'; pos = world point of the control
export function moveHandle(lo, name, which, pos) {
  const c = lo.points[name]?.curve;
  if (!c) return false;
  const k = which === 'in' ? 'inControl' : 'outControl', h = which === 'in' ? 'incomingHandle' : 'outgoingHandle', p = lo.points[name].pos;
  c[k] = pos.map(r4); c[h] = pos.map((v, i) => r4(v - p[i]));
  rebuildLayout(lo); return true;
}
export function toggleCurve(lo, name, on) {
  const pt = lo.points[name];
  if (!pt || terminalNames(lo).has(name)) return false;
  if (!on) delete pt.curve;
  else if (!pt.curve) pt.curve = { strength: 1, incomingHandle: [0, 0, 0], outgoingHandle: [0, 0, 0], inControl: [...pt.pos], outControl: [...pt.pos] };
  rebuildLayout(lo); return true;
}
// insert a new point into the route `id` at gap k, at world position pos (y = mean of the neighbours)
export function addPoint(lo, id, k, pos) {
  const rl = routeLayout(lo, id), gap = rl.gaps[k];
  if (!gap) return null;
  const a = lo.points[rl.items[k].name], b = lo.points[rl.items[k + 1].name];
  let n = 1; while (lo.points[`WP_${n}`]) n++;
  const name = `WP_${n}`, p = [r4(pos[0]), r4((a.pos[1] + b.pos[1]) / 2), r4(pos[2])];
  const dist = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) || 1, d1 = dist(a.pos, p), d2 = dist(p, b.pos);
  const tan = [0, 1, 2].map((j) => (b.pos[j] - a.pos[j])), tl = Math.hypot(...tan) || 1, T = tan.map((v) => v / tl);
  const inH = T.map((v) => r4((-v * d1) / 3)), outH = T.map((v) => r4((v * d2) / 3));
  lo.points[name] = { pos: p, rot: [0, 0, 0, 1], path: `Added/${name}`, curve: { strength: 1, incomingHandle: inH, outgoingHandle: outH, inControl: p.map((v, j) => r4(v + inH[j])), outControl: p.map((v, j) => r4(v + outH[j])) } };
  gap.arr.splice(gap.at, 0, name);
  rebuildLayout(lo); return name;
}
export function deletePoint(lo, name) {
  if (!lo.points[name] || protectedNames(lo).has(name)) return false;
  for (const arr of [lo.entryTrunkNames, lo.serviceTrunkNames, ...lo.slots.flatMap((s) => [s.entry.pointNames, s.join.pointNames]), ...lo.gates.flatMap((g) => [g.branch.pointNames, g.exitBranch.pointNames])]) {
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i] === name) arr.splice(i, 1);
  }
  delete lo.points[name];
  rebuildLayout(lo); return true;
}
export const setRouteSpeed = (lo, group, mult) => { lo.routeSpeed = { toSlot: 1, slotToGate: 1, gateToExit: 1, bypass: 1, ...(lo.routeSpeed || {}), [group]: mult }; return true; };
export const routeSpeedOf = (lo, group) => { const v = lo?.routeSpeed?.[group]; return v > 0 ? v : 1; };
// "Đồng bộ scene": whole layout (poses, workers, routes, costs) back to `base` = the current Map4.unity export; a saved project keeps the layout of the day it was created
export function resetLayout(lo, base) {
  for (const k of Object.keys(lo)) delete lo[k];
  Object.assign(lo, JSON.parse(JSON.stringify(base)));
  return true;
}
// "Khôi phục": routing data back to `base` (the Unity layout), keeping slot/gate poses and everything else
export function resetRoutes(lo, base) {
  const b = JSON.parse(JSON.stringify(base));
  lo.points = b.points; lo.entryTrunkNames = b.entryTrunkNames; lo.serviceTrunkNames = b.serviceTrunkNames;
  lo.slots.forEach((s, i) => { s.entry = b.slots[i].entry; s.join = b.slots[i].join; });
  lo.gates.forEach((g, i) => { g.branch = b.gates[i].branch; g.exitBranch = b.gates[i].exitBranch; });
  delete lo.routeSpeed;
  return rebuildLayout(lo);
}
