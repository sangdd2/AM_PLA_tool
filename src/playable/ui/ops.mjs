// Pure studio-ui/1 document edits for the UI editor (never mutate the input; node-testable). From the Jelly Cat Sort studio (uiedit.mjs), tutorial parts left out.
import { walkElements, findElement } from './doc.mjs';

const clone = (o) => JSON.parse(JSON.stringify(o));

/** set fields of element `id` (portrait only); undefined deletes the field */
export function patchElement(doc, id, patch) {
  const d = clone(doc), hit = findElement(d, id); if (!hit) return d;
  for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete hit.el[k]; else hit.el[k] = v; }
  return d;
}
const freeId = (doc, base) => { const ids = new Set(); for (const s of Object.keys(doc.screens)) walkElements(doc.screens[s], (e) => ids.add(e.id)); let i = 1; while (ids.has(base + i)) i++; return base + i; };
export function addElement(doc, screen, type) {
  const d = clone(doc), id = freeId(d, type);
  const base = { id, type, name: id, anchor: 'mc', x: 0, y: 0, w: 400, h: 140, rot: 0, scale: 1, opacity: 1, visible: true };
  const font = Object.keys(d.fonts || {})[0] || 'main';
  if (type === 'text') Object.assign(base, { text: 'Text', font, size: 60, color: '#ffffff', stroke: 5, strokeColor: '#222222' });
  if (type === 'button') Object.assign(base, { w: 420, h: 170, fill: '#ffb200', radius: 40, text: 'PLAY', font, size: 56, color: '#222222', action: 'cta', anim: { idle: 'pulse', in: 'pop' } });
  if (type === 'image') Object.assign(base, { w: 300, h: 300, fill: '#ffffff' });
  if (type === 'progress') Object.assign(base, { w: 600, h: 60, frame: 'rgba(0,0,0,0.35)', fill: '#38e58f', radius: 30, bind: 'progress' });
  if (type === 'group') Object.assign(base, { w: 400, h: 400, children: [] });
  (d.screens[screen] = d.screens[screen] || []).push(base);
  return { doc: d, id };
}
export function removeElement(doc, id) {
  const d = clone(doc);
  const drop = (list) => list.filter((e) => e.id !== id).map((e) => (e.children ? { ...e, children: drop(e.children) } : e));
  for (const s of Object.keys(d.screens)) d.screens[s] = drop(d.screens[s]);
  return d;
}
/** copy next to the original (same list, also inside a group); children get fresh ids too */
export function duplicateElement(doc, id) {
  const hit = findElement(doc, id); if (!hit) return { doc, id: null };
  const d = clone(doc), copy = clone(hit.el), nid = freeId(d, id + '_');
  copy.id = nid; copy.name = (copy.name || id) + ' copy'; copy.x = (copy.x || 0) + 30; copy.y = (copy.y || 0) + 30;
  const taken = new Set([nid]); walkElements(Object.values(d.screens).flat(), (e) => taken.add(e.id));
  walkElements(copy.children || [], (c) => { let i = 1; while (taken.has(c.id + '_' + i)) i++; c.id = c.id + '_' + i; taken.add(c.id); });
  const put = (list) => { const i = list.findIndex((e) => e.id === id); if (i >= 0) { list.splice(i + 1, 0, copy); return true; } return list.some((e) => e.children && put(e.children)); };
  for (const s of Object.keys(d.screens)) if (put(d.screens[s])) break;
  return { doc: d, id: nid };
}
/** move an element inside its own list (screen or group): dir -1 back / +1 forward one step, -Infinity / Infinity to the very back / front */
export function reorderElement(doc, id, dir) {
  const d = clone(doc);
  const go = (l) => {
    const i = l.findIndex((e) => e.id === id);
    if (i < 0) return l.some((e) => e.children && go(e.children));
    const j = Math.max(0, Math.min(l.length - 1, i + dir));
    l.splice(j, 0, l.splice(i, 1)[0]);
    return true;
  };
  for (const s of Object.keys(d.screens)) if (go(d.screens[s])) break;
  return d;
}
/** change an element id; refuses a taken or empty id (returns the same doc) */
export function renameId(doc, id, nid) {
  nid = String(nid || '').trim();
  if (!nid || nid === id || findElement(doc, nid) || !findElement(doc, id)) return doc;
  const d = clone(doc); findElement(d, id).el.id = nid;
  return d;
}
/** layer drag & drop: move element `id` right above `targetId` (drawn after it, in the target's list: may change parent / screen); no-op onto itself or its own subtree */
export function moveElementTo(doc, id, targetId) {
  const hit = findElement(doc, id); if (!hit || id === targetId) return doc;
  let inside = false; walkElements(hit.el.children || [], (e) => { if (e.id === targetId) inside = true; });
  if (inside || !findElement(doc, targetId)) return doc;
  const d = removeElement(doc, id), el = clone(hit.el);
  const put = (list) => { const i = list.findIndex((e) => e.id === targetId); if (i >= 0) { list.splice(i + 1, 0, el); return true; } return list.some((e) => e.children && put(e.children)); };
  for (const s of Object.keys(d.screens)) if (put(d.screens[s])) break;
  return d;
}
/** drop `id` into group `groupId` (last child = drawn on top) */
export function moveIntoGroup(doc, id, groupId) {
  const hit = findElement(doc, id), g = findElement(doc, groupId);
  if (!hit || !g || g.el.type !== 'group' || id === groupId) return doc;
  let inside = false; walkElements(hit.el.children || [], (e) => { if (e.id === groupId) inside = true; });
  if (inside) return doc;
  const d = removeElement(doc, id), grp = findElement(d, groupId).el;
  (grp.children = grp.children || []).push(clone(hit.el));
  return d;
}
/** register an uploaded image (data URL) or a bank path as an asset key */
export function addAsset(doc, key, src) { const d = clone(doc); d.assets = { ...(d.assets || {}), [key]: src }; return d; }
/** asset key from a file name: up_<name>, unique in the document */
export function assetKey(doc, fileName) {
  const base = 'up_' + String(fileName || 'image').replace(/\.[^.]+$/, '').replace(/\W+/g, '_').slice(0, 24);
  let k = base, i = 2; while ((doc.assets || {})[k]) k = base + '_' + i++;
  return k;
}
/** upload size policy: > 300 KB warn, > 3 MB refuse (the ad has a total size budget) */
export const UPLOAD_WARN = 300 * 1024, UPLOAD_MAX = 3 * 1024 * 1024;
export function checkUpload(bytes) { return bytes > UPLOAD_MAX ? 'refuse' : bytes > UPLOAD_WARN ? 'warn' : 'ok'; }

// UI editor: put one element (id) / a whole screen back to the default document `def` (same id; pseudo screens 'world:<name>' are handled by the editor).
export function resetElement(doc, def, id) {
  const d = clone(doc), a = findElement(d, id), b = findElement(def, id);
  if (!a || !b) return d;
  const list = a.parent ? a.parent.children : d.screens[a.screen];
  list[list.indexOf(a.el)] = clone(b.el);
  return d;
}
export function resetScreen(doc, def, screen) {
  const d = clone(doc); if (def.screens[screen]) d.screens[screen] = clone(def.screens[screen]);
  return d;
}
