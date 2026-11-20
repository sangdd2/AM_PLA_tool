// Docking layout model (pure, no DOM). Every function returns a NEW state. Ported/adapted from StudioCore shell/layout/model.mjs.
// A panel id is in ONE place: a zone tab list, the floats list (float or pip), or nowhere (= closed). `seen` remembers placed
// panels so a closed panel stays closed; a panel registered later is placed at its defaultZone.
export const ZONES = ['left', 'right', 'bottom', 'top'];
export const LAYOUT_VERSION = 1;
const clone = (x) => JSON.parse(JSON.stringify(x));
const zone = (size, open) => ({ tabs: [], active: null, size, open });

export function emptyLayout() {
  return {
    v: LAYOUT_VERSION,
    zones: { left: zone(260, true), right: zone(320, true), bottom: zone(240, true), top: zone(180, false) },
    floats: [], seen: [], max: null, focus: null, z: 10,
  };
}
/** where a panel is: { zone, index } | { float: true, pip } | null (closed) */
export function locate(s, id) {
  for (const z of ZONES) { const i = s.zones[z].tabs.indexOf(id); if (i >= 0) return { zone: z, index: i }; }
  const f = s.floats.find((x) => x.id === id);
  return f ? { float: true, pip: !!f.pip } : null;
}
function detach(s, id) {
  for (const z of ZONES) {
    const zn = s.zones[z], i = zn.tabs.indexOf(id);
    if (i < 0) continue;
    zn.tabs.splice(i, 1);
    if (zn.active === id) zn.active = zn.tabs[Math.min(i, zn.tabs.length - 1)] ?? null;
  }
  s.floats = s.floats.filter((f) => f.id !== id);
  if (s.max === id) s.max = null;
}
const remember = (s, id) => { if (!s.seen.includes(id)) s.seen.push(id); };

/** put a panel as a tab of `dock` at `index` (null = end); the zone opens and the tab becomes active */
export function placeTab(state, id, dock, index = null) {
  const s = clone(state);
  if (!ZONES.includes(dock)) return floatPanel(s, id, null);
  const from = locate(s, id);
  if (from && !from.float && from.zone === dock && index != null && from.index < index) index -= 1;
  detach(s, id);
  const zn = s.zones[dock];
  const at = index == null || index > zn.tabs.length ? zn.tabs.length : Math.max(0, index);
  zn.tabs.splice(at, 0, id);
  zn.active = id; zn.open = true;
  remember(s, id); s.focus = id;
  return s;
}
const rectOr = (s, r, pip) => {
  const n = s.floats.length % 6;
  const d = pip ? { x: 40 + n * 20, y: 80 + n * 20, w: 320, h: 200 } : { x: 240 + n * 28, y: 120 + n * 26, w: 420, h: 380 };
  return { ...d, ...(r || {}) };
};
function addFloat(state, id, rect, pip) {
  const s = clone(state);
  detach(s, id);
  s.z += 1;
  const r = rectOr(s, rect, pip);
  s.floats.push({ id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), z: s.z, pip });
  remember(s, id); s.focus = id;
  return s;
}
/** float a panel. rect = { x, y, w, h } (any part optional) */
export const floatPanel = (state, id, rect) => addFloat(state, id, rect, false);
/** Picture-in-Picture: a small float that always renders above docks and normal floats */
export const pipPanel = (state, id, rect) => addFloat(state, id, rect, true);

/** make a panel visible and current: zone opens/activates it, a float is raised, a closed panel is placed at def.defaultZone */
export function reveal(state, id, def = {}) {
  const l = locate(state, id);
  if (!l) return def.defaultZone === 'float' ? floatPanel(state, id, def.rect) : placeTab(state, id, def.defaultZone || 'bottom');
  const s = clone(state);
  if (l.float) { s.z += 1; s.floats.find((x) => x.id === id).z = s.z; }
  else { s.zones[l.zone].active = id; s.zones[l.zone].open = true; }
  s.focus = id;
  return s;
}
export function closePanel(state, id) { const s = clone(state); detach(s, id); if (s.focus === id) s.focus = null; return s; }
/** patch a zone: size / open / active */
export function setZone(state, z, patch) {
  const s = clone(state); const zn = s.zones[z];
  if ('size' in patch) zn.size = Math.round(patch.size);
  if ('open' in patch) zn.open = !!patch.open;
  if (patch.active && zn.tabs.includes(patch.active)) zn.active = patch.active;
  return s;
}
/** move / resize a float and raise it */
export function moveFloat(state, id, patch) {
  const s = clone(state); const f = s.floats.find((x) => x.id === id);
  if (!f) return s;
  for (const k of ['x', 'y', 'w', 'h']) if (k in patch) f[k] = Math.round(patch[k]);
  s.z += 1; f.z = s.z; s.focus = id;
  return s;
}
export function setMax(state, id) { const s = clone(state); s.max = id && locate(s, id) ? id : null; return s; }

/** sync with the registered panels (`panels`: [{ id, defaultZone, rect }]): drop vanished ones, place never-seen ones */
export function reconcile(state, panels) {
  let s = clone(state);
  const ids = new Set(panels.map((p) => p.id));
  for (const z of ZONES) {
    const zn = s.zones[z];
    zn.tabs = zn.tabs.filter((id) => ids.has(id));
    if (!zn.tabs.includes(zn.active)) zn.active = zn.tabs[0] ?? null;
  }
  s.floats = s.floats.filter((f) => ids.has(f.id));
  if (s.max && !ids.has(s.max)) s.max = null;
  if (s.focus && !ids.has(s.focus)) s.focus = null;
  for (const p of panels) if (!s.seen.includes(p.id)) { if (p.defaultZone === 'closed') s.seen.push(p.id); else s = reveal(s, p.id, p); } // 'closed': registered, opened only on demand
  s.seen = s.seen.filter((id) => ids.has(id));
  return s;
}
/** keep a float on screen (bounds: { w, h }); pip may be smaller than a normal float */
export function clampFloat(f, b) {
  const minW = f.pip ? 160 : 200, minH = f.pip ? 100 : 120;
  const w = Math.max(minW, Math.min(f.w, b.w)), h = Math.max(minH, Math.min(f.h, b.h));
  return { ...f, w, h, x: Math.max(0, Math.min(f.x, b.w - w)), y: Math.max(0, Math.min(f.y, b.h - h)) };
}
/** px size of a zone clamped so the centre keeps room */
export function zoneSize(z, size, win) {
  const horiz = z === 'left' || z === 'right';
  return horiz ? Math.max(160, Math.min(size, Math.max(160, win.w * 0.5))) : Math.max(100, Math.min(size, Math.max(100, win.h - 240)));
}
/** validate a persisted layout; anything odd -> null (caller falls back to the empty layout) */
export function sanitize(x) {
  if (!x || x.v !== LAYOUT_VERSION || !x.zones || !Array.isArray(x.floats) || !Array.isArray(x.seen)) return null;
  for (const z of ZONES) if (!x.zones[z] || !Array.isArray(x.zones[z].tabs)) return null;
  return x;
}
