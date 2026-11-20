// Panel registry: registerPanel({id,title,icon,defaultZone,render}). defaultZone: left|right|top|bottom|float|closed (closed = never auto-opened).
const panels = new Map();
const subs = new Set();
export function registerPanel(def) {
  if (!def || !def.id) throw new Error('registerPanel: id required');
  panels.set(def.id, { title: def.id, icon: null, defaultZone: 'bottom', render: () => null, ...def });
  subs.forEach((f) => f());
  return () => { if (panels.delete(def.id)) subs.forEach((f) => f()); };
}
export const getPanel = (id) => panels.get(id);
export const listPanels = () => [...panels.values()];
export const subscribePanels = (fn) => { subs.add(fn); return () => subs.delete(fn); };
