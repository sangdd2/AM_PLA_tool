// The airport ad's UI document (studio-ui/1, owner EDITOR, docs/EDITOR.md): level.ui.doc, else data/ui/map4.studio-ui.json
// (UIAUDIO's conversion of Map4's Canvas). Rendered by ./runtime.js inside the sequence layer (src/runtime/sequence_play.js)
// in the Studio Preview and the exported ad, and edited by the UI tab's document editor (src/app/ui_doc/).
// Screens drawn: hud (money bar, gem bar, tutorial hand + text), win / lose (end card). `intro` (Map4's cloud intro is
// inactive in Unity) is shown only when level.ui.docIntro is true. World templates stay data for the editor (pins are drawn
// by src/ui).
import map4 from '../../../data/ui/map4.studio-ui.json' with { type: 'json' };
import { normalizeDoc } from './doc.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
// Lilita One has no Vietnamese stacked marks: the browser falls back per glyph to the bundled Liberation Sans
const VI_FALLBACK = '"LC Liberation Sans", "Arial Rounded MT Bold", Arial, sans-serif';

export function defaultAirportDoc() {
  const d = clone(map4);
  d.format = d.format || 'studio-ui/1';
  for (const f of Object.values(d.fonts || {})) if (f && !String(f.fallback || '').includes('Liberation')) f.fallback = VI_FALLBACK;
  // the tutorial hand/text are placed by the sequence layer on the step's target; the doc keeps their look (size, frames, font)
  return d;
}
// The Map4 doc UI (HUD, end card, world bubbles) is OFF: Chơi thử and the export draw the theme-based built-in UI (src/ui,
// edited in the "Nút & thông báo" tab). Only level.ui.map4Doc === true (no UI exposes it) brings the doc back.
export const docOn = (level) => !!(level && level.ui && level.ui.map4Doc === true && !level.ui.docOff);
export function docOf(level) {
  const own = level && level.ui && level.ui.doc;
  const d = normalizeDoc(own && typeof own === 'object' ? own : defaultAirportDoc());
  for (const f of Object.values(d.fonts || {})) if (f && !String(f.fallback || '').includes('Liberation')) f.fallback = VI_FALLBACK; // docs saved before the fallback existed
  // coin-fly target of the FX layer and the HUD coins (data-fx="coin"), also on docs saved before it existed (INTEGRATE)
  const icon = (d.screens.hud || []).flatMap((e) => [e, ...(e.children || [])]).find((e) => e.id === 'cashIcon');
  if (icon && !icon.fx) icon.fx = 'coin';
  return d;
}

// bank for the runtime: doc asset paths 'data/ui/<id>.webp' -> data URLs of the UI image sources (src/ui assets)
export function docBank(assets) {
  return {
    url(path) {
      const id = String(path).replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '');
      if (/\.woff2$/i.test(path)) { const f = assets && assets.fonts && assets.fonts(); return f && f[id] ? Promise.resolve('data:font/woff2;base64,' + f[id]) : Promise.reject(new Error('font ' + id)); }
      const u = assets && assets.image(id);
      return u ? Promise.resolve(u) : Promise.reject(new Error('missing ui image ' + id));
    },
  };
}

// asset ids the ad draws (export: ship only these UI images): visible elements of hud / win / lose (+ intro when
// level.ui.docIntro) and the world templates; hidden elements and unused assets ship nothing
export function docImageIds(doc, level = null) {
  const keys = new Set();
  const walk = (list, all = false) => { for (const e of list || []) { if (e.visible === false && !all) continue; for (const k of [e.img, e.fill, e.frame, ...(e.frames || [])]) if (k) keys.add(k); walk(e.children, all); } };
  for (const s of ['hud', 'win', 'lose', ...(level && level.ui && level.ui.docIntro ? ['intro'] : [])]) walk(doc && doc.screens && doc.screens[s]);
  for (const w of Object.values((doc && doc.world) || {})) walk(w && w.elements, true); // world states toggle visibility at run time (VIEW R1: angry bubble)
  const ids = new Set();
  for (const k of keys) { const v = doc.assets && doc.assets[k]; if (typeof v === 'string' && !/^data:/.test(v)) ids.add(v.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '')); }
  if (doc && doc.world && doc.world.plane) ids.add('emoji_angry'); // the angry face of the no-slot bubble (its img is empty in the doc; src/ui/world_doc.js draws emoji_angry)
  return [...ids];
}
