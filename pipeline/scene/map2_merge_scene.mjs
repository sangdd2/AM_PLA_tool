#!/usr/bin/env node
// Merge the scene's TRUCK ROAD NETWORK + new entities (4th sawmill, 4th Park, its input pad) into the user-tuned Map_2 base
// (data/maps/map2/map2.user_default.json), keeping every tuned value (pacing, UI, prices of existing items, truckStopYaw ...).
// Source = pipeline/scene/.cache/map2/level_final_raw_map2.json written by `build_map2.mjs --step bundle` (road network composed there).
//   replaced: truck routes (spawn->slot, slot->machine, machine->exit, bypass), truckManager.routes / slotOrder / finalExitPoint2 / exitYaw2,
//             slot.routes, machine.routes.toExit, machine.exitNo = 2
//   added   : machines / truckSlots / storage / routes / unlockButtons (appended: existing unlock.N ids and their HUD layout stay) / machineMarkers /
//             sawmillUnityExtra the user base does not have yet (cloned fields come from the scene; the last user entity only fills keys the scene lacks)
// Idempotent. Usage: node pipeline/scene/map2_merge_scene.mjs  (then map2_user_default.mjs, which build_map2.mjs --step terrain runs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const userFile = path.join(ROOT, 'data/maps/map2/map2.user_default.json');
const U = rd(userFile), L = rd(path.join(HERE, '.cache/map2/level_final_raw_map2.json'));
const backup = path.join(ROOT, 'data/maps/map2/map2.user_default.before_roadnet.json');
if (!fs.existsSync(backup)) fs.writeFileSync(backup, fs.readFileSync(userFile));
const TRUCK_ROUTE = /\.(PATruckManager\.routeFromSpawnTo|PATruckParkingSlot\.routeToMachine|PASawmillMachine\.routeToExit)/;
const upsert = (list, e) => { const i = list.findIndex((x) => x.id === e.id); if (i >= 0) list[i] = e; else list.push(e); };
const like = (tmpl, e, keep = {}) => ({ ...Object.fromEntries(Object.keys(tmpl).map((k) => [k, k in e ? clone(e[k]) : clone(tmpl[k])])), ...keep });

// 1. entities that are new in the scene
for (const m of L.machines.filter((x) => !U.machines.some((y) => y.id === x.id))) {
  const last = U.machines[U.machines.length - 1];
  U.machines.push(like(last, m, { truckStopYaw: last.truckStopYaw, machineIndex: U.machines.length })); // scene value, but the same tuned stop yaw as the other sawmills
}
for (const s of L.truckSlots.filter((x) => !U.truckSlots.some((y) => y.id === x.id))) U.truckSlots.push(like(U.truckSlots[U.truckSlots.length - 1], s, { slotIndex: U.truckSlots.length }));
for (const s of L.storage.filter((x) => !U.storage.some((y) => y.id === x.id))) U.storage.push(like(U.storage[U.storage.length - 1], s));
for (const b of L.unlockButtons) {
  const has = U.unlockButtons.some((x) => x.kind === b.kind && x.owner === b.owner);
  if (!has && (b.kind === 'truckSlot' || b.kind === 'sawmillMachine')) U.unlockButtons.push(clone(b));
}
// 2. truck routes: the road network's, plus the forklift routes of the new machines
for (const r of L.routes) if (TRUCK_ROUTE.test(r.id) || !U.routes.some((x) => x.id === r.id)) upsert(U.routes, clone(r));
// 3. refs
const tm = U.truckManager;
tm.routes = clone(L.truckManager.routes); tm.slotOrder = clone(L.truckManager.slotOrder);
tm.finalExitPoint2 = clone(L.truckManager.finalExitPoint2); tm.exitYaw2 = L.truckManager.exitYaw2;
for (const s of U.truckSlots) s.routes = clone(L.truckSlots.find((x) => x.id === s.id).routes);
for (const m of U.machines) { m.routes = { ...m.routes, ...clone(L.machines.find((x) => x.id === m.id).routes) }; m.exitNo = 2; }
for (const m of U.machines) if (!U.machineMarkers[m.id]) U.machineMarkers[m.id] = clone(L.machineMarkers[m.id]);
// 4. sawmill anchors of machines the static Map_1 table does not know (same rule as build_map2.mjs)
const { SAWMILL_UNITY: saw1 } = await import(pathToFileURL(path.join(ROOT, 'src/shared/sawmill_defaults.js')).href);
const sawF = path.join(HERE, '.cache/map2/sawmill_unity.js');
const sawUnity = JSON.parse(/SAWMILL_UNITY = ([\s\S]*);\s*$/.exec(fs.readFileSync(sawF, 'utf8'))[1]);
U.sawmillUnityExtra = { ...(U.sawmillUnityExtra || {}), ...Object.fromEntries(Object.entries(sawUnity.machines).filter(([k]) => !saw1.machines[k])) };
// two sawmills of the scene may point at the same lockedVisual (a copied machine): unlocking one would then hide / keep the other's lock.
// A later machine that reuses a lock node gets the nearest unused 'breakslot_N' (ProductionVisuals/Slot) instead. No-op once the scene is fixed.
{
  const g = rd(path.join(ROOT, 'data/maps/map2/scene_graph.json')), by = new Map(g.nodes.map((n) => [n.id, n]));
  const used = new Set(U.machines.map((m) => (saw1.machines[m.id] || U.sawmillUnityExtra[m.id])?.nodes?.lockedVisual).filter(Boolean));
  const seen = new Set();
  for (const m of U.machines) {
    const e = saw1.machines[m.id] ? null : U.sawmillUnityExtra[m.id], id = (saw1.machines[m.id] || e)?.nodes?.lockedVisual;
    if (!seen.has(id)) { seen.add(id); continue; }
    if (!e) continue; // static Map_1 entries are never rewritten
    const free = g.nodes.filter((n) => /^breakslot_\d$/.test(n.name) && !used.has(n.id) && by.get(n.parentId)?.name === 'Slot')
      .sort((x, y) => Math.hypot(x.world.pos[0] - m.pos[0], x.world.pos[2] - m.pos[2]) - Math.hypot(y.world.pos[0] - m.pos[0], y.world.pos[2] - m.pos[2]))[0];
    if (!free) throw new Error('no free lock node for ' + m.name);
    e.nodes.lockedVisual = free.id; if (e.names) e.names.lockedVisual = free.name; used.add(free.id); seen.add(free.id);
    console.log('lock of', m.name, 'shared with another sawmill -> own node', free.name);
  }
}
fs.writeFileSync(userFile, JSON.stringify(U));
console.log('user base: machines', U.machines.length, 'slots', U.truckSlots.length, 'storage', U.storage.length, 'routes', U.routes.length, 'unlock', U.unlockButtons.length);
