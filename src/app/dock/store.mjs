// Layout store: get / set / subscribe + localStorage persistence (every storage access in try/catch).
import { emptyLayout, sanitize } from './model.mjs';

export const STORAGE_KEY = 'lc.dock.layout.v1';

export function createStore({ storage, key = STORAGE_KEY } = {}) {
  const ls = storage !== undefined ? storage : (() => { try { return globalThis.localStorage; } catch { return null; } })();
  let state = emptyLayout();
  try { const raw = ls && ls.getItem(key); const p = raw && sanitize(JSON.parse(raw)); if (p) state = p; } catch { /* corrupt or blocked: defaults */ }
  const subs = new Set();
  const save = () => { try { if (ls) ls.setItem(key, JSON.stringify(state)); } catch { /* quota / private mode */ } };
  return {
    get: () => state,
    /** set(next) or set(prev => next); notifies only on change */
    set(next) {
      const n = typeof next === 'function' ? next(state) : next;
      if (n === state) return state;
      state = n; save(); subs.forEach((f) => f(state));
      return state;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset() { try { if (ls) ls.removeItem(key); } catch { /* ignore */ } state = emptyLayout(); subs.forEach((f) => f(state)); },
  };
}
