// level.introOutro (owner INTROOUTRO, docs/INTROOUTRO.md, CONTRACTS_V3): which intro/outro preset a level plays and the
// level's own (edited / duplicated) presets. Pure: no DOM, no THREE, no preset data (the built-in presets live in
// data/presets/*.json and are registered by src/runtime/sequence_presets.js in the studio / exporter / tests; an exported
// ad carries the active preset inside its level, so the runtime never needs the registry).
//   introOutro = { active: <presetId>, presets: { <id>: preset } }
//   preset     = { id, name:{vi,en}, desc:{vi,en}, look:{bg, fg, icon}, intro:{handover, skippable, scenes:[block]},
//                  outro:{scenes:[block]}, strings:{ 'endcard.title.completed':{vi,en}, 'endcard.title.timer':{vi,en}, cta:{vi,en} } }
//   block      = { id, track, kind, at, dur, when?, ...params }  (tracks/kinds: TRACKS below)
import { expandOutroFx } from './outrofx.js'; // OUTROFX: parametric outro presets (fx -> outro.scenes)

export const DEFAULT_PRESET = 'wake';
export const BUILTIN_IDS = ['airport', 'fun', 'fun2', 'fun3', 'wake', 'race', 'unity', 'celebration', 'playful', 'river_celebration', 'river_playful', 'river_fun', 'river_build']; // RIVER_OUTRO + UIIO-R7: river presets // OUTROFX: the two parametric outros

// UIIO-R7: keeps the entries of the level's gameplay: a river preset (a `river` block) only in river levels, sawmill presets only
// in the other levels. entries: [{id, preset}] (preset may be null: dropped).
export function forGameplay(level, entries) {
  const river = !!(level && level.gameplay === 'river');
  const airport = !!(level && level.gameplay === 'airport'); // EDITOR: only airport presets (perspective camera) in airport levels
  return entries.filter((x) => x && x.preset && !!x.preset.river === river && (!airport || !!x.preset.airport));
}

// track -> kinds (editor palette order). Unknown kinds are ignored by the runtime and reported by preflight.
export const TRACKS = {
  camera: ['shot', 'pose', 'point', 'follow', 'gameplay', 'shake', 'punch'],
  text: ['caption', 'countdown'],
  actor: ['logger', 'truck', 'forklift', 'machine', 'truckReact', 'cheer', 'reveal'], // FUN2: reveal = hide / show map nodes (PAOutroCamera lists) // RIVER_OUTRO: cheer = worker hops in place (river) // OUTROFX: truckReact = cab bounce only (<= 5 cm, back to 0)
  vfx: ['confetti', 'coinRain', 'sawdust', 'spotlight', 'vignette', 'tint', 'pointer', 'zzz', 'stars', 'flash', 'speedlines', 'glow', 'rings', 'bubble', 'emoji', 'funfx'], // RIVER_OUTRO: emoji = text bubbles over the worker
  sfx: ['sfx'],
  control: ['handover'],
  endcard: ['endcard'],
};
export const TRACK_IDS = Object.keys(TRACKS);
export const KIND_TRACK = Object.fromEntries(Object.entries(TRACKS).flatMap(([t, ks]) => ks.map((k) => [k, t])));

// built-in presets registered by the host (src/runtime/sequence_presets.js); exported ads carry their preset in the level
const REG = {};
export function registerPresets(map) { Object.assign(REG, map || {}); return REG; }
export const presetRegistry = () => REG;

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// normalizeIntroOutro(io) -> {active, presets}. Keeps presets as they are (merge-patch friendly); only fixes the shape.
export function normalizeIntroOutro(io) {
  const out = isObj(io) ? io : {};
  if (typeof out.active !== 'string' || !out.active) out.active = DEFAULT_PRESET;
  out.presets = isObj(out.presets) ? out.presets : {};
  for (const k of Object.keys(out.presets)) if (!isObj(out.presets[k])) delete out.presets[k];
  return out;
}

// Preset lookup: the level's own copy wins over the registry (built-ins). null when unknown.
export function resolvePreset(level, registry = REG, id = null) {
  const io = level && level.introOutro;
  const pid = id || (io && io.active) || DEFAULT_PRESET;
  const own = io && io.presets && io.presets[pid];
  // OUTROFX: a parametric preset (fx) is expanded here, so every reader (runtime, preflight, editor, export) sees the same scenes
  const b = registry && registry[pid];
  // a saved copy made before the built-in listed fx.removed inherits it (once; an explicit own list wins)
  if (isObj(own) && (own.intro || own.outro)) return expandOutroFx({ id: pid, ...own, ...(isObj(own.fx) && own.fx.removed === undefined && b && b.fx && b.fx.removed ? { fx: { ...own.fx, removed: b.fx.removed } } : {}) }, level);
  const r = b ? expandOutroFx({ ...b, id: pid }, level) : null;
  // EDITOR: an airport level never plays a sawmill preset (ortho shots): the active id falls back to the airport preset
  if (level && level.gameplay === 'airport' && !id && (!r || !r.airport) && pid !== 'airport') return resolvePreset(level, registry, 'airport');
  return r;
}

// Intro time (s) at which control is handed over: the 'handover' block, else intro.handover, else 4 (Unity 3 + 1).
export function handoverOf(preset) {
  if (!preset || !preset.intro) return null;
  const b = (preset.intro.scenes || []).find((x) => x && x.kind === 'handover');
  const h = b ? +b.at : +preset.intro.handover;
  return Number.isFinite(h) ? Math.max(0, h) : 4;
}

// The level the SIM runs for a preset: the sim's intro window (view.camera.intro introTime + moveBackTime: tutorial
// target / hand, bot wait, phase 'intro') ends exactly at the preset's handover. Taps are accepted during the intro anyway.
export function simLevelFor(level, preset) {
  const h = handoverOf(preset);
  if (h === null || !level || !level.view || !level.view.camera) return level;
  const cam = level.view.camera;
  return { ...level, view: { ...level.view, camera: { ...cam, intro: { ...(cam.intro || {}), introTime: h, moveBackTime: 0 } } } };
}

// Level with only the active preset materialised (exports: the ad needs no registry and ships only what it uses).
export function shipIntroOutro(level, registry = REG) {
  if (!level) return level;
  const p = resolvePreset(level, registry);
  if (!p) return level;
  const { id, ...rest } = p;
  return { ...level, introOutro: { active: id, presets: { [id]: rest } } };
}

// Localised text of a {vi, en} object (or a plain string); `lang` falls back to en, then vi.
export function textOf(t, lang = 'en') {
  if (t == null) return '';
  if (typeof t === 'string') return t;
  return t[lang] ?? t.en ?? t.vi ?? '';
}
