// Studio level: normalize / serialize / default (CONTRACTS §1, §2). Pure, no DOM, no THREE.
// SHELL (ThoMoc): gameplay-neutral part only. The gameplay's own normalizeLevel / defaultLevel live in its descriptor
// (src/games/<id>/index.js); it may call normalizeCommon(level) to get the studio fields every tab reads.
import { PACING_DEFAULTS, JUICE_DEFAULTS, GOAL_DEFAULTS, UI_STRING_DEFAULTS, GOAL_KINDS } from './schema.js';
import { normalizeIntroOutro } from './introoutro.js'; // INTROOUTRO (CONTRACTS_V3): level.introOutro

export const SCHEMA = 'lumbercity.level/2';
export const SCHEMA_V1 = 'lumbercity.level/1';

const AD_DEFAULTS = { storeUrlIos: '', storeUrlAndroid: '', ctaText: 'Play now', autoEndCardOnTimer: true, showTutorial: true };

// elementIds from CONTRACTS §1. Order = order written into layouts.
export const HUD_IDS = ['money', 'unlock.0', 'unlock.1', 'unlock.2', 'unlock.3', 'unlock.4', 'dispatch', 'hand', 'tutorialText', 'timer', 'endcard', 'cta', 'taskBar'];

// Default HUD anchors. Portrait is the authored orientation (scene reference canvas 886x1920).
const PORTRAIT_HUD = {
  money: [0.05, 0.04], timer: [0.95, 0.04], 'unlock.0': [0.5, 0.22], 'unlock.1': [0.5, 0.3], 'unlock.2': [0.5, 0.38],
  'unlock.3': [0.5, 0.46], 'unlock.4': [0.5, 0.54], tutorialText: [0.5, 0.62], hand: [0.5, 0.7], cta: [0.5, 0.78],
  dispatch: [0.5, 0.88], endcard: [0.5, 0.5], taskBar: [0.5, 0.19],
};
const LANDSCAPE_HUD = {
  money: [0.04, 0.06], timer: [0.96, 0.06], 'unlock.0': [0.1, 0.85], 'unlock.1': [0.28, 0.85], 'unlock.2': [0.46, 0.85],
  'unlock.3': [0.64, 0.85], 'unlock.4': [0.82, 0.85], tutorialText: [0.5, 0.42], hand: [0.5, 0.6], cta: [0.5, 0.7],
  dispatch: [0.9, 0.7], endcard: [0.5, 0.5], taskBar: [0.5, 0.14],
};

// Ground point the gameplay camera looks at: ray from camera pos along its pitch hits y=0.
// Unity euler rot[0] is pitch (x). Falls back to the camera xz when the camera does not look down.
function gameplayFocus(cam) {
  const [px, py, pz] = cam.pos;
  const a = (cam.rot?.[0] || 0) * Math.PI / 180;
  if (Math.sin(a) <= 1e-6) return [px, pz];
  const distance = py / Math.tan(a);
  const yaw = (cam.rot?.[1] || 0) * Math.PI / 180;
  return [+(px + Math.sin(yaw) * distance).toFixed(3), +(pz + Math.cos(yaw) * distance).toFixed(3)];
}

// defaultLayouts(level) -> {portrait, landscape}, each {orthoSize, focus:[x,z], hud:{id:{anchor,offset,scale,visible}}}
export function defaultLayouts(level) {
  const cam = level?.view?.camera?.gameplay || { pos: [0, 0, 0], rot: [90, 0, 0], orthographicSize: 20 };
  const focus = gameplayFocus(cam);
  const orthoSize = cam.orthographicSize || 20;
  const mk = (table) => {
    const hud = {};
    for (const id of HUD_IDS) hud[id] = { anchor: table[id], offset: [0, 0], scale: 1, visible: true };
    return { orthoSize, focus: [...focus], hud };
  };
  return { portrait: mk(PORTRAIT_HUD), landscape: mk(LANDSCAPE_HUD) };
}

// Numeric strings in config become numbers (type fix); other values untouched.
function fixConfigTypes(cfg) {
  for (const k of Object.keys(cfg)) {
    const v = cfg[k];
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) cfg[k] = Number(v);
    else if (v && typeof v === 'object' && !Array.isArray(v)) fixConfigTypes(v);
  }
  return cfg;
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// Fills missing keys of `obj` from `defs` (deep for plain objects). Existing keys and their order are kept.
function fill(obj, defs) {
  const out = isObj(obj) ? obj : {};
  for (const k of Object.keys(defs)) {
    if (!(k in out) || out[k] === undefined) out[k] = JSON.parse(JSON.stringify(defs[k]));
    else if (isObj(defs[k]) && isObj(out[k])) fill(out[k], defs[k]);
  }
  return out;
}

// Default tutorial: none until the gameplay supplies steps (descriptor.tutorialSteps).
export function defaultTutorial(level) {
  return { enabled: level?.config?.ad?.showTutorial !== false, steps: [] };
}

function upgradeV2(level) {
  const c = level.config;
  level.sceneOverrides = isObj(level.sceneOverrides) ? level.sceneOverrides : {};
  level.addedNodes = Array.isArray(level.addedNodes) ? level.addedNodes : [];
  level.pacing = fill(level.pacing, PACING_DEFAULTS);
  level.juice = fill(level.juice, JUICE_DEFAULTS);
  // AUDIO (CONTRACTS_V3, docs/AUDIO.md): level.audio is optional (only what the user changed); defaults are applied at
  // read time by src/shared/audio.js effectiveAudio, so a level without it serialises unchanged. A non-object is dropped.
  if ('taskBar' in level) level.taskBar = normalizeTaskBar(level.taskBar);
  if ('audio' in level && (!level.audio || typeof level.audio !== 'object' || Array.isArray(level.audio))) delete level.audio;
  level.introOutro = normalizeIntroOutro(level.introOutro); // INTROOUTRO (docs/INTROOUTRO.md): active preset + level presets
  const goalDef = { ...GOAL_DEFAULTS, kind: c.ad?.endOnAllUnlocks === false ? 'timer' : 'allUnlocks' };
  level.goal = fill(level.goal, goalDef);
  if (!GOAL_KINDS.includes(level.goal.kind)) level.goal.kind = goalDef.kind;
  { const pg = level.introOutro.presets[level.introOutro.active]?.goal; if (isObj(pg) && GOAL_KINDS.includes(pg.kind)) level.goal = { ...level.goal, ...pg }; } // OUTRO_UPGRADE: the active preset may require a goal (e.g. {kind:'taskBar'})
  if (!isObj(level.tutorial)) level.tutorial = defaultTutorial(level);
  else {
    if (typeof level.tutorial.enabled !== 'boolean') level.tutorial.enabled = c.ad?.showTutorial !== false;
    if (!Array.isArray(level.tutorial.steps)) level.tutorial.steps = defaultTutorial(level).steps;
  }
  level.ui = fill(level.ui, { theme: 'lumber_classic', strings: { ...UI_STRING_DEFAULTS, cta: c.ad?.ctaText || UI_STRING_DEFAULTS.cta }, overrides: {} }); // overrides: UI editor style patches (owner UI), kept as is
  if (typeof level.ui.unlockBelowTruck !== 'boolean') level.ui.unlockBelowTruck = true; // unlock pill under the truck button until affordable (absent = ON, also for old projects)
  return level;
}

// TASKBAR (docs/TASKBAR.md): level.taskBar = { enabled, totalSlots, tasks:[{id,kind:'earn'|'trucks'|'unlock',target,reward,cta,text}] }.
// Optional: a level without the key stays without it (only a present key is normalised); Map_4 data sets it.
export const TASK_KINDS = ['earn', 'trucks', 'unlock'];
export const defaultTaskBar = () => ({
  enabled: false, totalSlots: 9,
  tasks: [
    { id: 'earn', kind: 'earn', target: 500, reward: 100, cta: false, text: '' },
    { id: 'trucks', kind: 'trucks', target: 3, reward: 150, cta: false, text: '' },
    { id: 'unlock', kind: 'unlock', target: 1, reward: 200, cta: true, text: '' },
  ],
  repeat: { enabled: true, targetMult: 1.5, rewardMult: 1.25 }, // endless queue: task i uses base i % n, cycle floor(i / n)
  milestones: [{ at: 3, reward: 300 }, { at: 6, reward: 600 }, { at: 9, reward: 1000 }], // paid once when `at` tasks are completed
});
export function normalizeTaskBar(tb) {
  const d = defaultTaskBar();
  const o = isObj(tb) ? tb : {};
  const num = (v, f) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(0, Number(v)) : f);
  const src = Array.isArray(o.tasks) ? o.tasks : d.tasks;
  const r = isObj(o.repeat) ? o.repeat : {};
  const mult = (v, f) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(1, Number(v)) : f);
  const ms = Array.isArray(o.milestones) ? o.milestones.filter(isObj).map((m) => ({ at: Math.max(1, Math.floor(num(m.at, 1))), reward: num(m.reward, 0) })).sort((a, b) => a.at - b.at) : d.milestones;
  return {
    enabled: o.enabled === true,
    totalSlots: Math.floor(num(o.totalSlots, d.totalSlots)),
    tasks: src.filter(isObj).map((t, i) => {
      const kind = TASK_KINDS.includes(t.kind) ? t.kind : 'earn';
      const f = d.tasks.find((x) => x.kind === kind);
      return { id: typeof t.id === 'string' && t.id ? t.id : `${kind}${i}`, kind, target: num(t.target, f.target), reward: num(t.reward, f.reward), cta: t.cta === true, text: typeof t.text === 'string' ? t.text : '' };
    }),
    repeat: { enabled: r.enabled === undefined ? d.repeat.enabled : r.enabled === true, targetMult: mult(r.targetMult, d.repeat.targetMult), rewardMult: mult(r.rewardMult, d.repeat.rewardMult) },
    milestones: ms,
    ...(typeof o.secondText === 'string' && o.secondText ? { secondText: o.secondText } : {}), // 2nd card's one line of text; absent/empty = i18n 'taskbar.second'
  };
}

// AUTO CTA: level.config.ad.autoCta, read-time sanitiser (absent = everything off, so old levels serialise unchanged).
// { clicks: N taps (0 = off), onUnlock: { slot, machine, forklift (any) ; slot1/slot2/machine1/machine2 (that one only) }, earnedCash: X earned (0 = off; starting cash excluded), afterSeconds: sim seconds (0 = off) }
export function autoCtaOf(level) {
  const a = level?.config?.ad?.autoCta;
  const o = isObj(a) ? a : {};
  const u = isObj(o.onUnlock) ? o.onUnlock : {};
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  return { clicks: n(o.clicks), onUnlock: { slot: u.slot === true, machine: u.machine === true, forklift: u.forklift === true, slot1: u.slot1 === true, slot2: u.slot2 === true, machine1: u.machine1 === true, machine2: u.machine2 === true }, earnedCash: n(o.earnedCash), afterSeconds: n(o.afterSeconds) };
}

// normalizeCommon(json, {name}) -> level with the studio fields (schema, config.ad, view.layouts, sceneOverrides, addedNodes,
// pacing, juice, introOutro, goal, tutorial, ui). Never mutates the input; existing values are kept. Gameplay keys pass through.
export function normalizeCommon(json, { name: defName = 'ThoMoc' } = {}) {
  const src = typeof json === 'string' ? JSON.parse(json) : json;
  const input = JSON.parse(JSON.stringify(src || {}));
  const { schema, name, ...rest } = input;
  const level = { schema: schema || SCHEMA, name: name || defName, ...rest }; // a gameplay schema (e.g. thomoc.airport/1) is kept
  level.config = fixConfigTypes(level.config || {});
  level.config.ad = Object.assign({ ...AD_DEFAULTS }, level.config.ad || {});
  level.view = level.view || {};
  level.view.layouts = level.view.layouts || defaultLayouts(level);
  return upgradeV2(level);
}

// serializeLevel(level) -> string, stable key order = object key order (CONTRACTS §2).
export function serializeLevel(level) {
  return JSON.stringify(level, null, 1);
}

// parseLevel(text) -> level (common fields normalised; the gameplay's normalizeLevel runs in runtime_api.normalizeLevel).
export function parseLevel(text) {
  return normalizeCommon(JSON.parse(text));
}
