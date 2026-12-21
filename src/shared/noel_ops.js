// Pure level edits of the "Chủ đề Noel" panel (src/app/noel_panel.jsx). Each takes a level clone (inside M.commit) and mutates it.
import { NOEL_NODES, NOEL_CONFIG } from './map2_noel.js';
import { presetRegistry } from './introoutro.js';

export const SIGN_ID = 'noel_sign_1';
const obj = (o, k) => (o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {}));
export function setNoel(l, part, key, value) { // part: null (whole Noel) | 'snow' | 'warm' | 'planes' ...
  const n = obj(l, 'noel');
  if (!part) n[key] = value; else obj(n, part)[key] = value;
  if (n.enabled === undefined) n.enabled = true;
  return l;
}
export const hasSign = (l) => (l.addedNodes || []).some((a) => a.id === SIGN_ID);
export function setSign(l, on) {
  l.addedNodes = (l.addedNodes || []).filter((a) => a.id !== SIGN_ID);
  if (on) l.addedNodes.push(structuredClone(NOEL_NODES.find((a) => a.id === SIGN_ID)));
  return l;
}
export function setCta(l, key, value) { obj(obj(l, 'config'), 'ad')[key] = value; return l; }
export function setActivePreset(l, id) { obj(l, 'introOutro').active = id; return l; }
// intro title of a parametric (fx) preset: writes the level's own copy of the preset (own copy wins over the registry)
export function setIntroTitle(l, text) {
  const io = obj(l, 'introOutro'), id = io.active || 'fun3', pr = obj(io, 'presets');
  const own = pr[id] || structuredClone(presetRegistry()[id] || {});
  if (!own.fx) return l;
  own.fx = { ...own.fx, removed: (own.fx.removed || []).filter((x) => x !== 'f_t'), params: { ...(own.fx.params || {}), texts: { ...((own.fx.params || {}).texts || {}), title: { vi: text, en: text } } } };
  pr[id] = own;
  return l;
}
export { NOEL_CONFIG };
