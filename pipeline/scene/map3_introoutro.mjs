#!/usr/bin/env node
// Map_3 dedicated Intro & Outro (docs/MAP3_INTROOUTRO.md). Minimal read-modify-write of data/maps/map3/map3.json:
// ONLY baseLevel.introOutro changes (preset `map3_tour` added + made active; the existing presets are kept). Idempotent.
// Uses existing sequence kinds only. Positions are real Unity (x, z) from map3.json; `pose.focus` = Unity ground point at screen centre.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = path.join(ROOT, 'data/maps/map3/map3.json');
export const PRESET_ID = 'map3_tour';

const cam = (id, at, dur, x, z, s, o = {}) => ({ id, track: 'camera', kind: 'pose', at, dur, pose: { portrait: { focus: [x, z], size: s }, landscape: { focus: [x, z], size: +(s * 0.8).toFixed(2) } }, ...o });
const cap = (id, at, dur, vi, en, o = {}) => ({ id, track: 'text', kind: 'caption', at, dur, text: { vi, en }, pos: 'top', anim: 'stamp', bg: 'pill', size: 24, ...o });
const sfx = (id, at, event, volume = 0.9, o = {}) => ({ id, track: 'sfx', kind: 'sfx', at, event, volume, ...o });
const C = { when: 'completed' };

export function buildPreset(wake) {
  const intro = { handover: 6.3, skippable: true, scenes: [
    // 1a logger 1 (-120, -4.6): hard cut, no travel from the far gameplay view. 1b logger 2 (-121.7, 47.9) at 0.9 s.
    // One 34 m shot cannot hold both loggers in portrait (their screen gap is ~44 m, portrait half-width 0.46 x 34 m), so each gets its own beat.
    cam('m_c1', 0, 0.9, -120, -4.6, 34, { blend: 0 }),
    cam('m_c1b', 0.9, 0.6, -121.7, 47.9, 34, { blend: 0 }),
    cap('m_t1', 0.1, 1.3, 'THỢ ĐỐN GỖ ĐÂY RỒI!', 'LUMBERJACKS AT WORK!', { bg: 'burst', size: 26, color: '#4a1f00', stroke: '#fff3b0', idle: 'pulse' }),
    { id: 'm_v1', track: 'vfx', kind: 'sawdust', at: 0.15, dur: 0.75, target: 'logger', count: 30 }, // ends with beat 1a (logger 1 is off screen in 1b)
    { id: 'm_b1', track: 'vfx', kind: 'bubble', at: 0.5, dur: 0.4, target: 'logger', emoji: '🪓' },
    { id: 'm_a1', track: 'actor', kind: 'logger', at: 0.1, dur: 1, action: 'hop', times: 2, height: 1.2 },
    sfx('m_s1', 0.15, 'tree.chop'), sfx('m_s2', 0.6, 'tree.chop'), sfx('m_s3', 1.05, 'tree.chop'),
    // 2 follow the logs down the river to the Net / Conveyor (-55.5, 9 / -61, 5)
    cam('m_c2', 1.5, 0.8, -100, 16, 26, { blend: 0.8, ease: 'inOutCubic' }),
    cam('m_c3', 2.3, 0.9, -62, 7, 20, { blend: 0.9, ease: 'outCubic' }),
    { id: 'm_f1', track: 'vfx', kind: 'speedlines', at: 1.5, dur: 0.6, strength: 0.5 },
    cap('m_t2', 1.55, 1.15, 'GỖ TRÔI THEO SÔNG…', 'LOGS FLOAT DOWNSTREAM…', { anim: 'slide', size: 22 }),
    cap('m_t3', 2.75, 1, 'LƯỚI HỨNG → BĂNG CHUYỀN!', 'NET → CONVEYOR!', { bg: 'ribbon', size: 22, stroke: '#7d1517' }),
    sfx('m_s4', 2.9, 'cash.collect', 0.7),
    // 3 factory: 4 sawmills (z -29.5, x -2..18.6) + forklift (-19, -3)
    cam('m_c4', 3.7, 0.9, 3, -20, 26, { blend: 0.8, ease: 'inOutCubic' }),
    { id: 'm_a2', track: 'actor', kind: 'machine', at: 3.9, dur: 0.6, action: 'wake', target: 'all', stagger: 0.12, times: 2 },
    { id: 'm_a3', track: 'actor', kind: 'forklift', at: 3.95, dur: 0.7, action: 'hop', times: 2, height: 1 },
    { id: 'm_v2', track: 'vfx', kind: 'sawdust', at: 3.9, dur: 0.9, target: 'sawmill', count: 30 },
    { id: 'm_b2', track: 'vfx', kind: 'bubble', at: 4.1, dur: 0.9, target: 'sawmill', emoji: '⚙️' },
    cap('m_t4', 3.75, 1.05, 'XƯỞNG CƯA CHẠY HẾT CÔNG SUẤT!', 'SAWMILLS ON FIRE!', { size: 22 }),
    sfx('m_s5', 3.9, 'unlock.build', 0.8),
    // 4 truck parking (slots x 35.7, z -24..-39)
    cam('m_c5', 4.85, 0.8, 35.6, -31, 20, { blend: 0.8, ease: 'outBack' }),
    { id: 'm_a4', track: 'actor', kind: 'truckReact', at: 5, dur: 0.6, action: 'honk', times: 2, amount: 0.04, target: 'all' },
    { id: 'm_b3', track: 'vfx', kind: 'bubble', at: 5.05, dur: 0.9, target: 'slot', emoji: '🚚' },
    cap('m_t5', 4.9, 1.1, 'XE TẢI CHỜ GIAO HÀNG!', 'TRUCKS READY TO ROLL!', { anim: 'wobble', size: 22 }),
    sfx('m_s6', 5.0, 'truck.arrive', 0.7),
    // back to the gameplay view; control at 6.3
    { id: 'm_c6', track: 'camera', kind: 'gameplay', at: 5.75, dur: 0.75, ease: 'inOutCubic' },
    { id: 'm_h', track: 'control', kind: 'handover', at: 6.3 },
  ] };
  const outro = { scenes: [
    // completed: pull back wide, then fireworks at the parking, money rain, counter, end card
    { id: 'mc_cam1', track: 'camera', kind: 'pose', at: 0, dur: 1.5, blend: 1.4, ease: 'outCubic', pose: { portrait: { focus: [-10, -18], size: 72 }, landscape: { focus: [-10, -18], size: 58 } }, ...C },
    cam('mc_cam2', 1.7, 1.8, 35.6, -31, 26, { blend: 1.2, ease: 'inOutCubic', ...C }),
    { id: 'mc_shk', track: 'camera', kind: 'shake', at: 0, dur: 0.5, amp: 0.8, ...C },
    { id: 'mc_flash', track: 'vfx', kind: 'flash', at: 0, dur: 0.4, strength: 0.6, ...C },
    { id: 'mc_gold', track: 'vfx', kind: 'tint', at: 0.1, dur: 30, color: '#ff9a3c', blend: 'soft-light', strength: 0.5, fadeIn: 0.03, fadeOut: 0.001, ...C },
    { id: 'mc_cf1', track: 'vfx', kind: 'confetti', at: 0.1, dur: 2.8, origin: 'corners', count: 110, ...C },
    { id: 'mc_cf2', track: 'vfx', kind: 'confetti', at: 0.9, dur: 2.2, origin: 'target', target: 'sawmill', count: 60, ...C },
    { id: 'mc_cf3', track: 'vfx', kind: 'confetti', at: 1.9, dur: 1.6, origin: 'target', target: 'slot', count: 70, ...C },
    { id: 'mc_cf4', track: 'vfx', kind: 'confetti', at: 2.6, dur: 1, origin: 'top', count: 60, ...C },
    { id: 'mc_rain1', track: 'vfx', kind: 'coinRain', at: 0.3, dur: 3, count: 40, scale: 3, ...C },
    { id: 'mc_rain2', track: 'vfx', kind: 'coinRain', at: 0.6, dur: 2.9, count: 60, scale: 1.6, ...C },
    { id: 'mc_a1', track: 'actor', kind: 'machine', at: 0.2, dur: 0.6, action: 'pulse', target: 'unlocked', stagger: 0.1, ...C },
    { id: 'mc_a2', track: 'actor', kind: 'forklift', at: 0.4, dur: 0.8, action: 'hop', times: 3, height: 1.2, ...C },
    { id: 'mc_a3', track: 'actor', kind: 'logger', at: 0.3, dur: 1.3, action: 'cheer', times: 3, height: 1.5, turns: 1, ...C },
    { id: 'mc_a4', track: 'actor', kind: 'truckReact', at: 1.9, dur: 0.9, action: 'honk', times: 3, amount: 0.04, target: 'all', ...C },
    { id: 'mc_b1', track: 'vfx', kind: 'bubble', at: 1, dur: 1.2, target: 'sawmill', emoji: '🤑', ...C },
    { id: 'mc_b2', track: 'vfx', kind: 'bubble', at: 2, dur: 1.3, target: 'screen-truck', emoji: '🎉', ...C },
    cap('mc_t1', 0.3, 2.4, 'BÙNG NỔ DOANH THU!', 'REVENUE EXPLOSION!', { bg: 'ribbon', size: 32, stroke: '#7d1517', ...C }),
    cap('mc_t2', 1.2, 2, 'MƯA TIỀN ĐÂY! 💸', "IT'S RAINING MONEY! 💸", { pos: 'bottom', anim: 'slide', size: 22, ...C }),
    ...[0.3, 0.6, 0.9, 1.2, 1.5, 1.8].map((t, i) => sfx('mc_s' + i, t, 'cash.collect', 0.8, C)),
    sfx('mc_h1', 0.1, 'truck.arrive', 0.8, C), sfx('mc_h2', 1.9, 'truck.arrive', 0.8, C), sfx('mc_u', 0, 'unlock.build', 0.9, C),
    { id: 'mc_end', track: 'endcard', kind: 'endcard', at: 3.6, style: 'slide', rays: true, cash: 'earned', countUp: 1.4, ...C },
    // timeout: the Map_2 "wake" ending, kept as is
    ...((wake && wake.outro && wake.outro.scenes) || []).filter((b) => b.when === 'timeout'),
  ] };
  const w = wake || {};
  return { schema: 'lumbercity.iopreset/1',
    name: { vi: 'Map_3: Tham quan & Mưa tiền', en: 'Map_3: Tour & Money Rain' },
    desc: { vi: 'Intro ~6 s: tour khu thợ đốn gỗ -> dòng sông -> lưới/băng chuyền -> xưởng cưa -> bãi xe. Outro: lùi camera, pháo giấy ở xưởng và bãi xe, mưa tiền, đếm tiền, end card.', en: 'Intro ~6 s: camera tour logger area -> river -> net/conveyor -> sawmills -> truck lots. Outro: pull-back, confetti bursts at factory and lots, money rain, cash count-up, end card.' },
    look: { bg: 'linear-gradient(160deg,#2f7d4f 0%,#4aa3d8 50%,#ffd23a 100%)', accent: '#ffd23a', icon: 'film' },
    intro, outro, strings: w.strings || { 'endcard.title.completed': { vi: 'Bạn đã làm được!', en: 'You did it!' }, 'endcard.title.timer': { vi: 'Nhà máy còn chờ bạn!', en: 'The factory is waiting!' } } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m3 = JSON.parse(fs.readFileSync(file, 'utf8'));
  const io = m3.baseLevel.introOutro;
  if (io.presets[PRESET_ID] && !process.argv.includes('--force')) { console.log('map3_tour is user-authored: kept (use --force to regenerate)'); process.exit(0); }
  io.presets[PRESET_ID] = buildPreset(io.presets.wake);
  io.active = PRESET_ID;
  fs.writeFileSync(file, JSON.stringify(m3));
  console.log('map3 introOutro: active', io.active, 'presets', Object.keys(io.presets));
}
