// Bundled UI fonts (subset WOFF2 written by pipeline/ui/convert_ui.mjs) + coverage check.
//   data/fonts/index.json       [{id, family, weight, coverage, licence, b64?}] - the first font (Museo Sans Rounded, the
//                               Unity TMP font) carries its data and is bundled in every ad;
//   data/fonts/fonts_extra.json {id: base64 woff2} for the optional fonts (Liberation Sans, full Vietnamese). They are
//                               shipped in an ad only when the theme / level.ui.overrides use their family
//                               (src/export: usedUiFonts -> uiAssets.fonts), and registered in the studio by the UI editor.
// Text with characters a bundled font does not cover (e.g. Vietnamese stacked diacritics) falls back per glyph to
// Liberation Sans (familyFor).
import fonts from '../../data/fonts/index.json' with { type: 'json' };

const F = fonts[0] || null;
export const UI_FONT = F ? { id: F.id, family: F.family, weight: F.weight, bytes: F.bytes, licence: F.licence } : null;
export const FALLBACK_STACK = '"Segoe UI Black","Segoe UI","Arial Rounded MT Bold",Roboto,"Noto Sans","Helvetica Neue",Arial,system-ui,sans-serif';
// Font choices of the UI editor: bundled fonts only (no CDN), each followed by the fallback stack.
export const FONT_LIST = fonts.map((f) => ({
  id: f.id, family: f.family, weight: f.weight, bytes: f.bytes, optional: !f.b64, vi: !!f.vi, licence: f.licence,
  css: `"${f.family}", ${FALLBACK_STACK}`,
}));
const byFamily = new Map(fonts.map((f) => [f.family, f]));

const covers = (f, text) => {
  for (const ch of String(text ?? '')) {
    const u = ch.codePointAt(0);
    if (u < 0x20) continue;
    let ok = false;
    for (const [a, b] of f.coverage || []) { if (u >= a && u <= b) { ok = true; break; } if (u < a) break; }
    if (!ok) return false;
  }
  return true;
};
export function fontCovers(text, family = F && F.family) {
  const f = byFamily.get(family);
  return f ? covers(f, text) : false;
}
// first family of a CSS font-family list, unquoted
export const firstFamily = (css) => String(css || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
// ids of the bundled fonts whose family appears in a value (CSS font-family list, theme object, ...)
export function fontsIn(value) {
  const s = typeof value === 'string' ? value : JSON.stringify(value || '');
  return fonts.filter((f) => s.includes(f.family)).map((f) => f.id);
}
// CSS font-family for a text whose first (bundled) font misses a character: keep that font and fall back PER GLYPH to the
// bundled Liberation Sans (full Vietnamese; the export ships it when a shown text needs it, needsVietnameseFont), then the
// system stack. EDITOR R4: "Chạm để thu tiền" keeps Lilita for every glyph it has.
export const VI_FAMILY = 'LC Liberation Sans';
export function familyFor(text, css) {
  const first = firstFamily(css), f = byFamily.get(first);
  if (f && !covers(f, text)) return `"${first}", "${VI_FAMILY}", ${FALLBACK_STACK}`;
  return css;
}

const faceCss = (f, b64) => `@font-face{font-family:"${f.family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:100 1000;font-style:normal;font-display:block}`;
export function fontFaceCss() {
  if (!F) return '';
  return faceCss(F, F.b64);
}

// Injects the @font-face once per document. Returns a promise resolved when the face is loaded (or failed).
// extra: {id: base64 woff2} of optional fonts (assets.fonts()).
export function ensureFont(doc = typeof document !== 'undefined' ? document : null, extra = null) {
  if (!doc || !F) return Promise.resolve(false);
  if (!doc.getElementById('lcui-font')) {
    const st = doc.createElement('style');
    st.id = 'lcui-font';
    st.textContent = fontFaceCss();
    doc.head.appendChild(st);
  }
  if (extra) {
    for (const [id, b64] of Object.entries(extra)) {
      const f = fonts.find((x) => x.id === id);
      if (!f || !b64 || doc.getElementById('lcui-font-' + id)) continue;
      const st = doc.createElement('style');
      st.id = 'lcui-font-' + id;
      st.textContent = faceCss(f, b64);
      doc.head.appendChild(st);
    }
  }
  if (!doc.fonts || !doc.fonts.load) return Promise.resolve(true);
  return doc.fonts.load(`900 20px "${F.family}"`).then((l) => l.length > 0, () => false);
}
