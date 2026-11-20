#!/usr/bin/env node
// Map_5 default level = the user-tuned base (LumberCity_Map5.lcproj.json, 2026-11-18) in data/maps/map5/map5.user_default.json,
// plus preset `map5_upgrade` (Map_4's "tap UPGRADE" outro, docs/OUTRO_UPGRADE.md) built from the user's `map5_tour`.
// Same recipe as map4_user_default.mjs: writes baseLevel + a COMPLETE levelPatch into data/maps/map5/map5.json. Idempotent.
// Usage: node pipeline/scene/map5_user_default.mjs [--import <lcproj.json>] [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { applyMergePatch, normalizeLevel } from '../../src/shared/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p) => JSON.parse(fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8'));
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// shortcut: arrays are replaced whole (merge-patch semantics), so only object keys can be deleted with null
const full = (u, b) => { const o = {}; for (const k of Object.keys(u)) o[k] = isObj(u[k]) && isObj(b?.[k]) ? full(u[k], b[k]) : u[k]; if (isObj(b)) for (const k of Object.keys(b)) if (!(k in u)) o[k] = null; return o; };
const UD = 'data/maps/map5/map5.user_default.json';

const imp = process.argv.indexOf('--import');
if (imp > 0) { // take the base of a Studio project file as the new user default
  const p = rd(process.argv[imp + 1]);
  assert.equal(p.map, 'map5', 'project is not a Map_5 project');
  fs.writeFileSync(path.join(ROOT, UD), JSON.stringify(p.base, null, 1));
}
const user = rd(UD);
// Map_5 has no river: drop the Map_4 leftover "Water Path" routes (PARiverWoodWaypoint) the scene still carries (user 2026-11-18)
user.routes = (user.routes || []).filter((r) => !/\.PARiverWoodWaypoint\.points$/.test(r.id));
fs.writeFileSync(path.join(ROOT, UD), JSON.stringify(user, null, 1));

// map5_upgrade: the user's map5_tour + Map_4's upgrade gate. Each 'completed' block keeps the user's values and gets Map_4's time shift
// (map4_upgrade.at - map4_tour.at, by block id); mc_cam1 = Map_4's 'sawmills' shot; timeout blocks = map4_upgrade's (map5_tour has none).
const io = user.introOutro, tour = io.presets.map5_tour;
const u4 = rd('data/maps/map4/map4.user_default.json').introOutro.presets, up4 = u4.map4_upgrade, t4 = Object.fromEntries(u4.map4_tour.outro.scenes.map((s) => [s.id, s]));
const shiftOf = Object.fromEntries(up4.outro.scenes.filter((s) => s.when === 'completed' && t4[s.id]).map((s) => [s.id, +(s.at - t4[s.id].at).toFixed(3)]));
const done = tour.outro.scenes.filter((s) => s.when === 'completed').map((s) => (s.id === 'mc_cam1'
  ? structuredClone(up4.outro.scenes.find((b) => b.id === 'mc_cam1'))
  : { ...structuredClone(s), at: +(s.at + (shiftOf[s.id] ?? 1.4)).toFixed(3) }));
const timeout = (tour.outro.scenes.some((s) => s.when === 'timeout') ? tour.outro.scenes : up4.outro.scenes).filter((s) => s.when === 'timeout').map((s) => structuredClone(s));
io.presets.map5_upgrade = {
  ...structuredClone(tour),
  name: { vi: 'Map_5: Cáp treo & Nút Nâng cấp', en: 'Map_5: Cableway & Upgrade button' },
  desc: { vi: 'Intro của map5_tour. Outro: camera vào các xưởng cưa, chờ bấm NÂNG CẤP rồi nâng cấp, pháo giấy, end card.', en: 'map5_tour intro. Outro: camera on the sawmills, waits for the UPGRADE tap, then upgrade, confetti, end card.' },
  outro: { ...structuredClone(tour.outro), gate: structuredClone(up4.outro.gate), scenes: [...done, ...timeout] },
  strings: { ...structuredClone(tour.strings || {}), 'outro.upgrade': structuredClone(up4.strings['outro.upgrade']) },
  goal: structuredClone(up4.goal),
};

const base = rd('data/templates/lumbercity_default.project.json').base;
const bundle = rd('data/maps/map5/map5.json');
bundle.levelPatch = full(user, base);
bundle.baseLevel = user; // exact level (merge patches cannot carry explicit nulls): maps.js mapBaseLevel prefers it
const strip = (x) => (Array.isArray(x) ? x.map(strip) : isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, strip(v)])) : x);
assert.deepEqual(strip(normalizeLevel(applyMergePatch(structuredClone(base), bundle.levelPatch))), strip(normalizeLevel(structuredClone(user))), 'patch does not reproduce the user level');
const out = JSON.stringify(bundle), file = path.join(ROOT, 'data/maps/map5/map5.json');
if (process.argv.includes('--check')) { if (fs.readFileSync(file, 'utf8') !== out) { console.error('map5.json is stale: run node pipeline/scene/map5_user_default.mjs'); process.exit(1); } console.log('map5 user default up to date'); }
else { fs.writeFileSync(file, out); console.log('map5.json baseLevel/levelPatch updated; presets', Object.keys(io.presets).join(','), 'active', io.active); }
