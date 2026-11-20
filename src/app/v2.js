// SHELL adapter over the V2 modules of other owners (CONTRACTS_V2). Every import of another agent's V2 API goes through
// here, so the shell keeps working while those modules are missing or still growing:
//   lc-optional:<name> resolves to the real module when it exists, else to src/app/_stubs_v2/<name>.js (build_plugins.mjs).
import * as Shared from '../shared/index.js';
import * as ProjectReal from 'lc-optional:shared/project';
import * as SchemaMod from 'lc-optional:shared/schema';
import * as SceneMod from 'lc-optional:scene';
import * as UIEditorMod from 'lc-optional:ui_editor';
import * as PreflightMod from 'lc-optional:preflight';
import * as IntroOutroMod from 'lc-optional:introoutro'; // INTROOUTRO (CONTRACTS_V3): tab Mở đầu & Kết
import * as AudioLabMod from 'lc-optional:audio_lab'; // AUDIO (CONTRACTS_V3): tab Âm thanh + Preview audio options
import * as Fallback from './_stubs_v2/shared_project.js';
import templateFiles from 'virtual:lc-templates';

const pick = (mod, name, fb) => (mod && typeof mod[name] === 'function' ? mod[name] : fb);
const clone = (x) => JSON.parse(JSON.stringify(x));

export const real = {
  project: !ProjectReal.__stub, schema: !SchemaMod.__stub, scene: !!SceneMod.SceneWorkspace,
  uiEditor: !!UIEditorMod.UIEditorWorkspace, preflight: typeof PreflightMod.preflight === 'function',
  pacing: typeof Shared.pacingReport === 'function' || typeof ProjectReal.pacingReport === 'function',
};

export const PROJECT_SCHEMA = 'lumbercity.project/2';
export const applyMergePatch = pick(ProjectReal, 'applyMergePatch', Fallback.applyMergePatch);
export const diffPatch = pick(ProjectReal, 'diffPatch', Fallback.diffPatch);
export const resolveVariant = pick(ProjectReal, 'resolveVariant', Fallback.resolveVariant);
const projectFromLevelImpl = pick(ProjectReal, 'projectFromLevel', Fallback.projectFromLevel);
const normalizeProjectImpl = pick(ProjectReal, 'normalizeProject', Fallback.normalizeProject);
export const normalizeLevel = pick(Shared, 'normalizeLevel', (x) => x);

// Project normalisation used by the store on every load/create. Always idempotent (deep-equal after reload).
export function normalizeProject(p) {
  const out = normalizeProjectImpl(clone(p));
  out.schema = out.schema || PROJECT_SCHEMA;
  out.id = out.id || newId('p');
  out.name = out.name || (out.base && out.base.name) || 'ThoMoc';
  out.themes = out.themes || {};
  out.variants = (out.variants || []).map((v, i) => ({ ...v, id: v.id || newId('v'), name: v.name || `Variant ${i + 1}`,
    color: v.color || VARIANT_COLORS[i % VARIANT_COLORS.length], description: v.description || '', patch: v.patch || {} }));
  if (out.activeVariant && !out.variants.some((v) => v.id === out.activeVariant)) out.activeVariant = null;
  out.activeVariant = out.activeVariant ?? null;
  out.meta = out.meta || { notes: '' };
  return out;
}

export function projectFromLevel(level, template = 'custom') {
  const now = new Date().toISOString();
  return normalizeProject({ ...projectFromLevelImpl(normalizeLevel(level), template), id: newId('p'), createdAt: now, updatedAt: now });
}

export const VARIANT_COLORS = ['#46e6ff', '#ffb41f', '#38e58f', '#ff5470', '#7c6bff', '#5aa9ff', '#ff8ad8', '#c3f73a'];
export function newId(prefix) { return prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7); }

// ---------- templates ----------
function builtinTemplates() {
  const def = projectFromLevelImpl(Shared.defaultLevel(), 'thomoc_map1'); // only when data/templates is empty
  def.name = 'ThoMoc Map_1';
  return [{ id: 'thomoc_map1', project: def, thumb: null, builtin: true }];
}

export const TEMPLATES = (templateFiles && templateFiles.length ? templateFiles : builtinTemplates()).map((x) => {
  const p = normalizeProject(x.project);
  return { id: x.id, name: p.name, description: (p.meta && (p.meta.description || p.meta.notes)) || '', project: p, thumb: x.thumb || null };
}).sort((a, b) => (a.id === 'thomoc_map1' ? -1 : b.id === 'thomoc_map1' ? 1 : a.id.localeCompare(b.id)));

// GAMEPLAY REGISTRY: English label of the level's gameplay for badges (null when the id is not registered).
export function gameplayOf(level) { try { return Shared.getGameplay(level); } catch { return null; } }
export function templateById(id) { return TEMPLATES.find((x) => x.id === id) || null; }

// "Unity original" reference level for per-field reset.
let unityRef = null;
export function unityLevel() {
  if (!unityRef) {
    unityRef = normalizeLevel(Shared.defaultLevel()); // the gameplay's Unity-faithful default (airport: Map4AirportConfig values)
  }
  return unityRef;
}

// ---------- pacing (CONTRACTS_V2 §2) ----------
// Headless run of the real sim + bot; events are always recorded (Timeline lanes). Numbers come from GAMEPLAY's
// pacingReport when it exists, else from this measurement.
const VISIBLE = new Set(['plane_spawn', 'plane_park', 'plane_dispatch', 'plane_at_gate', 'fuel_start', 'fuel_done', 'board_start', 'board_done', 'cash_spawn', 'cash_collect', 'takeoff', 'tree.chop', 'tree.fell', 'logs.picked', 'logs.delivered', 'forklift.load', 'forklift.unload', 'machine.log',
  'machine.finalize', 'truck.ready', 'truck.parked', 'truck.dispatched', 'cash', 'cash.gain', 'unlock', 'tutorial', 'tutorial.step',
  'item.launch', 'item.land', 'order.ready', 'order.collected', 'end']);
const memo = new WeakMap();

export function measurePacing(level) {
  if (memo.has(level)) return memo.get(level);
  const realFn = Shared.pacingReport || ProjectReal.pacingReport;
  const out = { events: [], gaps: [], duration: 0, firstTap: null, firstCash: null, firstUnlock: null, firstCta: null, bottleneck: null, steps: [], error: null, source: 'shell' };
  try { // SHELL: always measured with the real sim + bot; the gameplay report (below) overrides the numbers it has
    const sim = Shared.createSim(level, { seed: 1 });
    const bot = Shared.createBot(level);
    const cap = Math.min(600, Math.max(30, Number(level.config && level.config.playableDuration) || 120) + 15);
    let guard = 0;
    while (!sim.done && sim.t < cap && guard++ < 40000) {
      bot(sim);
      sim.step();
      for (const e of sim.drainEvents()) out.events.push(e);
    }
    out.duration = sim.t;
    const ev = out.events;
    const first = (fn) => { const e = ev.find(fn); return e ? e.t : null; };
    out.firstTap = first((e) => e.type === 'unlock' || e.type === 'truck.dispatched' || e.type === 'plane_dispatch');
    out.firstCash = first((e) => e.type === 'cash' || e.type === 'cash.gain' || e.type === 'cash_collect');
    out.firstUnlock = first((e) => e.type === 'unlock' && e.cost > 0);
    const ctaAfter = level.goal && Number(level.goal.ctaAfter);
    const endT = first((e) => e.type === 'end');
    out.firstCta = Number.isFinite(ctaAfter) && ctaAfter > 0 ? Math.min(ctaAfter, endT ?? Infinity) : endT;
    // idle gaps: nothing visible happens for > 3 s after the first tap
    let last = out.firstTap ?? 0;
    for (const e of ev) {
      if (!VISIBLE.has(e.type) || e.t < last) continue;
      if (e.t - last > 3) out.gaps.push({ t0: last, t1: e.t, dt: +(e.t - last).toFixed(2) });
      last = e.t;
    }
    if (out.gaps.length) out.bottleneck = out.gaps.reduce((a, b) => (b.dt > a.dt ? b : a));
    out.steps = [['firstTap', out.firstTap], ['firstCash', out.firstCash], ['firstUnlock', out.firstUnlock], ['firstCta', out.firstCta]]
      .filter(([, t]) => t != null).map(([name, t], i, a) => ({ name, t, dt: i ? +(t - a[i - 1][1]).toFixed(2) : t }));
  } catch (e) {
    out.error = String((e && e.message) || e);
  }
  if (typeof realFn === 'function') {
    try {
      const r = realFn(level, { keepEvents: true });
      if (r) {
        out.source = 'gameplay';
        for (const k of ['firstCash', 'firstUnlock', 'firstCta', 'firstTap', 'firstCashFromTap']) if (typeof r[k] === 'number') out[k] = r[k];
        if (Array.isArray(r.steps)) out.steps = r.steps;
        if (Array.isArray(r.events) && r.events.length) out.events = r.events;
        if (typeof r.duration === 'number') out.duration = r.duration;
        if (Array.isArray(r.gaps)) out.gaps = r.gaps;
        out.maxGap = r.maxGap || null;
        out.bottleneck = r.bottleneck || null;
        out.report = r;
      }
    } catch (e) { out.error = out.error || String((e && e.message) || e); }
  }
  const mg = out.maxGap || (out.source === 'shell' ? out.bottleneck : null);
  out.maxGapDt = mg ? mg.dt : 0;
  memo.set(level, out);
  return out;
}

// Pacing targets (CONTRACTS_V2 §2 / §6): good / bad colouring in Gameplay, Timeline, Variants.
export const PACING_TARGETS = { firstCash: 15, firstUnlock: 30, firstCta: 120, gap: 3, maxFirstRewardSec: 20 };
export function grade(kind, v, level) {
  if (v == null) return 'bad';
  const lim = kind === 'firstCash' ? Number(level && level.pacing && level.pacing.maxFirstRewardSec) || PACING_TARGETS.firstCash
    : kind === 'gap' ? Number(level && level.pacing && level.pacing.idleGapMax) || PACING_TARGETS.gap : PACING_TARGETS[kind];
  if (!lim) return 'ok';
  return v <= lim * 0.75 ? 'good' : v <= lim ? 'ok' : 'bad';
}

// ---------- preflight ----------
// [{severity:'error'|'warn'|'info', code, message, message_vi?, message_en?, ref}]
export function runPreflight(project, variantId, level) {
  if (real.preflight) {
    try {
      const r = PreflightMod.preflight(project, variantId, { network: (globalThis.__studio && globalThis.__studio.ui && globalThis.__studio.ui.net) || 'generic' }); // BUILD hook (docs/SHELL.md services.preflight)
      if (Array.isArray(r)) return r.map((x) => ({ ...x, severity: x.severity === 'warning' ? 'warn' : x.severity }));
    } catch (e) {
      return [{ severity: 'error', code: 'preflight.crash', message: String((e && e.message) || e), ref: null }];
    }
  }
  const issues = (Shared.validateLevel(level) || []).map((i) => ({ ...i }));
  const p = measurePacing(level);
  const lim = Number(level.pacing && level.pacing.maxFirstRewardSec) || PACING_TARGETS.maxFirstRewardSec;
  if (p.firstCash == null) issues.push({ severity: 'error', code: 'pacing.no_reward', message: 'No cash is earned in the session', ref: { kind: 'pacing', id: 'firstCash' } });
  else if (p.firstCash > lim) issues.push({ severity: 'warn', code: 'pacing.slow_first_reward', message: `First reward at ${p.firstCash.toFixed(1)} s (target ≤ ${lim} s)`, ref: { kind: 'pacing', id: 'firstCash' } });
  const gapMax = Number(level.pacing && level.pacing.idleGapMax) || PACING_TARGETS.gap;
  if (p.maxGapDt > gapMax) issues.push({ severity: 'warn', code: 'pacing.idle_gap', message: `Idle gap of ${p.maxGapDt} s before the first cash (target ≤ ${gapMax} s)`, ref: { kind: 'pacing', id: 'gap' } });
  return issues;
}

// ---------- gameplay field schema ----------
// Normalised: [{id, label_vi, label_en, fields:[{path, label_vi, label_en, unit, min, max, step, tip_vi, tip_en, type}]}]
// Accepts GAMEPLAY's src/shared/schema.js in several shapes (FIELDS/GROUPS/SCHEMA/levelSchema()); falls back to a
// schema derived from the level/1 config groups.
function txt(v, lang) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  return v[lang] || v.vi || v.en || '';
}
function normField(f, key) {
  const path = f.path || f.key || key;
  return {
    path, type: f.type === 'boolean' ? 'bool' : f.type || (f.options ? 'select' : 'number'), unit: f.unit || '', min: f.min, max: f.max, step: f.step,
    options: Array.isArray(f.options) ? f.options.map((o) => (typeof o === 'object' ? { value: o.value, label_vi: txt(o.label, 'vi') || String(o.value), label_en: txt(o.label, 'en') || String(o.value) } : { value: o, label_vi: String(o), label_en: String(o) })) : null,
    nullable: !!f.nullable, affects: f.affects || '', presets: f.presets,
    label_vi: f.label_vi || f.labelVi || txt(f.label, 'vi') || path.split('.').pop(),
    label_en: f.label_en || f.labelEn || txt(f.label, 'en') || path.split('.').pop(),
    tip_vi: f.tip_vi || f.help_vi || f.hint_vi || txt(f.tip || f.help || f.hint || f.tooltip || f.description, 'vi'),
    tip_en: f.tip_en || f.help_en || f.hint_en || txt(f.tip || f.help || f.hint || f.tooltip || f.description, 'en'),
    group: f.group || path.split('.')[0],
  };
}
function realSchema() {
  // SHELL (ThoMoc): the gameplay descriptor's schema {groups, fields} (airport: AIRPORT_GROUPS / AIRPORT_FIELDS)
  const gp = gameplayOf({ gameplay: Shared.DEFAULT_GAMEPLAY });
  const S = gp && gp.schema ? { fields: gp.schema.fields, GROUPS: gp.schema.groups } : {};
  const raw = S.fields || null;
  if (!raw) return null;
  const groupsMeta = S.GROUPS || S.groups || (raw.groups && !Array.isArray(raw) ? raw.groups : null);
  let fields = [];
  if (Array.isArray(raw)) {
    if (raw.length && Array.isArray(raw[0].fields)) {
      return raw.map((g) => ({ id: g.id, label_vi: g.label_vi || txt(g.label, 'vi') || g.id, label_en: g.label_en || txt(g.label, 'en') || g.id,
        fields: g.fields.map((f) => normField(f)) }));
    }
    fields = raw.map((f) => normField(f));
  } else if (typeof raw === 'object') {
    const src = raw.fields || raw;
    fields = Object.keys(src).filter((k) => src[k] && typeof src[k] === 'object').map((k) => normField(src[k], k));
  }
  const ids = [];
  for (const f of fields) if (!ids.includes(f.group)) ids.push(f.group);
  const gm = (id) => {
    const g = Array.isArray(groupsMeta) ? groupsMeta.find((x) => x.id === id) : groupsMeta && groupsMeta[id];
    return { label_vi: (g && (g.label_vi || txt(g.label, 'vi'))) || id, label_en: (g && (g.label_en || txt(g.label, 'en'))) || id };
  };
  return ids.map((id) => ({ id, ...gm(id), fields: fields.filter((f) => f.group === id) }));
}
let schemaCache = null;
export function gameplaySchema() {
  if (schemaCache) return schemaCache;
  try { schemaCache = realSchema(); } catch (e) { console.warn('schema adapter:', e); schemaCache = null; }
  return schemaCache; // null -> gameplay.jsx builds its fallback schema
}
export const schemaPresets = () => { const gp = gameplayOf({ gameplay: Shared.DEFAULT_GAMEPLAY }); return (gp && gp.presets) || null; };

export const SceneWorkspace = SceneMod.SceneWorkspace || null;
export const UIEditorWorkspace = UIEditorMod.UIEditorWorkspace || null;
export const AudioLabWorkspace = AudioLabMod.AudioLabWorkspace || null; // AUDIO
export const IntroOutroWorkspace = IntroOutroMod.IntroOutroWorkspace || null; // INTROOUTRO
export const previewAudioOptions = AudioLabMod.previewOptions || (() => ({ audio: false })); // AUDIO: Preview plays sound
export const { validateLevel, estimateEconomy, defaultLevel, serializeLevel, createSim, createBot } = Shared;
