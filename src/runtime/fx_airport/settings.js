// fx_airport settings (owner FXAUDIO, docs/FX.md): presets + level.fx -> the resolved params of every module.
// Shared by the runtime (attach.js, shipped in the ad) and the studio panel "Hiệu ứng" (src/app/fx_style). Pure: no DOM.
//
// level.fx = { preset: 'vui'|'sang'|'gon', intensity: 0..2, size: 0.5..2, on: {<module>: bool},
//              <module>: {<key>: value} }                       // only what differs (variant RFC 7386 merge-patch friendly)
// resolve order per key: module DEFAULTS <- FX_PRESETS[preset][module] <- level.fx[module]; then `intensity` scales the
// count/amplitude keys of INTENSITY_KEYS (clamped to the key's range).
import { DEFAULTS as coinBurst } from './coin_burst.js';
import { DEFAULTS as fuelStream } from './fuel_stream.js';
import { DEFAULTS as takeoff } from './takeoff.js';
import { DEFAULTS as unlockReveal } from './unlock_reveal.js';
import { DEFAULTS as boardHop } from './board_hop.js';
import { DEFAULTS as celebration } from './celebration.js';
import { DEFAULTS as uiJuice } from './ui_juice.js';

const L = (vi, en) => ({ vi, en });
// effects that belong to the airport wiring itself (attach.js), not to one module
export const EXTRA_DEFAULTS = {
  shake: { value: 1, min: 0, max: 2, step: 0.05, label: L('Rung màn hình (cất cánh, mở khóa)', 'Screen shake (take-off, unlock)') },
  punch: { value: 1, min: 0, max: 2, step: 0.05, label: L('Zoom nhẹ khi mở khóa', 'Camera punch-in on unlock') },
  floatText: { value: true, label: L('Chữ +$ bay lên trên máy bay', '+$ text over the plane') },
  combo: { value: true, label: L('Chuỗi combo (x2, x3...)', 'Combo streak (x2, x3...)') },
  comboWindow: { value: 2.5, min: 0.5, max: 6, step: 0.1, label: L('Thời gian nối combo', 'Combo window (s)') },
  walletRoll: { value: true, label: L('Ví đếm theo từng xu', 'Wallet counts up per coin') },
  screenBurst: { value: true, label: L('Tia sáng trên màn hình khi mở khóa', 'Screen starburst on unlock') },
  arrive: { value: true, label: L('Máy bay đỗ: bụi + nảy', 'Plane parks: dust + bounce') },
  glint: { value: true, label: L('Lấp lánh khi có tiền để thu', 'Glint when cash is ready') },
  burstColor: { value: '#fff3b0', label: L('Màu tia sáng', 'Starburst colour') },
};
export const FX_MODULES = [
  { id: 'coinBurst', defaults: coinBurst, label: L('Xu bay về ví', 'Coins fly to the wallet') },
  { id: 'fuelStream', defaults: fuelStream, label: L('Vòi xăng + đồng hồ', 'Fuel hose + gauge') },
  { id: 'takeoff', defaults: takeoff, label: L('Cất cánh', 'Take-off') },
  { id: 'unlockReveal', defaults: unlockReveal, label: L('Mở khóa chỗ đỗ / cổng', 'Unlock slot / gate') },
  { id: 'boardHop', defaults: boardHop, label: L('Khách nhảy lên máy bay', 'Passengers hop aboard') },
  { id: 'celebration', defaults: celebration, label: L('Ăn mừng (đạt mục tiêu, kết)', 'Celebration (goal, end)') },
  { id: 'uiJuice', defaults: uiJuice, label: L('Chữ nổi + ví nảy', 'Floating text + wallet bump') },
  { id: 'extra', defaults: EXTRA_DEFAULTS, label: L('Thêm: rung, combo, tia sáng', 'Extras: shake, combo, starburst') },
];
export const FX_MODULE = Object.fromEntries(FX_MODULES.map((m) => [m.id, m]));
// keys not shown in the panel (the wiring sets them): takeoff's own camera nudge is replaced by extra.shake
export const HIDDEN_KEYS = { takeoff: ['shake'], celebration: ['distance'] };

export const FX_PRESETS = {
  vui: {
    label: L('Vui nhộn', 'Playful'), tip: L('Nhiều màu, nảy mạnh, nhiều giấy pháo, combo và rung màn hình.', 'Colourful, bouncy, lots of confetti, combos and shake.'),
    coinBurst: { count: 14, jumpPower: 3, spin: 14, radius: 2.6 },
    takeoff: { dust: 40, speedLines: 22 },
    unlockReveal: { confetti: 110 },
    boardHop: { count: 8, hopHeight: 2.2 },
    celebration: { confettiPerSec: 110, fireworks: 8 },
    uiJuice: { floatSize: 64, bumpScale: 1.5 },
    extra: { shake: 1.2, punch: 1.2 },
  },
  sang: {
    label: L('Sang trọng', 'Elegant'), tip: L('Vàng kim và trắng, chậm và mượt, ít giấy pháo, cột sáng cao.', 'Gold and white, slow and smooth, little confetti, tall light pillar.'),
    coinBurst: { count: 8, color: '#ffd76a', flyDuration: 0.8, spin: 5, jumpPower: 1.4, explodeDuration: 0.45 },
    fuelStream: { color: '#ffd76a', flowSpeed: 1.4 },
    takeoff: { dust: 14, speedLines: 8, dustColor: '#efe6d2' },
    unlockReveal: { ringColor: '#ffe9a8', confetti: 25, pillarHeight: 24, duration: 1.8 },
    celebration: { confettiPerSec: 35, fireworks: 7, duration: 3.2 },
    uiJuice: { floatColor: '#ffe08a', floatTime: 1.6, bumpScale: 1.2 },
    on: { boardHop: false },
    extra: { shake: 0.35, punch: 0.8, burstColor: '#ffe6a0' },
  },
  gon: {
    label: L('Tối giản', 'Minimal'), tip: L('Chỉ những phản hồi cần thiết: ít hạt, không rung, không giấy pháo khi mở khóa.', 'Only the essential feedback: few particles, no shake, no unlock confetti.'),
    coinBurst: { count: 5, sparkle: false, jumpPower: 1 },
    takeoff: { dust: 8, speedLines: 0, contrail: false },
    unlockReveal: { confetti: 0, pillar: false },
    celebration: { cannons: false, fireworks: 3 },
    uiJuice: { bumpScale: 1.15 },
    on: { boardHop: false },
    extra: { shake: 0, punch: 0, combo: false, screenBurst: false, glint: false },
  },
};
export const FX_PRESET_IDS = Object.keys(FX_PRESETS);
export const FX_DEFAULT_PRESET = 'vui';
export const INTENSITY_KEYS = {
  coinBurst: ['count', 'jumpPower', 'radius'], takeoff: ['dust', 'speedLines'], unlockReveal: ['confetti', 'ringRadius', 'pillarHeight'],
  boardHop: ['count', 'hopHeight'], celebration: ['confettiPerSec', 'fireworks'], uiJuice: ['bumpScale'], extra: ['shake', 'punch'],
};
export const FX_TOP = {
  intensity: { value: 1, min: 0, max: 2, step: 0.05, label: L('Cường độ', 'Intensity') },
  size: { value: 1, min: 0.5, max: 2, step: 0.05, label: L('Cỡ hiệu ứng', 'Effect size') },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const COLOR = /^#[0-9a-f]{6}$/i;
// one value checked against its DEFAULTS entry (trust boundary: level JSON comes from projects / variants)
export function cleanValue(def, v) {
  if (!def) return undefined;
  const d = def.value;
  if (typeof d === 'boolean') return typeof v === 'boolean' ? v : undefined;
  if (typeof d === 'string') return typeof v === 'string' && COLOR.test(v) ? v : undefined;
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, v));
}
export const presetOf = (fx) => (isObj(fx) && FX_PRESETS[fx.preset] ? fx.preset : FX_DEFAULT_PRESET);
const topOf = (fx, k) => cleanValue(FX_TOP[k], isObj(fx) ? fx[k] : undefined) ?? FX_TOP[k].value;

/** level.fx -> { preset, intensity, size, on: {id: bool}, p: {id: {key: value}} } (every module, every key) */
export function resolveFx(fx) {
  const f = isObj(fx) ? fx : {};
  const preset = presetOf(f), P = FX_PRESETS[preset], intensity = topOf(f, 'intensity'), size = topOf(f, 'size');
  const on = {}, p = {};
  for (const m of FX_MODULES) {
    const own = isObj(f.on) && typeof f.on[m.id] === 'boolean' ? f.on[m.id] : undefined;
    on[m.id] = own ?? (isObj(P.on) && typeof P.on[m.id] === 'boolean' ? P.on[m.id] : true);
    const out = {};
    for (const [k, def] of Object.entries(m.defaults)) {
      let v = cleanValue(def, isObj(f[m.id]) ? f[m.id][k] : undefined);
      if (v === undefined) v = cleanValue(def, isObj(P[m.id]) ? P[m.id][k] : undefined);
      if (v === undefined) v = def.value;
      if (intensity !== 1 && (INTENSITY_KEYS[m.id] || []).includes(k)) {
        v = cleanValue(def, v * intensity);
        if (def.step >= 1) v = Math.round(v);
      }
      out[k] = v;
    }
    p[m.id] = out;
  }
  if (intensity === 0) for (const k of Object.keys(on)) if (k !== 'uiJuice' && k !== 'fuelStream') on[k] = false;   // 0 % = effects off (gauge + wallet stay: they carry information)
  return { preset, intensity, size, on, p };
}
