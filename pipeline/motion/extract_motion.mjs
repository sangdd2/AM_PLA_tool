#!/usr/bin/env node
// MOTION (docs/MOTION.md): Unity-exact motion data for the sim, from Map1_Long.unity (read only).
//   node pipeline/motion/extract_motion.mjs            -> pipeline/motion/motion_report.json (no level change)
//   node pipeline/motion/extract_motion.mjs --apply [level.json ...]
//        -> also patches data/level_studio_default.json (or the given level files, e.g. tools/tests/fixtures/project_level1_default.json)
// What it reads (world transforms composed like build_scene_graph.mjs, FBX instances expanded = Unity's own import):
//   - every route waypoint's PAWaypointCurve (enabled, useCurve, curveStrength, incomingHandle, outgoingHandle) ->
//     route.handles[k] = {name, pos, in, out, mode}: ABSOLUTE world handle points, exactly the control points
//     PAWaypointCurve.TryGetControls builds (pos + transform.TransformVector(handle * curveStrength)); null = the waypoint has
//     no enabled curve (the mover then uses lerp(start,end,1/3 | 2/3) for that side).
//   - stop rotations (Unity yaw, degrees): PASawmillMachine.servicePoint (TruckPoint) and .forkliftUnloadPoint (ForkLiftPoint),
//     PALoggingSourceController.forkliftServicePoint, PAForkliftController.homePoint, PATruckManager.spawnPoint /
//     finalExitPoint, PATruckParkingSlot.ParkingPoint (= the slot transform when parkingPoint is null).
//   - PATruckController (Bot1..3 prefabs) reverseIntoServiceSlot / reverseCurveStrength / serviceAlignmentSpeed,
//     PAForkliftController.unloadAlignmentSpeed, PAWaypointMover.rotationResponsiveness / lockYRotationOnly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { buildProjectIndex } from '../scene/unity_yaml.mjs';
import { createState, expandScene } from '../scene/expand.mjs';
import { flatten } from '../../src/app/scene/bezier.js';
import { defaultMarkers } from '../../src/shared/markers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const APPLY = process.argv.includes('--apply');
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number(v));
const V = (v, d = 0) => new THREE.Vector3(num(v?.x, d), num(v?.y, d), num(v?.z, d));
const Q = (v) => { const q = new THREE.Quaternion(num(v?.x), num(v?.y), num(v?.z), num(v?.w, 1)); return q.lengthSq() > 0 ? q.normalize() : q.set(0, 0, 0, 1); };

const index = buildProjectIndex(UNITY);
const S = createState(index, { fbx: { cacheDir: path.join(ROOT, 'pipeline/scene/.cache') } });
expandScene(S, path.join(UNITY, 'Assets/Scenes/Map1_Long.unity'));
const N = S.nodes;
const isT = (n) => n && (n.classId === 4 || n.classId === 224);
const tOfGo = new Map();
for (const [k, n] of N) if (isT(n) && n.goKey && !n.removed) tOfGo.set(n.goKey, k);
const localM = (tk) => { const b = N.get(tk)?.body || {}; return new THREE.Matrix4().compose(V(b.m_LocalPosition), Q(b.m_LocalRotation), V(b.m_LocalScale, 1)); };
const memo = new Map();
function worldM(tk) {
  if (!tk) return new THREE.Matrix4();
  if (memo.has(tk)) return memo.get(tk);
  const n = N.get(tk);
  const m = new THREE.Matrix4().multiplyMatrices(worldM(n.parentKey), localM(tk));
  memo.set(tk, m);
  return m;
}
const posOf = (tk) => new THREE.Vector3().setFromMatrixPosition(worldM(tk));
// Unity yaw of a transform = atan2(forward.x, forward.z) of transform.forward (lockYRotationOnly movers only use Y)
function yawOf(tk) {
  const f = new THREE.Vector3(0, 0, 1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(worldM(tk)));
  return r2(((Math.atan2(f.x, f.z) * 180) / Math.PI + 360) % 360);
}
const tvec = (tk, v) => v.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(worldM(tk))); // Transform.TransformVector

// MonoBehaviours by script file name
const scriptOf = (n) => String(n?.body?.m_Script?.path || '').split('/').pop().replace(/\.cs$/, '');
const comps = (script) => [...N.values()].filter((n) => n.classId === 114 && !n.removed && scriptOf(n) === script);
const curveByGo = new Map();
for (const c of comps('PAWaypointCurve')) curveByGo.set(c.goKey, c.body);
const refT = (ref) => { // {fileID} reference (resolved by expand to $key) -> transform key
  const k = ref?.$key;
  if (!k || !N.get(k)) return null;
  return isT(N.get(k)) ? k : tOfGo.get(k) || null;
};
const nameOfGo = (g) => String(N.get(g)?.body?.m_Name ?? '');
function goPath(g) { const out = []; for (let t = tOfGo.get(g), d = 0; t && d < 300; d++) { const go = N.get(t)?.goKey; if (go) out.unshift(nameOfGo(go)); t = N.get(t)?.parentKey; } return out.join('/'); }

function knotOf(tk) {
  const go = N.get(tk).goKey;
  const p = posOf(tk);
  const c = curveByGo.get(go);
  const on = !!c && num(c.m_Enabled, 1) === 1 && (c.useCurve === undefined || num(c.useCurve) === 1);
  const k = { name: nameOfGo(go), pos: p.toArray().map(r4), in: null, out: null, mode: 'corner' };
  if (on) {
    const s = c.curveStrength === undefined ? 1 : num(c.curveStrength);
    const inH = c.incomingHandle ? V(c.incomingHandle) : new THREE.Vector3(0, 0, -2);
    const outH = c.outgoingHandle ? V(c.outgoingHandle) : new THREE.Vector3(0, 0, 2);
    const a = tvec(tk, inH.multiplyScalar(s)), b = tvec(tk, outH.multiplyScalar(s));
    k.in = p.clone().add(a).toArray().map(r4);
    k.out = p.clone().add(b).toArray().map(r4);
    const dot = a.clone().normalize().dot(b.clone().normalize());
    k.mode = dot < -0.9999 ? 'smooth' : 'corner';
  }
  return k;
}

// ---- routes: any MonoBehaviour array field of Transform refs (same rule as extract_scene.mjs, same ids)
const routes = {};
for (const [, c] of N) {
  if (c.classId !== 114 || c.removed || !c.goKey) continue;
  const script = scriptOf(c);
  if (!script.startsWith('PA')) continue;
  for (const [field, val] of Object.entries(c.body)) {
    if (field.startsWith('m_') || !Array.isArray(val) || !val.length) continue;
    const ts = val.map((x) => (x && x.$key ? refT(x) : null));
    if (!val.every((x, i) => x === null || x?.fileID === '0' || x?.fileID === 0 || ts[i])) continue;
    const keys = ts.filter(Boolean);
    if (!keys.length) continue;
    routes[`${c.goKey}.${script}.${field}`] = keys.map(knotOf);
  }
}

// ---- stop points
const out = { generated: 'pipeline/motion/extract_motion.mjs', unity: UNITY, machines: {}, slots: {}, forklifts: {}, routes, prefabs: {} };
const point = (ref) => { const t = refT(ref); return t ? { pos: posOf(t).toArray().map(r4), yaw: yawOf(t), name: nameOfGo(N.get(t).goKey) } : null; };
for (const c of comps('PASawmillMachine')) {
  out.machines[c.goKey] = { path: goPath(c.goKey), servicePoint: point(c.body.servicePoint), forkliftUnloadPoint: point(c.body.forkliftUnloadPoint) };
}
for (const c of comps('PATruckParkingSlot')) {
  const t = refT(c.body.parkingPoint) || tOfGo.get(c.goKey);
  out.slots[c.goKey] = { path: goPath(c.goKey), parkingPoint: { pos: posOf(t).toArray().map(r4), yaw: yawOf(t), name: nameOfGo(N.get(t).goKey) } };
}
for (const c of comps('PAForkliftController')) {
  const t = tOfGo.get(c.goKey);
  out.forklifts[c.goKey] = { path: goPath(c.goKey), pos: posOf(t).toArray().map(r4), yaw: yawOf(t), homePoint: point(c.body.homePoint), unloadAlignmentSpeed: num(c.body.unloadAlignmentSpeed, 720) };
}
for (const c of comps('PALoggingSourceController')) out.logSource = { forkliftServicePoint: point(c.body.forkliftServicePoint), loggerDeliveryPoint: point(c.body.loggerDeliveryPoint) };
for (const c of comps('PATruckManager')) out.truckManager = { spawnPoint: point(c.body.spawnPoint), finalExitPoint: point(c.body.finalExitPoint), emojiStopPoint: point(c.body.emojiStopPoint) };
for (const c of comps('PAWaypointMover')) out.prefabs[`mover ${goPath(c.goKey)}`] = { turnSpeed: num(c.body.turnSpeed), rotationResponsiveness: num(c.body.rotationResponsiveness, 14), lockYRotationOnly: num(c.body.lockYRotationOnly, 1) };
// truck prefabs (not instanced in the scene except the template): read the YAML directly
for (const b of ['Bot1', 'Bot2', 'Bot3']) {
  const txt = fs.readFileSync(path.join(UNITY, `Assets/Prefabs/${b}.prefab`), 'utf8');
  const g = (k) => { const m = txt.match(new RegExp(`\\n\\s+${k}: ([-\\d.]+)`)); return m ? Number(m[1]) : null; };
  out.prefabs[b] = { reverseIntoServiceSlot: g('reverseIntoServiceSlot'), reverseCurveStrength: g('reverseCurveStrength'), serviceAlignmentSpeed: g('serviceAlignmentSpeed'), turnSpeed: g('turnSpeed'), rotationResponsiveness: g('rotationResponsiveness') };
}
fs.writeFileSync(path.join(HERE, 'motion_report.json'), JSON.stringify(out, null, 1));
console.log('routes', Object.keys(routes).length, 'machines', Object.keys(out.machines).length, 'slots', Object.keys(out.slots).length, 'forklifts', Object.keys(out.forklifts).length);

const targets = process.argv.slice(process.argv.indexOf('--apply') + 1).filter((a) => !a.startsWith('--'));
for (const file of APPLY ? (targets.length ? targets.map((f) => path.resolve(f)) : [path.join(ROOT, 'data/level_studio_default.json')]) : []) {
  const L = JSON.parse(fs.readFileSync(file, 'utf8'));
  const L0 = JSON.parse(JSON.stringify(L)); // the level before this run (old marker defaults)
  const changes = [];
  // curved routes get Unity handles; knot positions must match the level points (route edits are kept otherwise)
  for (const r of L.routes || []) {
    const ks = routes[r.id];
    if (!ks || !ks.some((k) => k.in || k.out)) continue;
    const pts = (r.points || []).filter((p) => p && Array.isArray(p.pos));
    if (r.handles) continue; // already a Bézier route (Studio edit): leave it
    const off = pts.length === ks.length ? Math.max(...pts.map((p, i) => Math.hypot(p.pos[0] - ks[i].pos[0], p.pos[2] - ks[i].pos[2]))) : Infinity;
    // PASawmillMachine.routeToExit waypoints are children of the machine FBX node: extract_scene.mjs wrote their LOCAL
    // positions as world (13.98 m off, same bug as the forklift unload point, docs/SIM.md R2) -> exact Unity world positions
    const fbxChild = /PASawmillMachine.routeToExit$/.test(r.id) && pts.length === ks.length;
    if (off > 0.02 && !fbxChild) { changes.push(`skip ${r.id}: points differ from Unity (${off.toFixed(2)} m)`); continue; }
    if (off > 0.02) changes.push(`${r.id}: knots moved to the Unity world positions (max ${off.toFixed(2)} m)`);
    r.handles = ks.map((k, i) => ({ ...k, name: String(pts[i].name ?? k.name) }));
    r.points = flatten(r.handles); // the Studio's display polyline (src/app/scene/bezier.js); the sim reads the handles
    changes.push(`handles ${r.id} (${ks.length} knots)`);
  }
  const byName = (list, p) => (list || []).find((e) => e.name === p);
  for (const m of Object.values(out.machines)) {
    const e = byName(L.machines, m.path.split('/').pop()) || byName(L.machines, m.path);
    if (!e) { changes.push(`machine not found ${m.path}`); continue; }
    if (m.servicePoint) {
      const old = defaultMarkers(L0, L0.machines[L.machines.indexOf(e)]).truckHandoff;
      e.truckStopPoint = [m.servicePoint.pos[0], 0, m.servicePoint.pos[2]]; // PASawmillMachine.servicePoint (TruckPoint), docs/MOTION.md
      e.truckStopYaw = m.servicePoint.yaw; // TruckPoint rotation (service alignment target)
      const stored = L.machineMarkers?.[e.id]?.truckHandoff;
      const now = defaultMarkers(L, e).truckHandoff;
      if (stored && Math.hypot(stored[0] - old[0], stored[1] - old[1], stored[2] - old[2]) < 0.002) L.machineMarkers[e.id].truckHandoff = now;
      changes.push(`${e.name} truckStopYaw ${e.truckStopYaw} (TruckPoint ${m.servicePoint.pos} vs truckStopPoint ${e.truckStopPoint}); handoff ${stored} -> ${L.machineMarkers?.[e.id]?.truckHandoff}`);
    }
    if (m.forkliftUnloadPoint) { e.forkliftUnloadYaw = m.forkliftUnloadPoint.yaw; changes.push(`${e.name} forkliftUnloadYaw ${m.forkliftUnloadPoint.yaw} (pos ${m.forkliftUnloadPoint.pos} vs level ${e.forkliftUnloadPoint})`); }
  }
  for (const s of Object.values(out.slots)) {
    const e = byName(L.truckSlots, s.path);
    if (e) { e.parkingYaw = s.parkingPoint.yaw; changes.push(`${e.name} parkingYaw ${e.parkingYaw}`); }
  }
  for (const f of Object.values(out.forklifts)) {
    const e = byName(L.forklifts, f.path);
    if (!e) continue;
    if (f.homePoint) { e.homeYaw = f.homePoint.yaw; changes.push(`${e.name} homeYaw ${e.homeYaw} home ${f.homePoint.pos} vs level ${e.homePoint}`); }
    e.unloadAlignmentSpeed = f.unloadAlignmentSpeed;
  }
  if (L.logSource && out.logSource?.forkliftServicePoint) { L.logSource.forkliftServiceYaw = out.logSource.forkliftServicePoint.yaw; changes.push(`forkliftServiceYaw ${L.logSource.forkliftServiceYaw}`); }
  if (L.truckManager && out.truckManager) {
    L.truckManager.spawnYaw = out.truckManager.spawnPoint?.yaw ?? 0;
    L.truckManager.exitYaw = out.truckManager.finalExitPoint?.yaw ?? 0;
  }
  const b1 = out.prefabs.Bot1;
  L.trucks = L.trucks || {};
  L.trucks.reverseIntoServiceSlot = b1.reverseIntoServiceSlot;
  L.trucks.reverseCurveStrength = b1.reverseCurveStrength;
  L.trucks.serviceAlignmentSpeed = b1.serviceAlignmentSpeed;
  L.trucks.rotationResponsiveness = b1.rotationResponsiveness;
  fs.writeFileSync(file, JSON.stringify(L, null, 1)); // no trailing newline: serializeLevel round-trips byte-identical
  console.log(changes.join('\n'));
}
