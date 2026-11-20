#!/usr/bin/env node
// Map_5 gameplay flow (docs/MAP5.md): writes `baseLevel` into data/maps/map5/map5.json = the Map_5 scene level (template base + levelPatch: loggers, trees, storage,
// sawmills, parking, routes, river.collect cableway) with Map_4's tuned logic sections (data/maps/map4/map4.user_default.json: config, pacing, juice, goal, tutorial, ui,
// taskBar, trucks.cargo, HUD layouts) and the `map5_tour` intro/outro preset (Map_4's beats on the Map_5 positions, cableway instead of net / log grabber).
// Camera: gameplay = the Map5_Long Main Camera (same pose as Map_4's); drag/layout focus derived as in MAP4.md. Idempotent; run AFTER build_map5.mjs. Reads Map_4 data only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMergePatch, normalizeLevel } from '../../src/shared/index.js';
import { upgradeOutro } from './map4_introoutro.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const file = path.join(ROOT, 'data/maps/map5/map5.json'), m5 = rd('data/maps/map5/map5.json'), u4 = rd('data/maps/map4/map4.user_default.json');
const L = applyMergePatch(clone(rd('data/templates/lumbercity_default.project.json').base), clone(m5.levelPatch));
for (const k of ['config', 'pacing', 'juice', 'goal', 'tutorial', 'ui', 'taskBar']) L[k] = clone(u4[k]);
if (u4.trucks && u4.trucks.cargo) L.trucks = { ...L.trucks, cargo: clone(u4.trucks.cargo) }; // Map_4 cargo slot layout of the truck beds (the scene patch has none)
if (L.river && u4.river && u4.river.startLoggerLogs !== undefined) L.river.startLoggerLogs = u4.river.startLoggerLogs; // first logger trip, as Map_4's tuned default
// tutorial: tap the first free sawmill unlock button (index in this scene's unlockButtons)
const first = L.unlockButtons.findIndex((u) => u.kind === 'sawmillMachine' && !u.unlockCost);
L.tutorial.steps.find((s) => s.kind === 'unlock').target = 'unlock.' + first;
// camera / layouts
const cam = L.view.camera, gp = cam.gameplay, ip = cam.intro.gameplayPoint, a = (gp.rot[0] * Math.PI) / 180, yaw = (gp.rot[1] * Math.PI) / 180, dist = gp.pos[1] / Math.tan(a);
const focus = [+(gp.pos[0] + Math.sin(yaw) * dist).toFixed(3), +(gp.pos[2] + Math.cos(yaw) * dist).toFixed(3)], shift = gp.pos[0] - ip[0];
cam.drag = { ...cam.drag, minX: +(0 + shift).toFixed(3), maxX: +(200 + shift).toFixed(3), rotated: true };
for (const k of ['reference', 'hud', 'outroEnd', 'machineModelLevel']) if (u4.view[k] !== undefined) L.view[k] = clone(u4.view[k]);
L.view.layouts = clone(u4.view.layouts);
for (const o of ['portrait', 'landscape']) if (L.view.layouts[o]) { L.view.layouts[o].focus = [...focus]; L.view.layouts[o].orthoSize = gp.orthographicSize; }

// intro / outro: preset map5_tour
const avg = (ps) => [+(ps.reduce((s, p) => s + p[0], 0) / ps.length).toFixed(1), +(ps.reduce((s, p) => s + p[2], 0) / ps.length).toFixed(1)];
const cw = L.river.collect.cableway, lg1 = L.logger.pos, lg2 = L.logger2.pos;
const saw = avg(L.machines.map((m) => m.pos)), park = avg(L.truckSlots.map((s) => s.pos)), loggers = avg([lg1, lg2]);
const mid = [(cw.outLoad[0] + cw.outUnload[0]) / 2, (cw.outLoad[2] + cw.outUnload[2]) / 2].map((v) => +v.toFixed(1));
const cam1 = (id, at, dur, x, z, s, o = {}) => ({ id, track: 'camera', kind: 'pose', at, dur, pose: { portrait: { focus: [x, z], size: s }, landscape: { focus: [x, z], size: +(s * 0.8).toFixed(2) } }, ...o });
const cap = (id, at, dur, vi, en, o = {}) => ({ id, track: 'text', kind: 'caption', at, dur, text: { vi, en }, pos: 'top', anim: 'stamp', bg: 'pill', size: 24, ...o });
const sfx = (id, at, event, volume = 0.9) => ({ id, track: 'sfx', kind: 'sfx', at, event, volume });
const wake = L.introOutro.presets.wake || Object.values(L.introOutro.presets)[0];
const intro = { handover: 6.3, skippable: true, scenes: [
  // 1 both loggers fit one shot (13.6 m apart)
  cam1('m_c1', 0, 1.4, loggers[0], loggers[1], 30, { blend: 0 }),
  cap('m_t1', 0.1, 1.3, 'THỢ ĐỐN GỖ ĐÂY RỒI!', 'LUMBERJACKS AT WORK!', { bg: 'burst', size: 26, color: '#4a1f00', stroke: '#fff3b0', idle: 'pulse' }),
  { id: 'm_v1', track: 'vfx', kind: 'sawdust', at: 0.15, dur: 1.1, target: 'logger', count: 30 },
  { id: 'm_b1', track: 'vfx', kind: 'bubble', at: 0.5, dur: 0.4, target: 'logger', emoji: '🪓' },
  { id: 'm_a1', track: 'actor', kind: 'logger', at: 0.1, dur: 1, action: 'hop', times: 2, height: 1.2 },
  sfx('m_s1', 0.15, 'tree.chop'), sfx('m_s2', 0.6, 'tree.chop'), sfx('m_s3', 1.05, 'tree.chop'),
  // 2 the cableway: loading end (throw points) -> cable -> yard
  cam1('m_c2', 1.5, 0.8, cw.outLoad[0], cw.outLoad[2], 24, { blend: 0.8, ease: 'inOutCubic' }),
  cam1('m_c3', 2.3, 0.9, mid[0], mid[1], 52, { blend: 0.9, ease: 'inOutCubic' }),
  { id: 'm_f1', track: 'vfx', kind: 'speedlines', at: 1.5, dur: 0.6, strength: 0.5 },
  cap('m_t2', 1.55, 1.15, 'GỖ LÊN CÁP TREO…', 'LOGS RIDE THE CABLEWAY…', { anim: 'slide', size: 22 }),
  cap('m_t3', 2.75, 1, 'CÁP TREO → BÃI GỖ!', 'CABLEWAY → LOG YARD!', { bg: 'ribbon', size: 22, stroke: '#7d1517' }),
  sfx('m_s4', 2.9, 'cash.collect', 0.7),
  // 3 sawmills
  cam1('m_c4', 3.7, 0.9, saw[0], saw[1], 26, { blend: 0.8, ease: 'inOutCubic' }),
  { id: 'm_a2', track: 'actor', kind: 'machine', at: 3.9, dur: 0.6, action: 'wake', target: 'all', stagger: 0.12, times: 2 },
  { id: 'm_a3', track: 'actor', kind: 'forklift', at: 3.95, dur: 0.7, action: 'hop', times: 2, height: 1 },
  { id: 'm_v2', track: 'vfx', kind: 'sawdust', at: 3.9, dur: 0.9, target: 'sawmill', count: 30 },
  { id: 'm_b2', track: 'vfx', kind: 'bubble', at: 4.1, dur: 0.9, target: 'sawmill', emoji: '⚙️' },
  cap('m_t4', 3.75, 1.05, 'XƯỞNG CƯA CHẠY HẾT CÔNG SUẤT!', 'SAWMILLS ON FIRE!', { size: 22 }),
  sfx('m_s5', 3.9, 'unlock.build', 0.8),
  // 4 truck parking
  cam1('m_c5', 4.85, 0.8, park[0], park[1], 20, { blend: 0.8, ease: 'outBack' }),
  { id: 'm_a4', track: 'actor', kind: 'truckReact', at: 5, dur: 0.6, action: 'honk', times: 2, amount: 0.04, target: 'all' },
  { id: 'm_b3', track: 'vfx', kind: 'bubble', at: 5.05, dur: 0.9, target: 'slot', emoji: '🚚' },
  cap('m_t5', 4.9, 1.1, 'XE TẢI CHỜ GIAO HÀNG!', 'TRUCKS READY TO ROLL!', { anim: 'wobble', size: 22 }),
  sfx('m_s6', 5.0, 'truck.arrive', 0.7),
  { id: 'm_c6', track: 'camera', kind: 'gameplay', at: 5.75, dur: 0.75, ease: 'inOutCubic' },
  { id: 'm_h', track: 'control', kind: 'handover', at: 6.3 },
] };
const up = upgradeOutro(L.machines.map((m) => m.id)); // sawmill-upgrade outro of Map_4; camera retargeted to this map's sawmills
const c1 = up.find((b) => b.id === 'mc_cam1'); c1.pose.portrait.focus = [...saw]; c1.pose.landscape.focus = [...saw];
const outro = { scenes: [...up, ...((wake && wake.outro && wake.outro.scenes) || []).filter((b) => b.when === 'timeout')] };
const p4 = u4.introOutro.presets.map4_tour;
const preset = { schema: 'lumbercity.iopreset/1', name: { vi: 'Map_5: Tham quan & Cáp treo', en: 'Map_5: Tour & Cableway' },
  desc: { vi: 'Intro ~6 s: khu thợ đốn gỗ -> cáp treo chở gỗ -> xưởng cưa -> bãi xe. Outro: xưởng cưa lên cấp tối đa, pháo giấy, end card.', en: 'Intro ~6 s: lumberjacks -> log cableway -> sawmills -> truck lots. Outro: sawmills upgrade to the final model, confetti, end card.' },
  look: clone(p4.look), intro, outro, strings: clone(p4.strings || (wake && wake.strings) || {}) };
L.introOutro = { ...clone(u4.introOutro), presets: { ...(wake ? { wake: clone(wake) } : {}), map5_tour: preset }, active: 'map5_tour' };

const N = normalizeLevel(clone(L));
m5.baseLevel = L;
m5.camera.drag = clone(cam.drag);
m5.levelPatch.view.camera.drag = clone(cam.drag);
fs.writeFileSync(file, JSON.stringify(m5));
console.log('map5 baseLevel written; focus', focus, 'drag', cam.drag, 'tutorial unlock.' + first, 'river', !!N.river?.enabled, 'collect', N.river && N.river.collect && N.river.collect.mode, 'saw', saw, 'park', park, 'loggers', loggers);
// the user-tuned default (map5.user_default.json) wins over the generated level: re-apply it last, like build_map4 does
if (fs.existsSync(path.join(ROOT, 'data/maps/map5/map5.user_default.json'))) await import('./map5_user_default.mjs');
