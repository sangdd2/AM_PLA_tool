#!/usr/bin/env node
// SCENE-R7 parity: every Unity runtime GameObject of Map1_River (data/scene_river_unity_all.json, RiverRef.cs dump of the saved
// scene) against the river level built by river_level.mjs. Rows: Unity path -> Studio id/kind, TRS error (metres, degrees),
// status. Excluded (with reason): Sông and its subtree (the Studio river is kept), Canvas/EventSystem and the truck canvas (UI),
// cameras and points (view.scene), the Asset_Map001 root (frame), markers (no geometry).
//   node pipeline/scene/river_parity.mjs   -> docs/RIVER_PARITY.md (table between the PARITY markers), pipeline/scene/river_parity.json
// tools/tests/river_r7_parity_test.mjs imports parityRows() and checks it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { buildRiverLevel, riverZoneVisuals, sceneToLevel, levelYaw, FLOOR_Y, RIVER_ZONE_MAP, decorPosFromDump } from './river_level.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const RT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river_unity_all.json'), 'utf8'));
// Creative_Mesh node: base centre in the mesh's Unity local space (dump: meshBoundsLocal centre x, centre y - size y / 2, z)
const CONV_BASE = [-0.111298323, -0.897555233, 0];
const TOL_M = 0.001, TOL_DEG = 0.05;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angErr = (a, b) => Math.max(...a.map((v, i) => Math.abs((((v - b[i]) % 360) + 540) % 360 - 180)));
const r3 = (v) => +v.toFixed(4);
const ok3 = (e) => e.pos < TOL_M && (e.rot == null || e.rot < TOL_DEG) && (e.scale == null || e.scale < TOL_M);

const EXCL = [
  [/(^|\/)Sông$|^Asset_Map001\/Sông/, 'river kept (Studio river, CONTRACTS_V13 §1)'],
  [/^Asset_Map001\/Truck\/Canvas/, 'truck UI canvas (Studio truck buttons, UIBTN)'],
  [/^(Canvas|EventSystem)/, 'UI root (zone visuals and HUD)'],
  [/^(Main Camera|Pos_1|PosIntro|Pos_2|Directional Light)$/, 'camera / point / light: view.scene (checked in docs/RIVER_PARITY.md Camera)'],
  [/^Asset_Map001$/, 'scene root (frame)'],
  [/^Asset_Map001\/(WorldCenter|SelectionManager|TaskManager)$/, 'marker / manager (no geometry)'],
];

// Unity runtime objects -> rows (one per Unity object, duplicates each their own row)
export function parityRows() {
  const L = buildRiverLevel();
  const VIS = riverZoneVisuals();
  const decorBySource = new Map();
  for (const d of L.decor) (decorBySource.get(d.source) || decorBySource.set(d.source, []).get(d.source)).push(d);
  const usedDecor = new Set();
  const soById = new Map(L.sceneObjects.map((s) => [s.id, s]));
  const zoneOf = (p) => RIVER_ZONE_MAP.find((z) => p === `Asset_Map001/${z.unity}`);
  const rows = [];
  const truckRows = [];
  for (const r of RT.objects) {
    const p = r.path;
    const row = { unity: p, active: r.activeInHierarchy, studio: '-', kind: '', status: '', why: '', err: null };
    const ex = EXCL.find(([re]) => re.test(p));
    if (ex) { row.kind = 'excluded'; row.status = 'excluded'; row.why = ex[1]; rows.push(row); continue; }
    const lvPos = sceneToLevel(r.worldPosition);
    const lvRot = [r.worldEulerAngles[0], levelYaw(r.worldEulerAngles[1]), r.worldEulerAngles[2]];
    // machine roots
    const mach = L.sceneObjects.find((s) => s.kind === 'machine' && s.source === `Map1_River#${p}`);
    if (mach) {
      row.studio = mach.id; row.kind = `machine root (${mach.asset})`;
      row.err = { pos: r3(dist(mach.pos, lvPos)), rot: r3(angErr(mach.rot, lvRot)), scale: r3(Math.max(...mach.scale.map((v, i) => Math.abs(v - r.lossyScale[i])))) };
      row.status = ok3(row.err) ? 'ok' : 'wrong TRS'; row.why = 'lv3 variant (lv1/lv2 removed in Unity)';
      rows.push(row); continue;
    }
    // conveyors: frame (Creativemodel.110) and belt plane (Plane)
    const convM = /^Asset_Map001\/Conveyor_ (.*)\/(Creativemodel\.110|Plane)$/.exec(p);
    if (convM) {
      const n = convM[1];
      const idx = n.startsWith('Máy cưa 3') || n.includes('(1)') ? 3 : n.startsWith('Máy cưa 1') ? 1 : 2; // R11: the user renamed 'Máy cưa 2 ... (1)' to 'Máy cưa 3'
      const isFrame = convM[2] === 'Creativemodel.110';
      const id = isFrame ? `conv_saw_up_${idx}_frame` : `conv_saw_up_${idx}`;
      const s = soById.get(id);
      row.studio = id; row.kind = isFrame ? 'conveyor frame (conv_frame)' : 'conveyor belt plane (plane_builtin)';
      let expPos = lvPos;
      if (isFrame) {
        const v = new THREE.Vector3(...CONV_BASE.map((c, i) => c * r.lossyScale[i])).applyQuaternion(new THREE.Quaternion(...r.worldRotation));
        expPos = sceneToLevel([r.worldPosition[0] + v.x, r.worldPosition[1] + v.y, r.worldPosition[2] + v.z]);
        row.why = 'GLB origin = base centre: world = node + R*S*base';
      }
      if (s) {
        row.err = { pos: r3(dist(s.pos, expPos)), rot: r3(angErr(s.rot, lvRot)), scale: r3(Math.max(...s.scale.map((v, i) => Math.abs(v - r.lossyScale[i])))) };
        row.status = ok3(row.err) ? 'ok' : 'wrong TRS';
      } else row.status = 'missing';
      rows.push(row); continue;
    }
    // zone roots: the visual (root TRS = Unity local minus the floor shift)
    const z = zoneOf(p);
    if (z) {
      row.studio = `visual ${z.target}`; row.kind = 'zone visual root';
      const vis = VIS[z.target];
      if (vis) {
        const e = dist(vis.root.pos, [r.localPosition[0], r.localPosition[1] - FLOOR_Y, r.localPosition[2]]);
        row.err = { pos: r3(e), rot: null, scale: null }; row.status = e < TOL_M ? 'ok' : 'wrong position';
      } else row.status = 'missing';
      rows.push(row); continue;
    }
    // environment and ground: decor by source path
    const cands = (decorBySource.get(`Map1_River#${p}`) || []).filter((d) => !usedDecor.has(d));
    let dec = null, dd = Infinity;
    for (const c of cands) { const d = dist(c.pos, lvPos); if (d < dd) { dd = d; dec = c; } }
    if (dec) usedDecor.add(dec);
    if (dec) {
      const isLay = /^lay_/.test(dec.asset);
      const roadLift = dec.layer === 'road' ? 0.03 : 0;
      row.studio = dec.id; row.kind = `decor (${dec.asset}, ${dec.layer})`;
      row.err = { pos: r3(dist(dec.pos, decorPosFromDump(r, dec.asset, dec.node || null, dec.rot, dec.scale, dec.layer))), rot: r3(angErr(dec.rot, lvRot)),
        scale: r3(Math.max(...dec.scale.map((v, i) => Math.abs(v - (isLay ? r.lossyScale[i] * 0.01 : r.lossyScale[i]))))) };
      row.status = !dec.active && !r.activeInHierarchy ? 'ok (inactive in both)' : dec.active !== r.activeInHierarchy ? 'wrong active' : ok3(row.err) ? 'ok' : 'wrong TRS';
      if (isLay) row.why = 'lay_* scale: Unity 100 -> 1 (GLB in metres)';
      if (dec.layer === 'road') row.why = (row.why ? row.why + '; ' : '') + 'road +0.03 m lift' + (dec.asset === 'lay_005' ? '; material M_road_3 (runtime)' : '');
      if (dec.asset === 'logger') row.why = 'worker rig: logger.glb at scale 5 (MC_Worker instance)';
      rows.push(row); continue;
    }
    // machine parts (inside the machine GLBs)
    if (/^Asset_Map001\/Máy cưa \d\//.test(p)) { row.studio = 'machine GLB part'; row.kind = 'part'; row.status = 'ok (in machine model)'; rows.push(row); continue; }
    // zone children (Image/TMP/Plane.002 of a zone), trucks
    if (/^Asset_Map001\/(Vùng|Ô |Máy cưa)/.test(p)) { row.studio = 'zone visual part'; row.kind = 'part'; row.status = 'ok (in zone visual)'; rows.push(row); continue; }
    if (/^Asset_Map001\/Truck$/.test(p)) { truckRows.push(r); continue; }
    if (/^Asset_Map001\/Truck\//.test(p)) { row.studio = 'truck model'; row.kind = 'part'; row.status = 'ok (in truck model)'; rows.push(row); continue; }
    if (/^MC_Worker\//.test(p)) { row.studio = 'worker rig (decor MC_Worker)'; row.kind = 'part'; row.status = 'ok (in logger model)'; rows.push(row); continue; }
    if (/\/Layout_Level1\/(Plane|rock_model|Gr_00)/.test(p) || /\/Layout_Level1\/Plane/.test(p)) { row.studio = '-'; row.kind = 'ground heightfield (Layout_Level1 lay_*)'; row.status = 'not drawn (deliberate: flat play floor, CONTRACTS_V11)'; row.why = 'M_Terrain_Lumber2 pieces up to 7.3 m high; not drawn, lead decision'; rows.push(row); continue; }
    if (/LumberAds/.test(p)) { row.studio = '-'; row.kind = 'billboard (sawmill_layout)'; row.status = 'not drawn (365 m Level 0 mesh, kept out)'; rows.push(row); continue; }
    // MACHINE-R11 (CONTRACTS_V17 §0): the pad items are drawn on the pad slots (machine_flow.js padSlot), not as zone parts
    if (/^Asset_Map001\/(Vùng|Ô )[^\/]*\/(LogRaw|LogDebarked|Plank|Cargo_Box|Money)( \(\d+\))?$/.test(p)) { row.studio = 'pad slot (machine stack)'; row.kind = 'part'; row.status = 'ok (pad slot, MACHINE-R11)'; rows.push(row); continue; }
    // R11 (lead): the root 'Wood' group (LogDebarked + Plank lying on conveyor 1) is the designer's belt-item sample: belt items are drawn by the belts (itemLook 'belt'), not as decor
    if (/^Wood(\/(LogDebarked|Plank))?$/.test(p)) { row.studio = 'belt item (sample)'; row.kind = 'part'; row.status = 'ok (belt sample, R11)'; rows.push(row); continue; }
    if (!r.renderers && !r.meshFilter) { row.studio = '-'; row.kind = 'parent transform'; row.status = 'ok (no geometry)'; rows.push(row); continue; }
    row.studio = '-'; row.kind = 'unmatched'; row.status = 'missing'; rows.push(row);
  }
  // trucks: the five Unity trucks against the load slot and the queue (sim space)
  const sim = [L.trucks.slots[0].pos, ...L.trucks.route.queue];
  for (const r of truckRows) {
    const lv = sceneToLevel(r.worldPosition), s = [lv[0], -lv[2]];
    let bi = 0, bd = Infinity;
    sim.forEach((q, i) => { const d = Math.hypot(q[0] - s[0], q[1] - s[1]); if (d < bd) { bd = d; bi = i; } });
    rows.push({ unity: 'Asset_Map001/Truck', active: r.activeInHierarchy, studio: bi === 0 ? 'trucks.slots[0] (load)' : `trucks.route.queue[${bi - 1}]`,
      kind: 'truck (sim)', err: { pos: r3(bd), rot: null, scale: null }, status: bd < TOL_M ? 'ok' : 'wrong position', why: 'level.trucks, sim space (z negated)' });
  }
  return { rows, L };
}

export function summarize(rows) {
  const by = {};
  for (const r of rows) by[r.status] = (by[r.status] || 0) + 1;
  return by;
}

function table(rows) {
  const out = ['| Unity path (runtime) | active | Studio id | kind | pos err m | rot err deg | scale err | status | note |', '|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const e = r.err || {};
    out.push(`| ${r.unity} | ${r.active ? 'yes' : 'no'} | ${r.studio} | ${r.kind} | ${e.pos ?? ''} | ${e.rot ?? ''} | ${e.scale ?? ''} | ${r.status} | ${r.why || ''} |`);
  }
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { rows } = parityRows();
  const sum = summarize(rows);
  fs.writeFileSync(path.join(HERE, 'river_parity.json'), JSON.stringify({ generated: 'pipeline/scene/river_parity.mjs (SCENE-R7)', summary: sum, rows }, null, 1));
  const DOC = path.join(ROOT, 'docs/RIVER_PARITY.md');
  const doc = fs.existsSync(DOC) ? fs.readFileSync(DOC, 'utf8') : '';
  const body = `<!-- PARITY:BEGIN (generated by pipeline/scene/river_parity.mjs) -->\nSummary: ${JSON.stringify(sum)}; rows ${rows.length}.\n\n${table(rows)}\n<!-- PARITY:END -->`;
  const out = doc.includes('<!-- PARITY:BEGIN') ? doc.replace(/<!-- PARITY:BEGIN[\s\S]*?<!-- PARITY:END -->/, () => body) : doc + '\n## Parity table\n\n' + body + '\n';
  fs.writeFileSync(DOC, out);
  console.log('river_parity:', JSON.stringify(sum), 'rows', rows.length);
}
