// Layout store singleton + actions (public API is re-exported by index.js).
import { createStore } from './store.mjs';
import { listPanels, getPanel, subscribePanels } from './registry.mjs';
import * as M from './model.mjs';

export { registerPanel, getPanel, listPanels } from './registry.mjs';
export { createStore } from './store.mjs';

export const layout = createStore();
// batched in a microtask: registering N panels in a row must not prune a persisted layout N times
let queued = false;
const sync = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; layout.set((s) => M.reconcile(s, listPanels())); }); };
subscribePanels(sync); sync();

export const openPanel = (id) => layout.set((s) => M.reveal(s, id, getPanel(id)));
export const openFloat = (id, rect) => layout.set((s) => M.floatPanel(s, id, rect));
export const openPip = (id, rect) => layout.set((s) => M.pipPanel(s, id, rect));
export const closePanel = (id) => layout.set((s) => M.closePanel(s, id));
export const dockPanel = (id, zone, index = null) => layout.set((s) => M.placeTab(s, id, zone, index));
export const toggleMax = (id) => layout.set((s) => M.setMax(s, s.max === id ? null : id));
