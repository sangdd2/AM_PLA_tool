// exportPlayable (CONTRACTS_V2 §6): one self-contained HTML per (project variant | level) and network profile.
//
//   exportPlayable(projectOrLevel, {variantId, network='generic'|'mraid'|'luna', force, compress=true,
//                                   env, assets, runtimeJs, bootJs, audioAssets, uiAssets, audio=true, themes})
//     -> { html, bytes, report:{ network, profile, variantId, level, sizeBreakdown, models, textures, materials,
//                                 theme, uiImages, audio, env, warnings, issues } }
//
// Synchronous and deterministic: same inputs -> same bytes (node and browser use the same fflate code).
// A project is resolved with the shared resolveVariant(project, variantId); a level is exported as is.
// Refuses (ExportError) when validateLevel reports errors, unless {force:true}.
// Page layout (compress, default): loading shell; window.__NETWORK__ and window.__LC_MEDIA__ (already-compressed media
// as base64: webp textures, used UI images, used audio); five <script type="application/octet-stream" id="lc-z-*">
// deflated containers (meta = pack index/materials/themes, level, env = pruned scene graph, models = GLBs, runtime =
// playable JS; src/export/container.js); then the boot loader (src/playable/boot.js) that inflates them and runs the
// runtime. compress:false writes the plain layout (__LEVEL__/__ENV__/__PACK__/... + runtime script), for debugging.
// Browser: assets/runtime/boot/env/media come from the studio build (embedded.js). Node: nodeExportDefaults().
import { selectPack, collectModelIds, collectMaterialNames } from './pack.js';
import { pruneEnv, envModelIds, usedUiImages } from './select.js';
import { buildAudioAssets, prepareAudio } from '../runtime/audio_engine.js';
import { stripUploads } from '../shared/audio_upload.js'; // uploaded clips travel in the audio bank, not in the embedded level (docs/AUDIO.md §14) // AUDIO (docs/AUDIO.md §5)
import { encodeContainer } from './container.js';
import { normalizeLevel, validateLevel, getGameplay } from '../shared/index.js';
import { isProject, resolveVariant } from '../shared/project.js';
import { shipIntroOutro } from '../shared/introoutro.js'; // INTROOUTRO: the active intro/outro preset ships inside the level
import { BUILTIN_PRESETS } from '../runtime/sequence_presets.js'; // INTROOUTRO: built-in presets (data/presets)
import { resolveTheme, mergeTheme, BUILTIN_THEMES } from '../ui/theme.js';
import { builtinUIAssets } from '../ui/assets.js';
import { EXTRA_FONTS, usedUiFonts } from '../ui/fonts_extra.js';
import { fontCovers } from '../ui/fonts.js';
import { docOn, docOf, docImageIds } from '../playable/ui/airport_doc.js';
import { mapEnv, mapIdOf } from '../shared/maps.js';
import { EMBEDDED_RUNTIMES, EMBEDDED_PACK, EMBEDDED_BOOT, EMBEDDED_ENV, EMBEDDED_MEDIA } from './embedded.js';
import { NETWORK_PROFILES } from '../playable/network.js';
import { PROFILE_IDS, getProfile } from './networks/profiles.js'; // NETCORE: the nine Unity networks + generic/mraid/luna
import { injectMarkup } from './networks/package.js';
import { optimizeExportOpts } from '../app/optimize/export_hook.js';
import { optimizeSources } from '../app/optimize/opt_core.js'; // OPTIMIZE (docs/OPTIMIZE.md R1)

export class ExportError extends Error {
  constructor(message, issues) {
    super(message);
    this.name = 'ExportError';
    this.issues = issues;
  }
}

// Size budget (NOTES.md "Export size"): 4.0 MB, under the usual 5 MB network cap with a 1 MB margin.
export const SIZE_BUDGET_BYTES = 4 * 1024 * 1024;
export const NETWORK_SIZE_CAP = { generic: 5 * 1024 * 1024, mraid: 5 * 1024 * 1024, luna: 5 * 1024 * 1024 };

const enc = new TextEncoder();
const byteLen = (s) => enc.encode(s).length;

// JSON placed inside <script>: no raw '<' (so no </script>), and no JS line separators.
const jsonForScript = (v) => JSON.stringify(v ?? null).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Runtime source inside <script>: only the closing tag needs escaping in esbuild output.
function scriptBody(js) {
  if (js.includes('<!--')) throw new Error('playable script contains "<!--"; refusing to inline it');
  return js.replace(/<\/script/gi, '<\\/script');
}

// Loading shell and tap-to-play overlay. Painted by the HTML before the runtime script runs.
const SHELL_CSS = [
  'html,body{margin:0;height:100%;background:#070910;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;overscroll-behavior:none}',
  '#app{position:fixed;inset:0}',
  '#pl-boot{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#aab5cc;font:14px system-ui,sans-serif;z-index:2}',
  '#pl-boot button{font:inherit;padding:8px 16px;border-radius:8px;border:1px solid #2a3550;background:#131925;color:#e9eef8}',
  '#pl-boot.pl-splash{background:#000;gap:0;color:#fff}',
  '.pl-icon{width:min(34vmin,260px);height:min(34vmin,260px);border-radius:22%;object-fit:cover}',
  '.pl-name{margin:5vmin 0 4.5vmin;font:700 44px Arial,Helvetica,sans-serif;text-align:center;white-space:nowrap}',
  '.pl-bar{width:min(46vmin,330px);height:clamp(18px,3.4vmin,26px);box-sizing:border-box;border:clamp(3px,.7vmin,4px) solid #fff;border-radius:99px;padding:clamp(2px,.5vmin,3px);overflow:hidden}',
  '.pl-fill{height:100%;border-radius:99px;background:#fff;overflow:hidden;transform:scaleX(.08);transform-origin:left;will-change:transform;animation:pl-grow 5s cubic-bezier(.2,.7,.3,1) forwards}',
  '@keyframes pl-grow{to{transform:scaleX(.9)}}', // time-based on the compositor: the main thread is blocked while the runtime loads
  '.pl-fill.pl-end{animation:none;transition:transform .3s ease-out}',
  '@media(prefers-reduced-motion:reduce){.pl-fill{transition:none}}',
  '#pl-tap{position:fixed;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:12%;cursor:pointer;z-index:3;font:700 18px system-ui,sans-serif;color:#e9eef8;letter-spacing:.08em;background:rgba(7,9,16,.25)}',
].join('');
export const VIEWPORT_META = '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">';

// The shell shows the first loading stage while the page and network host initialise. The runtime advances the bar.
// Name = level.loading.name, else the export field config.ad.endCard.name, else "Air Manager"; icon = level.loading.icon or data/ui/icon_am.webp (UI library id icon_am).
function splashHtml(level) {
  const l = level.loading || {};
  const icon = l.icon || builtinUIAssets().image('icon_am') || builtinUIAssets().image('icon_game');
  const name = l.name || level.config?.ad?.endCard?.name || 'Air Manager';
  const fs = `min(44px,6vmin,calc(92vw/${(name.length * 0.6).toFixed(1)}))`; // one line: ~0.6 em per bold char, never wider than 92% of the screen
  return `<div id="pl-boot" class="pl-splash">${icon ? `<img class="pl-icon" alt="" src="${escHtml(icon)}">` : ''}` +
    `<div class="pl-name" style="font-size:${fs}">${escHtml(name)}</div>` +
    `<div class="pl-bar" role="progressbar" aria-label="${level.ui?.lang === 'vi' ? 'Đang tải' : 'Loading'}" aria-valuenow="15"><div class="pl-fill"></div></div></div>`;
}

// The runtime (and its store URLs / mraid.open) is compressed, so network validators that grep the file saw none of them.
// This plain script repeats the two store links and the literal mraid.open( call; the runtime still does the real CTA.
function storeReadableScript(level) {
  const ad = (level.config && level.config.ad) || {};
  const u = { ios: ad.storeUrlIos || '', android: ad.storeUrlAndroid || '' };
  return `<script>window.__STORE__=${jsonForScript(u)};window.__storeOpen=function(u){if(typeof mraid!=="undefined")mraid.open(u||window.__STORE__.android||window.__STORE__.ios)};</script>`;
}

/** The project, variant and resolved level an export input stands for. */
export function resolveInput(input, variantId = null) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (isProject(raw)) {
    if (variantId && !(raw.variants || []).some((v) => v.id === variantId)) throw new Error(`unknown variant "${variantId}"`);
    return { project: raw, variantId: variantId || null, level: normalizeLevel(resolveVariant(raw, variantId || null)) };
  }
  return { project: null, variantId: null, level: normalizeLevel(raw) };
}

/** Theme the runtime will use (same rule as src/runtime/playable.js uiThemeFor). */
export function exportTheme(level, project, extraThemes) {
  const id = (level.ui && level.ui.theme) || 'lumber_classic';
  const own = (project && project.themes && project.themes[id]) || (extraThemes && extraThemes[id]) || null;
  const known = !!(own || BUILTIN_THEMES[id]);
  const base = resolveTheme(own || BUILTIN_THEMES[id] || 'lumber_classic');
  // resolved = every orientation's overrides merged (used to collect fonts / images; the runtime applies the right side per orientation)
  let ov = level.ui && level.ui.overrides;
  for (const o of ['portrait', 'landscape']) { const by = level.ui && level.ui.overridesBy && level.ui.overridesBy[o]; if (by) ov = mergeTheme(ov || {}, by); }
  return { id, own, known, resolved: ov ? mergeTheme(base, ov) : base };
}

function b64ToU8(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

/** AUDIO (docs/AUDIO.md §5): process (bake) every edited clip the given variants use, before the synchronous export.
 *  prepareExportAudio(project|level, {variantIds (null|'base'|id)[], audioAssets}) -> {processed, errors:[{clip, error}]} */
export const embeddedAudioLibrary = () => (EMBEDDED_MEDIA && EMBEDDED_MEDIA.audio) || null; // the studio's clip library (studio bundle)
export async function prepareExportAudio(input, opts = {}) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  const ids = opts.variantIds && opts.variantIds.length ? opts.variantIds : [null, ...((isProject(raw) && raw.variants) || []).map((v) => v.id)];
  const levels = ids.map((v) => resolveInput(raw, v === 'base' ? null : v).level);
  const src = opts.audioAssets === undefined ? (EMBEDDED_MEDIA || {}).audio || null : opts.audioAssets;
  // OPTIMIZE R3: each level is prepared with the clip library of its own audio tier (what its export ships)
  const rs = await Promise.all(levels.map((l) => prepareAudio([l], optimizeSources({ audio: src }, l).audio)));
  return { processed: rs.reduce((a, r) => a + ((r && r.processed) || 0), 0), errors: rs.flatMap((r) => (r && r.errors) || []) };
}

// GAMEPLAY REGISTRY: each gameplay has its own bundle: node callers pass runtimeFor / runtimeJs (nodeExportDefaults), the Studio embeds EMBEDDED_RUNTIMES.
function runtimeFor(gameplay, opts) {
  if (opts.runtimeFor) return opts.runtimeFor(gameplay);
  return opts.runtimeJs || (EMBEDDED_RUNTIMES && EMBEDDED_RUNTIMES[gameplay]) || null; // one gameplay: runtimeJs is its runtime
}

export const SMALL_CAP_TIER = { facebook: 'light' }; // network -> default optimize preset (docs/EDITOR.md §3)
export function exportPlayable(input, opts = {}) {
  const network = opts.network ?? 'generic';
  if (!PROFILE_IDS.includes(network)) throw new Error(`unknown network profile "${network}" (known: ${PROFILE_IDS.join(', ')})`);
  const profile = getProfile(network);
  const { project, variantId, level: level0 } = resolveInput(input, opts.variantId);
  // OPTIMIZE R1 (folded in by EDITOR): a profile with a small file cap (facebook html, 2 MB) defaults to the "Nhẹ nhất" tier
  // when the level has no own optimize setting; an explicit level.optimize always wins
  const level1 = !level0.optimize && SMALL_CAP_TIER[network] ? { ...level0, optimize: { preset: SMALL_CAP_TIER[network] } } : level0;
  const level = stripUploads(shipIntroOutro(level1, BUILTIN_PRESETS && { ...BUILTIN_PRESETS })); // INTROOUTRO (docs/INTROOUTRO.md)
  opts = { ...opts, ...optimizeExportOpts(opts, level, EMBEDDED_PACK, EMBEDDED_MEDIA) }; // OPTIMIZE (docs/OPTIMIZE.md R1): level.optimize tiers

  const issues = validateLevel(level) || [];
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length && !opts.force) {
    throw new ExportError(
      `level has ${errors.length} validation error(s), export refused (pass {force:true} to override): ${errors.slice(0, 3).map((e) => e.code).join(', ')}`,
      issues,
    );
  }
  const warnings = issues.filter((i) => i.severity !== 'info').map((i) => `${i.severity} ${i.code}: ${i.message}`);

  const source = opts.assets || EMBEDDED_PACK;
  if (!source) throw new Error('exportPlayable: no asset source (node: pass assets from nodeExportDefaults())');
  const runtimeJs = runtimeFor(getGameplay(level).id, opts);
  if (!runtimeJs) throw new Error('exportPlayable: no playable runtime (node: pass runtimeJs from nodeExportDefaults())');
  const compress = opts.compress !== false;
  const bootJs = opts.bootJs || EMBEDDED_BOOT;
  if (compress && !bootJs) throw new Error('exportPlayable: no boot loader (node: pass bootJs from nodeExportDefaults())');
  const envIn = opts.env === undefined ? (EMBEDDED_ENV ? mapEnv(EMBEDDED_ENV, mapIdOf(project || { map: opts.map })) : null) : opts.env; // MAP tab: the project's selected map
  const media = EMBEDDED_MEDIA || {};
  const audioSrc = opts.audio === false ? null : (opts.audioAssets === undefined ? media.audio || null : opts.audioAssets);
  const uiSrc = opts.uiAssets === undefined ? media.ui || null : opts.uiAssets;

  // scene graph subset (FIDELITY R3) + the models it draws + models the level adds (addedNodes)
  const { env, report: envReport } = pruneEnv(envIn, level);
  const levelModels = collectModelIds({ ...level, fbxInternalModels: undefined, sources: undefined });
  const viewModels = getGameplay(level).assetModels || [];
  const objModels = (Array.isArray(level.sceneObjects) ? level.sceneObjects : []).map((d) => d && d.asset).filter(Boolean);
  const modelIds = new Set([...envModelIds(env), ...levelModels, ...viewModels, ...objModels].filter((id) => !source.index || !source.index.models || source.index.models.some((m) => m.id === id) || levelModels.has(id) || viewModels.includes(id)));
  const { pack, report: packReport } = selectPack(source, {
    modelIds,
    materialNames: new Set(collectMaterialNames(env)),
    extraTextures: [...(opts.extraTextures || [])],
  });
  for (const id of packReport.missingModels) warnings.push(`warning model.missing: "${id}" is referenced but has no GLB in the asset index`);
  const envOut = env && Array.isArray(env.models) ? { ...env, models: env.models.filter((m) => modelIds.has(m.model)) } : env;

  // theme + used UI images (the runtime bundles data/ui/embedded_core.json; only other used images are added)
  const theme = exportTheme(level, project, opts.themes);
  if (!theme.known) warnings.push(`warning theme.missing: theme "${theme.id}" is not in the project; the classic theme is used`);
  const themes = theme.own ? { [theme.id]: theme.own } : null;
  const uiData = (uiSrc && uiSrc.data) || {};
  const core = new Set(builtinUIAssets().ids());
  // EDITOR: + the images of the UI document the sequence layer draws (level.ui.doc or Map4's default; uploads are data URLs inside the doc)
  const uiUsed = [...new Set([...usedUiImages(theme.resolved, level, [...new Set([...Object.keys(uiData), ...core])]), ...(docOn(level) ? docImageIds(docOf(level), level) : [])])]; // Map4 doc images ship only when the doc flag is on (default off: theme UI)
  const uiExtra = uiUsed.filter((id) => !core.has(id) && uiData[id]);
  const uiMissing = uiUsed.filter((id) => !core.has(id) && !uiData[id]);
  for (const id of uiMissing) warnings.push(`warning ui.missing: UI image "${id}" is not available`);
  let uiAssets = uiExtra.length
    ? { meta: Object.fromEntries(uiExtra.map((id) => [id, (uiSrc.meta || {})[id] || null])), data: Object.fromEntries(uiExtra.map((id) => [id, uiData[id]])) }
    : null;
  // optional bundled fonts (data/fonts/fonts_extra.json) the theme / overrides use (UI, docs/UI.md): only those ship
  // EDITOR: Lilita One has no Vietnamese stacked marks (Đ, ơ, ầ...): Liberation Sans ships whenever a shown text needs it, so
  // the browser falls back per glyph ("TM Lilita One", "LC Liberation Sans", ...) instead of a system font
  const uiFonts = [...new Set([...usedUiFonts(theme.resolved), ...(needsVietnameseFont(level) && EXTRA_FONTS.liberation_sans ? ['liberation_sans'] : [])])];
  if (uiFonts.length) uiAssets = { ...(uiAssets || { meta: {}, data: {} }), fonts: Object.fromEntries(uiFonts.map((id) => [id, EXTRA_FONTS[id]])) };

  // used audio (AUDIO, docs/AUDIO.md §5): the clips referenced by enabled events / the bgm of the resolved level. Edited
  // clips ship the processed (baked) output of the audio engine cache (prepareExportAudio); a cache miss refuses the
  // export instead of shipping the unprocessed source. OGG clips are kept and skipped at runtime where they cannot decode.
  const audioBuild = audioSrc && audioSrc.sounds ? buildAudioAssets(level0, audioSrc) : null; // level0: still carries level.audioUploads
  if (audioBuild && audioBuild.notPrepared.length) {
    const list = audioBuild.notPrepared.map((x) => x.clip + (x.error ? ` (${x.error})` : '')).join(', ');
    throw new ExportError(`audio.not_prepared: edited clip(s) not processed yet: ${list} (await prepareExportAudio() first)`,
      audioBuild.notPrepared.map((x) => ({ severity: 'error', code: 'audio.not_prepared', message: `clip ${x.clip} has edits that are not processed${x.error ? ': ' + x.error : ''}`, ref: { kind: 'audio', id: x.clip } })));
  }
  for (const m of (audioBuild && audioBuild.missing) || []) warnings.push(`warning audio.missing: clip "${m.clip}" (used by ${m.users.join(', ')}) is not in the audio library`);
  const audioIds = audioBuild ? audioBuild.ids : [];
  const audio = audioBuild ? audioBuild.audio : null;
  const oggIds = audioBuild ? audioBuild.ogg : [];

  const netCfg = { id: network };
  const head = [
    '<!doctype html>',
    `<html lang="${escHtml((level.ui && level.ui.lang) || 'en')}">`,
    '<head>',
    '<meta charset="utf-8">',
    VIEWPORT_META,
    '<meta name="robots" content="noindex">',
    `<title>${escHtml(level.name || 'LumberCity')}</title>`,
    `<style>${SHELL_CSS}</style>`,
    '</head>',
    '<body>',
    splashHtml(level),
    '<div id="app"></div>',
  ];
  const tail = ['</body>', '</html>', ''];
  const meta = { pack: { format: pack.format, index: pack.index, materials: pack.materials }, themes };
  const part = {};
  let html;
  if (compress) {
    const models = {};
    for (const id of Object.keys(pack.models)) models[id] = typeof source.models[id] === 'string' ? b64ToU8(source.models[id]) : source.models[id];
    const chunks = {
      meta: encodeContainer({ json: meta }),
      level: encodeContainer({ json: level }),
      env: encodeContainer({ json: envOut }),
      models: encodeContainer({ json: null, blobs: models }),
      runtime: encodeContainer({ json: null, blobs: { js: runtimeJs } }),
    };
    const mediaJs = jsonForScript({ textures: pack.textures, ui: uiAssets, audio });
    html = [...head,
      `<script>window.__NETWORK__=${jsonForScript(netCfg)};window.__LC_MEDIA__=${mediaJs};</script>`,
      storeReadableScript(level),
      ...Object.entries(chunks).map(([k, c]) => `<script id="lc-z-${k}" type="application/octet-stream">${c.b64}</script>`),
      `<script>${scriptBody(bootJs)}</script>`,
      ...tail].join('\n');
    for (const [k, c] of Object.entries(chunks)) part[k] = { bytes: c.b64.length, raw: c.raw };
  } else {
    html = [...head,
      `<script>window.__NETWORK__=${jsonForScript(netCfg)};window.__LEVEL__=${jsonForScript(level)};window.__ENV__=${jsonForScript(envOut)};` +
        `window.__PACK__=${jsonForScript(pack)};window.__THEMES__=${jsonForScript(themes)};window.__UI_ASSETS__=${jsonForScript(uiAssets)};window.__AUDIO__=${jsonForScript(audio)};</script>`,
      `<script>${scriptBody(runtimeJs)}</script>`,
      ...tail].join('\n');
    part.meta = { bytes: byteLen(JSON.stringify(meta)) };
    part.level = { bytes: byteLen(JSON.stringify(level)) };
    part.env = { bytes: byteLen(JSON.stringify(envOut)) };
    part.models = { bytes: byteLen(JSON.stringify(pack.models)) };
    part.runtime = { bytes: runtimeJs.length };
  }

  // network markup (NETCORE, docs/NETWORKS.md): head, pre-script and body end of the profile; generic/mraid/luna have none
  if (profile && profile.markup) {
    const mk = profile.markup({ ad: (level.config && level.config.ad) || {} });
    if (mk && (mk.head || mk.preScript || mk.bodyEnd)) html = injectMarkup(html, mk);
  }

  const bytes = byteLen(html);
  if (bytes > SIZE_BUDGET_BYTES) warnings.push(`warning size.large: ${(bytes / 1048576).toFixed(2)} MB is over the ${(SIZE_BUDGET_BYTES / 1048576).toFixed(1)} MB budget`);

  // page bytes per part (exact: every part is its own element)
  const sizeBreakdown = {
    total: bytes,
    runtime: part.runtime.bytes,
    level: part.level.bytes,
    env: part.env.bytes,
    packModels: part.models.bytes,
    packTextures: byteLen(JSON.stringify(pack.textures)),
    packIndexAndMaterials: part.meta.bytes,
    ui: byteLen(JSON.stringify(uiAssets)),
    audio: byteLen(JSON.stringify(audio)),
    boot: compress ? bootJs.length : 0,
    uncompressed: compress ? Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v.raw])) : null,
  };
  sizeBreakdown.shell = bytes - ['runtime', 'level', 'env', 'packModels', 'packTextures', 'packIndexAndMaterials', 'ui', 'audio', 'boot'].reduce((a, k) => a + sizeBreakdown[k], 0);

  return {
    html,
    bytes,
    report: {
      network,
      profile: profile || NETWORK_PROFILES[network],
      variantId,
      level: level.name,
      compressed: compress,
      budget: SIZE_BUDGET_BYTES,
      networkCap: NETWORK_SIZE_CAP[network] || SIZE_BUDGET_BYTES,
      sizeBreakdown,
      models: packReport.models,
      missingModels: packReport.missingModels,
      textures: packReport.textures,
      materials: packReport.materials,
      theme: { id: theme.id, own: !!theme.own, known: theme.known },
      uiImages: { used: uiUsed, inRuntime: uiUsed.filter((id) => core.has(id)), added: uiExtra, missing: uiMissing },
      uiFonts,
      audio: { ids: audioIds, ogg: oggIds, bytes: sizeBreakdown.audio, binaryBytes: audioBuild ? audioBuild.bytes : 0, sourceBytes: audioBuild ? audioBuild.sourceBytes : 0,
        processed: audioBuild ? audioBuild.processed : [], missing: audioBuild ? audioBuild.missing.map((m) => m.clip) : [] },
      env: envReport,
      warnings,
      issues: {
        error: errors.length,
        warn: issues.filter((i) => i.severity === 'warn').length,
        info: issues.filter((i) => i.severity === 'info').length,
      },
    },
  };
}

// EDITOR: any text the ad shows (strings, tutorial steps, intro/outro captions) that Lilita One cannot draw
export function needsVietnameseFont(level) {
  if (level.ui && level.ui.lang === 'vi') return true; // INTEGRATE: the built-in vi strings (src/ui/strings.js "Chạm để thu tiền!") are not in level.ui.strings
  const texts = [];
  const add = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) add(x); };
  add(level.ui && level.ui.strings);
  add(level.config && level.config.ad && level.config.ad.ctaText);
  for (const s of (level.tutorial && level.tutorial.steps) || []) add(s && s.text);
  const io = level.introOutro && level.introOutro.presets;
  if (io) for (const p of Object.values(io)) for (const ph of ['intro', 'outro']) for (const b of (p && p[ph] && p[ph].scenes) || []) add(b && b.text);
  return texts.some((t) => !fontCovers(t));
}
