// SHELL fallback for src/shared/project.js (GAMEPLAY). Used only while the real module does not exist (lc-optional).
// CONTRACTS_V2 §1.1: RFC 7386 merge-patch variants on a project/2.
import { normalizeLevel } from '../../shared/index.js';

export const PROJECT_SCHEMA = 'lumbercity.project/2';
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

export function applyMergePatch(target, patch) {
  if (!isObj(patch)) return clone(patch);
  const out = isObj(target) ? clone(target) : {};
  for (const k of Object.keys(patch)) {
    if (patch[k] === null) delete out[k];
    else out[k] = applyMergePatch(out[k], patch[k]);
  }
  return out;
}

export function diffPatch(base, edited) {
  if (!isObj(base) || !isObj(edited)) return clone(edited);
  const p = {};
  for (const k of Object.keys(base)) if (!(k in edited)) p[k] = null;
  for (const k of Object.keys(edited)) {
    const a = base[k];
    const b = edited[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (isObj(a) && isObj(b)) p[k] = diffPatch(a, b);
    else p[k] = clone(b);
  }
  return p;
}

export function resolveVariant(project, variantId) {
  const base = clone(project.base);
  const v = variantId && (project.variants || []).find((x) => x.id === variantId);
  return v ? applyMergePatch(base, v.patch || {}) : base;
}

export function projectFromLevel(level, template = 'custom') {
  const now = new Date().toISOString();
  return {
    schema: PROJECT_SCHEMA, id: 'p' + Math.random().toString(36).slice(2, 10), name: level.name || 'LumberCity',
    createdAt: now, updatedAt: now, template, base: normalizeLevel(level), themes: {}, variants: [], activeVariant: null, meta: { notes: '' },
  };
}

export function normalizeProject(p) {
  const out = clone(p);
  out.schema = PROJECT_SCHEMA;
  out.base = normalizeLevel(out.base || {});
  out.themes = out.themes || {};
  out.variants = Array.isArray(out.variants) ? out.variants : [];
  out.activeVariant = out.activeVariant ?? null;
  out.meta = out.meta || { notes: '' };
  return out;
}
