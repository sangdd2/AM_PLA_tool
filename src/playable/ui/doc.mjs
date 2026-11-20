// studio-ui/1: the UI document of a playable (HUD, start, win / lose screens ...). The studio's UI editor (src/app/modules/uiedit) changes it through
// undoable editor patches of `settings.uiDoc`, the playable renders it with ./runtime.js (GenericPlayable, when the game declares GameAdapter.ui). Pure module.
// Extracted from the Jelly Cat Sort studio (jelly-ui/1, same element fields; its documents migrate by format name).
//
// Layout: fixed UI canvas 1080 x 1920 (portrait only, like a Unity Canvas): u = Unity CanvasScaler uniform scale (doc.unity.canvas.match, else min(viewW / 1080, viewH / 1920))
// or the element's scaleMode. The element's pivot (default [0.5, 0.5])
// sits at anchor point + (x, y) * u (y down), size w x h design px, rotated (deg) and scaled (scale, or scaleX / scaleY) about the pivot.
// Anchors: tl tc tr ml mc mr bl bc br or [ax, ay] fractions of the parent box (the screen for roots). `locked` = studio only (no drag on the stage).
// Element types: image | text | button | progress | group. Fill = asset key or a CSS colour (#.. / rgb(a)). Text templates: {path} or {path|time|pct|int}
// read the scope the host passes to ui.update (texts.*, time, phase + GameAdapter.ui.hud(snapshot)). `when: 'path'` hides the element while that value is null / false.
// Actions: cta (store), retry, none; any other name reaches the sim as input({ type:'ui', action, id }).

export const UI_FORMAT = 'studio-ui/1';
const LEGACY_FORMATS = ['jelly-ui/1'];
export const ANCHORS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export const ELEMENT_TYPES = ['image', 'text', 'button', 'progress', 'group'];
export const SCALE_MODES = ['fit', 'fill', 'width', 'height'];   // per element unit: min / max of the screen-to-design ratios, or one axis (absent = the parent's / the screen fit)
export const IDLE_ANIMS = ['none', 'pulse', 'float', 'wiggle', 'tap', 'shine'];
export const IN_ANIMS = ['none', 'pop', 'fade', 'slideDown', 'slideUp', 'zoom'];
export const ACTIONS = ['none', 'cta', 'retry'];
// screens the generic host drives: hud (always), start (until the first tap), win / lose (end card). A game may add more and show them itself (ui.show(name)).
export const SCREENS = ['hud', 'start', 'win', 'lose'];
export const isColor = (v) => typeof v === 'string' && /^(rgba?\(|#|linear-gradient\()/.test(v);

export const el = (id, type, o = {}) => ({ id, type, name: o.name || id, anchor: 'mc', x: 0, y: 0, w: 100, h: 100, rot: 0, scale: 1, opacity: 1, visible: true, ...o });
const btn = (id, o) => el(id, 'button', { w: 560, h: 170, fill: '#ffb200', radius: 40, font: 'main', size: 64, color: '#222222', action: 'cta', ...o });

/** the generic default: the same screens as the host's built-in UI (tap hint, persistent CTA, end card with CTA + retry), now editable */
export function defaultUiDoc() {
  return {
    format: UI_FORMAT,
    design: { w: 1080, h: 1920 },
    assets: {},
    fonts: { main: { family: 'system-ui', fallback: 'Arial, sans-serif' } },
    nineSlice: {},
    screens: {
      hud: [btn('cta', { name: 'CTA', anchor: 'bc', y: -150, text: '{texts.cta}', anim: { idle: 'pulse', in: 'pop' } })],
      start: [el('tapHint', 'text', { name: 'Tap hint', anchor: 'mc', y: -200, w: 900, h: 120, text: '{texts.tap}', font: 'main', size: 76, color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse' } })],
      win: [
        el('winDim', 'image', { name: 'Dim', w: 4000, h: 6000, fill: 'rgba(6,8,14,0.58)', anim: { in: 'fade' } }),
        el('winTitle', 'text', { name: 'Title', y: -260, w: 900, h: 160, text: '{texts.win}', font: 'main', size: 120, color: '#ffffff', anim: { in: 'zoom' } }),
        btn('winCta', { name: 'Install', y: 0, text: '{texts.cta}', anim: { in: 'pop', delay: 0.2, idle: 'pulse' } }),
        btn('winRetry', { name: 'Retry', y: 210, w: 380, h: 120, size: 48, fill: '#ffffff', action: 'retry', when: 'canRetry', text: '{texts.retry}', anim: { in: 'fade', delay: 0.4 } }),
      ],
      lose: [
        el('loseDim', 'image', { name: 'Dim', w: 4000, h: 6000, fill: 'rgba(6,8,14,0.58)', anim: { in: 'fade' } }),
        el('loseTitle', 'text', { name: 'Title', y: -260, w: 900, h: 160, text: '{texts.lose}', font: 'main', size: 120, color: '#ffffff', anim: { in: 'zoom' } }),
        btn('loseCta', { name: 'Install', y: 0, text: '{texts.cta}', anim: { in: 'pop', delay: 0.2, idle: 'pulse' } }),
        btn('loseRetry', { name: 'Retry', y: 210, w: 380, h: 120, size: 48, fill: '#ffffff', action: 'retry', when: 'canRetry', text: '{texts.retry}', anim: { in: 'fade', delay: 0.4 } }),
      ],
    },
  };
}

/** every element of a list, depth first (groups included) */
export function walkElements(list, fn, parent = null) { for (const e of list || []) { fn(e, parent); if (e.children) walkElements(e.children, fn, e); } }
export function findElement(doc, id) {
  let hit = null;
  for (const s of Object.keys(doc.screens || {})) walkElements(doc.screens[s], (e, parent) => { if (!hit && e.id === id) hit = { el: e, screen: s, parent }; });
  return hit;
}

/** fills defaults from `base` (the game's default document, else the generic one), keeps unknown keys, migrates jelly-ui/1; never mutates its input */
export function normalizeDoc(doc, base = defaultUiDoc()) {
  const d = JSON.parse(JSON.stringify(base));
  d.format = UI_FORMAT;
  if (!doc || (doc.format !== UI_FORMAT && !LEGACY_FORMATS.includes(doc.format))) return d;
  const out = JSON.parse(JSON.stringify(doc));
  out.format = UI_FORMAT;
  for (const k of ['assets', 'fonts', 'nineSlice']) out[k] = { ...(d[k] || {}), ...(out[k] || {}) };
  out.design = { ...d.design, ...(out.design || {}) };
  out.screens = { ...d.screens, ...(out.screens || {}) };
  return out;
}

/** -> { ok, errors:[{code,message,path}], warnings } */
export function validateDoc(doc) {
  const errors = [], warnings = [], ids = new Set();
  if (!doc || typeof doc !== 'object' || doc.format !== UI_FORMAT) return { ok: false, errors: [{ code: 'FORMAT', message: `not a ${UI_FORMAT} document`, path: 'format' }], warnings };
  if (!doc.screens || typeof doc.screens !== 'object') errors.push({ code: 'SCREENS', message: 'screens must be an object', path: 'screens' });
  for (const s of Object.keys(doc.screens || {})) {
    if (!Array.isArray(doc.screens[s])) { errors.push({ code: 'SCREEN', message: `screen ${s} must be a list`, path: `screens.${s}` }); continue; }
    walkElements(doc.screens[s], (e) => {
      const p = `screens.${s}.${e.id}`;
      if (!e.id) errors.push({ code: 'ID_MISSING', message: 'element without id', path: p });
      else if (ids.has(e.id)) errors.push({ code: 'ID_DUP', message: `duplicate id ${e.id}`, path: p }); else ids.add(e.id);
      if (!ELEMENT_TYPES.includes(e.type)) errors.push({ code: 'TYPE_UNKNOWN', message: `unknown type ${e.type}`, path: p });
      if (e.anchor && !ANCHORS.includes(e.anchor) && !(Array.isArray(e.anchor) && e.anchor.length === 2 && e.anchor.every(Number.isFinite))) errors.push({ code: 'ANCHOR', message: `unknown anchor ${e.anchor}`, path: p });
      if (e.pivot && !(Array.isArray(e.pivot) && e.pivot.length === 2 && e.pivot.every(Number.isFinite))) errors.push({ code: 'PIVOT', message: 'pivot must be [x, y]', path: p });
      if (e.scaleMode && !SCALE_MODES.includes(e.scaleMode)) errors.push({ code: 'SCALE_MODE', message: `unknown scale mode ${e.scaleMode}`, path: p });
      if (!(Number.isFinite(e.w) && Number.isFinite(e.h))) errors.push({ code: 'SIZE', message: 'w and h must be numbers', path: p });
      for (const k of ['img', 'frame', 'fill']) if (e[k] && !isColor(e[k]) && !(doc.assets || {})[e[k]]) warnings.push({ code: 'ASSET_MISSING', message: `${k} "${e[k]}" is not in assets`, path: p });
      if (e.font && !(doc.fonts || {})[e.font]) warnings.push({ code: 'FONT_MISSING', message: `font "${e.font}" is not defined`, path: p });
    });
  }
  for (const [k, v] of Object.entries(doc.assets || {})) if (typeof v !== 'string' || !v) errors.push({ code: 'ASSET', message: `asset ${k} must be a bank path or a data URL`, path: `assets.${k}` });
  return { ok: !errors.length, errors, warnings };
}

/** bank paths a document uses (the exporter packs these; data URLs are already inside the document) */
export function docAssetPaths(doc) {
  const out = new Set(), used = new Set();
  for (const s of Object.keys((doc && doc.screens) || {})) walkElements(doc.screens[s], (e) => { for (const k of ['img', 'frame', 'fill']) if (e[k] && !isColor(e[k])) used.add(e[k]); });
  for (const id of used) { const v = (doc.assets || {})[id]; if (typeof v === 'string' && !/^(data:|blob:|https?:)/.test(v)) out.add(v); }
  for (const f of Object.values((doc && doc.fonts) || {})) if (f && f.src && !/^data:/.test(f.src)) out.add(f.src);
  return [...out].sort();
}

/** the document a game runs with: settings.uiDoc over the game's default (GameAdapter.ui.defaultDoc), else null when the game has no `ui` */
export function resolveUiDoc(adapter, settings) {
  if (!adapter || !adapter.ui) return null;
  const base = adapter.ui.defaultDoc ? normalizeDoc(adapter.ui.defaultDoc()) : defaultUiDoc();
  return normalizeDoc(settings && settings.uiDoc, base);
}

/** "{texts.cta}" / "{time|time}" / "{score|int}" against a scope object; unknown paths render as '' */
export function bindText(tpl, scope) {
  return String(tpl).replace(/\{([\w.]+)(?:\|(\w+))?\}/g, (_, p, f) => {
    let v = scope;
    for (const k of p.split('.')) { v = v != null && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined; }
    if (v == null) return '';
    if (f === 'time') { const s = Math.max(0, Math.ceil(+v || 0)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
    if (f === 'pct') return String(Math.round(+v * 100));
    if (f === 'int') return String(Math.round(+v));
    return String(v);
  });
}
/** value of a dotted path in the scope (progress bind, `when`) */
export function readPath(scope, p) {
  let v = scope;
  for (const k of String(p).split('.')) v = v != null && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined;
  return v;
}
