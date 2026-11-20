// Small helpers shared by the Tối ưu tab, the Model Lab and the onboarding (owner OPTIMIZE).
import { M } from '../store.js';
import { getLang } from '../i18n.js';

export const tx = (vi, en) => (getLang() === 'en' ? en : vi);
export const fmtB = (n) => (n == null ? '–' : n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : n >= 1e3 ? (n / 1e3).toFixed(1) + ' KB' : n + ' B');
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** "?" bubble with a Vietnamese help text (hover / focus shows it; title for screen readers). */
export function Help({ vi, en }) {
  const s = tx(vi, en);
  return <span class="op-help" tabIndex={0} role="note" aria-label={s} data-tip={s}>?</span>;
}

/** Write level.optimize at the edit target (base or variant), one undo step; `key` coalesces slider drags. */
export function commitOpt(label, mutate, key = 'optimize') {
  return M.commit(label, (l) => {
    const o = l.optimize && typeof l.optimize === 'object' ? JSON.parse(JSON.stringify(l.optimize)) : {};
    mutate(o);
    if (o.models && !Object.keys(o.models).length) delete o.models;
    if (Object.keys(o).length) l.optimize = o; else delete l.optimize;
    return l;
  }, { key, detail: 'optimize' });
}
