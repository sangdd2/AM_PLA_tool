// UI image sources for createUI: {image(id) -> url|null, meta(id) -> {w,h,slice}|null, ids() -> [id], fonts() -> {id: b64}}.
//   builtinUIAssets()        images used by the built-in themes (data/ui/embedded_core.json, bundled) + whatever a host
//                            registered with registerUIAssets (the studio: all data/ui images and optional fonts, so the
//                            Studio Preview renders every override the UI editor can make; an exported ad registers nothing)
//   uiAssetsFrom(pack)       pack = {meta, data:{id: base64 webp}, fonts?:{id: base64 woff2}} (export: only the used ones)
//   uiAssetsFromBank(bank)   runtime asset bank fallback (data/textures/ui_* names), merged over builtins
import core from '../../data/ui/embedded_core.json' with { type: 'json' };

// data/ui ids -> legacy data/textures base names (FIDELITY's earlier UI conversion)
const BANK_ALIAS = { icon_cash: 'ui_icon_cash', hand_normal: 'ui_hand_normal', hand_clicked: 'ui_hand_clicked', logo_lumber: 'ui_logo_lumber', button_green: 'ui_button' };

export function uiAssetsFrom(src) {
  const data = (src && src.data) || {};
  const meta = (src && src.meta) || {};
  const fonts = (src && src.fonts) || null;
  const cache = new Map();
  return {
    image(id) {
      if (!id || !data[id]) return null;
      if (!cache.has(id)) {
        const v = data[id];
        cache.set(id, v.startsWith('data:') ? v : `data:image/webp;base64,${v}`);
      }
      return cache.get(id);
    },
    meta: (id) => meta[id] || null,
    ids: () => Object.keys(data),
    fonts: () => fonts,
  };
}

const registered = [];
// Host-wide extra UI assets (studio only). Returns an unregister function.
export function registerUIAssets(src) {
  const a = src && typeof src.image === 'function' ? src : uiAssetsFrom(src);
  registered.push(a);
  return () => { const i = registered.indexOf(a); if (i >= 0) registered.splice(i, 1); };
}

function firstOf(list, f) { for (const s of list) { const v = f(s); if (v) return v; } return null; }
function mergeFonts(list) {
  let out = null;
  for (const s of list) { const f = s && s.fonts && s.fonts(); if (f) out = { ...(out || {}), ...f }; }
  return out;
}

let coreAssets = null;
let builtin = null;
export function builtinUIAssets() {
  if (!coreAssets) coreAssets = uiAssetsFrom(core);
  if (!builtin) {
    builtin = {
      image: (id) => coreAssets.image(id) || firstOf(registered, (s) => s.image(id)),
      meta: (id) => coreAssets.meta(id) || firstOf(registered, (s) => s.meta && s.meta(id)),
      // ids(): the images bundled in the runtime itself (src/export ships the other used ones), not the registered ones
      ids: () => coreAssets.ids(),
      fonts: () => mergeFonts(registered),
    };
  }
  return builtin;
}

// first non-null of several asset sources
export function chainAssets(...list) {
  const srcs = list.filter(Boolean);
  return {
    image: (id) => firstOf(srcs, (s) => s.image(id)),
    meta: (id) => firstOf(srcs, (s) => s.meta && s.meta(id)),
    ids: () => [...new Set(srcs.flatMap((s) => (s.ids ? s.ids() : [])))],
    fonts: () => mergeFonts(srcs),
  };
}

export function uiAssetsFromBank(bank) {
  const b = bank && typeof bank.image === 'function' ? bank : null;
  const fromBank = b ? { image: (id) => (BANK_ALIAS[id] ? b.image(BANK_ALIAS[id]) : null), meta: () => null, ids: () => [] } : null;
  return chainAssets(builtinUIAssets(), fromBank);
}
