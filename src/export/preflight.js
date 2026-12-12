// Preflight (CONTRACTS_V2 §6, owner BUILD): every check that must pass before a variant is published.
//
//   preflight(project|level, variantId|null, opts) -> [{severity:'error'|'warn'|'info', code, message_vi, message_en,
//                                                       message, ref, fix?}]
//   opts: { network='generic', measure, html, ...exportOptions (assets, runtimeJs, bootJs, env, audioAssets, uiAssets) }
//     measure: true (default in a browser: createUI in a hidden host) | false | fn(level, orientation) -> measure list
//              | {portrait:[...], landscape:[...]} (createUI().measure() output, docs/UI.md §3)
//     html:    an already exported page to scan (else the page is exported here with force:true)
//
// Checks (codes): validateLevel(deep) results (route.*, economy.*, unlock.*, goal.*, pacing.first_reward_late, ...);
//   asset.missing_model|missing_texture|missing_ui|missing_audio|missing_font|missing_theme|not_checked;
//   frame.outside (warn) / frame.drag_needed (info) per entity and orientation (entity anchors through the layout camera);
//   ui.overflow|touch_small|overlap|outside_safe (UI measure) or ui.not_measured (info, node);
//   pacing.no_reward (error), pacing.first_reward_late (warn), unlock.not_bought (warn: the bot never buys it);
//   external.ref (error), external.url (info: harmless URL strings, namespaces);
//   size.over_cap (error), size.over_budget (warn), size.not_measured (info);
//   mobile.viewport|touch_action|dpr_cap|hover_only; export.failed (error);
//   AUDIO (docs/AUDIO.md §6): asset.missing_audio (clip used by an event/bgm missing), audio.ogg_ios, audio.over_budget,
//   audio.not_prepared, audio.clipping (warn).
// Results are cached per input object + variant + network (the studio calls this on every render of Publish).
import { exportPlayable, resolveInput, exportTheme, SIZE_BUDGET_BYTES, NETWORK_SIZE_CAP } from './index.js';
import { isProject } from '../shared/project.js';
import { pruneEnv, envModelIds } from './select.js';
import { buildAudioAssets, probe, b64ToBytes } from '../runtime/audio_engine.js';
import { LUNA_MP3 } from '../shared/audio_upload.js';
import { AUDIO_BUDGET_BYTES } from '../shared/audio.js';
import { decodeContainer, textOf } from './container.js';
import { validateLevel, createSim, createBot } from './preflight_shared.js';
import { getGameplay, hasGameplay, gameplayIdOf } from '../shared/index.js'; // GAMEPLAY REGISTRY: descriptor.preflight
import { mapEnv, mapIdOf } from '../shared/maps.js';
import { EMBEDDED_PACK, EMBEDDED_ENV, EMBEDDED_MEDIA } from './embedded.js';
import { UI_FONT } from '../ui/fonts.js';
import { builtinUIAssets } from '../ui/assets.js';
import { createUI, checksFromMeasure } from '../ui/index.js';
import * as THREE from 'three';
import { airportCamera, uiSnapshot } from '../games/airport/view.js'; // SHELL: the airport view's camera + HUD snapshot
import { isPinId, pinOverlapText } from '../ui/checks.js'; // PINFIX: ui.pin_overlap text
import { checkIntroOutro } from '../runtime/sequence_check.js'; // INTROOUTRO (docs/INTROOUTRO.md §6): io.* codes
import { editorChecks } from './preflight_editor.js'; // EDITOR: store links, tutorial steps, end card, airport intro/outro
import { getProfile } from './networks/profiles.js'; // FINAL: a network's required host script (Google exitapi.js) is not an external ref
import '../runtime/sequence_presets.js'; // INTROOUTRO: built-in presets for the check

const cache = new WeakMap();

// Vietnamese titles for validator codes (messages stay English; the title says what is wrong).
const VI = {
  'config.range': 'Giá trị cấu hình ngoài phạm vi', 'route.empty': 'Đường đi trống', 'route.missing': 'Thiếu đường đi',
  'route.disconnected': 'Đường đi bị đứt', 'route.holes': 'Đường đi có lỗ', 'route.null_point': 'Điểm đường đi rỗng',
  'route.too_short': 'Đường đi quá ngắn', 'route.timeout': 'Đi quá lâu', 'slot.no_route': 'Bãi đỗ không có đường đi',
  'slot.index_dup': 'Trùng chỉ số bãi đỗ', 'machine.index_dup': 'Trùng chỉ số máy', 'entity.missing': 'Thiếu đối tượng',
  'economy.unlock_unreachable': 'Không đủ tiền để mở khóa', 'economy.total_short': 'Tổng giá mở khóa vượt thu nhập',
  'economy.no_money': 'Không kiếm được tiền', 'economy.zero_reward': 'Phần thưởng bằng 0', 'economy.order_size': 'Kích thước đơn hàng',
  'economy.storage_small': 'Kho quá nhỏ', 'economy.timer_short': 'Thời gian chơi quá ngắn', 'economy.truck_unfillable': 'Xe tải không thể chất đầy',
  'economy.upgrade_free': 'Nâng cấp miễn phí', 'economy.cost_mismatch': 'Giá không khớp', 'unlock.unreachable': 'Không thể mở khóa',
  'unlock.shared_button': 'Nút mở khóa dùng chung', 'goal.unreachable': 'Không thể đạt mục tiêu', 'goal.no_value': 'Mục tiêu thiếu giá trị',
  'goal.timer_capped': 'Mục tiêu thời gian bị cắt', 'tutorial.bad_target': 'Hướng dẫn trỏ sai nút', 'pacing.first_reward_late': 'Phần thưởng đầu tiên quá muộn',
  'ad.no_store_url': 'Chưa có link cửa hàng',
  // FINAL round 4 (TRUCKBTN codes, docs/TRUCKBTN.md)
  'truck.no_sawmill': 'Xe tải không có xưởng cưa để đến', 'unlock.unaffordable_start': 'Xưởng cưa đầu tiên đắt hơn tiền ban đầu',
  'tutorial.unaffordable': 'Bước hướng dẫn trỏ vào nút chưa đủ tiền', 'truckbtn.bad_setting': 'Cài đặt nút xe / mở khóa không hợp lệ',
  'pacing.legacy_hide_unaffordable': 'Khóa pacing.hideUnaffordable đã bỏ',
};

function issue(severity, code, message_vi, message_en, ref = null, fix) {
  return { severity, code, message_vi, message_en, message: message_en, ref, ...(fix ? { fix } : {}) };
}

// ---- camera framing (SHELL, ThoMoc): the airport view's orthographic camera (src/games/airport/view.js gameplayCamera) ----
const DIM = { portrait: [390, 844], landscape: [844, 390] };

/** Projector for one orientation: Unity world pos -> {nx, ny} in [-1, 1] (inside), px(p) -> {x, y, behind}. */
export function layoutProjector(level, orientation, { width, height } = {}, env = null) {
  const [W, H] = [width || DIM[orientation][0], height || DIM[orientation][1]];
  const camera = airportCamera(level, W / H, orientation);
  camera.updateMatrixWorld(true);
  const at = (p) => { const v = new THREE.Vector3(p[0], p[1] || 0, -p[2]).project(camera); return { nx: v.x, ny: v.y, behind: v.z > 1 }; };
  const px = (p) => { const q = at(p); return { x: (q.nx + 1) / 2 * W, y: (1 - q.ny) / 2 * H, behind: q.behind }; };
  return { at, px, W, H };
}

/** Gameplay anchors [{kind, id, name, pos}]: the airport layout's parking slots and gates. */
export function gameplayAnchors(level) {
  const lo = level.layout || {};
  return [...(lo.slots || []).map((x, i) => ({ kind: 'slot', id: `slot${i}`, name: x.name || x.id || `slot${i}`, pos: x.pos })),
    ...(lo.gates || []).map((x, i) => ({ kind: 'gate', id: `gate${i}`, name: x.name || x.id || `gate${i}`, pos: x.pos }))].filter((a) => Array.isArray(a.pos));
}

function frameChecks(level, env) {
  const out = [];
  const M = 0.98;
  for (const o of ['portrait', 'landscape']) {
    const P = layoutProjector(level, o, {}, env);
    for (const a of gameplayAnchors(level)) {
      const q = P.at(a.pos);
      if (!q.behind && Math.abs(q.nx) <= M && Math.abs(q.ny) <= M) continue;
      const oVi = o === 'portrait' ? 'dọc' : 'ngang';
      out.push(issue('warn', 'frame.outside', `${a.name} (${a.kind}) nằm ngoài khung hình ${oVi}`, `${a.name} (${a.kind}) is outside the ${o} camera frame`, { kind: a.kind, id: a.id, orientation: o }, 'Move the object or change view.camera.gameplay'));
    }
  }
  return out;
}

// ---- UI measure (browser) --------------------------------------------------------------------------------------
const SAFE = { portrait: { top: 47, right: 0, bottom: 34, left: 0 }, landscape: { top: 0, right: 47, bottom: 21, left: 47 } };

// first moment with a tappable plane or an unlock (bot-driven), as the HUD snapshot src/ui reads
function guidedSnapshot(level) {
  const sim = createSim(level, { seed: 1 });
  const bot = createBot(level);
  while (!sim.done && sim.t < 60) {
    const s = sim.snapshot();
    if (!s.intro && ((s.planes || []).some((p) => p.tappable) || (s.gates || []).some((g) => !g.unlocked && g.canUnlock))) return [s, { t: sim.t }];
    bot(sim);
    sim.step();
  }
  return [sim.snapshot(), { t: sim.t }];
}

function browserMeasure(level, orientation, env, theme) {
  const P = layoutProjector(level, orientation, {}, env);
  const [snap, ctx] = guidedSnapshot(level);
  const anchors = new Map();
  for (const p of snap.planes || []) anchors.set(`truck.${p.id}`, [p.pos[0], p.pos[1] + 6, p.pos[2]]);
  for (const a of gameplayAnchors(level)) anchors.set(a.id, [a.pos[0], a.pos[1] + 2, a.pos[2]]);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${P.W}px;height:${P.H}px;overflow:hidden;visibility:hidden;pointer-events:none`;
  document.body.appendChild(host);
  let ui = null;
  try {
    ui = createUI({ root: host, theme, layout: level.view.layouts, strings: (level.ui && level.ui.strings) || {}, lang: (level.ui && level.ui.lang) || 'en',
      orientation, safeArea: SAFE[orientation], project: (p) => P.px(p), worldAnchor: (id) => anchors.get(id) || null });
    ui.update(uiSnapshot(snap), [], { ...ctx, instant: true });
    return ui.measure();
  } finally {
    if (ui) ui.destroy();
    host.remove();
  }
}

// ---- page scans ------------------------------------------------------------------------------------------------
const HARMLESS_URL = /^https?:\/\/(www\.w3\.org|ns\.adobe\.com|purl\.org|schemas\.|jcgt\.org)/i;
const CONTEXT_REF = /(?:\b(?:src|href|action|poster|data)\s*=\s*["']?\s*|url\(\s*["']?|@import\s+["']?|fetch\(\s*["'`]|import\(\s*["'`]|importScripts\(\s*["'`]|new\s+(?:Worker|WebSocket|EventSource)\(\s*["'`]|\.open\(\s*["'`]GET["'`]\s*,\s*["'`]|sendBeacon\(\s*["'`])(?:https?:)?\/\/[^\s"'`<>)]+/gi;

/** Text an exported page will run/parse: the HTML itself plus the inflated payload chunks. */
export function pageTexts(html) {
  const texts = [{ where: 'html', text: html.replace(/<script id="lc-z-[a-z]+" type="application\/octet-stream">[^<]*<\/script>/g, '') }];
  for (const m of html.matchAll(/<script id="lc-z-([a-z]+)" type="application\/octet-stream">([^<]*)<\/script>/g)) {
    try {
      const c = decodeContainer(m[2].trim());
      if (c.json !== null) texts.push({ where: m[1], text: JSON.stringify(c.json) });
      if (m[1] === 'runtime') texts.push({ where: 'runtime', text: textOf(c.blobs.js) });
    } catch (e) {
      texts.push({ where: m[1], text: '', error: String(e.message || e) });
    }
  }
  return texts;
}

/** -> {refs:[{where, url}], urls:[{where, url}]} external references in context, and other URL strings */
export function scanExternal(html, allow = []) {
  const allowed = (u) => HARMLESS_URL.test(u) || allow.some((a) => a && u.startsWith(a));
  const refs = [];
  const urls = [];
  for (const { where, text } of pageTexts(html)) {
    for (const m of text.matchAll(CONTEXT_REF)) {
      const u = (m[0].match(/(?:https?:)?\/\/[^\s"'`<>)]+/) || [''])[0];
      if (!allowed(u.startsWith('//') ? 'https:' + u : u)) refs.push({ where, url: u });
    }
    for (const m of text.matchAll(/https?:\/\/[^\s"'`<>)]+/g)) if (!allowed(m[0])) urls.push({ where, url: m[0] });
  }
  return { refs, urls };
}

function mobileChecks(html, texts) {
  const out = [];
  const all = texts.map((t) => t.text).join('\n');
  const vp = (html.match(/<meta name="viewport" content="([^"]*)"/) || [])[1] || '';
  if (!/width=device-width/.test(vp)) out.push(issue('error', 'mobile.viewport', 'Thiếu thẻ meta viewport width=device-width', 'Missing <meta name="viewport" content="width=device-width,...">', { kind: 'export', id: 'viewport' }));
  if (!/touch-action:\s*none/.test(html)) out.push(issue('warn', 'mobile.touch_action', 'Thiếu touch-action:none: trình duyệt có thể cuộn/phóng to khi chạm', 'No touch-action:none: the browser may scroll or zoom on touch', { kind: 'export', id: 'touch-action' }));
  if (!/setPixelRatio\(Math\.min\([^)]*devicePixelRatio[^)]*\)/.test(all)) out.push(issue('warn', 'mobile.dpr_cap', 'Không giới hạn devicePixelRatio: máy DPR 3 sẽ vẽ chậm', 'devicePixelRatio is not capped: DPR 3 phones render 9x the pixels', { kind: 'export', id: 'dpr' }));
  const hover = (all.match(/mouseover|mouseenter|:hover\b/g) || []).length;
  const touch = /pointerdown|touchstart/.test(all);
  if (hover && !touch) out.push(issue('error', 'mobile.hover_only', 'Chỉ có tương tác hover: không dùng được trên điện thoại', 'Hover-only interactions: they do not work on touch screens', { kind: 'export', id: 'hover' }));
  else if (hover) out.push(issue('info', 'mobile.hover_only', `Có ${hover} xử lý hover (có cả pointerdown)`, `${hover} hover handler(s) found (pointerdown handlers exist too)`, { kind: 'export', id: 'hover' }));
  return out;
}

// ---- main ------------------------------------------------------------------------------------------------------
export function preflight(input, variantId = null, opts = {}) {
  const network = opts.network || 'generic';
  const key = `${variantId || ''}|${network}|${opts.measure === false ? 0 : typeof opts.measure === 'function' ? 'f' : opts.measure ? 'm' : 'a'}|${opts.html ? opts.html.length : ''}`;
  if (input && typeof input === 'object') {
    const c = cache.get(input);
    if (c && c.has(key)) return c.get(key).map((x) => ({ ...x }));
  }
  const res = runPreflight(input, variantId, opts, network);
  if (input && typeof input === 'object') {
    if (!cache.has(input)) cache.set(input, new Map());
    const m = cache.get(input);
    if (m.size > 24) m.clear();
    m.set(key, res);
  }
  return res.map((x) => ({ ...x }));
}

function runPreflight(input, variantId, opts, network) {
  const out = [];
  let ctx;
  try {
    ctx = resolveInput(input, variantId);
  } catch (e) {
    return [issue('error', 'export.failed', `Không đọc được dự án: ${e.message}`, `Cannot read the project: ${e.message}`)];
  }
  const { project, level } = ctx;
  const envIn = opts.env === undefined ? (EMBEDDED_ENV ? mapEnv(EMBEDDED_ENV, mapIdOf(project)) : EMBEDDED_ENV) : opts.env; // MAP tab
  const source = opts.assets || EMBEDDED_PACK;
  const media = EMBEDDED_MEDIA || {};
  const audioSrc = opts.audioAssets === undefined ? media.audio || null : opts.audioAssets;
  const uiSrc = opts.uiAssets === undefined ? media.ui || null : opts.uiAssets;

  // 1. validator (deep: the bot plays the whole session for the goal)
  for (const i of validateLevel(level, { deep: true }) || []) {
    const sev = i.severity === 'warning' ? 'warn' : i.severity;
    out.push({ ...i, severity: sev, message_en: i.message, message_vi: `${VI[i.code] || 'Kiểm tra'}: ${i.message}` });
  }

  // 2. assets
  const { env } = pruneEnv(envIn, level);
  if (!source) out.push(issue('info', 'asset.not_checked', 'Không có gói tài nguyên để kiểm tra (node: truyền assets)', 'No asset pack to check against (node: pass assets)'));
  else {
    const have = new Set(((source.index && source.index.models) || []).filter((m) => source.models[m.id] !== undefined).map((m) => m.id));
    const levelModels = new Set();
    for (const a of level.addedNodes || []) if (a && a.model && !a.model.startsWith('noel:')) levelModels.add(a.model); // noel:* props are procedural (no GLB)
    for (const id of [...new Set([...envModelIds(env), ...levelModels])].sort()) {
      if (!have.has(id)) out.push(issue('error', 'asset.missing_model', `Thiếu model "${id}"`, `Model "${id}" is referenced but missing from the asset pack`, { kind: 'model', id }));
    }
    for (const m of (source.materials && source.materials.materials) || []) {
      if (m.texture && m.texture.file && source.textures[m.texture.file] === undefined) out.push(issue('warn', 'asset.missing_texture', `Thiếu texture ${m.texture.file} (vật liệu ${m.name})`, `Texture ${m.texture.file} of material ${m.name} is missing`, { kind: 'texture', id: m.texture.file }));
    }
  }
  const theme = exportTheme(level, project, opts.themes);
  if (!theme.known) out.push(issue('error', 'asset.missing_theme', `Không có giao diện "${theme.id}" trong dự án`, `UI theme "${theme.id}" is not in the project (classic would be used)`, { kind: 'theme', id: theme.id }));
  const core = new Set(builtinUIAssets().ids());
  const uiIds = new Set([...core, ...Object.keys((uiSrc && uiSrc.data) || {})]);
  for (const id of collectImageRefs(theme.resolved, level)) {
    if (!uiIds.has(id)) out.push(issue('error', 'asset.missing_ui', `Thiếu ảnh UI "${id}"`, `UI image "${id}" is referenced by the theme but not available`, { kind: 'ui', id }));
  }
  if (!UI_FONT) out.push(issue('warn', 'asset.missing_font', 'Thiếu font giao diện (dùng font hệ thống)', 'UI font missing (system fallback stack is used)', { kind: 'font', id: 'ui' }));
  if (audioSrc && audioSrc.sounds) {
    // AUDIO (docs/AUDIO.md §6): the clips the resolved level's events / bgm use (same selection as the export)
    const ab = buildAudioAssets(level, audioSrc);
    for (const m of ab.missing) out.push(issue(m.users.length === 1 && m.users[0] === 'bgm' ? 'info' : 'warn', 'asset.missing_audio', `Thiếu âm thanh "${m.clip}" (dùng bởi ${m.users.join(', ')})`, `Sound "${m.clip}" is missing (used by ${m.users.join(', ')})`, { kind: 'audio', id: m.clip, events: m.users }, 'Audio Lab: chọn clip khác cho sự kiện / pick another clip for the event'));
    const ogg = ab.ogg;
    if (ogg.length) out.push(issue('warn', 'audio.ogg_ios', `${ogg.length} âm thanh OGG (${ogg.join(', ')}) sẽ im lặng trên iOS Safari cũ; cần MP3`, `${ogg.length} OGG sound(s) (${ogg.join(', ')}) are silent on older iOS Safari (skipped without errors); convert to MP3 with ffmpeg`, { kind: 'audio', id: ogg.join(',') }, 'Run pipeline/audio/convert_audio.mjs where ffmpeg is installed'));
    for (const id of ab.uploads || []) { // UPLOAD (docs/AUDIO.md §14): uploaded clips must be Luna-standard MP3
      const sd = ab.audio.sounds[id], pr = sd && sd.mime === 'audio/mpeg' && !sd.processed ? probe(b64ToBytes(sd.b64)) : null;
      if (!pr || pr.codec !== 'mp3' || !LUNA_MP3.sampleRates.includes(pr.sampleRate) || pr.channels > 2) out.push(issue('warn', 'audio.upload_format', `Clip tải lên "${id}" không phải MP3 chuẩn Luna (MPEG-1/2 Layer III, mono/stereo, 22-48 kHz); tải lại để Studio nén`, `Uploaded clip "${id}" is not Luna-standard MP3 (MPEG-1/2 Layer III, mono/stereo, 22-48 kHz); upload it again so the Studio converts it`, { kind: 'audio', id }, 'Audio Lab: Tải âm thanh lên'));
    }
    for (const n of ab.notPrepared) out.push(issue('warn', 'audio.not_prepared', `Clip "${n.clip}" đã chỉnh nhưng chưa xử lý${n.error ? ': ' + n.error : ''} (xuất từ studio sẽ xử lý trước)`, `Clip "${n.clip}" has edits that are not processed yet${n.error ? ': ' + n.error : ''} (the studio export processes it first)`, { kind: 'audio', id: n.clip }));
    if (ab.bytes > AUDIO_BUDGET_BYTES) out.push(issue('warn', 'audio.over_budget', `Âm thanh ${ab.bytes} B vượt ngân sách ${AUDIO_BUDGET_BYTES} B`, `Audio ${ab.bytes} B is over the ${AUDIO_BUDGET_BYTES} B budget`, { kind: 'audio', id: ab.ids.join(',') }, 'Audio Lab: tắt sự kiện / cắt clip / bỏ nhạc nền'));
    for (const id of ab.processed) {
      const p = ab.audio.sounds[id].processed;
      if (p && p.clipped > 0) out.push(issue('warn', 'audio.clipping', `Clip "${id}" bị méo (gain ${p.prefs.gain}, ${p.clipped} mẫu vượt 0 dBFS)`, `Clip "${id}" clips (gain ${p.prefs.gain}, ${p.clipped} samples over 0 dBFS)`, { kind: 'audio', id }));
    }
  } else if (opts.audio !== false) out.push(issue('info', 'asset.missing_audio', 'Không có âm thanh trong bản xuất', 'No audio assets: the export is silent', { kind: 'audio', id: '*' }));

  // 3. camera frame per orientation
  out.push(...frameChecks(level, env));

  // 4. UI measure
  let measured = null;
  try {
    if (typeof opts.measure === 'function') measured = { portrait: opts.measure(level, 'portrait'), landscape: opts.measure(level, 'landscape') };
    else if (opts.measure && typeof opts.measure === 'object') measured = opts.measure;
    else if (opts.measure !== false && typeof document !== 'undefined' && document.body) {
      measured = { portrait: browserMeasure(level, 'portrait', env, theme.resolved), landscape: browserMeasure(level, 'landscape', env, theme.resolved) };
    }
  } catch (e) {
    out.push(issue('warn', 'ui.not_measured', `Không đo được UI: ${e.message}`, `UI could not be measured: ${e.message}`));
  }
  if (measured) {
    const checks = checksFromMeasure || defaultChecks;
    for (const o of ['portrait', 'landscape']) for (const c of checks(measured[o] || [])) {
      out.push({ ...c, severity: c.severity === 'warning' ? 'warn' : c.severity, message: c.message_en, ref: { ...(c.ref || {}), orientation: o }, message_vi: `[${o === 'portrait' ? 'dọc' : 'ngang'}] ${c.message_vi}`, message_en: `[${o}] ${c.message_en}` });
    }
  } else out.push(issue('info', 'ui.not_measured', 'UI chưa được đo (chỉ đo trong trình duyệt)', 'UI layout not measured (needs a browser: createUI().measure())'));

  // 5. pacing: the gameplay's own checks run in its validateLevel (deep) and descriptor.preflight (below)

  // 6. final page: external refs, size, mobile
  let html = opts.html || null;
  let bytes = html ? new TextEncoder().encode(html).length : null;
  if (!html && source) {
    try {
      const r = exportPlayable(project || level, { ...opts, variantId: project ? ctx.variantId : null, network, force: true });
      html = r.html;
      bytes = r.bytes;
    } catch (e) {
      out.push(issue('error', 'export.failed', `Xuất thất bại: ${e.message}`, `Export failed: ${e.message}`));
    }
  }
  if (html) {
    const ad = (level.config && level.config.ad) || {};
    const { refs, urls } = scanExternal(html, [ad.storeUrlIos, ad.storeUrlAndroid, ...((getProfile(network) || {}).rules?.allowHosts || [])]);
    for (const r of refs) out.push(issue('error', 'external.ref', `Tham chiếu tài nguyên ngoài (${r.where}): ${r.url}`, `External resource reference (${r.where}): ${r.url}`, { kind: 'export', id: r.url }));
    if (urls.length) out.push(issue('info', 'external.url', `${urls.length} chuỗi URL không tải gì (ví dụ ${urls[0].url})`, `${urls.length} URL string(s) that load nothing (e.g. ${urls[0].url})`, { kind: 'export', id: 'urls' }));
    const cap = NETWORK_SIZE_CAP[network] || SIZE_BUDGET_BYTES;
    const mb = (n) => (n / 1048576).toFixed(2);
    if (bytes > cap) out.push(issue('error', 'size.over_cap', `${mb(bytes)} MB vượt giới hạn ${mb(cap)} MB của mạng ${network}`, `${mb(bytes)} MB is over the ${mb(cap)} MB ${network} cap`, { kind: 'export', id: 'size' }));
    else if (bytes > SIZE_BUDGET_BYTES) out.push(issue('warn', 'size.over_budget', `${mb(bytes)} MB vượt ngân sách ${mb(SIZE_BUDGET_BYTES)} MB`, `${mb(bytes)} MB is over the ${mb(SIZE_BUDGET_BYTES)} MB budget`, { kind: 'export', id: 'size' }));
    out.push(...mobileChecks(html, pageTexts(html)));
  } else out.push(issue('info', 'size.not_measured', 'Chưa đo dung lượng (không có gói tài nguyên)', 'Size not measured (no asset pack)'));

  // INTROOUTRO: only for a gameplay whose runtime plays level.introOutro (descriptor.introOutro); the airport view has its own
  // intro/outro camera (shortcut, docs/SHELL.md gaps), so the sawmill sequencer checks would only add noise
  const gpIo = hasGameplay(gameplayIdOf(level)) ? getGameplay(level) : null;
  if (gpIo && gpIo.introOutro) out.push(...checkIntroOutro(level, { captions: opts.ioCaptions || null }));
  // GAMEPLAY REGISTRY: a variant patch must not change level.gameplay silently; the descriptor adds its own checks (preflight)
  if (isProject(project)) for (const v of project.variants || []) if (v.patch && 'gameplay' in v.patch) out.push(issue('warn', 'gameplay.variant_changed', `Biến thể "${v.name}" đổi lối chơi`, `Variant "${v.name}" changes level.gameplay`, { kind: 'level', id: 'gameplay' }));
  out.push(...editorChecks(level, gpIo && gpIo.events));
  const gp = hasGameplay(gameplayIdOf(level)) ? getGameplay(level) : null; // unknown: validateLevel already reports gameplay.missing
  if (gp && gp.preflight) out.push(...gp.preflight(level, { project, variantId, opts }).map((x) => issue(x.severity, x.code, x.message_vi || x.message, x.message_en || x.message, x.ref)));
  const order = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
}

// string values in the theme that look like image references (bg.image, icon.image/pressed, subIcon, logo...)
function collectImageRefs(theme, level) {
  const out = new Set();
  const walk = (v, k) => {
    if (typeof v === 'string') { if (/^(image|pressed|subIcon|logo|icon|src)$/i.test(k || '') && /^[a-z0-9_]+$/.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  walk(theme);
  walk(level.ui && level.ui.overrides);
  walk(level.ui && level.ui.overridesBy);
  return [...out].sort();
}

function defaultChecks(list) {
  const out = [];
  for (const it of list || []) {
    if (it.overflow) out.push(issue('warn', 'ui.overflow', `Chữ bị tràn: ${it.elementId}`, `Text overflows: ${it.elementId}`, { kind: 'ui', id: it.elementId }));
    if (it.tooSmall) out.push(issue('warn', 'ui.touch_small', `Vùng chạm nhỏ (${it.minTouchPx}px < 44px): ${it.elementId}`, `Touch target too small (${it.minTouchPx}px < 44px): ${it.elementId}`, { kind: 'ui', id: it.elementId }));
    if (it.outsideSafe) out.push(issue('warn', 'ui.outside_safe', `Ngoài vùng an toàn: ${it.elementId}`, `Outside the safe area: ${it.elementId}`, { kind: 'ui', id: it.elementId }));
    for (const o of it.occludedBy || []) {
      // PINFIX: an overlap with a truck pin is ui.pin_overlap (warning, informational: the pin is never moved)
      if (isPinId(it.elementId) || isPinId(o)) { const m = pinOverlapText(it.elementId, o); out.push(issue('warn', 'ui.pin_overlap', m.vi, m.en, { kind: 'ui', id: it.elementId })); continue; }
      out.push(issue('warn', 'ui.overlap', `Chồng lên nhau: ${it.elementId} và ${o}`, `Overlap: ${it.elementId} and ${o}`, { kind: 'ui', id: it.elementId }));
    }
  }
  return out;
}
