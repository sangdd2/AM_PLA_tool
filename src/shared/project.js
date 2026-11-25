// Project file lumbercity.project/2 (CONTRACTS_V2 §1.1). Pure: no DOM, no THREE, no clock unless asked.
// Variants are RFC 7386 JSON merge-patches on project.base (null deletes a key). Arrays of objects are patched per item:
// by id when every item has one (routes, trees, ...), else by index (route points); other arrays replace wholesale.
// Note (RFC 7386 limit): a merge-patch cannot SET a value to null. An edit that turns a non-null value into null
// becomes "key deleted" in the resolved level. Every reader of the level treats a missing key like null.
import { SCHEMA as LEVEL_SCHEMA } from './level.js';
import { normalizeLevel } from './runtime_api.js'; // GAMEPLAY REGISTRY: base level keeps its gameplay (level.gameplay)
// STUDIO2: copy of sim.js hashString (byte-for-byte; sim.js is the sawmill sim, project.js only needs this id hash)
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}


export const PROJECT_SCHEMA = 'lumbercity.project/2';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// RFC 7386 MergePatch(target, patch). Returns a new value; inputs are not mutated.
// ROUTEPTS keyed array patches (written by diffPatch, see below): {$by:'id', items:{<id>: patch}} patches the array items
// that have that id; {$at:{<index>: patch}} patches items by index. Any other array value is replaced wholesale (RFC).
export function applyMergePatch(target, patch) {
  if (isObj(patch) && '$by' in patch && Array.isArray(target)) {
    const out = clone(target);
    out.forEach((it, i) => { if (isObj(it) && Object.prototype.hasOwnProperty.call(patch.items || {}, it.id)) out[i] = applyMergePatch(it, patch.items[it.id]); });
    return out;
  }
  if (isObj(patch) && '$at' in patch && Array.isArray(target)) {
    const out = clone(target);
    for (const k of Object.keys(patch.$at)) { const i = Number(k); if (i < out.length) out[i] = applyMergePatch(out[i], patch.$at[k]); }
    return out;
  }
  if (!isObj(patch)) return clone(patch);
  const out = isObj(target) ? clone(target) : {};
  for (const k of Object.keys(patch)) {
    if (patch[k] === null) delete out[k];
    else out[k] = applyMergePatch(out[k], patch[k]);
  }
  return out;
}

// Keyed diff of two arrays of objects (ROUTEPTS): the same ids in the same order -> {$by:'id', items}; the same length
// -> {$at}; otherwise null (caller stores the whole array). Only items that differ are stored, so a variant that edits
// route 3 point 0 keeps base edits to route 5 and to point 7 of route 3.
function diffArray(a, b) {
  const objs = (x) => x.every(isObj);
  if (!objs(a) || !objs(b)) return null;
  const ids = (x) => x.map((it) => it.id);
  const keyed = a.every((it) => typeof it.id === 'string') && b.every((it) => typeof it.id === 'string')
    && new Set(ids(a)).size === a.length && JSON.stringify(ids(a)) === JSON.stringify(ids(b));
  if (keyed) {
    const items = {};
    b.forEach((it, i) => { const sub = diffPatch(a[i], it); if (Object.keys(sub).length) items[it.id] = sub; });
    return Object.keys(items).length ? { $by: 'id', items } : null;
  }
  if (a.length !== b.length) return null;
  const at = {};
  b.forEach((it, i) => { const sub = diffPatch(a[i], it); if (Object.keys(sub).length) at[i] = sub; });
  return Object.keys(at).length ? { $at: at } : null;
}

// Minimal merge-patch p such that applyMergePatch(base, p) deep-equals edited (see the null note above).
// Objects recurse; arrays of objects recurse per item (diffArray); other arrays and scalars that differ are replaced.
// Keys missing in edited become null.
export function diffPatch(base, edited) {
  if (!isObj(base) || !isObj(edited)) return clone(edited);
  const p = {};
  for (const k of Object.keys(base)) if (!(k in edited) || edited[k] === undefined) p[k] = null;
  for (const k of Object.keys(edited)) {
    const a = base[k], b = edited[k];
    if (b === undefined || same(a, b)) continue;
    if (isObj(a) && isObj(b)) {
      const sub = diffPatch(a, b);
      if (Object.keys(sub).length) p[k] = sub;
    } else if (Array.isArray(a) && Array.isArray(b)) {
      const keyed = diffArray(a, b);
      p[k] = keyed || clone(b);
    } else p[k] = clone(b);
  }
  return p;
}

// Flat list of what a patch changes: [{path, op:'set'|'delete', value}] (for "what this variant changes").
export function describePatch(patch, prefix = '') {
  const out = [];
  if (!isObj(patch)) return out;
  for (const k of Object.keys(patch)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const v = patch[k];
    if (k === '$by' || k === '$at') continue;
    if (v === null) out.push({ path, op: 'delete', value: null });
    else if (isObj(v) && (v.$by === 'id' || v.$at)) {
      const items = v.$by ? v.items : v.$at;
      for (const id of Object.keys(items)) out.push(...describePatch(items[id], `${path}[${id}]`));
    } else if (isObj(v)) out.push(...describePatch(v, path));
    else out.push({ path, op: 'set', value: clone(v) });
  }
  return out;
}


// dropPatchKeys(patch, keys) -> new patch without the value at the object path  (e.g. ['routes','items',id,'points','$at','0','pos']).
// Empty objects left on the path are pruned, so dropping the last change of a route removes the route item too.
// an empty patch node: {} or a keyed container with no items left ({:'id', items:{}} / {:{}})
const emptyNode = (x) => isObj(x) && Object.keys(x).every((k) => k === '$by' || ((k === 'items' || k === '$at') && isObj(x[k]) && Object.keys(x[k]).length === 0));
export function dropPatchKeys(patch, keys) {
  const out = clone(isObj(patch) ? patch : {});
  const walk = (o, i) => {
    if (!isObj(o) || !(keys[i] in o)) return;
    if (i === keys.length - 1) delete o[keys[i]];
    else { walk(o[keys[i]], i + 1); if (emptyNode(o[keys[i]])) delete o[keys[i]]; }
  };
  walk(out, 0);
  return out;
}

// resolveVariant(project, variantId|null) -> level. Merge-patch of variant.patch onto a deep copy of base.
// Also accepts (level, patchObject) -> applyMergePatch(level, patch) (round-trip tests, ad-hoc patches).
export function resolveVariant(project, variant) {
  if (isObj(variant)) return applyMergePatch(isProject(project) ? project.base : project, variant);
  if (!isProject(project)) return clone(project);
  const v = variant ? (project.variants || []).find((x) => x.id === variant) : null;
  return v ? applyMergePatch(project.base, v.patch || {}) : clone(project.base);
}

// Returns a new project where `level` is written back: variantId null -> base = level; else variant.patch = diff.
export function writeVariantLevel(project, variantId, level) {
  const p = clone(project);
  if (!variantId) { p.base = clone(level); return p; }
  const v = p.variants.find((x) => x.id === variantId);
  if (!v) throw new Error(`unknown variant ${variantId}`);
  v.patch = diffPatch(p.base, level);
  return p;
}

export const isProject = (x) => isObj(x) && typeof x.schema === 'string' && x.schema.startsWith('lumbercity.project/');

// projectFromLevel(level, template, {id, name, now}) -> project/2 with no variants. `now` (ISO string) and `id` make it
// deterministic; by default id is a content hash and the dates are the current time.
export function projectFromLevel(level, template = 'custom', opts = {}) {
  const base = normalizeLevel(level);
  const now = opts.now || new Date().toISOString();
  return {
    schema: PROJECT_SCHEMA,
    id: opts.id || `p_${hashString(JSON.stringify(base)).slice(0, 8)}`,
    name: opts.name || base.name || 'ThoMoc',
    createdAt: now,
    updatedAt: now,
    template,
    base,
    themes: {},
    variants: [],
    activeVariant: null,
    meta: { notes: '' },
  };
}

// normalizeProject(json) -> project/2. Accepts a project/2 (object or string) or a bare level/1|2 (wrapped).
// Idempotent: normalizeProject(normalizeProject(x)) deep-equals normalizeProject(x).
export function normalizeProject(json) {
  const src = typeof json === 'string' ? JSON.parse(json) : clone(json || {});
  if (!isProject(src)) {
    if (typeof src.schema === 'string' && (src.schema.startsWith('lumbercity.level/') || src.schema.startsWith('thomoc.')) || src.config || src.trees || src.gameplay) {
      return projectFromLevel(src, 'custom', { now: src.updatedAt || '1970-01-01T00:00:00.000Z' });
    }
  }
  const p = src;
  p.schema = PROJECT_SCHEMA;
  // Saved Map_1 projects embed the old Map4 layout. Let the gameplay supply its
  // new default only for the untouched snapshot, including its sampled routes.
  const savedLayout = p.base?.layout;
  if (p.template === 'thomoc_map1' && p.base?.gameplay === 'airport'
      && savedLayout?.entryTrunkNames?.[1] === 'LaneEntry_EmojiStop'
      && !(Array.isArray(p.variants) && p.variants.some((v) => v?.patch?.layout !== undefined))
      && hashString(JSON.stringify(savedLayout)) === 'd554f7a4') {
    delete p.base.layout;
  }
  p.base = normalizeLevel(p.base || {});
  p.id = p.id || `p_${hashString(JSON.stringify(p.base)).slice(0, 8)}`;
  p.name = p.name || p.base.name || 'LumberCity';
  p.createdAt = p.createdAt || '1970-01-01T00:00:00.000Z';
  p.updatedAt = p.updatedAt || p.createdAt;
  p.template = p.template || 'custom';
  p.themes = isObj(p.themes) ? p.themes : {};
  p.variants = (Array.isArray(p.variants) ? p.variants : []).map((v, i) => ({
    id: v.id || `v${i + 1}`, name: v.name || `Variant ${i + 1}`, description: v.description || '', color: v.color || '#46e6ff',
    patch: isObj(v.patch) ? v.patch : {}, ...(v.locked ? { locked: true } : {}),
  }));
  // ROUTEPTS migration: old patches stored arrays of objects wholesale (a snapshot of routes taken at variant creation,
  // which masked later base edits). Re-diff each non-empty patch: the resolved level is unchanged, the patch is keyed.
  for (const v of p.variants) if (Object.keys(v.patch).length) v.patch = diffPatch(p.base, applyMergePatch(p.base, v.patch));
  if (p.activeVariant && !p.variants.some((v) => v.id === p.activeVariant)) p.activeVariant = null;
  p.activeVariant = p.activeVariant ?? null;
  p.meta = isObj(p.meta) ? p.meta : { notes: '' };
  if (typeof p.meta.notes !== 'string') p.meta.notes = '';
  return p;
}

// Every resolved level of a project (base + each variant), normalized. [{variantId|null, name, level}]
export function resolveAll(project) {
  return [{ variantId: null, name: 'base', level: normalizeLevel(project.base) },
    ...(project.variants || []).map((v) => ({ variantId: v.id, name: v.name, level: normalizeLevel(resolveVariant(project, v.id)) }))];
}

export { LEVEL_SCHEMA };
