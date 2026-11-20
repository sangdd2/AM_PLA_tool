// Human-language description of a variant: what its merge-patch changes compared with base.
// describeVariant(base, patch) -> [{path, label, from, to, kind:'set'|'remove'|'list', note?}]
import { t } from './i18n.js';
import { gameplaySchema, applyMergePatch } from './v2.js';
import { getLang } from './i18n.js';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const SECTION = {
  config: 'diff.config', routes: 'diff.routes', trees: 'diff.trees', machines: 'diff.machines', truckSlots: 'diff.truckSlots',
  forklifts: 'diff.forklifts', view: 'diff.view', ui: 'diff.ui', pacing: 'diff.pacing', juice: 'diff.juice', goal: 'diff.goal',
  tutorial: 'diff.tutorial', sceneOverrides: 'diff.sceneOverrides', addedNodes: 'diff.addedNodes', name: 'diff.name',
};

function schemaLabel(path) {
  const s = gameplaySchema();
  if (!s) return null;
  for (const g of s) for (const f of g.fields) if (f.path === path) return getLang() === 'en' ? f.label_en : f.label_vi;
  return null;
}

export function labelForPath(path) {
  const real = schemaLabel(path);
  if (real) return real;
  const parts = path.split('.');
  if (parts[0] === 'config') {
    const k = parts[parts.length - 1];
    const v = t('cfg.f.' + k);
    const name = v === 'cfg.f.' + k ? k : v;
    if (parts.length === 3 && /^machineLevel/.test(parts[1])) return `${t('cfg.f.' + parts[1]) === 'cfg.f.' + parts[1] ? parts[1] : t('cfg.f.' + parts[1])} · ${name}`;
    if (parts[1] === 'ad') return `${t('cfg.group.ad')} · ${name}`;
    return name;
  }
  if (parts[0] === 'view' && parts[1] === 'layouts') return `${t('diff.view')} · ${t('view.' + parts[2]) === 'view.' + parts[2] ? parts[2] : t('view.' + parts[2])} · ${parts.slice(3).join('.')}`;
  const sec = SECTION[parts[0]] ? t(SECTION[parts[0]]) : parts[0];
  return parts.length > 1 ? `${sec} · ${parts.slice(1).join('.')}` : sec;
}

const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

function listNote(key, a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return '';
  const byId = (arr) => new Map(arr.filter((x) => x && x.id != null).map((x) => [x.id, x]));
  const A = byId(a);
  const B = byId(b);
  if (!A.size && !B.size) return t('diff.listCount', { from: a.length, to: b.length });
  let changed = 0;
  let added = 0;
  let removed = 0;
  for (const [id, x] of B) { if (!A.has(id)) added++; else if (JSON.stringify(A.get(id)) !== JSON.stringify(x)) changed++; }
  for (const id of A.keys()) if (!B.has(id)) removed++;
  const parts = [];
  if (changed) parts.push(t('diff.changedN', { n: changed }));
  if (added) parts.push(t('diff.addedN', { n: added }));
  if (removed) parts.push(t('diff.removedN', { n: removed }));
  return parts.join(', ') || t('diff.reordered');
}

// ROUTEPTS: keyed patches ({$by:'id', items} and {$at}) are walked per item. Each row keeps `keys` = the object path inside
// the patch (project.js dropPatchKeys) so "drop this change" removes exactly that leaf; `path` = keys joined (unique).
// A change inside a route item is labelled "<section> · <route name> · <rest>" (e.g. "Đường đi · Tuyến A · points.0.pos").
export function describeVariant(base, patch) {
  const out = [];
  const itemName = (x, i) => (x && (x.name || x.id)) || `#${i + 1}`;
  const sectionOf = (k) => (SECTION[k] ? t(SECTION[k]) : k);
  const row = (c, k, ks, from, to, kind, extra = {}) => {
    const label = c.item
      ? `${sectionOf(c.item.top)} · ${c.item.name}${c.item.rest.length ? ' · ' + c.item.rest.join('.') : ''}`
      : labelForPath(c.path ? `${c.path}.${k}` : k);
    out.push({ path: ks.join('.'), keys: ks, label, from, to, kind, ...extra });
  };
  // c = {path, keys, baseVal (base value at this node), item: null | {top, name, rest}}
  const walk = (p, c) => {
    for (const k of Object.keys(p || {})) {
      if (k === '$by' || k === '$at') continue;
      const v = p[k];
      const ks = [...c.keys, k];
      const from = isObj(c.baseVal) ? c.baseVal[k] : undefined;
      const full = c.path ? `${c.path}.${k}` : k;
      if (v === null) { row(c, k, ks, from, undefined, 'remove'); continue; }
      if (isObj(v) && (v.$by === 'id' || v.$at)) {
        const arr = Array.isArray(from) ? from : [];
        const entries = v.$by === 'id'
          ? Object.keys(v.items).map((id) => ({ idx: arr.findIndex((x) => x && x.id === id), id, sub: v.items[id], ks: [...ks, 'items', id] }))
          : Object.keys(v.$at).map((i) => ({ idx: Number(i), id: null, sub: v.$at[i], ks: [...ks, '$at', i] }));
        for (const e of entries) {
          const item = arr[e.idx];
          const nested = c.item
            ? { top: c.item.top, name: c.item.name, rest: [...c.item.rest, k, ...(e.id === null ? [`[${e.idx}]`] : [])] }
            : { top: k, name: itemName(item, e.idx), rest: [] };
          walk(e.sub, { path: full, keys: e.ks, baseVal: item, item: nested });
        }
        continue;
      }
      if (isObj(v)) { walk(v, { path: full, keys: ks, baseVal: from, item: c.item ? { ...c.item, rest: [...c.item.rest, k] } : null }); continue; }
      if (Array.isArray(v)) row(c, k, ks, from, v, 'list', { note: listNote(k, from, v) });
      else row(c, k, ks, from, v, 'set');
    }
  };
  walk(patch || {}, { path: '', keys: [], baseVal: base, item: null });
  return out;
}

export function fmtVal(v) {
  if (v === undefined) return '–';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'boolean') return v ? t('common.on') : t('common.off');
  if (typeof v === 'string') return v === '' ? '""' : v.length > 40 ? v.slice(0, 40) + '…' : v;
  if (Array.isArray(v)) return v.length <= 4 && v.every((x) => typeof x === 'number') ? `[${v.map((x) => Math.round(x * 100) / 100).join(', ')}]` : t('diff.items', { n: v.length });
  return '{…}';
}

export { applyMergePatch };
