// Intro / outro preflight (owner INTROOUTRO, docs/INTROOUTRO.md §6). Pure (node + browser); BUILD's preflight appends these.
//   checkIntroOutro(level, {registry, captions}) -> [{severity, code, message_vi, message_en, message, ref}]
// Codes: io.unknown_preset (error), io.no_handover (error), io.intro_too_long (warn: > 3 s before control),
//   io.outro_no_cta (error, per ending), io.unknown_kind (warn), io.unknown_sfx (warn), io.bad_time (error),
//   io.text_overflow (warn: estimated / measured width > safe width), io.text_outside (warn: measured rect outside the
//   safe area), io.fx_covers_buttons (warn: an effect drawn ABOVE the HUD or a caption still on screen during play).
import { resolvePreset, handoverOf, presetRegistry, KIND_TRACK, textOf } from '../shared/introoutro.js';
import { AUDIO_EVENT } from '../shared/audio.js';
import { isOutroTruckBlock } from '../shared/outro.js'; // OUTROLOGIC: outro.truck_motion
import { TRUCK_REACT_MAX, outroMaxOf } from '../shared/outrofx.js'; // OUTROFX: truck reaction limit, CTA time limit

export const INTRO_MAX_BEFORE_CONTROL = 3;
const OVER_HUD = new Set(['confetti', 'coinRain', 'flash', 'speedlines', 'stars', 'zzz']); // drawn above the HUD
// OUTROFX: effects that must have ended when the CTA (end card) appears (stars belong to the end card and are exempt)
const CTA_OVER = new Set(['confetti', 'coinRain', 'flash', 'speedlines', 'zzz', 'rings', 'bubble', 'glow', 'tint', 'vignette', 'spotlight', 'sawdust']);
const SCREENS = { portrait: [390, 844], landscape: [844, 390] };
const iss = (severity, code, vi, en, ref = null) => ({ severity, code, message_vi: vi, message_en: en, message: en, ref: { kind: 'introOutro', ...(ref || {}) } });

// rough text width: 0.62 em per character for the heavy UI font (upper case 0.7)
function estWidth(s, size) {
  let w = 0;
  for (const line of String(s).split('\n')) {
    let lw = 0;
    for (const ch of line) lw += ch === ' ' ? 0.3 : ch === ch.toUpperCase() && /\p{L}/u.test(ch) ? 0.7 : 0.58;
    w = Math.max(w, lw);
  }
  return w * size;
}

export function checkIntroOutro(level, { registry = presetRegistry(), captions = null } = {}) {
  const out = [];
  const io = level && level.introOutro;
  const id = (io && io.active) || null;
  const p = resolvePreset(level, registry);
  if (!p) {
    out.push(iss('error', 'io.unknown_preset', `Mở đầu & Kết: không tìm thấy kịch bản "${id}"`, `Intro & outro: preset "${id}" not found`, { preset: id }));
    return out;
  }
  const lang = (level.ui && level.ui.lang) || 'en';
  const intro = (p.intro && p.intro.scenes) || [], outro = (p.outro && p.outro.scenes) || [];
  const hasHand = intro.some((b) => b && b.kind === 'handover') || Number.isFinite(+(p.intro && p.intro.handover));
  const h = handoverOf(p);
  if (!hasHand || !(h >= 0) || h > ((level.config && level.config.playableDuration) || 1e9)) {
    out.push(iss('error', 'io.no_handover', 'Mở đầu không bao giờ trao quyền điều khiển cho người chơi', 'The intro never hands control to the player', { preset: p.id, phase: 'intro' }));
  } else if (h > INTRO_MAX_BEFORE_CONTROL) {
    out.push(iss('warn', 'io.intro_too_long', `Mở đầu dài ${h.toFixed(1)} s trước khi người chơi được chạm (nên ≤ ${INTRO_MAX_BEFORE_CONTROL} s)`, `Intro takes ${h.toFixed(1)} s before the player can tap (keep it <= ${INTRO_MAX_BEFORE_CONTROL} s)`, { preset: p.id, phase: 'intro', time: h }));
  }
  for (const reason of ['completed', 'timeout']) {
    const ec = outro.find((b) => b && b.kind === 'endcard' && (!b.when || b.when === 'any' || b.when === reason));
    if (!ec) out.push(iss('error', 'io.outro_no_cta', `Kết (${reason === 'completed' ? 'hoàn thành' : 'hết giờ'}) không có end card + nút CTA`, `Outro (${reason}) has no end card with the CTA`, { preset: p.id, phase: 'outro', when: reason }));
  }
  const seen = new Set();
  for (const [phase, list] of [['intro', intro], ['outro', outro]]) {
    for (const b of list) {
      if (!b || typeof b !== 'object') continue;
      const ref = { preset: p.id, phase, block: b.id };
      if (seen.has(phase + b.id)) out.push(iss('warn', 'io.bad_time', `Trùng mã khối ${b.id}`, `Duplicate block id ${b.id}`, ref));
      seen.add(phase + b.id);
      if (!KIND_TRACK[b.kind]) { out.push(iss('warn', 'io.unknown_kind', `Khối không rõ loại "${b.kind}"`, `Unknown block kind "${b.kind}"`, ref)); continue; }
      // OUTROLOGIC: the Outro never moves a truck and the camera never follows one (docs/OUTROLOGIC.md): rejected here, ignored by the runtime
      if (phase === 'outro' && isOutroTruckBlock(b)) out.push(iss('error', 'outro.truck_motion', `Kết: khối "${b.id}" làm xe tải di chuyển hoặc camera bám xe — không được phép (dùng còi, rung, hiệu ứng thay thế)`, `Outro: block "${b.id}" moves a truck or follows one — not allowed (use horn sound, shake or effects instead)`, ref));
      // OUTROFX: a truck reaction is a cab bounce only, at most TRUCK_REACT_MAX (5 cm) and back to 0 at rest
      if (phase === 'outro' && b.kind === 'truckReact' && !(+b.amount >= 0 && +b.amount <= TRUCK_REACT_MAX)) out.push(iss('error', 'outro.truck_react_limit', `Kết: phản ứng xe "${b.id}" nhún quá ${(TRUCK_REACT_MAX * 100).toFixed(0)} cm (biên độ ${b.amount})`, `Outro: truck reaction "${b.id}" bounces more than ${(TRUCK_REACT_MAX * 100).toFixed(0)} cm (amount ${b.amount})`, ref));
      if (!(+b.at >= 0) || (b.dur != null && !(+b.dur >= 0))) out.push(iss('error', 'io.bad_time', `Khối ${b.id}: thời gian không hợp lệ`, `Block ${b.id}: invalid time`, ref));
      if (b.kind === 'sfx') {
        if (b.event && !AUDIO_EVENT[b.event]) out.push(iss('warn', 'io.unknown_sfx', `Âm thanh: sự kiện "${b.event}" không tồn tại`, `Sound: unknown event "${b.event}"`, ref));
        const clips = level.audio && level.audio.clips ? Object.keys(level.audio.clips) : null;
        if (b.clip && clips && clips.length && !clips.includes(b.clip) && !(registry && registry.__clips && registry.__clips.includes(b.clip))) out.push(iss('warn', 'io.unknown_sfx', `Âm thanh: clip "${b.clip}" không có trong thư viện`, `Sound: clip "${b.clip}" is not in the library`, ref));
        if (!b.event && !b.clip) out.push(iss('warn', 'io.unknown_sfx', 'Khối âm thanh chưa chọn âm', 'Sound block has no sound', ref));
      }
      if (phase === 'intro' && hasHand) {
        const end = (+b.at || 0) + (+b.dur || 0);
        const late = end - h;
        if (OVER_HUD.has(b.kind) && late > 0.3) out.push(iss('warn', 'io.fx_covers_buttons', `Hiệu ứng "${b.kind}" còn phủ lên nút ${late.toFixed(1)} s sau khi người chơi được chạm`, `Effect "${b.kind}" covers the buttons for ${late.toFixed(1)} s after control is handed over`, ref));
        if (KIND_TRACK[b.kind] === 'text' && late > 0.6) out.push(iss('warn', 'io.fx_covers_buttons', `Chữ "${b.id}" còn trên màn hình ${late.toFixed(1)} s khi đang chơi`, `Caption "${b.id}" stays ${late.toFixed(1)} s into gameplay`, ref));
      }
      if (b.kind === 'caption') {
        const txt = textOf(b.text, lang).replace(/\{(\w+)\}/g, '0000');
        for (const [o, [W]] of Object.entries(SCREENS)) {
          const k = Math.max(0.8, Math.min(1.6, Math.min(...SCREENS[o]) / 390));
          const w = estWidth(txt, (b.size ?? 34) * k) + (b.bg && b.bg !== 'none' ? 30 * k : 0);
          // captions wrap at word boundaries: only a single word wider than the safe width overflows
          const longest = Math.max(...txt.split(/\s+/).map((x) => estWidth(x, (b.size ?? 34) * k)));
          if (longest > W * 0.92 - 16 || (w > W * 0.92 && !/\s/.test(txt))) out.push(iss('warn', 'io.text_overflow', `Chữ "${txt}" quá rộng cho màn hình ${o}`, `Caption "${txt}" is too wide for ${o}`, { ...ref, orientation: o }));
        }
      }
    }
  }
  // OUTROFX: the CTA time limit, and effects that are still drawn when the CTA appears (over the HUD / on the CTA)
  for (const reason of ['completed', 'timeout']) {
    const ec = outro.find((b) => b && b.kind === 'endcard' && (!b.when || b.when === 'any' || b.when === reason));
    if (!ec) continue;
    const cta = +ec.at || 0;
    if (cta > outroMaxOf(p)) out.push(iss('warn', 'outro.too_long', `Kết (${reason === 'completed' ? 'hoàn thành' : 'hết giờ'}): CTA xuất hiện lúc ${cta.toFixed(1)} s (tối đa ${outroMaxOf(p)} s)`, `Outro (${reason}): the CTA appears at ${cta.toFixed(1)} s (max ${outroMaxOf(p)} s)`, { preset: p.id, phase: 'outro', when: reason, time: cta }));
    for (const b of outro) {
      if (!b || b.track !== 'vfx' || (b.when && b.when !== 'any' && b.when !== reason)) continue;
      if (!CTA_OVER.has(b.kind)) continue;
      const end = (+b.at || 0) + (+b.dur || 0);
      if (end > cta + 0.05) out.push(iss('warn', 'outro.fx_covers_cta', `Hiệu ứng "${b.kind}" (${b.id}) còn chạy ${(end - cta).toFixed(1)} s sau khi CTA xuất hiện`, `Effect "${b.kind}" (${b.id}) still runs ${(end - cta).toFixed(1)} s after the CTA appears`, { preset: p.id, phase: 'outro', block: b.id, when: reason }));
    }
  }
  // measured caption rects from a browser run: {portrait:[{id, rect}], landscape:[...]} with safe insets
  if (captions) {
    for (const [o, list] of Object.entries(captions)) {
      const [W, H] = SCREENS[o] || [390, 844];
      for (const c of list || []) {
        const r = c.rect;
        if (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) out.push(iss('warn', 'io.text_outside', `Chữ "${c.text}" ra ngoài vùng an toàn (${o})`, `Caption "${c.text}" is outside the safe area (${o})`, { preset: p.id, block: c.id, orientation: o }));
      }
    }
  }
  return out;
}
