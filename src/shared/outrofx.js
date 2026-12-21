// OUTROFX (owner OUTROFX, docs/OUTROFX.md): the two editable Outro presets 'celebration' and 'playful'.
// A preset with a `fx` key is a PARAMETRIC outro: `expandOutroFx(preset, level)` generates `outro.scenes` from
// `fx.params` (duration, intensity, toggles, texts, CTA delay). Pure and deterministic: expanding an expanded preset
// gives the same result, so exported (materialised) levels re-expand to identical scenes at runtime.
//
//   preset.fx = { kind: 'celebration'|'playful', params: OutroFxParams }
//   OutroFxParams = {
//     totalDuration: s   (all effects end by this time, and always before the CTA)
//     maxOutro: s        (preflight outro.too_long above this CTA time)
//     intensity: 0..200  (% : particle counts and strengths; caps still apply)
//     cameraMove: { duration?: s, ease?: OUTRO_EASES }  (null = view.camera.outro anchor values)
//     ctaDelay: s        (CTA after the camera arrives; level.introOutro.outro.ctaDelay overrides)
//     toggles: { confetti, coinRain, stars, vignette, tint, flash, sawdust, logger, truckReact, emoji, sfx, zzz }
//     texts: { completed:{vi,en}, timeout:{vi,en}, badge:{vi,en} }   ({orders} {earned} {cash} {goal} {time} tokens)
//     emoji: [string]    (playful bubbles, in order)
//   }
// Trucks: `truckReact` blocks move the cab only (vertical, <= TRUCK_REACT_MAX m, back to 0 at rest). Never translate,
// rotate or reverse a truck (docs/OUTROLOGIC.md). Caps: confetti 140, coinRain 60, sawdust 40, rings 4, bubbles 3.
import { outroAnchor, OUTRO_EASES, ctaDelayOf } from './outro.js';

export const OUTROFX_KINDS = ['celebration', 'playful', 'fun', 'fun2', 'fun3']; // fun = FUN preset (airport): generates intro AND outro
export const TRUCK_REACT_MAX = 0.05; // m, cab bounce amplitude limit (outro.truck_react_limit)
export const OUTRO_MAX_DEFAULT = 10; // s, CTA time limit when a preset does not set maxOutro (outro.too_long)
export const INTENSITY_MAX = 200;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// Built-in defaults per kind (the JSON files carry the same values; missing keys fall back here).
export const OUTROFX_DEFAULTS = {
  celebration: {
    totalDuration: 4.2, maxOutro: 6, intensity: 100, cameraMove: { duration: null, ease: null }, ctaDelay: 2.6,
    toggles: { confetti: true, coinRain: true, stars: true, vignette: true, tint: true, flash: true, sawdust: true, logger: true, truckReact: false, emoji: false, sfx: true, zzz: false },
    texts: { completed: { vi: 'BẠN ĐÃ LÀM ĐƯỢC!', en: 'YOU DID IT!' }, timeout: { vi: 'NHÀ MÁY CÒN CHỜ BẠN!', en: 'THE FACTORY IS WAITING!' }, badge: { vi: '{orders} đơn hàng', en: '{orders} orders' } },
    emoji: [],
  },
  playful: {
    totalDuration: 4.0, maxOutro: 6, intensity: 100, cameraMove: { duration: null, ease: null }, ctaDelay: 2.2,
    toggles: { confetti: false, coinRain: false, stars: false, vignette: false, tint: false, flash: false, sawdust: true, logger: true, truckReact: true, emoji: true, sfx: true, zzz: false },
    texts: { completed: { vi: 'Cảm ơn bạn!', en: 'Thank you!' }, timeout: { vi: 'Quay lại nhé!', en: 'Come back soon!' }, badge: { vi: '{orders} đơn hàng', en: '{orders} orders' } },
    emoji: ['😄', '🎉', '👍'],
  },
  // FUN (airport, docs/FX.md "Intro/Outro Vui nhộn"): totalDuration = effects length, introDuration = s before the player can tap
  fun: {
    totalDuration: 3.2, maxOutro: 6, intensity: 100, cameraMove: { duration: 2.2, ease: null }, ctaDelay: 1, introDuration: 3,
    toggles: { clouds: true, sunrays: true, sparkle: true, confetti: true, coinRain: true, stars: true, fireworks: true },
    texts: { completed: { vi: 'Bạn thật giỏi!', en: 'Great job!' }, timeout: { vi: 'Quay lại nhé!', en: 'Come back soon!' }, badge: { vi: '', en: '' },
      title: { vi: '{game}', en: '{game}' }, hint: { vi: 'Chạm để chơi!', en: 'Tap to play!' } },
    emoji: [],
  },
  // FUN2 (airport): the same intro as fun; the outro flies to the level's PAOutroCamera pose (layout.camera.outro) with a bounce,
  // punches the zoom, reveals / hides the PAOutroCamera objects and fires a rings + sun rays + confetti show before the end card
  fun2: {
    totalDuration: 3.4, maxOutro: 6, intensity: 100, cameraMove: { duration: 1.3, ease: null }, ctaDelay: 1.8, introDuration: 3,
    toggles: { clouds: true, sunrays: true, sparkle: true, confetti: true, coinRain: true, stars: true, fireworks: true },
    texts: { completed: { vi: 'Bạn thật giỏi!', en: 'Great job!' }, timeout: { vi: 'Quay lại nhé!', en: 'Come back soon!' }, badge: { vi: '', en: '' },
      title: { vi: '{game}', en: '{game}' }, hint: { vi: 'Chạm để chơi!', en: 'Tap to play!' } },
    emoji: [],
  },
  // FUN3 (airport): the same intro as fun; the outro pulls the camera far back / up to frame the WHOLE map (bounds of its layout), orbits it
  // slowly while rings pulse on the beat, with fireworks, confetti, stars, banknote rain and a letter-bouncing banner, then the end card
  fun3: {
    totalDuration: 4.3, maxOutro: 7, intensity: 100, cameraMove: { duration: 1.8, ease: null }, ctaDelay: 2.4, introDuration: 3,
    toggles: { clouds: true, sunrays: true, sparkle: true, confetti: true, coinRain: true, stars: true, fireworks: true },
    texts: { completed: { vi: 'Bạn thật giỏi!', en: 'Great job!' }, timeout: { vi: 'Quay lại nhé!', en: 'Come back soon!' }, badge: { vi: '', en: '' },
      title: { vi: '{game}', en: '{game}' }, hint: { vi: 'Chạm để chơi!', en: 'Tap to play!' } },
    emoji: [],
  },
};

// Full parameter set for a kind: stored values over the defaults (deep for toggles / texts / cameraMove).
export function paramsOf(kind, stored) {
  const d = OUTROFX_DEFAULTS[OUTROFX_KINDS.includes(kind) ? kind : 'celebration'];
  const s = stored && typeof stored === 'object' ? stored : {};
  const txt = (x, dx) => ({ vi: typeof (x && x.vi) === 'string' ? x.vi : dx.vi, en: typeof (x && x.en) === 'string' ? x.en : dx.en });
  const cm = s.cameraMove && typeof s.cameraMove === 'object' ? s.cameraMove : {};
  return {
    totalDuration: clamp(num(s.totalDuration, d.totalDuration), 0.5, 30),
    maxOutro: clamp(num(s.maxOutro, d.maxOutro), 1, 60),
    intensity: clamp(num(s.intensity, d.intensity), 0, INTENSITY_MAX),
    cameraMove: {
      duration: typeof cm.duration === 'number' && Number.isFinite(cm.duration) ? clamp(cm.duration, 0, 10) : null,
      ease: OUTRO_EASES.includes(cm.ease) ? cm.ease : null,
    },
    ctaDelay: clamp(num(s.ctaDelay, d.ctaDelay), 0, 30),
    introDuration: clamp(num(s.introDuration, d.introDuration ?? 3), 1.5, 6),
    toggles: { ...d.toggles, ...(s.toggles && typeof s.toggles === 'object' ? Object.fromEntries(Object.entries(s.toggles).filter(([, v]) => typeof v === 'boolean')) : {}) },
    texts: { completed: txt(s.texts && s.texts.completed, d.texts.completed), timeout: txt(s.texts && s.texts.timeout, d.texts.timeout), badge: txt(s.texts && s.texts.badge, d.texts.badge),
      title: txt(s.texts && s.texts.title, d.texts.title || { vi: '{game}', en: '{game}' }), hint: txt(s.texts && s.texts.hint, d.texts.hint || { vi: '', en: '' }) },
    emoji: Array.isArray(s.emoji) && s.emoji.length ? s.emoji.filter((e) => typeof e === 'string' && e.length <= 8).slice(0, 3) : d.emoji.slice(),
  };
}

// Time the CTA (end card) appears for an ending: camera arrival + ctaDelay (the level's ctaDelay wins when set).
export function ctaTimeOf(P, level, ending, arrival) {
  const lv = ctaDelayOf(level);
  return arrival + (lv !== null ? lv : P.ctaDelay);
}

// expandOutroFx(preset, level) -> preset with outro.scenes generated from fx (identity for presets without fx).
// AUDIO: a parametric outro owns its sounds (the host silences the sim-event sounds after the goal): the game's own jingles become
// Sound-track blocks the author can delete (goal at 0, cash for the completed ending, end at the end card)
function withSfx(r) {
  if (!r || !r.fx || !r.outro || !Array.isArray(r.outro.scenes)) return r;
  const add = [];
  for (const e of ['completed', 'timeout']) {
    const card = r.outro.scenes.find((b) => b.kind === 'endcard' && b.when === e);
    const w = { track: 'sfx', kind: 'sfx', dur: 0, when: e, volume: 1 };
    add.push({ ...w, id: `${e[0]}_sfx_goal`, at: 0, event: 'goal' });
    if (e === 'completed') add.push({ ...w, id: `${e[0]}_sfx_cash`, at: 0.8, event: 'cash_collect' });
    if (card) add.push({ ...w, id: `${e[0]}_sfx_end`, at: Math.min(card.at, 2), event: 'end' }); // 2 s = when the sim used to play its own 'end' jingle (goal + outro move + hold)
  }
  const have = new Set(r.outro.scenes.map((b) => b.id));
  return { ...r, outro: { ...r.outro, ownAudio: true, scenes: [...r.outro.scenes, ...add.filter((b) => !have.has(b.id))] } };
}
export function expandOutroFx(preset, level) {
  const r = withSfx(expandFx(preset, level));
  // fx.removed = ids of generated blocks the author deleted (generated scenes would otherwise come back on every read)
  const rm = r && r.fx && Array.isArray(r.fx.removed) ? r.fx.removed : null;
  if (!rm || !rm.length) return r;
  const drop = (o) => (o && Array.isArray(o.scenes) ? { ...o, scenes: o.scenes.filter((b) => !rm.includes(b.id)) } : o);
  return { ...r, intro: drop(r.intro), outro: drop(r.outro) };
}
function expandFx(preset, level) {
  if (!preset || !preset.fx || typeof preset.fx !== 'object') return preset;
  const kind = OUTROFX_KINDS.includes(preset.fx.kind) ? preset.fx.kind : 'celebration';
  const P = paramsOf(kind, preset.fx.params);
  const anchor = outroAnchor(level);
  if (kind === 'fun') return expandFun(preset, level, P);
  if (kind === 'fun3') { const f = expandFun(preset, level, P); return { ...f, outro: { ...(preset.outro || {}), scenes: outroFun3(level, P) } }; }
  if (kind === 'fun2') { const f = expandFun(preset, level, P); return { ...f, outro: { ...(preset.outro || {}), scenes: outroFun2(level, P) } }; }
  const explicit = P.cameraMove.duration !== null || P.cameraMove.ease !== null;
  const arrival = P.cameraMove.duration !== null ? P.cameraMove.duration : anchor.moveDuration;
  const ease = P.cameraMove.ease || anchor.ease;
  const I = P.intensity / 100, T = P.totalDuration, tg = P.toggles;
  const scenes = [];
  for (const ending of ['completed', 'timeout']) {
    const cta = ctaTimeOf(P, level, ending, arrival);
    const limit = Math.max(0, Math.min(T, cta - 0.05)); // every effect ends before the CTA appears
    const S = (id, track, kind2, at, dur, extra = {}) => {
      const s0 = clamp(at, 0, limit), e0 = clamp(at + dur, 0, limit);
      if (e0 - s0 <= 0.01 && track === 'vfx') return;
      if (at >= cta) return;
      scenes.push({ id: `${ending[0]}_${id}`, track, kind: kind2, at: round3(s0), dur: round3(Math.max(0, e0 - s0)), when: ending, ...extra });
    };
    const shiftOk = (at) => at < cta;
    // camera: the one move to the parking-lot anchor (the anchor's ease and duration unless the preset sets them)
    scenes.push({ id: `${ending[0]}_cam`, track: 'camera', kind: 'point', point: 'outro', at: 0, dur: round3(arrival), blend: round3(arrival), ease, when: ending, fixedMove: explicit });
    const title = ending === 'completed' ? P.texts.completed : P.texts.timeout;
    if (ending === 'completed' && kind === 'celebration') {
      if (tg.flash) S('flash', 'vfx', 'flash', 0, 0.3, { strength: round3(clamp(0.5 * I, 0, 0.9)) });
      if (tg.tint) S('gold', 'vfx', 'tint', 0.1, limit, { color: '#ffb347', blend: 'soft-light', strength: round3(clamp(0.35 * I, 0, 0.6)), fadeIn: 0.03, fadeOut: 0.001 });
      if (tg.vignette) S('vig', 'vfx', 'vignette', 0, limit, { strength: round3(clamp(0.3 * I, 0, 0.6)), fadeIn: 0.04, fadeOut: 0.001 });
      if (tg.confetti) S('conf', 'vfx', 'confetti', arrival * 0.3, 2.6, { origin: 'corners', count: Math.round(clamp(90 * I, 0, 140)) });
      if (tg.coinRain) S('coins', 'vfx', 'coinRain', arrival * 0.8, 2.2, { count: Math.round(clamp(34 * I, 0, 60)) });
      if (tg.sawdust) S('dust', 'vfx', 'sawdust', arrival * 0.6, 1.0, { target: 'sawmill', count: Math.round(clamp(20 * I, 0, 40)) });
      if (tg.logger && shiftOk(arrival * 0.6)) scenes.push({ id: 'c_log', track: 'actor', kind: 'logger', at: round3(arrival * 0.6), dur: 1.0, action: 'cheer', times: 3, height: 1.2, turns: 1, when: ending });
      if (tg.truckReact) S('bump', 'actor', 'truckReact', arrival * 0.9, 0.6, { action: 'bounce', times: 1, amount: round3(Math.min(TRUCK_REACT_MAX, 0.03 * Math.max(0.5, I))), target: 'all' });
      S('title', 'text', 'caption', arrival * 0.5, cta - arrival * 0.5 - 0.15, { text: title, pos: 'top', anim: 'stamp', bg: 'ribbon', size: 34, stroke: '#7d1517' });
      S('badge', 'text', 'caption', arrival + 0.1, cta - arrival - 0.3, { text: P.texts.badge, pos: 'bottom', anim: 'slide', bg: 'pill', size: 20 });
      if (tg.sfx) {
        S('cash1', 'sfx', 'sfx', arrival * 0.7, 0, { event: 'cash_collect' });
        S('cash2', 'sfx', 'sfx', arrival * 0.85, 0, { event: 'cash_collect' });
        S('horn', 'sfx', 'sfx', 0.1, 0, { event: 'plane_spawn', volume: 0.8 });
      }
      if (tg.stars) S('stars', 'vfx', 'stars', cta, 1.0, { count: 'auto' });
    } else if (ending === 'completed') { // playful
      if (tg.truckReact) {
        const amp = round3(Math.min(TRUCK_REACT_MAX, 0.035 * Math.max(0.5, I)));
        S('bounce1', 'actor', 'truckReact', arrival * 0.2, 0.7, { action: 'bounce', times: 2, amount: amp, target: 'all' });
        S('bounce2', 'actor', 'truckReact', arrival * 0.7, 0.6, { action: 'bounce', times: 2, amount: amp, target: 'all' });
        S('blink', 'vfx', 'glow', arrival * 0.2, 0.7, { target: 'screen-truck', blinks: 3, color: '#fff3b0', strength: round3(clamp(0.8 * I, 0, 1)) });
        S('rings', 'vfx', 'rings', arrival * 0.2, 0.9, { target: 'screen-truck', count: Math.max(1, Math.min(4, Math.round(2 * I))), color: '#ffe14d' });
      }
      if (tg.emoji) {
        const n = Math.max(1, Math.min(3, Math.round(3 * I)));
        const tg2 = ['screen-truck', 'logger', 'sawmill'];
        for (let j = 0; j < n && j < P.emoji.length; j++) S('emo' + j, 'vfx', 'bubble', arrival * (0.3 + 0.2 * j), 1.5, { target: tg2[j], emoji: P.emoji[j] });
      }
      if (tg.sawdust) S('dust', 'vfx', 'sawdust', arrival * 0.25, 1.2, { target: 'sawmill', count: Math.round(clamp(26 * I, 0, 40)) });
      if (tg.logger && shiftOk(arrival * 0.25)) scenes.push({ id: 'c_pop', track: 'actor', kind: 'logger', at: round3(arrival * 0.25), dur: 0.8, action: 'hop', times: 2, height: 0.8, when: ending });
      if (tg.confetti) S('conf', 'vfx', 'confetti', arrival * 0.3, 1.6, { origin: 'corners', count: Math.round(clamp(30 * I, 0, 140)) });
      S('title', 'text', 'caption', arrival * 0.3, cta - arrival * 0.3 - 0.15, { text: title, pos: 'top', anim: 'wobble', idle: 'wobble', bg: 'pill', size: 30 });
      if (tg.sfx) S('horn', 'sfx', 'sfx', arrival * 0.2, 0, { event: 'plane_spawn', volume: 0.8 });
    } else if (kind === 'celebration') { // timeout, calm palette, fewer confetti
      if (tg.tint) S('dusk', 'vfx', 'tint', 0, limit, { color: '#3a4a8a', blend: 'multiply', strength: round3(clamp(0.35 * I, 0, 0.6)), fadeIn: 0.04, fadeOut: 0.001 });
      if (tg.vignette) S('vig', 'vfx', 'vignette', 0, limit, { strength: round3(clamp(0.35 * I, 0, 0.6)), fadeIn: 0.04, fadeOut: 0.001 });
      if (tg.confetti) S('conf', 'vfx', 'confetti', arrival * 0.4, 1.5, { origin: 'corners', count: Math.round(clamp(12 * I, 0, 140)) });
      if (tg.sawdust) S('dust', 'vfx', 'sawdust', arrival * 0.5, 0.8, { target: 'sawmill', count: Math.round(clamp(10 * I, 0, 40)) });
      if (tg.sfx) S('move', 'sfx', 'sfx', arrival * 0.5, 0, { event: 'takeoff', volume: 0.6 });
      S('title', 'text', 'caption', arrival * 0.3, cta - arrival * 0.3 - 0.15, { text: title, pos: 'top', anim: 'slide', bg: 'pill', size: 24 });
      S('badge', 'text', 'caption', arrival + 0.1, cta - arrival - 0.3, { text: P.texts.badge, pos: 'bottom', anim: 'fade', bg: 'pill', size: 18 });
    } else { // playful timeout: the trucks react to waiting, in place
      if (tg.truckReact) {
        const amp = round3(Math.min(TRUCK_REACT_MAX, 0.03 * Math.max(0.5, I)));
        S('honk1', 'actor', 'truckReact', arrival * 0.4, 0.8, { action: 'honk', times: 2, amount: amp, target: 'all' });
        S('honk2', 'actor', 'truckReact', arrival * 1.0, 0.8, { action: 'honk', times: 2, amount: amp, target: 'all' });
        S('rings', 'vfx', 'rings', arrival * 0.4, 0.9, { target: 'screen-truck', count: Math.max(1, Math.min(4, Math.round(1.5 * I))), color: '#ffe14d' });
      }
      if (tg.emoji) S('emo0', 'vfx', 'bubble', arrival * 0.5, 1.5, { target: 'screen-truck', emoji: P.emoji[2] || '👍' });
      if (tg.zzz) S('zzz', 'vfx', 'zzz', arrival * 0.6, 1.6, { target: 'logger' });
      if (tg.sfx) { S('h1', 'sfx', 'sfx', arrival * 0.4, 0, { event: 'plane_spawn', volume: 0.8 }); S('h2', 'sfx', 'sfx', arrival * 1.0, 0, { event: 'plane_spawn', volume: 0.8 }); }
      S('title', 'text', 'caption', arrival * 0.3, cta - arrival * 0.3 - 0.15, { text: title, pos: 'top', anim: 'wobble', idle: 'wobble', bg: 'pill', size: 26 });
    }
    // end card = the CTA (pops in celebration, waves in with a bounce in playful)
    scenes.push({ id: `${ending[0]}_end`, track: 'endcard', kind: 'endcard', at: round3(cta), style: kind === 'celebration' ? 'pop' : 'drop', rays: kind === 'celebration' && ending === 'completed', when: ending, cash: 'earned', countUp: kind === 'celebration' ? 1.2 : 0.6 });
  }
  return { ...preset, outro: { ...(preset.outro || {}), scenes } };
}

// FUN: intro (swoop down from high over the island with a bouncy overshoot, roll, clouds, sun rays, bouncy title banner, sparkles,
// 'tap to play' hint) + outro (pull-back orbit, squash text, confetti / fireworks / star bursts / coin rain, end card 'fun').
// Camera blocks are relative to the gameplay camera (zoom, pan, roll, yaw) so they fit any level; effects are canvas 2D (src/runtime/fun_fx.js).
function expandFun(preset, level, P) {
  const I = P.intensity / 100, tg = P.toggles, H = P.introDuration, u = H / 3, land = Math.max(0.8, H - 0.6);
  const fx = (id, fxk, at, dur, extra = {}) => ({ id, track: 'vfx', kind: 'funfx', fx: fxk, at: round3(at), dur: round3(dur), ...extra });
  const n = (v, cap = 140) => Math.round(clamp(v * I, 1, cap));
  const intro = [
    { id: 'f_c0', track: 'camera', kind: 'pose', at: 0, dur: 0, zoom: 0.5, pan: [0.1, 0.32], roll: -9, yaw: 14 },
    { id: 'f_c1', track: 'camera', kind: 'gameplay', at: 0.1, dur: round3(land - 0.1), ease: 'outBack' },
    { id: 'f_t', track: 'text', kind: 'caption', at: 0.45, dur: round3(H - 0.45), text: P.texts.title, pos: 'top', y: 0.17, size: 38, anim: 'letters', bg: 'ribbon' },
    { id: 'f_h', track: 'text', kind: 'caption', at: round3(land - 0.2), dur: round3(H - land + 0.2), text: P.texts.hint, pos: 'bottom', y: 0.82, size: 26, anim: 'squash', bg: 'pill' },
    { id: 'f_hand', track: 'control', kind: 'handover', at: H },
  ];
  if (tg.clouds) intro.push(fx('f_cl', 'clouds', 0, 1.7 * u, { count: n(7, 12) }));
  if (tg.sunrays) intro.push(fx('f_sr', 'sunrays', 0.2, 2.2 * u));
  if (tg.sparkle) intro.push(fx('f_sp', 'sparkle', land - 0.3, 1.1, { count: n(16, 40) }));
  if (tg.confetti) intro.push(fx('f_cf', 'confetti', land - 0.1, 0.6, { count: n(30, 60) }));
  const T = P.totalDuration, arrival = P.cameraMove.duration ?? 2.2;
  const outro = [];
  for (const ending of ['completed', 'timeout']) {
    const w = { when: ending }, done = ending === 'completed';
    const lv = ctaDelayOf(level), cta = round3(arrival + (lv !== null ? lv : P.ctaDelay)), lim = Math.min(T, cta - 0.05);
    const F = (id, k, at, dur, ex) => { if (at < lim) outro.push({ ...fx(`${ending[0]}_${id}`, k, at, Math.min(dur, lim - at), ex), ...w }); };
    outro.push({ id: `${ending[0]}_cam`, track: 'camera', kind: 'pose', at: 0, dur: round3(arrival), ease: P.cameraMove.ease || 'inOutCubic', ...(done ? { zoom: 0.78, pan: [0, 0.06], roll: 2.5, yaw: 9 } : { zoom: 0.9, pan: [0, 0.03], roll: 0, yaw: 4 }), ...w });
    outro.push({ id: `${ending[0]}_title`, track: 'text', kind: 'caption', at: 0.15, dur: round3(cta - 0.25), text: done ? P.texts.completed : P.texts.timeout, pos: 'center', y: 0.4, size: done ? 44 : 34, anim: 'squash', bg: 'ribbon', ...w });
    if (done) {
      if (tg.stars) F('stars', 'stars', 0.1, 1.6, { count: n(24, 48) });
      if (tg.confetti) F('conf', 'confetti', 0.1, 2.0, { count: n(90) });
      if (tg.fireworks) F('fw', 'fireworks', 0.4, 1.8, { count: n(4, 8) });
      if (tg.coinRain) F('coins', 'coins', 0.8, 1.8, { count: n(30, 60) });
      if (tg.sparkle) F('sp', 'sparkle', 0.2, 2, { count: n(16, 40) });
    } else if (tg.sparkle) F('sp', 'sparkle', 0.3, 1.5, { count: n(8, 20) });
    outro.push({ id: `${ending[0]}_end`, track: 'endcard', kind: 'endcard', at: cta, style: 'fun', rays: done, cash: 'earned', countUp: 1.2, ...w });
  }
  return { ...preset, airport: true, intro: { ...(preset.intro || {}), handover: H, skippable: preset.intro?.skippable ?? true, scenes: intro }, outro: { ...(preset.outro || {}), scenes: outro } };
}

// FUN2 outro. Camera: a short anticipation (dip + roll), then a bouncy (outBack) flight to the PAOutroCamera pose of the level
// (layout.camera.outro: pos / rot / fov, per map), a zoom punch with a roll wobble, settle. At arrival the PAOutroCamera lists
// (hideOnReveal / showOnReveal; only nodes the map's graph has) are applied by one 'reveal' block. Level without the pose: a pull-back.
function outroFun2(level, P) {
  const I = P.intensity / 100, tg = P.toggles, T = P.totalDuration;
  const o = level && level.layout && level.layout.camera && level.layout.camera.outro;
  const pt = o && o.point && Array.isArray(o.point.pos) && Array.isArray(o.point.rot) ? o.point : null;
  const fov = (o && +o.fov) || 15, A0 = 0.3, A = round3(A0 + (P.cameraMove.duration ?? 1.3)), arr = A - 0.15;
  const ids = (l) => (Array.isArray(l) ? l : [l]).filter((x) => x && typeof x.node === 'string' && x.node).map((x) => x.node);
  const hide = ids(o && o.hideOnReveal), show = ids(o && o.showOnReveal);
  const fx = (id, k, at, dur, extra = {}) => ({ id, track: 'vfx', kind: 'funfx', fx: k, at: round3(at), dur: round3(dur), ...extra });
  const n = (v, cap = 140) => Math.round(clamp(v * I, 1, cap));
  const out = [];
  for (const ending of ['completed', 'timeout']) {
    const done = ending === 'completed', w = { when: ending }, e = ending[0];
    const lv = ctaDelayOf(level), cta = round3(A + (lv !== null ? lv : P.ctaDelay)), lim = Math.min(T, cta - 0.05);
    const add = (b) => { if (b.at < (b.track === 'endcard' ? Infinity : lim)) out.push({ ...b, ...w }); };
    const F = (id, k, at, dur, ex) => { if (at < lim) add(fx(`${e}_${id}`, k, at, Math.min(dur, lim - at), ex)); };
    const cam = (id, at, dur, ease, ex) => add({ id: `${e}_${id}`, track: 'camera', kind: 'pose', at: round3(at), dur: round3(dur), ease, ...ex });
    const abs = (extra) => (pt ? { pos: pt.pos, rot: pt.rot, fov: +(fov * (extra.k || 1)).toFixed(3), roll: extra.roll || 0 } : { zoom: 0.78 / (extra.k || 1), pan: [0, 0.06], roll: extra.roll || 0, yaw: 9 });
    if (done) {
      cam('c0', 0, A0, 'inOutCubic', { zoom: 1.12, pan: [0, -0.03], roll: -3, yaw: -5 });
      cam('c1', A0, A - A0, 'outBack', abs({}));
      cam('c2', A - 0.1, 0.3, 'outBack', abs({ k: 0.86, roll: -2.5 }));
      cam('c3', A + 0.2, 0.5, 'outBack', abs({ k: 0.96, roll: 1.6 }));
      cam('c4', A + 0.7, 0.7, 'inOutCubic', abs({}));
    } else cam('c1', 0, A, 'inOutCubic', abs({ k: 1 }));
    if (hide.length || show.length) add({ id: `${e}_rev`, track: 'actor', kind: 'reveal', at: round3(arr), dur: 0.05, hide, show });
    add({ id: `${e}_title`, track: 'text', kind: 'caption', at: done ? 0.35 : 0.2, dur: round3(cta - (done ? 0.45 : 0.3)), text: done ? P.texts.completed : P.texts.timeout, pos: 'center', y: done ? 0.2 : 0.4, size: done ? 46 : 34, anim: done ? 'letters' : 'squash', bg: 'ribbon' });
    if (done) {
      F('flash', 'flash', 0, 0.3, { count: 1 }); F('flash2', 'flash', arr, 0.35, { count: 1 });
      if (tg.sunrays) F('sr', 'sunrays', 0.2, 2.6);
      F('ring', 'rings', arr, 1.0, { count: 3 });
      if (tg.stars) { F('st1', 'stars', 0.5, 1.2, { count: n(24, 48) }); F('st2', 'stars', arr, 1.2, { count: n(24, 48) }); }
      if (tg.confetti) F('conf', 'confetti', 0.3, 2.4, { count: n(100) });
      if (tg.fireworks) F('fw', 'fireworks', 0.9, 2.2, { count: n(5, 8) });
      if (tg.coinRain) F('coins', 'coins', 1.0, 2.0, { count: n(36, 60) });
      if (tg.sparkle) F('sp', 'sparkle', 0.8, 2.4, { count: n(20, 40) });
    } else {
      F('ring', 'rings', arr, 0.9, { count: 2 });
      if (tg.sparkle) F('sp', 'sparkle', 0.3, 1.8, { count: n(8, 20) });
    }
    add({ id: `${e}_end`, track: 'endcard', kind: 'endcard', at: cta, style: 'fun', rays: done, cash: 'earned', countUp: 1.2 });
  }
  return out;
}

// FUN3 outro "Toàn cảnh": anticipation dip, a bouncy (outBack) pull-back that frames the whole map (camera block `frame: 'all'`, the runtime
// fits the bounds of the layout in the live aspect, so every map gets its own framing), then a slow orbit (yaw -15 -> +15) while rings
// pulse on the beat (`beat` fx), fireworks / confetti / stars / banknotes / sparkles play and the banner letters bounce. Pure of time.
function outroFun3(level, P) {
  const I = P.intensity / 100, tg = P.toggles, T = P.totalDuration, A0 = 0.3, A = round3(A0 + (P.cameraMove.duration ?? 1.8)), arr = A - 0.2;
  const fx = (id, k, at, dur, extra = {}) => ({ id, track: 'vfx', kind: 'funfx', fx: k, at: round3(at), dur: round3(dur), ...extra });
  const n = (v, cap = 140) => Math.round(clamp(v * I, 1, cap));
  const out = [];
  for (const ending of ['completed', 'timeout']) {
    const done = ending === 'completed', w = { when: ending }, e = ending[0];
    const lv = ctaDelayOf(level), cta = round3(A + (lv !== null ? lv : P.ctaDelay)), lim = Math.min(T, cta - 0.05);
    const add = (b) => { if (b.at < (b.track === 'endcard' ? Infinity : lim)) out.push({ ...b, ...w }); };
    const F = (id, k, at, dur, ex) => { if (at < lim) add(fx(`${e}_${id}`, k, at, Math.min(dur, lim - at), ex)); };
    const cam = (id, at, dur, ease, ex) => add({ id: `${e}_${id}`, track: 'camera', kind: 'pose', at: round3(at), dur: round3(dur), ease, ...ex });
    if (done) {
      cam('c0', 0, A0, 'inOutCubic', { zoom: 1.1, pan: [0, -0.03], roll: -2.5, yaw: -4 });
      cam('c1', A0, A - A0, 'outBack', { frame: 'all', yaw: -15, roll: 1.5 });
      cam('c2', A, cta - A + 0.2, 'inOutSine', { frame: 'all', yaw: 15, roll: -1.5 });
    } else {
      cam('c1', 0, A, 'inOutCubic', { frame: 'all', yaw: -8, roll: 0 });
      cam('c2', A, cta - A + 0.2, 'inOutSine', { frame: 'all', yaw: 8, roll: 0 });
    }
    add({ id: `${e}_title`, track: 'text', kind: 'caption', at: done ? 0.35 : 0.2, dur: round3(cta - (done ? 0.45 : 0.3)), text: done ? P.texts.completed : P.texts.timeout, pos: 'center', y: done ? 0.16 : 0.4, size: done ? 46 : 34, anim: done ? 'letters' : 'squash', bg: 'ribbon' });
    if (done) {
      F('flash', 'flash', 0, 0.3, { count: 1 }); F('flash2', 'flash', arr, 0.35, { count: 1 });
      if (tg.sunrays) F('sr', 'sunrays', 0.15, 3.2);
      F('ring', 'rings', arr, 1.0, { count: 3 });
      F('beat', 'beat', arr, Math.max(0.6, lim - arr), { count: 4 });
      if (tg.stars) { F('st1', 'stars', 0.4, 1.2, { count: n(24, 48) }); F('st2', 'stars', arr + 0.3, 1.4, { count: n(24, 48) }); }
      if (tg.confetti) { F('conf', 'confetti', 0.25, 2.6, { count: n(110) }); F('conf2', 'confetti', arr + 0.4, 1.8, { count: n(60) }); }
      if (tg.fireworks) F('fw', 'fireworks', 0.8, 3, { count: n(7, 10) });
      if (tg.coinRain) F('coins', 'coins', 0.9, 2.8, { count: n(40, 60) });
      if (tg.sparkle) F('sp', 'sparkle', 0.7, 3, { count: n(24, 40) });
    } else {
      F('ring', 'rings', arr, 0.9, { count: 2 });
      if (tg.sparkle) F('sp', 'sparkle', 0.3, 2, { count: n(8, 20) });
    }
    add({ id: `${e}_end`, track: 'endcard', kind: 'endcard', at: cta, style: 'fun', rays: done, cash: 'earned', countUp: 1.2 });
  }
  return out;
}

function round3(v) { return Math.round(v * 1000) / 1000; }

// Preflight helpers (sequence_check.js): the CTA time and the outro limit of a preset (after expansion).
export function outroMaxOf(preset) {
  const m = preset && preset.fx && preset.fx.params && typeof preset.fx.params.maxOutro === 'number' ? preset.fx.params.maxOutro : OUTRO_MAX_DEFAULT;
  return Math.max(1, m);
}
