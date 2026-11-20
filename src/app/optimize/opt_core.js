// Optimisation core (owner OPTIMIZE, docs/OPTIMIZE.md). Pure: no DOM, no store; runs in the studio and in node (export CLI,
// tests). The quality tiers are baked offline by pipeline/assets/build_opt_tiers.mjs (data/opt/tiers.json + index.json), so
// Preview, the studio export and the CLI swap in the SAME bytes.
//
//   level.optimize = { preset: 'light'|'balanced'|'best', tex?: 'light'|'balanced'|'orig', audio?: same, models?: {id: 25|50|75|100} }
//   (absent = 'best' = the original files; tex/audio/models override the preset; it is a level field, so variants patch it)
//   effectiveOpt(level)                    -> {preset, tex, audio, models:{id: detail}, custom:bool}
//   optimizeSources({assets, audio}, level) -> {assets, audio, report}  idempotent swap of model GLBs, material textures and
//                                             audio clips for their tier bytes (inputs are not mutated)
import { unzlibSync } from 'fflate';
import tiersJson from '../../../data/opt/tiers.json' with { type: 'json' };
import optIndex from '../../../data/opt/index.json' with { type: 'json' };

export const OPT_INDEX = optIndex;
export const DETAILS = [100, 75, 50, 25];
export const TIERS = ['light', 'balanced', 'orig'];

// One-click presets. models: '*' = default detail, then per-model exceptions (worker = the close-up skinned hero; ground
// pieces hold the whole airport surface).
export const PRESETS = {
  light: { tex: 'light', audio: 'light', models: { '*': 50, worker: 75, m4_ground: 75, m4_road_text: 100 } },
  balanced: { tex: 'balanced', audio: 'balanced', models: { '*': 75, worker: 100, m4_ground: 100 } },
  best: { tex: 'orig', audio: 'orig', models: { '*': 100 } },
};
export const PRESET_IDS = Object.keys(PRESETS);

let decoded = null;
export function tiers() {
  if (!decoded) {
    const s = atob(tiersJson.z);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    decoded = JSON.parse(new TextDecoder().decode(unzlibSync(u)));
  }
  return decoded;
}

const okTier = (t) => (TIERS.includes(t) ? t : null);
const snap = (d) => DETAILS.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a), 100);

/** Preset detail of a model (no per-model override). */
export function presetDetail(preset, id) {
  const m = (PRESETS[preset] || PRESETS.best).models;
  return m[id] ?? m['*'] ?? 100;
}

export function effectiveOpt(level) {
  const o = (level && level.optimize && typeof level.optimize === 'object') ? level.optimize : {};
  const preset = PRESETS[o.preset] ? o.preset : 'best';
  const P = PRESETS[preset];
  const models = {};
  for (const id of Object.keys(optIndex.models)) {
    const v = o.models && Number.isFinite(+o.models[id]) ? snap(+o.models[id]) : presetDetail(preset, id);
    models[id] = v;
  }
  const tex = okTier(o.tex) || P.tex, audio = okTier(o.audio) || P.audio;
  const custom = tex !== P.tex || audio !== P.audio || Object.keys(o.models || {}).some((id) => models[id] !== presetDetail(preset, id));
  return { preset, tex, audio, models, custom };
}

/** Bytes + tris of a model at a detail (falls back to the original when that level was not smaller). */
export function modelLevelInfo(id, detail) {
  const r = optIndex.models[id];
  if (!r) return null;
  const lv = detail < 100 && r.levels[detail] ? r.levels[detail] : null;
  return { detail: lv ? detail : 100, bytes: lv ? lv.bytes : r.bytes, tris: lv ? lv.tris : r.tris, origBytes: r.bytes, origTris: r.tris, skinned: r.skinned };
}
/** base64 GLB of a model at a detail, or null = the original. */
export function modelTierB64(id, detail) {
  return detail < 100 ? tiers().models[`${id}@${detail}`] || null : null;
}

export function optimizeSources({ assets = null, audio = null } = {}, level) {
  const e = effectiveOpt(level);
  const T = tiers();
  const report = { opt: e, models: {}, textures: {}, audio: {} };
  let outAssets = assets;
  if (assets && assets.models) {
    const models = { ...assets.models };
    for (const id of Object.keys(models)) {
      const b = modelTierB64(id, e.models[id] ?? 100);
      if (b) { models[id] = b; report.models[id] = e.models[id]; }
    }
    const textures = { ...(assets.textures || {}) };
    if (e.tex !== 'orig') for (const [f, b] of Object.entries(T.textures[e.tex] || {})) if (f in textures) { textures[f] = 'data:image/webp;base64,' + b; report.textures[f] = e.tex; }
    outAssets = { ...assets, models, textures };
  }
  let outAudio = audio;
  if (audio && audio.sounds && e.audio !== 'orig') {
    const sounds = { ...audio.sounds };
    for (const [id, b] of Object.entries(T.audio[e.audio] || {})) if (sounds[id]) { sounds[id] = { ...sounds[id], b64: b }; report.audio[id] = e.audio; }
    outAudio = { ...audio, sounds };
  }
  return { assets: outAssets, audio: outAudio, report };
}
