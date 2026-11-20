#!/usr/bin/env node
// Map_3 "lối chơi" (docs/MAP3.md): writes `baseLevel` into data/maps/map3/map3.json = the scene-derived level (Map_1 base + levelPatch)
// with the Map_2 gameplay flow (config, pacing, juice, goal, tutorial, ui, introOutro, HUD layouts) - the Unity Map3 scene has the same
// PATutorialStep (unlock first sawmill -> dispatch -> collect) and no river-specific tutorial/camera step. Idempotent; run AFTER build_map3.mjs.
// Camera: Unity drag range [0,200] is absolute camera x; the studio pans relative to gameplay.pos.x (Main Camera 119.8) while Unity starts the
// game at intro.gameplayPoint (x 108), so the limits are shifted by +11.8. Layout focus = ground point the gameplayPoint camera looks at (with yaw).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMergePatch, normalizeLevel } from '../../src/shared/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const m2 = rd('data/maps/map2/map2.json'), file = path.join(ROOT, 'data/maps/map3/map3.json'), m3 = rd('data/maps/map3/map3.json');
const L2 = m2.baseLevel, L = applyMergePatch(clone(rd('data/templates/lumbercity_default.project.json').base), clone(m3.levelPatch));
for (const k of ['config', 'pacing', 'juice', 'goal', 'tutorial', 'ui', 'introOutro']) L[k] = clone(L2[k]);
if (m3.baseLevel && m3.baseLevel.introOutro && m3.baseLevel.introOutro.presets && m3.baseLevel.introOutro.presets.map3_tour) L.introOutro = clone(m3.baseLevel.introOutro); // keep Map_3's dedicated intro/outro (pipeline/scene/map3_introoutro.mjs)
if (m3.baseLevel && m3.baseLevel.config && m3.baseLevel.config.forklift) L.config.forklift = clone(m3.baseLevel.config.forklift); // keep Map_3's own forklift opt-ins (Map_2 gained hardHome/ordered later; not requested for Map_3)
// first free sawmill = tutorial target (map3 unlock order follows the scene: Park1, Park2, Park3, sawmill 3 ...)
const first = L.unlockButtons.findIndex((u) => u.kind === 'sawmillMachine' && !u.unlockCost);
L.tutorial.steps.find((s) => s.kind === 'unlock').target = 'unlock.' + first;
const cam = L.view.camera, gp = cam.gameplay, ip = cam.intro.gameplayPoint, a = (gp.rot[0] * Math.PI) / 180, yaw = (gp.rot[1] * Math.PI) / 180;
const dist = ip[1] / Math.tan(a);
const focus = [+(ip[0] + Math.sin(yaw) * dist).toFixed(3), +(ip[2] + Math.cos(yaw) * dist).toFixed(3)];
const shift = gp.pos[0] - ip[0];
cam.drag = { ...cam.drag, minX: +(0 + shift).toFixed(3), maxX: +(200 + shift).toFixed(3), rotated: true }; // oriented box (camera yaw), see src/shared/camera_drag.js
for (const k of ['reference', 'hud', 'outroEnd', 'machineModelLevel']) if (L2.view[k] !== undefined) L.view[k] = clone(L2.view[k]);
L.view.layouts = clone(L2.view.layouts);
for (const o of ['portrait', 'landscape']) if (L.view.layouts[o]) { L.view.layouts[o].focus = [...focus]; L.view.layouts[o].orthoSize = gp.orthographicSize; }
const N = normalizeLevel(clone(L));
m3.baseLevel = L;
m3.camera.drag = clone(cam.drag);
m3.levelPatch.view.camera.drag = clone(cam.drag);
fs.writeFileSync(file, JSON.stringify(m3));
console.log('map3 baseLevel written; focus', focus, 'drag', cam.drag, 'tutorial unlock.' + first, 'river', !!N.river?.enabled);
