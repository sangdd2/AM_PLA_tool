#!/usr/bin/env node
// Map_4 intro & outro (docs/MAP4.md), same beats as map3_introoutro.mjs retargeted to the Map_4 layout. Minimal read-modify-write of data/maps/map4/map4.json:
// ONLY baseLevel.introOutro changes (preset `map4_tour` added + made active; the existing presets are kept). Idempotent.
// Uses existing sequence kinds only. Positions are real Unity (x, z) from map3.json; `pose.focus` = Unity ground point at screen centre.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = path.join(ROOT, 'data/maps/map4/map4.json');
export const PRESET_ID = 'map4_tour';

const cam = (id, at, dur, x, z, s, o = {}) => ({ id, track: 'camera', kind: 'pose', at, dur, pose: { portrait: { focus: [x, z], size: s }, landscape: { focus: [x, z], size: +(s * 0.8).toFixed(2) } }, ...o });
const cap = (id, at, dur, vi, en, o = {}) => ({ id, track: 'text', kind: 'caption', at, dur, text: { vi, en }, pos: 'top', anim: 'stamp', bg: 'pill', size: 24, ...o });
const sfx = (id, at, event, volume = 0.9, o = {}) => ({ id, track: 'sfx', kind: 'sfx', at, event, volume, ...o });
const C = { when: 'completed' };

// Outro (completed): camera turns to the sawmills, every unlocked machine upgrades to its final model (actor machine `upgrade`, staggered pop +
// rings + glow + star bubble per machine) under a big confetti burst, then the end card. Timeout ending is not touched.
export function upgradeOutro(ids) {
  const T0 = 1.4, STEP = 0.3, mk = (id) => 'machine:' + id;
  const out = [
    { id: 'mc_cam1', track: 'camera', kind: 'pose', at: 0, dur: 1.2, blend: 1.2, ease: 'inOutCubic', pose: { portrait: { focus: [8.5, -9.5], size: 28 }, landscape: { focus: [8.5, -9.5], size: 22.4 } }, ...C },
    { id: 'mc_gold', track: 'vfx', kind: 'tint', at: 0.1, dur: 30, color: '#ff9a3c', blend: 'soft-light', strength: 0.4, fadeIn: 0.3, fadeOut: 0.001, ...C },
    { id: 'mc_up', track: 'actor', kind: 'machine', action: 'upgrade', at: T0, dur: 30, target: 'unlocked', stagger: STEP, punch: 0.8, amount: 0.35, height: 0.8, ...C },
    { id: 'mc_flash', track: 'vfx', kind: 'flash', at: T0, dur: 0.4, strength: 0.7, ...C },
    { id: 'mc_shk', track: 'camera', kind: 'shake', at: T0, dur: 0.5, amp: 0.8, ...C },
    { id: 'mc_cf1', track: 'vfx', kind: 'confetti', at: T0, dur: 3, origin: 'corners', count: 140, ...C },
    { id: 'mc_cf2', track: 'vfx', kind: 'confetti', at: T0 + 1, dur: 2.2, origin: 'corners', count: 120, ...C },
    { id: 'mc_cf3', track: 'vfx', kind: 'confetti', at: T0 + 1, dur: 2.2, origin: 'top', count: 140, ...C },
    cap('mc_t1', 0.3, 0.95, 'XƯỞNG CƯA…', 'THE SAWMILLS…', { size: 26, ...C }),
    cap('mc_t2', T0, 2.8, 'LÊN CẤP TỐI ĐA!', 'MAXED OUT!', { bg: 'ribbon', size: 34, stroke: '#7d1517', ...C }),
    sfx('mc_u', T0, 'unlock.build', 0.9, C),
    { id: 'mc_a3', track: 'actor', kind: 'logger', at: T0 + 0.2, dur: 1.3, action: 'cheer', times: 3, height: 1.5, turns: 1, ...C },
    { id: 'mc_end', track: 'endcard', kind: 'endcard', at: T0 + STEP * Math.max(0, ids.length - 1) + 2.4, style: 'slide', rays: true, cash: 'earned', countUp: 1.4, ...C },
  ];
  ids.forEach((id, i) => {
    const t = T0 + STEP * i;
    out.push(
      { id: 'mc_r' + i, track: 'vfx', kind: 'rings', at: t, dur: 1, target: mk(id), count: 3, color: '#ffe14d', ...C },
      { id: 'mc_g' + i, track: 'vfx', kind: 'glow', at: t, dur: 0.8, target: mk(id), blinks: 2, color: '#fff3b0', strength: 1, ...C },
      { id: 'mc_b' + i, track: 'vfx', kind: 'bubble', at: t + 0.1, dur: 1.2, target: mk(id), emoji: '✨', ...C },
      { id: 'mc_cm' + i, track: 'vfx', kind: 'confetti', at: t, dur: 1.6, origin: 'target', target: mk(id), count: 60, ...C },
      sfx('mc_s' + i, t, 'cash.collect', 0.8, C));
  });
  return out;
}

export function buildPreset(wake, machineIds = []) {
  const intro = { handover: 6.3, skippable: true, scenes: [
    // 1a logger 1 (-159.9, -81.4): hard cut, no travel from the far gameplay view. 1b logger 2 (-196.8, -83.9) at 0.9 s.
    // One 34 m shot cannot hold both loggers in portrait (their screen gap is ~44 m, portrait half-width 0.46 x 34 m), so each gets its own beat.
    cam('m_c1', 0, 0.9, -160, -81.4, 34, { blend: 0 }),
    cam('m_c1b', 0.9, 0.6, -196.8, -83.9, 34, { blend: 0 }),
    cap('m_t1', 0.1, 1.3, 'THỢ ĐỐN GỖ ĐÂY RỒI!', 'LUMBERJACKS AT WORK!', { bg: 'burst', size: 26, color: '#4a1f00', stroke: '#fff3b0', idle: 'pulse' }),
    { id: 'm_v1', track: 'vfx', kind: 'sawdust', at: 0.15, dur: 0.75, target: 'logger', count: 30 }, // ends with beat 1a (logger 1 is off screen in 1b)
    { id: 'm_b1', track: 'vfx', kind: 'bubble', at: 0.5, dur: 0.4, target: 'logger', emoji: '🪓' },
    { id: 'm_a1', track: 'actor', kind: 'logger', at: 0.1, dur: 1, action: 'hop', times: 2, height: 1.2 },
    sfx('m_s1', 0.15, 'tree.chop'), sfx('m_s2', 0.6, 'tree.chop'), sfx('m_s3', 1.05, 'tree.chop'),
    // 2 follow the logs down the river to the Net (-22.9, -95.9) and the carry machine (-24.2, -82.1)
    cam('m_c2', 1.5, 0.8, -100, -100, 26, { blend: 0.8, ease: 'inOutCubic' }),
    cam('m_c3', 2.3, 0.9, -26, -89, 20, { blend: 0.9, ease: 'outCubic' }),
    { id: 'm_f1', track: 'vfx', kind: 'speedlines', at: 1.5, dur: 0.6, strength: 0.5 },
    cap('m_t2', 1.55, 1.15, 'GỖ TRÔI THEO SÔNG…', 'LOGS FLOAT DOWNSTREAM…', { anim: 'slide', size: 22 }),
    cap('m_t3', 2.75, 1, 'LƯỚI HỨNG → MÁY GẮP GỖ!', 'NET → LOG GRABBER!', { bg: 'ribbon', size: 22, stroke: '#7d1517' }),
    sfx('m_s4', 2.9, 'cash.collect', 0.7),
    // 3 factory: 4 sawmills (x 8.6, z -19.8..1.1)
    cam('m_c4', 3.7, 0.9, 8, -10, 26, { blend: 0.8, ease: 'inOutCubic' }),
    { id: 'm_a2', track: 'actor', kind: 'machine', at: 3.9, dur: 0.6, action: 'wake', target: 'all', stagger: 0.12, times: 2 },
    { id: 'm_a3', track: 'actor', kind: 'forklift', at: 3.95, dur: 0.7, action: 'hop', times: 2, height: 1 },
    { id: 'm_v2', track: 'vfx', kind: 'sawdust', at: 3.9, dur: 0.9, target: 'sawmill', count: 30 },
    { id: 'm_b2', track: 'vfx', kind: 'bubble', at: 4.1, dur: 0.9, target: 'sawmill', emoji: '⚙️' },
    cap('m_t4', 3.75, 1.05, 'XƯỞNG CƯA CHẠY HẾT CÔNG SUẤT!', 'SAWMILLS ON FIRE!', { size: 22 }),
    sfx('m_s5', 3.9, 'unlock.build', 0.8),
    // 4 truck parking (slots z -48, x 1.5..16.4)
    cam('m_c5', 4.85, 0.8, 9, -48, 20, { blend: 0.8, ease: 'outBack' }),
    { id: 'm_a4', track: 'actor', kind: 'truckReact', at: 5, dur: 0.6, action: 'honk', times: 2, amount: 0.04, target: 'all' },
    { id: 'm_b3', track: 'vfx', kind: 'bubble', at: 5.05, dur: 0.9, target: 'slot', emoji: '🚚' },
    cap('m_t5', 4.9, 1.1, 'XE TẢI CHỜ GIAO HÀNG!', 'TRUCKS READY TO ROLL!', { anim: 'wobble', size: 22 }),
    sfx('m_s6', 5.0, 'truck.arrive', 0.7),
    // back to the gameplay view; control at 6.3
    { id: 'm_c6', track: 'camera', kind: 'gameplay', at: 5.75, dur: 0.75, ease: 'inOutCubic' },
    { id: 'm_h', track: 'control', kind: 'handover', at: 6.3 },
  ] };
  const outro = { scenes: [
    ...upgradeOutro(machineIds),
    // timeout: the Map_2 "wake" ending, kept as is
    ...((wake && wake.outro && wake.outro.scenes) || []).filter((b) => b.when === 'timeout'),
  ] };
  const w = wake || {};
  return { schema: 'lumbercity.iopreset/1',
    name: { vi: 'Map_4: Tham quan & Mưa tiền', en: 'Map_4: Tour & Money Rain' },
    desc: { vi: 'Intro ~6 s: tour khu thợ đốn gỗ -> dòng sông -> lưới/máy gắp gỗ -> xưởng cưa -> bãi xe. Outro: lùi camera, pháo giấy ở xưởng và bãi xe, mưa tiền, đếm tiền, end card.', en: 'Intro ~6 s: camera tour logger area -> river -> net/log grabber -> sawmills -> truck lots. Outro: pull-back, confetti bursts at factory and lots, money rain, cash count-up, end card.' },
    look: { bg: 'linear-gradient(160deg,#2f7d4f 0%,#4aa3d8 50%,#ffd23a 100%)', accent: '#ffd23a', icon: 'film' },
    intro, outro, strings: w.strings || { 'endcard.title.completed': { vi: 'Bạn đã làm được!', en: 'You did it!' }, 'endcard.title.timer': { vi: 'Nhà máy còn chờ bạn!', en: 'The factory is waiting!' } } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m4 = JSON.parse(fs.readFileSync(file, 'utf8'));
  const io = m4.baseLevel.introOutro;
  if (process.argv.includes('--outro-only')) { // replace ONLY the completed-ending outro blocks of the existing preset (intro, timeout blocks, user edits elsewhere kept)
    const o = io.presets[PRESET_ID].outro; o.scenes = [...upgradeOutro(m4.baseLevel.machines.map((m) => m.id)), ...o.scenes.filter((b) => b.when !== 'completed')];
    fs.writeFileSync(file, JSON.stringify(m4)); console.log('map4_tour completed outro replaced:', o.scenes.length, 'blocks'); process.exit(0);
  }
  if (io.presets[PRESET_ID] && !process.argv.includes('--force')) { console.log('map4_tour is user-authored: kept (use --force to regenerate)'); process.exit(0); }
  io.presets[PRESET_ID] = buildPreset(io.presets.wake, m4.baseLevel.machines.map((m) => m.id));
  io.active = PRESET_ID;
  fs.writeFileSync(file, JSON.stringify(m4));
  console.log('map4 introOutro: active', io.active, 'presets', Object.keys(io.presets));
}
