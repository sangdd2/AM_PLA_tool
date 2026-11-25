// UITheme (CONTRACTS_V2 §4): schema 'lumbercity.uitheme/1', validation, merge, component resolution and
// spec -> CSS. Pure (no DOM): used by createUI, the UI editor and node tests.
import classic from '../../data/themes/lumber_classic.json' with { type: 'json' };
import bold from '../../data/themes/lumber_bold.json' with { type: 'json' };

export const THEME_SCHEMA = 'lumbercity.uitheme/1';

// Component ids (contract) + 'button.edge' (off-screen unlock chip). 'endcard' has sub-parts.
// UIBTN (CONTRACTS_V4): 'button.truck' = the world-space button above EACH truck (states ready/busy/collect/loading/emoji);
// 'button.dispatch' (the old global bottom button) is no longer drawn: kept as a known id so older themes still validate.
export const COMPONENT_IDS = ['hud.money', 'hud.timer', 'hud.wait', 'hud.taskbar', 'button.unlock', 'button.edge', 'button.truck', 'button.dispatch', 'tooltip', 'hand', 'popup.reward', 'toast', 'cta', 'endcard', 'hud.upgrade'];
export const REQUIRED_COMPONENTS = ['hud.money', 'hud.timer', 'hud.wait', 'button.unlock', 'button.truck', 'tooltip', 'hand', 'popup.reward', 'cta', 'endcard', 'toast'];
export const ENDCARD_PARTS = ['background', 'panel', 'logo', 'icon', 'title', 'cash', 'cta', 'retry'];
// Unlock button states (docs/UI.md §8): locked = khóa (prerequisite not met; Unity CanShow and the sim hide it, preview
// only), poor = chưa đủ tiền (sim state 'locked': open, visible, cash < cost), affordable, guided, unlocked (0.9 s flash).
// UIBTN: + confirm (Unity two-step: the "Unlock" button opened next to the launcher; styles the confirm button) and
// unlocking (purchase accepted, build animation running; FX2 hook). While a confirm is open the launcher keeps its
// affordable / guided look.
export const UNLOCK_STATES = ['locked', 'poor', 'affordable', 'guided', 'confirm', 'unlocking', 'unlocked'];
export const REQUIRED_UNLOCK_STATES = ['locked', 'affordable', 'guided', 'unlocked'];
// a state layered on another one: spec(poor) = base + states.locked + states.poor (old themes: poor looks like locked)
export const STATE_INHERIT = { poor: 'locked' };
export const DISPATCH_STATES = ['ready', 'collect', 'disabled'];
// Truck button modes (snapshot.trucks[i].button.mode = Unity PATruckController buttonMode 2/1/3) + 'loading' (servicing:
// Unity shows NO button; optional non-tappable progress marker, hidden in the built-in themes).
export const TRUCK_STATES = ['ready', 'busy', 'collect', 'processFill', 'loading', 'emoji'];
export const ANIM = {
  idle: ['none', 'pulse', 'bob', 'shine', 'tap', 'glow', 'wiggle', 'beat', 'wobble', 'build'],
  enter: ['none', 'pop', 'slide', 'fade'],
  press: ['none', 'squash', 'glow', 'bounce'],
};
export const BG_TYPES = ['none', 'color', 'gradient', 'image'];
export const ICON_POS = ['left', 'right', 'top', 'bottom', 'none'];
export const TEXT_ALIGN = ['left', 'center', 'right'];
export const SIZE_UNITS = ['px', '%'];

// Sub-elements (children) of a component: components[id].parts[partId] (and states[st].parts[partId]) hold the child's
// own spec. kind image: {image, size, offset:[x,y], tint, opacity, visible}; text: {font, offset, visible}; bar:
// {color, track, height, visible}. 'legacy' = the older field the child was styled with (icon, subIcon, font, progress):
// it stays valid and is folded under the part (parts win), so themes without parts render exactly as before.
export const COMPONENT_PARTS = {
  'hud.money': [
    { id: 'coin', kind: 'image', legacy: 'icon', vi: 'Biểu tượng tiền', en: 'Coin icon' },
    { id: 'amount', kind: 'text', legacy: 'font', vi: 'Số tiền', en: 'Amount' },
  ],
  'hud.wait': [
    { id: 'icon', kind: 'image', legacy: 'icon', vi: 'Biểu tượng', en: 'Icon' },
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Chữ', en: 'Label' },
    { id: 'bar', kind: 'bar', legacy: 'progress', vi: 'Thanh tiến độ', en: 'Progress bar' },
  ],
  // Task bar (Unity TaskLayer): fill = progress track (image = frame sprite), card = task card behind the text, reward = reward text
  'hud.taskbar': [
    { id: 'fill', kind: 'bar', legacy: null, vi: 'Thanh tiến độ', en: 'Progress fill' },
    { id: 'card', kind: 'image', legacy: null, vi: 'Thẻ nhiệm vụ', en: 'Task card' },
    { id: 'reward', kind: 'text', legacy: null, vi: 'Chữ thưởng', en: 'Reward' },
    { id: 'card2', kind: 'image', legacy: null, vi: 'Thẻ thứ 2 (một dòng chữ)', en: 'Second card (one line of text)' },
    { id: 'cardDone', kind: 'image', legacy: null, vi: 'Thẻ hoàn thành (nhấn để nhận)', en: 'Completed card (click to claim)' },
    { id: 'milestone', kind: 'image', legacy: null, vi: 'Hộp mốc: chưa đạt', en: 'Milestone box: locked' },
    { id: 'milestoneDone', kind: 'image', legacy: null, vi: 'Hộp mốc: đã đạt', en: 'Milestone box: reached' },
    { id: 'hand', kind: 'image', legacy: null, vi: 'Bàn tay lần đầu', en: 'First-time hand' },
    { id: 'icon', kind: 'image', legacy: null, vi: 'Biểu tượng nhiệm vụ', en: 'Task icon' },
    { id: 'phase', kind: 'text', legacy: null, vi: 'Chữ "Giai đoạn n"', en: '"Phase n" label' },
    { id: 'percent', kind: 'text', legacy: null, vi: 'Chữ phần trăm', en: 'Percent label' },
  ],
  'button.unlock': [
    { id: 'pin', kind: 'image', legacy: 'icon', vi: 'Ghim / vòng', en: 'Pin / ring' },
    { id: 'lock', kind: 'image', legacy: null, vi: 'Biểu tượng khóa', en: 'Lock icon' },
    { id: 'coin', kind: 'image', legacy: 'subIcon', vi: 'Biểu tượng tiền', en: 'Coin icon' },
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Chữ giá', en: 'Cost label' },
  ],
  'button.truck': [
    { id: 'icon', kind: 'image', legacy: 'icon', vi: 'Biểu tượng', en: 'Icon' },
    { id: 'badge', kind: 'image', legacy: null, vi: 'Huy hiệu (mũi tên / đồng hồ cát)', en: 'Badge (arrow / hourglass)' },
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Chữ trạng thái', en: 'Mode label' },
    { id: 'amount', kind: 'text', legacy: null, vi: 'Số tiền thưởng', en: 'Reward amount' },
    { id: 'ring', kind: 'bar', legacy: null, vi: 'Vòng tiến độ', en: 'Progress ring' },
    { id: 'processFill', kind: 'image', legacy: null, vi: 'Ảnh tiến độ đổ xăng', en: 'Refuelling fill image' },
    { id: 'emojiAngry', kind: 'image', legacy: null, vi: 'Emoji giận (hết chỗ đỗ)', en: 'Angry emoji (no free slot)' },
  ],
  'button.dispatch': [
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Chữ', en: 'Label' },
    { id: 'coin', kind: 'image', legacy: 'subIcon', vi: 'Biểu tượng tiền', en: 'Coin icon' },
  ],
  'popup.reward': [
    { id: 'icon', kind: 'image', legacy: 'icon', vi: 'Biểu tượng tiền', en: 'Coin icon' },
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Chữ thưởng', en: 'Amount' },
  ],
  'endcard.cash': [
    { id: 'icon', kind: 'image', legacy: 'icon', vi: 'Biểu tượng tiền', en: 'Coin icon' },
    { id: 'label', kind: 'text', legacy: 'font', vi: 'Số tiền', en: 'Amount' },
  ],
};
export const partsOf = (comp) => COMPONENT_PARTS[comp] || [];
const isObjP = (v) => v && typeof v === 'object' && !Array.isArray(v);
// fold the legacy fields of one spec layer (base or a state) under its parts (parts win)
export function foldParts(comp, layer) {
  const defs = COMPONENT_PARTS[comp];
  if (!defs || !isObjP(layer)) return layer;
  const out = { ...layer };
  const parts = { ...(isObjP(layer.parts) ? layer.parts : {}) };
  for (const d of defs) {
    let leg = null;
    if (d.legacy === 'font') leg = isObjP(layer.font) ? { font: layer.font } : null;
    else if (d.legacy) leg = isObjP(layer[d.legacy]) ? layer[d.legacy] : null;
    const own = isObjP(parts[d.id]) ? parts[d.id] : null;
    if (leg || own) parts[d.id] = leg ? mergePatch(leg, own || {}) : own;
  }
  if (Object.keys(parts).length) out.parts = parts;
  return out;
}

export const BUILTIN_THEMES = { [classic.id]: classic, [bold.id]: bold };
export const DEFAULT_THEME_ID = classic.id;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// RFC 7386 merge patch (null deletes, arrays replaced). Never mutates its inputs.
export function mergePatch(target, patch) {
  if (!isObj(patch)) return clone(patch);
  const out = isObj(target) ? clone(target) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = isObj(v) ? mergePatch(out[k], v) : clone(v);
  }
  return out;
}
// Minimal merge patch turning base into edited (inverse of mergePatch).
export function diffPatch(base, edited) {
  if (!isObj(base) || !isObj(edited)) return clone(edited);
  const out = {};
  for (const k of Object.keys(base)) if (!(k in edited)) out[k] = null;
  for (const [k, v] of Object.entries(edited)) {
    if (!(k in base)) out[k] = clone(v);
    else if (isObj(v) && isObj(base[k])) { const d = diffPatch(base[k], v); if (Object.keys(d).length) out[k] = d; }
    else if (JSON.stringify(v) !== JSON.stringify(base[k])) out[k] = clone(v);
  }
  return out;
}

// mergeTheme(base, patch) -> theme. A theme with missing components gets them from the classic theme
// (resolveTheme), so partial themes and old saves keep rendering.
export const mergeTheme = (base, patch) => mergePatch(base, patch || {});
// Style overrides per orientation: ui.overrides (legacy, shared) + ui.overridesBy[orient] (own edits). The editor writes only
// ui.overridesBy[orient] (splitOverrides first copies the legacy shared patch into both sides), so the two never affect each other.
export function overridesFor(ui, orient) {
  const sh = ui && ui.overrides, own = ui && ui.overridesBy && ui.overridesBy[orient];
  const has = (o) => o && Object.keys(o).length;
  return has(own) ? mergePatch(sh || {}, own) : (has(sh) ? sh : null);
}
/** Mutates `ui` (a level.ui the caller already copied): the shared patch becomes each orientation's own copy. */
export function splitOverrides(ui) {
  const by = { portrait: clone((ui.overridesBy || {}).portrait) || {}, landscape: clone((ui.overridesBy || {}).landscape) || {} };
  if (ui.overrides && Object.keys(ui.overrides).length) for (const o of ['portrait', 'landscape']) by[o] = mergePatch(ui.overrides, by[o]);
  ui.overridesBy = by;
  ui.overrides = {};
  return by;
}
// Host theme sources (the studio registers () => project.themes) so a theme id saved in the project resolves everywhere
// in the studio (UI editor, Studio Preview) exactly like the export does (it ships project themes in __THEMES__).
const themeSources = [];
export function registerThemeSource(fn) {
  themeSources.push(fn);
  return () => { const i = themeSources.indexOf(fn); if (i >= 0) themeSources.splice(i, 1); };
}
function registeredTheme(id) {
  for (const fn of themeSources) { try { const t = fn() && fn()[id]; if (t) return t; } catch { /* ignore */ } }
  return null;
}
export function resolveTheme(theme) {
  if (typeof theme === 'string') theme = registeredTheme(theme) || BUILTIN_THEMES[theme] || classic;
  const t = mergePatch(classic, theme || {});
  // a theme made before the 'poor' state (its own unlock states, no 'poor') keeps its look: poor = its locked
  const own = theme && theme.components && theme.components['button.unlock'];
  if (own && isObjP(own.states) && !own.states.poor && t.components['button.unlock'].states) t.components['button.unlock'].states.poor = {};
  t.schema = THEME_SCHEMA;
  return t;
}
export function getTheme(id, themes = {}) {
  return resolveTheme(themes[id] || BUILTIN_THEMES[id] || classic);
}

// componentSpec(theme, 'button.unlock', 'guided') -> merged spec (base + states[state]); 'endcard.cta' etc. for parts.
export function componentSpec(theme, id, state) {
  const comps = theme.components || {};
  let spec;
  if (id.startsWith('endcard.')) {
    const part = id.slice(8);
    const ec = comps.endcard || {};
    spec = part === 'cta' ? mergePatch(comps.cta || {}, ec.cta || {}) : clone(ec[part] || {});
  } else spec = clone(comps[id] || (id === 'hud.upgrade' ? comps.cta : null) || {}); // OUTRO_UPGRADE: themes without hud.upgrade use the CTA look
  const states = spec.states;
  delete spec.states;
  spec = foldParts(id, spec);
  if (state && states) {
    const inh = STATE_INHERIT[state];
    if (inh && states[inh]) spec = mergePatch(spec, foldParts(id, states[inh]));
    if (states[state]) spec = mergePatch(spec, foldParts(id, states[state]));
  }
  return spec;
}

// ---- tokens --------------------------------------------------------------------------------------------
export function tokenValue(v, tokens = {}) {
  if (typeof v !== 'string' || v[0] !== '@') return v;
  const k = v.slice(1);
  return tokens.colors?.[k] ?? tokens.shadows?.[k] ?? tokens.radii?.[k] ?? v;
}
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|white|black|none|currentColor)$/i;
export const isColor = (v) => typeof v === 'string' && COLOR_RE.test(v.trim());

// [v] | [v,h] | [t,r,b,l] -> [t,r,b,l]
export function box4(p) {
  if (typeof p === 'number') return [p, p, p, p];
  if (!Array.isArray(p) || !p.length) return [0, 0, 0, 0];
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2 || p.length === 3) return [p[0], p[1], p[2] ?? p[0], p[1]];
  return p.slice(0, 4);
}

// Text stroke as layered text-shadows (works on every engine; -webkit-text-stroke eats into the glyphs).
export function strokeShadow(stroke, tokens) {
  if (!stroke || !(stroke.width > 0)) return '';
  const w = stroke.width, c = tokenValue(stroke.color, tokens) || '#000';
  const out = [];
  const n = w <= 2 ? 8 : 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(`${(Math.cos(a) * w).toFixed(2)}px ${(Math.sin(a) * w).toFixed(2)}px 0 ${c}`);
  }
  out.push(`0 ${Math.max(1, w * 0.8).toFixed(1)}px 0 ${c}`);
  return out.join(',');
}

// spec -> {box, text} CSS strings. imageUrl(id) resolves UI image ids (data/ui) to URLs.
// env: {W, H} screen size for sizeUnit '%'.
export function specCss(spec, tokens = {}, imageUrl = () => null, imageMeta = () => null, env = {}) {
  const box = [];
  const tv = (v) => tokenValue(v, tokens);
  const bg = spec.bg || { type: 'none' };
  if (bg.type === 'color' && bg.color) box.push(`background:${tv(bg.color)}`);
  else if (bg.type === 'gradient') {
    const from = tv(bg.from) || '#fff', to = tv(bg.to) || '#000';
    box.push(bg.radial ? `background:radial-gradient(circle at 50% 40%,${from},${to} 75%)` : `background:linear-gradient(${bg.angle ?? 180}deg,${from},${to})`);
  } else if (bg.type === 'image' && bg.image) {
    const url = imageUrl(bg.image);
    const meta = imageMeta(bg.image);
    const slice = bg.slice || meta?.slice;
    if (url && slice) {
      const sw = bg.sliceWidth ?? Math.round(slice[0] / 2);
      const ws = slice.map((s) => Math.round((s / slice[0]) * sw));
      box.push('border-style:solid', 'border-color:transparent', `border-width:0`,
        `border-image-source:url("${url}")`, `border-image-slice:${slice.join(' ')} fill`, `border-image-width:${ws.map((v) => v + 'px').join(' ')}`, 'border-image-repeat:stretch');
    } else if (url) box.push(`background:url("${url}") center/${bg.fit === 'contain' ? 'contain' : '100% 100%'} no-repeat`);
    else if (bg.fallback) box.push(`background:${tv(bg.fallback)}`);
  }
  const hasSliceImg = bg.type === 'image' && box.some((s) => s.startsWith('border-image-source'));
  if (!hasSliceImg && spec.border && spec.border.width > 0) box.push(`border:${spec.border.width}px ${spec.border.style || 'solid'} ${tv(spec.border.color) || '#000'}`);
  if (spec.radius !== undefined) box.push(`border-radius:${typeof spec.radius === 'number' ? spec.radius + 'px' : tv(spec.radius)}`);
  const sh = shadowCss(spec.shadow, tokens);
  if (sh) box.push(`box-shadow:${sh}`);
  if (spec.padding !== undefined) box.push(`padding:${box4(spec.padding).map((v) => v + 'px').join(' ')}`);
  if (spec.gap !== undefined) box.push(`gap:${spec.gap}px`);
  if (spec.size) {
    // sizeUnit '%': percent of the screen (env.W/H); sizeMode 'fixed': exact size instead of a minimum
    const pc = spec.sizeUnit === '%';
    const px = (v, i) => (pc ? Math.round((v / 100) * (i ? env.H || 844 : env.W || 390)) : v);
    const fixed = spec.sizeMode === 'fixed';
    if (spec.size[0] > 0) box.push(`${fixed ? 'width' : 'min-width'}:${px(spec.size[0], 0)}px`);
    if (spec.size[1] > 0) box.push(`${fixed ? 'height' : 'min-height'}:${px(spec.size[1], 1)}px`);
  }
  if (spec.maxWidth) box.push(`max-width:${spec.maxWidth}px`);
  if (spec.opacity !== undefined) box.push(`opacity:${spec.opacity}`);
  if (spec.filter) box.push(`filter:${spec.filter}`);
  return { box: box.join(';'), text: textCss(spec.font, tokens) };
}

// font spec -> CSS (family, size, weight, colour, transform, letter spacing, line height, align, outline)
export function textCss(font, tokens = {}) {
  const f = font || {};
  const text = [];
  if (f.family) text.push(`font-family:${tokenValue(f.family, tokens)}`);
  if (f.size) text.push(`font-size:${f.size}px`);
  if (f.weight) text.push(`font-weight:${f.weight}`);
  if (f.color) text.push(`color:${tokenValue(f.color, tokens)}`);
  if (f.transform) text.push(`text-transform:${f.transform}`);
  if (f.letterSpacing !== undefined) text.push(`letter-spacing:${f.letterSpacing}px`);
  if (f.lineHeight !== undefined) text.push(`line-height:${f.lineHeight}`);
  if (f.align) text.push(`text-align:${f.align}`);
  const ts = strokeShadow(f.stroke, tokens);
  text.push(`text-shadow:${ts || f.shadow || 'none'}`);
  return text.join(';');
}

// shadow: CSS string, token ('@drop') or {x, y, blur, spread, color} -> CSS box-shadow ('' = none)
export function shadowCss(v, tokens = {}) {
  if (!v || v === 'none') return '';
  if (isObjP(v)) {
    const c = tokenValue(v.color, tokens) || 'rgba(0,0,0,.35)';
    return `${v.inset ? 'inset ' : ''}${+v.x || 0}px ${+v.y || 0}px ${Math.max(0, +v.blur || 0)}px ${+v.spread || 0}px ${c}`;
  }
  return tokenValue(v, tokens);
}

// ---- validation -----------------------------------------------------------------------------------------
// validateTheme(theme, {images?: Set|array of known image ids}) -> [{severity, code, path, message}]
export function validateTheme(theme, { images = null } = {}) {
  const out = [];
  const add = (severity, code, p, message) => out.push({ severity, code, path: p, message });
  const known = images ? new Set(images) : null;
  if (!isObj(theme)) { add('error', 'theme.type', '', 'theme must be an object'); return out; }
  if (theme.schema !== THEME_SCHEMA) add('error', 'theme.schema', 'schema', `schema must be "${THEME_SCHEMA}"`);
  if (typeof theme.id !== 'string' || !/^[a-z0-9_.-]+$/i.test(theme.id)) add('error', 'theme.id', 'id', 'id must be a non-empty identifier');
  if (typeof theme.name !== 'string' || !theme.name) add('warning', 'theme.name', 'name', 'name missing');
  const tk = theme.tokens;
  if (!isObj(tk)) add('error', 'tokens.missing', 'tokens', 'tokens missing');
  else {
    for (const [k, v] of Object.entries(tk.colors || {})) if (!isColor(v)) add('error', 'color.invalid', `tokens.colors.${k}`, `"${v}" is not a colour`);
    if (typeof tk.fontFamily !== 'string' || !tk.fontFamily) add('error', 'tokens.fontFamily', 'tokens.fontFamily', 'fontFamily missing');
  }
  const comps = theme.components;
  if (!isObj(comps)) { add('error', 'components.missing', 'components', 'components missing'); return out; }
  for (const id of REQUIRED_COMPONENTS) if (!isObj(comps[id])) add('error', 'component.missing', `components.${id}`, `component ${id} missing`);
  for (const id of Object.keys(comps)) if (!COMPONENT_IDS.includes(id)) add('warning', 'component.unknown', `components.${id}`, `unknown component ${id}`);
  const checkColor = (v, p) => {
    if (v === undefined) return;
    const r = tokenValue(v, tk || {});
    if (typeof v === 'string' && v[0] === '@' && r === v) add('error', 'token.unknown', p, `unknown token ${v}`);
    else if (!isColor(r)) add('error', 'color.invalid', p, `"${v}" is not a colour`);
  };
  const checkImage = (id, p) => {
    if (id === undefined || id === '') return;
    if (typeof id !== 'string') add('error', 'image.type', p, 'image id must be a string');
    else if (known && !known.has(id)) add('error', 'image.unknown', p, `image "${id}" is not in data/ui`);
  };
  const compOf = (p) => { const q = p.replace(/^components./, ''); if (q.startsWith('endcard.')) return q.split('.').slice(0, 2).join('.'); return COMPONENT_IDS.filter((c) => q === c || q.startsWith(c + '.')).sort((x, y) => y.length - x.length)[0] || ''; };
  const checkSpec = (s, p) => {
    if (!isObj(s)) { add('error', 'spec.type', p, 'component spec must be an object'); return; }
    if (s.hideText !== undefined && typeof s.hideText !== 'boolean') add('error', 'hideText.type', p + '.hideText', 'hideText must be true or false');
    if (s.size !== undefined && !(Array.isArray(s.size) && s.size.length === 2 && s.size.every((n) => typeof n === 'number' && n >= 0))) add('error', 'size.invalid', p + '.size', 'size must be [w,h] numbers >= 0');
    if (s.bg !== undefined) {
      if (!isObj(s.bg) || !BG_TYPES.includes(s.bg.type)) add('error', 'bg.type', p + '.bg', `bg.type must be one of ${BG_TYPES.join('|')}`);
      else {
        if (s.bg.type === 'color') checkColor(s.bg.color, p + '.bg.color');
        if (s.bg.type === 'gradient') { checkColor(s.bg.from, p + '.bg.from'); checkColor(s.bg.to, p + '.bg.to'); }
        if (s.bg.type === 'image') checkImage(s.bg.image, p + '.bg.image');
      }
    }
    if (s.border !== undefined) {
      if (!isObj(s.border) || typeof s.border.width !== 'number' || s.border.width < 0) add('error', 'border.invalid', p + '.border', 'border must be {width>=0, color}');
      else if (s.border.width > 0) checkColor(s.border.color, p + '.border.color');
    }
    if (s.radius !== undefined && !(typeof s.radius === 'number' && s.radius >= 0) && !(typeof s.radius === 'string' && s.radius[0] === '@')) add('error', 'radius.invalid', p + '.radius', 'radius must be a number >= 0');
    if (s.font !== undefined) {
      if (!isObj(s.font)) add('error', 'font.type', p + '.font', 'font must be an object');
      else {
        if (s.font.size !== undefined && !(typeof s.font.size === 'number' && s.font.size >= 6 && s.font.size <= 160)) add('error', 'font.size', p + '.font.size', 'font size must be 6..160 px');
        if (s.font.weight !== undefined && !(Number(s.font.weight) >= 100 && Number(s.font.weight) <= 1000)) add('error', 'font.weight', p + '.font.weight', 'font weight must be 100..1000');
        checkColor(s.font.color, p + '.font.color');
        if (s.font.stroke && s.font.stroke.width > 0) checkColor(s.font.stroke.color, p + '.font.stroke.color');
      }
    }
    if (s.icon !== undefined) {
      if (!isObj(s.icon)) add('error', 'icon.type', p + '.icon', 'icon must be an object');
      else {
        checkImage(s.icon.image, p + '.icon.image');
        checkImage(s.icon.pressed, p + '.icon.pressed');
        if (s.icon.pos !== undefined && !ICON_POS.includes(s.icon.pos)) add('error', 'icon.pos', p + '.icon.pos', `icon.pos must be one of ${ICON_POS.join('|')}`);
      }
    }
    if (s.subIcon !== undefined && isObj(s.subIcon)) checkImage(s.subIcon.image, p + '.subIcon.image');
    if (s.font && isObj(s.font) && s.font.align !== undefined && !TEXT_ALIGN.includes(s.font.align)) add('error', 'font.align', p + '.font.align', `font.align must be one of ${TEXT_ALIGN.join('|')}`);
    if (isObj(s.shadow)) checkColor(s.shadow.color, p + '.shadow.color');
    if (s.sizeUnit !== undefined && !SIZE_UNITS.includes(s.sizeUnit)) add('error', 'size.unit', p + '.sizeUnit', `sizeUnit must be one of ${SIZE_UNITS.join('|')}`);
    if (s.z !== undefined && !(Number.isInteger(s.z) && s.z >= -50 && s.z <= 50)) add('error', 'z.invalid', p + '.z', 'z (layer) must be an integer -50..50');
    if (s.visible !== undefined && typeof s.visible !== 'boolean') add('error', 'visible.type', p + '.visible', 'visible must be true/false');
    if (isObj(s.icon) && s.icon.tint) checkColor(s.icon.tint, p + '.icon.tint');
    if (s.parts !== undefined) {
      if (!isObj(s.parts)) add('error', 'parts.type', p + '.parts', 'parts must be an object');
      else {
        const defs = COMPONENT_PARTS[compOf(p)] || [];
        for (const [pid, ps] of Object.entries(s.parts)) {
          const d = defs.find((x) => x.id === pid);
          const pp = `${p}.parts.${pid}`;
          if (!d) { add('warning', 'part.unknown', pp, `unknown part ${pid}`); continue; }
          if (!isObj(ps)) { add('error', 'part.type', pp, 'part spec must be an object'); continue; }
          if (d.kind === 'image') { checkImage(ps.image, pp + '.image'); if (ps.tint) checkColor(ps.tint, pp + '.tint'); }
          if (d.kind === 'bar') { checkColor(ps.color, pp + '.color'); checkColor(ps.track, pp + '.track'); }
          if (ps.font !== undefined) checkSpec({ font: ps.font }, pp);
          if (ps.visible !== undefined && typeof ps.visible !== 'boolean') add('error', 'visible.type', pp + '.visible', 'visible must be true/false');
        }
      }
    }
    if (s.anim !== undefined) {
      if (!isObj(s.anim)) add('error', 'anim.type', p + '.anim', 'anim must be an object');
      else for (const k of Object.keys(ANIM)) if (s.anim[k] !== undefined && !ANIM[k].includes(s.anim[k])) add('error', 'anim.invalid', `${p}.anim.${k}`, `anim.${k} must be one of ${ANIM[k].join('|')}`);
    }
  };
  for (const [id, c] of Object.entries(comps)) {
    if (!isObj(c)) continue;
    if (id === 'endcard') {
      for (const part of Object.keys(c)) {
        if (!ENDCARD_PARTS.includes(part)) add('warning', 'endcard.part', `components.endcard.${part}`, `unknown end card part ${part}`);
        else checkSpec(c[part], `components.endcard.${part}`);
      }
      for (const part of ['title', 'logo', 'cta', 'retry', 'background']) if (!(part in c)) add('error', 'endcard.missing', `components.endcard.${part}`, `end card part ${part} missing`);
      continue;
    }
    const { states, ...base } = c;
    checkSpec(base, `components.${id}`);
    if (states !== undefined) {
      if (!isObj(states)) add('error', 'states.type', `components.${id}.states`, 'states must be an object');
      else for (const [st, s] of Object.entries(states)) checkSpec(s, `components.${id}.states.${st}`);
    }
    if (id === 'button.unlock') for (const st of REQUIRED_UNLOCK_STATES) if (!states || !(st in states)) add('error', 'states.missing', `components.${id}.states.${st}`, `unlock state ${st} missing`);
  }
  return out;
}

// Editable fields per component (UI editor no-code controls). type: color|number|select|image|text|toggle
export const SPEC_FIELDS = [
  { path: 'bg.type', type: 'select', options: BG_TYPES, vi: 'Kiểu nền', en: 'Background' },
  { path: 'bg.color', type: 'color', vi: 'Màu nền', en: 'Background colour', when: (s) => s.bg?.type === 'color' },
  { path: 'bg.from', type: 'color', vi: 'Gradient từ', en: 'Gradient from', when: (s) => s.bg?.type === 'gradient' },
  { path: 'bg.to', type: 'color', vi: 'Gradient đến', en: 'Gradient to', when: (s) => s.bg?.type === 'gradient' },
  { path: 'bg.angle', type: 'number', min: 0, max: 360, step: 15, vi: 'Góc', en: 'Angle', when: (s) => s.bg?.type === 'gradient' },
  { path: 'bg.image', type: 'image', vi: 'Ảnh nền', en: 'Background image', when: (s) => s.bg?.type === 'image' },
  { path: 'border.width', type: 'number', min: 0, max: 12, step: 1, vi: 'Viền (px)', en: 'Border (px)' },
  { path: 'border.color', type: 'color', vi: 'Màu viền', en: 'Border colour' },
  { path: 'radius', type: 'number', min: 0, max: 999, step: 1, vi: 'Bo góc', en: 'Radius' },
  { path: 'shadow', type: 'shadow', vi: 'Đổ bóng', en: 'Shadow' },
  { path: 'font.size', type: 'number', min: 8, max: 72, step: 1, vi: 'Cỡ chữ', en: 'Font size' },
  { path: 'font.weight', type: 'select', options: [400, 600, 700, 800, 900], vi: 'Độ đậm', en: 'Weight' },
  { path: 'font.color', type: 'color', vi: 'Màu chữ', en: 'Text colour' },
  { path: 'font.stroke.width', type: 'number', min: 0, max: 8, step: 1, vi: 'Viền chữ', en: 'Text outline' },
  { path: 'font.stroke.color', type: 'color', vi: 'Màu viền chữ', en: 'Outline colour' },
  { path: 'icon.image', type: 'image', vi: 'Biểu tượng', en: 'Icon' },
  { path: 'icon.size', type: 'number', min: 0, max: 160, step: 1, vi: 'Cỡ biểu tượng', en: 'Icon size' },
  { path: 'size.0', type: 'number', min: 0, max: 600, step: 1, vi: 'Rộng tối thiểu', en: 'Min width' },
  { path: 'size.1', type: 'number', min: 0, max: 400, step: 1, vi: 'Cao tối thiểu', en: 'Min height' },
  { path: 'anim.idle', type: 'select', options: ANIM.idle, vi: 'Hiệu ứng chờ', en: 'Idle animation' },
  { path: 'anim.enter', type: 'select', options: ANIM.enter, vi: 'Hiệu ứng xuất hiện', en: 'Enter animation' },
  { path: 'anim.press', type: 'select', options: ANIM.press, vi: 'Hiệu ứng nhấn', en: 'Press animation' },
];

export function getPath(o, p) {
  return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
}
export function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  for (let i = 0; i < ks.length - 1; i++) {
    const k = ks[i];
    const nextIsIdx = /^\d+$/.test(ks[i + 1]);
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = nextIsIdx ? [] : {};
    cur = cur[k];
  }
  cur[ks[ks.length - 1]] = v;
  return o;
}
