#!/usr/bin/env node
// Audio catalog for ThoMoc Studio (owner UI/AUDIO/FX, docs/AUDIO.md). Pure node, no browser: reads data/audio/index.json
// (written by convert_audio.mjs), re-measures every file with the header probe of src/runtime/audio_engine.js, checks that
// embedded.json carries the same bytes, and writes data/audio/catalog.json:
//   {schema, generator, budget, totals, events:[EVENTS], clips:[{id, name, category, role, file, codec, mime, bytes, sha256, duration,
//    sampleRate, channels, bitrate, loop, loopStart, loopEnd, defaultVolume, source:{unity, bytes, sha256}, events:[ids]}]}
// `events` is the gameplay-event -> clip table of the Map_1 airport (Map4.unity). Event ids are the FX/runtime trigger names of
// docs/FX_PLAN.md. Shape matches src/shared/audio.js AUDIO_EVENTS (id, group, kind, label, triggers, unity, defaults).
//   node pipeline/audio/catalog.mjs [--check]   (--check: exit 1 if catalog.json is stale)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { probe } from '../../src/runtime/audio_engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UNITY = path.resolve(ROOT, '..', '..');
const OUT = path.join(ROOT, 'data/audio/catalog.json');
const L = (vi, en) => ({ vi, en });
const D = (clip, volume, o = {}) => ({ clip, volume, enabled: true, loop: false, cooldown: 0.05, pitchJitter: 0, delay: 0, ...o });

const NAMES = {
  cash: L('Xu bay về ví', 'Cash fly'), tap: L('Bấm nút', 'Button tap'), takeoff: L('Máy bay cất cánh', 'Plane take-off'),
  landing: L('Máy bay hạ cánh', 'Plane landing'), unlock: L('Mở khóa ô', 'Unlock slot'), upgrade: L('Nâng cấp lớn', 'Big upgrade'),
  upgrade_short: L('Lấp lánh ngắn', 'Short sparkle'), sad: L('Bong bóng buồn', 'Sad bubble'), bgm: L('Nhạc nền đồng quê', 'Countryside BGM'),
};

// unity.wired = the clip is assigned in Map4.unity; false = reuse of an Assets/SFX file for an event Map4 plays silently.
export const EVENTS = [
  { id: 'bgm', group: 'music', kind: 'sustain', label: L('Nhạc nền', 'Background music'), triggers: ['start'],
    unity: { wired: true, script: 'AudioSource on GameObject "BGM"', clip: 'BGM Countryside.mp3', volume: 0.5, note: 'loop, playOnAwake' },
    defaults: D('bgm', 0.5, { loop: true, cooldown: 0 }) },
  { id: 'ui_tap', group: 'ui', kind: 'oneshot', label: L('Bấm nút / máy bay', 'Tap'), triggers: ['plane_dispatch', 'unlock_open', 'ui.tap'],
    unity: { wired: false, clip: 'sfx_button tap.mp3', note: 'Map4 has no tap sound' }, defaults: D('tap', 0.8) },
  { id: 'plane_spawn', group: 'plane', kind: 'oneshot', label: L('Máy bay đến', 'Plane arrives'), triggers: ['plane_spawn'],
    unity: { wired: false, clip: 'sfx_landing.mp3' }, defaults: D('landing', 0.6, { cooldown: 0.6, pitchJitter: 0.06 }) },
  { id: 'plane_park', group: 'plane', kind: 'oneshot', label: L('Máy bay vào chỗ đỗ', 'Plane parks'), triggers: ['plane_park'],
    unity: { wired: false, clip: null, note: 'no sound in Unity; off by default' }, defaults: D('tap', 0.4, { enabled: false, pitchJitter: 0.1 }) },
  { id: 'no_slot', group: 'plane', kind: 'oneshot', label: L('Hết chỗ đỗ (giận)', 'No free slot (angry)'), triggers: ['plane_emoji'],
    unity: { wired: false, clip: 'sfx_sad_bubble_chat.mp3', note: 'PAPlaneController ShowingEmoji state is silent in Unity' }, defaults: D('sad', 0.7, { cooldown: 1 }) },
  { id: 'fuel_start', group: 'service', kind: 'oneshot', label: L('Bắt đầu bơm xăng', 'Fuel start'), triggers: ['fuel_start'],
    unity: { wired: false, clip: null, note: 'GAP: no fuel clip in Assets/SFX; off by default' }, defaults: D(null, 0.6, { enabled: false }) },
  { id: 'fuel_done', group: 'service', kind: 'oneshot', label: L('Bơm xong', 'Fuel done'), triggers: ['fuel_done'],
    unity: { wired: false, clip: 'sfx_Upgrade Building.mp3' }, defaults: D('upgrade_short', 0.5, { pitchJitter: 0.05 }) },
  { id: 'board_start', group: 'service', kind: 'oneshot', label: L('Khách lên máy bay', 'Boarding start'), triggers: ['board_start'],
    unity: { wired: false, clip: null, note: 'GAP: no boarding clip; off by default' }, defaults: D(null, 0.5, { enabled: false }) },
  { id: 'board_done', group: 'service', kind: 'oneshot', label: L('Lên đủ khách (sẵn sàng bay)', 'Boarding done'), triggers: ['board_done'],
    unity: { wired: false, clip: 'sfx_button tap.mp3' }, defaults: D('tap', 0.6, { pitchJitter: 0.04, delay: 0 }) },
  { id: 'takeoff', group: 'plane', kind: 'oneshot', label: L('Cất cánh', 'Take-off'), triggers: ['takeoff'],
    unity: { wired: false, clip: 'sfx_takeoff.mp3' }, defaults: D('takeoff', 0.8, { cooldown: 0.3 }) },
  { id: 'cash_spawn', group: 'economy', kind: 'oneshot', label: L('Xu bung ra', 'Coins burst'), triggers: ['cash_spawn'],
    unity: { wired: false, clip: null, note: 'Unity plays only the fly sound (cash_collect)' }, defaults: D(null, 0.6, { enabled: false }) },
  { id: 'cash_collect', group: 'economy', kind: 'oneshot', label: L('Xu bay về ví', 'Cash collect'), triggers: ['cash_collect'],
    unity: { wired: true, script: 'PAMoneyWalletUI.coinFlySound', clip: 'sfx_cash fly.mp3', volume: 1, note: 'PlaneCollected + SoundDelay 0.85 s; counter at CountDelay 1.3 s' },
    defaults: D('cash', 1, { cooldown: 0.1, delay: 0.85 }) },
  { id: 'unlock', group: 'economy', kind: 'oneshot', label: L('Mở khóa (ô đỗ / cổng)', 'Unlock (slot / gate)'), triggers: ['unlock'],
    unity: { wired: false, script: 'PAGateUIBridge.gates[i].unlockSound', clip: 'sfx_Unlock Slot.mp3', note: 'field exists but is None in Map4' }, defaults: D('unlock', 1) },
  { id: 'goal', group: 'flow', kind: 'oneshot', label: L('Đạt mục tiêu', 'Goal reached'), triggers: ['goal'],
    unity: { wired: false, clip: 'sfx_Upgrade Building 2.mp3' }, defaults: D('upgrade', 0.9) },
  { id: 'end', group: 'flow', kind: 'oneshot', label: L('Màn kết (end card)', 'End card'), triggers: ['end'],
    unity: { wired: false, clip: null, note: 'Unity end card is silent; studio reuses the upgrade fanfare' }, defaults: D('upgrade', 0.8, { delay: 0.2 }) },
  { id: 'cta', group: 'ui', kind: 'oneshot', label: L('Bấm CTA', 'CTA tap'), triggers: ['cta'],
    unity: { wired: false, clip: 'sfx_button tap.mp3' }, defaults: D('tap', 1) },
];

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function buildCatalog() {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/index.json'), 'utf8'));
  const embedded = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/audio/embedded.json'), 'utf8'));
  const problems = [];
  const clips = index.sounds.map((s) => {
    const bytes = fs.readFileSync(path.join(ROOT, s.file));
    const p = probe(bytes);
    if (!p) problems.push(`${s.id}: probe failed`);
    const emb = embedded.sounds[s.id];
    if (!emb || !Buffer.from(emb.b64, 'base64').equals(bytes)) problems.push(`${s.id}: embedded.json bytes differ from ${s.file}`);
    const uf = path.join(UNITY, s.unity);
    const ub = fs.existsSync(uf) ? fs.readFileSync(uf) : null;
    if (!ub) problems.push(`${s.id}: Unity source ${s.unity} not found`);
    return {
      id: s.id, name: NAMES[s.id] || L(s.id, s.id), category: s.loop ? 'music' : 'sfx', role: s.role, file: s.file,
      codec: p ? p.codec : null, mime: s.mime, bytes: bytes.length, sha256: sha(bytes), duration: s.duration, decodedDuration: s.decodedDuration,
      sampleRate: s.sampleRate, channels: s.channels, bitrate: s.bitrate, loop: s.loop,
      ...(s.loop ? { loopStart: s.loopStart, loopEnd: s.loopEnd, loopKind: `baked loop: cut ${s.loopCut} s, ${s.loopCrossfade} s equal-power crossfade; set source.loopStart/loopEnd to skip the encoder delay` } : {}),
      defaultVolume: s.volume, trim: s.trim,
      source: { unity: s.unity, bytes: ub ? ub.length : null, sha256: ub ? sha(ub) : null, duration: s.srcDuration, channels: s.srcChannels },
      events: EVENTS.filter((e) => e.defaults.clip === s.id).map((e) => e.id),
    };
  });
  const bytes = clips.reduce((a, c) => a + c.bytes, 0);
  const catalog = {
    schema: 'thomoc.audiocatalog/1', generator: 'pipeline/audio/catalog.mjs', budget: index.budget,
    totals: { clips: clips.length, bytes, sfxBytes: clips.filter((c) => !c.loop).reduce((a, c) => a + c.bytes, 0), musicBytes: clips.filter((c) => c.loop).reduce((a, c) => a + c.bytes, 0) },
    events: EVENTS, clips,
  };
  return { catalog, problems };
}

export function writeCatalog() {
  const { catalog, problems } = buildCatalog();
  for (const p of problems) console.warn('catalog:', p);
  fs.writeFileSync(OUT, JSON.stringify(catalog, null, 1) + '\n');
  return catalog;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv.includes('--check')) {
    const { catalog, problems } = buildCatalog();
    const stale = JSON.stringify(catalog, null, 1) + '\n' !== fs.readFileSync(OUT, 'utf8');
    if (stale || problems.length) { console.error(stale ? 'catalog.json is stale' : '', problems.join('\n')); process.exit(1); }
    console.log('catalog OK');
  } else writeCatalog();
}
