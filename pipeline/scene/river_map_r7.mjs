#!/usr/bin/env node
// SCENE-R7: patches data/river_scene_map.json for the saved Map1_River (runtime hierarchy, 2026-10-24):
// table rows for the truck-send pad and the three conveyors, `belts` = the three scene conveyors (geometry from
// river_level.mjs build.conveyors), machines = lv3 variants. Run after pipeline/scene/river_runtime_sync.mjs and river_level.
//   node pipeline/scene/river_map_r7.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRiverLevel } from './river_level.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.join(HERE, '../../data/river_scene_map.json');
const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
const L = buildRiverLevel();
const conv = L.build.conveyors;
const rows = [
  { unity: 'Ô gửi đồ lên Xe tải(Truck)', studio: { kind: 'decor', id: 'dec (Plane.005 (1), slot_corners)', layer: 'scenery' }, kind: 'pad (truck send, no label)',
    evidence: 'Asset_Map001/Ô gửi đồ lên Xe tải(Truck) prefab Assets/Creative/Slot.prefab, child Plane.005 (1); not in the 23 Oct scene (added to the saved scene)', confidence: 'high', ambiguity: 'no label; drawn as decor, not a zone pad', status: 'drawn as decor; not a zone pad (SCENE-R7)' },
];
for (const [id, c] of Object.entries(conv)) {
  rows.push({ unity: c.unity.replace('Asset_Map001/', ''), studio: { kind: 'sceneObject', id, frame: `${id}_frame`, asset: 'conv_frame', belt: 'plane_builtin' }, kind: 'conveyor',
    evidence: `${c.unity}/Creativemodel.110 (conv_frame) and /Plane (plane_builtin, material bangchuyen3 -> conveyor_glow)`, confidence: 'high', ambiguity: 'belt direction and the start/end are from geometry (docs/RIVER_PARITY.md Conveyors)', status: 'ok' });
}
map.table = map.table.filter((t) => !rows.some((r) => r.unity === t.unity)).concat(rows);
map.belts = Object.entries(conv).map(([id, c], i) => ({ id: ['belt_saw', 'belt_cut', 'belt_pack'][i], sceneObject: id, unityPath: c.unity,
  startLevel: c.startLevel, endLevel: c.endLevel, lengthM: c.lengthM, startFromMachineRootM: c.startFromMachineRootM, endToMachineRootM: c.gapEndToMachineRootM,
  machine: ['Máy cưa 1', 'Máy cưa 2', 'Máy cưa 3'][['m0', 'm1', 'm2'].indexOf(L.belts[i].from)], from: L.belts[i].from, to: L.belts[i].to, openedBy: L.belts[i].openedBy, note: 'SCENE-R7: the scene conveyor is the belt (no auto belt from old endpoints)' }));
map.counts = { ...map.counts, belts: 3, unmapped: 0 };
map.r7 = { updated: '2026-10-24', source: 'Map1_River saved 2026-10-24 08:51 (runtime dump data/scene_river_unity_all.json)', removedFromScene: ['Machine_Sawmill_M1_lv1/lv2 (m0, m1 use lv3 only)', 'Truck wood logs and MoneyRequest/Cant_go canvas children', 'Hang_rao_1 Assets_001 (23), (29)'] };
fs.writeFileSync(MAP, JSON.stringify(map, null, 1));
console.log(`river_scene_map: table ${map.table.length} rows, belts ${map.belts.length}`);
