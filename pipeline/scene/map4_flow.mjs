#!/usr/bin/env node
// Map_4 gameplay flow (docs/MAP4.md): writes `baseLevel` into data/maps/map4/map4.json = scene level (Map_1 base + levelPatch, incl. river.collect)
// with the Map_3 logic sections (config, pacing, juice, goal, tutorial, ui, HUD layouts; Map_3's current values, Map_2's if Map_3 has none).
// Camera: gameplay = the Map4_Long Main Camera. Unity drag [0,200] is absolute camera x of the game camera that starts at intro.gameplayPoint (x 108),
// the studio pans relative to gameplay.pos.x -> drag shifted by gameplay.x - gameplayPoint.x. Layout focus = ground point the gameplay camera looks at.
// Idempotent; run AFTER build_map4.mjs. An existing `map4_tour` intro/outro preset is kept (map4_introoutro.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMergePatch, normalizeLevel } from '../../src/shared/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const file = path.join(ROOT, 'data/maps/map4/map4.json'), m4 = rd('data/maps/map4/map4.json'), m3 = rd('data/maps/map3/map3.json'), m2 = rd('data/maps/map2/map2.json');
const S = (k) => (m3.baseLevel && m3.baseLevel[k] !== undefined ? m3.baseLevel : m2.baseLevel); // source of a logic section
const L = applyMergePatch(clone(rd('data/templates/lumbercity_default.project.json').base), clone(m4.levelPatch));
for (const k of ['config', 'pacing', 'juice', 'goal', 'tutorial', 'ui']) L[k] = clone(S(k)[k]);
const old = m4.baseLevel && m4.baseLevel.introOutro && m4.baseLevel.introOutro.presets && m4.baseLevel.introOutro.presets.map4_tour;
if (old) L.introOutro = clone(m4.baseLevel.introOutro);
else { L.introOutro = clone(S('introOutro').introOutro); delete L.introOutro.presets.map3_tour; L.introOutro.active = Object.keys(L.introOutro.presets)[0]; } // no Map_3 positions
// river start state of the Map_3 playable (logs already on the river / first logger trip); scene capacities stay
const r3 = m3.baseLevel && m3.baseLevel.river;
if (L.river && r3) { for (const k of ['initialLogsOnRiver', 'startLoggerLogs']) if (r3[k] !== undefined) L.river[k] = r3[k]; if (r3.net && r3.net.initialLogs !== undefined) L.river.net.initialLogs = r3.net.initialLogs; }
// waterfall-foot mist (level.waterfall, Map_3 block moved to the foot of Map_4's lake chute: river paths drop y 12 -> -2.3 between x -157 and -126, z about -103)
if (m3.baseLevel && m3.baseLevel.waterfall) L.waterfall = { ...clone(m3.baseLevel.waterfall), pos: [-122, -5.0, -103.2] };
const first = L.unlockButtons.findIndex((u) => u.kind === 'sawmillMachine' && !u.unlockCost);
L.tutorial.steps.find((s) => s.kind === 'unlock').target = 'unlock.' + first;
const cam = L.view.camera, gp = cam.gameplay, ip = cam.intro.gameplayPoint, a = (gp.rot[0] * Math.PI) / 180, yaw = (gp.rot[1] * Math.PI) / 180;
const dist = gp.pos[1] / Math.tan(a);
const focus = [+(gp.pos[0] + Math.sin(yaw) * dist).toFixed(3), +(gp.pos[2] + Math.cos(yaw) * dist).toFixed(3)];
const shift = gp.pos[0] - ip[0];
cam.drag = { ...cam.drag, minX: +(0 + shift).toFixed(3), maxX: +(200 + shift).toFixed(3), rotated: true };
for (const k of ['reference', 'hud', 'outroEnd', 'machineModelLevel']) if (S('view').view[k] !== undefined) L.view[k] = clone(S('view').view[k]);
L.view.layouts = clone(S('view').view.layouts);
for (const o of ['portrait', 'landscape']) if (L.view.layouts[o]) { L.view.layouts[o].focus = [...focus]; L.view.layouts[o].orthoSize = gp.orthographicSize; }
const N = normalizeLevel(clone(L));
m4.baseLevel = L;
m4.camera.drag = clone(cam.drag);
m4.levelPatch.view.camera.drag = clone(cam.drag);
fs.writeFileSync(file, JSON.stringify(m4));
console.log('map4 baseLevel written; focus', focus, 'drag', cam.drag, 'tutorial unlock.' + first, 'river', !!N.river?.enabled, 'collect', N.river && N.river.collect && N.river.collect.mode);
