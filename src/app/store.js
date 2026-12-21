// Studio store (M = window.__studio). Project-aware (lumbercity.project/2). API documented in docs/SHELL.md.
// One write path for data: commit(label, mutate, opts) on the level of the edit target, commitProject(label, mutate)
// for project-level data (variants, themes, name, meta), or a drag session (one undo step). Every state is
// immutable-by-convention: a change builds a new project object and swaps it in; history keeps the old objects.
import { getPath, setPath, findRoute, appendPoint, insertPoint, movePoint, deletePoint, clearPoints, refreshRoute, routeIndex, snapToAnchors, moveTarget } from './ops.js';
import { kvGet, kvSet, saveProject, loadProject, listProjects, deleteProject, lastProjectId, forgetLast, writeBackup, readBackup, clearBackup } from './persist.js';
import { GAMEPLAY_LOADERS, loadGameplay } from '../games/loader.js'; // GAMEPLAY REGISTRY: every lazy gameplay before the first project
import { installSequence } from '../runtime/sequence_play.js';
import { getGameplay } from '../shared/gameplay.js';
import { registerUIAssets } from '../ui/assets.js';
import { EXTRA_FONTS } from '../ui/fonts_extra.js';
import {
  normalizeProject, projectFromLevel, resolveVariant, diffPatch, normalizeLevel, validateLevel, estimateEconomy,
  measurePacing, runPreflight, templateById, TEMPLATES, VARIANT_COLORS, newId, PROJECT_SCHEMA,
  applyMergePatch,
} from './v2.js';
import { mapIdOf, mapBaseLevel, getMap } from '../shared/maps.js'; // MAP tab

export const HISTORY_CAP = 200;
export const COALESCE_MS = 900;
export const AUTOSAVE_MS = 2000;
const clone = (x) => structuredClone(x);
const json = (x) => JSON.stringify(x);
const now = () => new Date().toISOString();
const WORKSPACES = ['scene', 'gameplay', 'ui', 'timeline', 'preview', 'variants', 'publish', 'audio', 'introoutro', 'noel']; // 'audio': AUDIO tab, 'introoutro': INTROOUTRO tab (CONTRACTS_V3)

function lsGet(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

class Studio {
  constructor() {
    this.project = null;
    this.screen = 'start';      // 'start' | 'project'
    this.workspace = WORKSPACES.includes(lsGet('lcs.ws', 'scene')) ? lsGet('lcs.ws', 'scene') : 'scene';
    this.past = [];             // [{label, detail, before:project, key, t, ws}]
    this.future = [];           // [{label, detail, state:project, ws}]
    this.saveState = 'saved';   // saved | unsaved | saving | error
    this.sel = null;
    this.tool = 'select';
    this.orientation = 'portrait';
    this.recent = [];
    this.ui = { grid: false, frame: false, tab: 'routes', palette: false, shortcuts: false, net: 'generic', hudSel: null, toasts: [], aspect: '9:16' };
    this.listeners = new Set();
    this.version = 0;
    this.ready = false;
    this._saveT = null;
    this._saved = null;         // project object last written
    this._resolved = new Map(); // variantId|'' -> level, for this.project
    this._resolvedFor = null;
    this._derived = new WeakMap();
    this.services = {
      resolve: (variantId) => this.resolve(variantId),
      pacing: (level) => measurePacing(level || this.level),
      preflight: (variantId) => runPreflight(this.project, variantId ?? this.activeVariant, this.resolve(variantId ?? this.activeVariant)),
      issues: (level) => this._issuesOf(level || this.level),
      economy: (level) => this._economyOf(level || this.level),
      templates: () => TEMPLATES,
      toast: (...a) => this.toast(...a),
      setWorkspace: (id) => this.setWorkspace(id),
      select: (sel) => this.setSel(sel),
    };
  }

  // ---------- subscription ----------
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.version++; for (const fn of [...this.listeners]) { try { fn(this); } catch (e) { console.warn('store listener', e); } } }

  // ---------- derived ----------
  get activeVariant() { return (this.project && this.project.activeVariant) || null; }
  get variant() { const id = this.activeVariant; return id ? this.project.variants.find((v) => v.id === id) || null : null; }
  get editTarget() { return this.activeVariant ? 'variant' : 'base'; }
  get baseLevel() { return this.project ? this.project.base : null; }
  get level() { return this.project ? this.resolve(this.activeVariant) : null; }
  get dirty() { return this.saveState !== 'saved'; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  get issues() { return this._issuesOf(this.level); }
  get economy() { return this._economyOf(this.level); }
  get pacing() { return measurePacing(this.level); }
  get anchors() { return routeIndex(this.level); }
  get(path) { return getPath(this.level, path); }

  resolve(variantId = null) {
    if (!this.project) return null;
    if (this._resolvedFor !== this.project) { this._resolved = new Map(); this._resolvedFor = this.project; }
    const k = variantId || '';
    if (!this._resolved.has(k)) {
      const has = !variantId || this.project.variants.some((v) => v.id === variantId);
      this._resolved.set(k, has ? resolveVariant(this.project, variantId || null) : this.project.base);
    }
    return this._resolved.get(k);
  }
  _issuesOf(level) {
    if (!level) return [];
    let d = this._derived.get(level);
    if (!d) this._derived.set(level, (d = {}));
    if (!d.issues) { try { d.issues = validateLevel(level) || []; } catch (e) { d.issues = []; console.warn(e); } }
    return d.issues;
  }
  _economyOf(level) {
    if (!level) return null;
    let d = this._derived.get(level);
    if (!d) this._derived.set(level, (d = {}));
    if (!('econ' in d)) { try { d.econ = estimateEconomy(level); } catch { d.econ = null; } }
    return d.econ;
  }

  // ---------- boot / projects ----------
  async boot() {
    try {
      await Promise.all(Object.keys(GAMEPLAY_LOADERS).map(loadGameplay));
      registerUIAssets({ meta: {}, data: {}, fonts: EXTRA_FONTS }); // EDITOR: Liberation Sans for Vietnamese glyphs in every studio game view (the export ships it when needed)
      for (const id of Object.keys(GAMEPLAY_LOADERS)) installSequence(getGameplay({ gameplay: id })); // EDITOR: every studio game view runs the ad's sequence layer
      await this._migrateV1();
      const id = await lastProjectId();
      let p = id ? await loadProject(id) : null;
      const bk = readBackup();
      if (bk && bk.json && (!p || (bk.id === p.id && String(bk.updatedAt) >= String(p.updatedAt) && bk.json !== json(p)))) {
        try { p = JSON.parse(bk.json); } catch { /* keep the IndexedDB copy */ }
      }
      if (p) this._open(p, { save: false });
      if (p && bk && bk.id === p.id && bk.json === json(this.project)) this._scheduleSave();
    } catch (e) {
      console.warn('boot:', e);
    }
    this.recent = await listProjects();
    this.ready = true;
    this.emit();
    this._bindLifecycle();
  }

  async _migrateV1() {
    if ((await kvGet('migrated:current')) === '1') return;
    const raw = await kvGet('current');
    if (!raw) return;
    try {
      const level = normalizeLevel(JSON.parse(raw));
      const p = projectFromLevel(level, 'migrated');
      p.name = `${level.name || 'ThoMoc'} (V1)`;
      p.meta = { ...(p.meta || {}), notes: 'migrated from the V1 autosave' };
      await saveProject(p);
      await kvSet('migrated:current', '1');
    } catch (e) {
      console.warn('V1 autosave migration skipped:', e);
    }
  }

  _bindLifecycle() {
    if (this._bound || typeof document === 'undefined') return;
    this._bound = true;
    const rescue = () => { if (this.project && this.project !== this._saved) { writeBackup(this.project); this.flush(); } };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') rescue(); });
    window.addEventListener('pagehide', rescue);
    window.addEventListener('beforeunload', rescue);
  }

  _open(p, { save = true } = {}) {
    this.project = normalizeProject(p);
    this.past = [];
    this.future = [];
    this.sel = null;
    this.screen = 'project';
    this._saved = save ? null : this.project;
    this.saveState = save ? 'unsaved' : 'saved';
    if (save) this.flush();
    this.emit();
  }

  async refreshRecent() { this.recent = await listProjects(); this.emit(); return this.recent; }

  newProject(templateId = 'thomoc_map1', name) {
    const tpl = templateById(templateId) || TEMPLATES[0];
    const p = clone(tpl.project);
    const t = now();
    Object.assign(p, { id: newId('p'), template: tpl.id, createdAt: t, updatedAt: t, name: name || p.name || tpl.name });
    this._open(p);
    this.setWorkspace(this.workspace === 'publish' ? 'scene' : this.workspace);
    return this.project;
  }

  async openProjectById(id) {
    await this.flush();
    const p = await loadProject(id);
    if (!p) { this.toast('err', 'start.missing'); return false; }
    this._open(p, { save: false });
    await kvSet('projects:last', p.id);
    return true;
  }

  async duplicateProjectById(id) {
    const p = id === (this.project && this.project.id) ? clone(this.project) : await loadProject(id);
    if (!p) return null;
    const t = now();
    Object.assign(p, { id: newId('p'), name: `${p.name} (2)`, createdAt: t, updatedAt: t });
    await saveProject(normalizeProject(p));
    if (this.project) await kvSet('projects:last', this.project.id);
    await this.refreshRecent();
    this.toast('ok', 'start.duplicated');
    return p.id;
  }

  async deleteProjectById(id) {
    await deleteProject(id);
    if (this.project && this.project.id === id) { this.project = null; this.screen = 'start'; this._saved = null; this.saveState = 'saved'; }
    await this.refreshRecent();
  }

  async closeProject() {
    await this.flush();
    this.screen = 'start';
    await forgetLast();
    await this.refreshRecent();
  }

  // Import a .lcproj.json (project/2) or an old level JSON (level/1 -> new project). Returns the project or null.
  importFileText(text, fileName = '') {
    let data;
    try { data = JSON.parse(text); } catch { this.toast('err', 'io.badFile'); return null; }
    let p = null;
    if (data && (data.schema === PROJECT_SCHEMA || (data.base && data.variants))) {
      p = clone(data);
      if (!p.id || this.recent.some((r) => r.id === p.id) || (this.project && this.project.id === p.id)) p.id = newId('p');
    } else if (data && Array.isArray(data.trees) && Array.isArray(data.routes)) {
      p = projectFromLevel(data, 'imported');
      p.name = data.name || fileName.replace(/\.(lcproj\.)?json$/i, '') || 'ThoMoc';
    } else {
      this.toast('err', 'io.badFile');
      return null;
    }
    this._open(p);
    this.toast('ok', 'io.projectImported');
    return this.project;
  }

  exportProjectText() { return JSON.stringify(this.project, null, 1); }

  // ---------- saving ----------
  _scheduleSave() {
    clearTimeout(this._saveT);
    this.saveState = 'unsaved';
    this._saveT = setTimeout(() => this.flush(), AUTOSAVE_MS);
  }

  async flush() {
    clearTimeout(this._saveT);
    this._saveT = null;
    const p = this.project;
    if (!p || p === this._saved) return true;
    this.saveState = 'saving';
    this.emit();
    const ok = await saveProject(p);
    if (ok) { this._saved = p; clearBackup(); }
    if (this.project === p) this.saveState = ok ? 'saved' : 'error';
    else this._scheduleSave();
    this.recent = await listProjects();
    this.emit();
    return ok;
  }

  // ---------- edits ----------
  // Next project for a level edit. target 'variant' edits the resolved level of the active variant and stores the
  // minimal merge-patch vs base; 'base' edits project.base. mutate(draft) may change draft or return a new level.
  _withLevel(proj, mutate, target) {
    const vid = proj.activeVariant;
    if (target === 'variant' && vid && proj.variants.some((v) => v.id === vid)) {
      const draft = clone(this._resolvedFor === proj && this._resolved.has(vid) ? this._resolved.get(vid) : resolveVariant(proj, vid));
      const r = mutate(draft);
      const next = r && typeof r === 'object' ? r : draft;
      const patch = diffPatch(proj.base, next);
      const v = proj.variants.find((x) => x.id === vid);
      if (json(v.patch || {}) === json(patch)) return proj;
      return { ...proj, variants: proj.variants.map((x) => (x.id === vid ? { ...x, patch } : x)) };
    }
    const draft = clone(proj.base);
    const r = mutate(draft);
    const next = r && typeof r === 'object' ? r : draft;
    if (json(next) === json(proj.base)) return proj;
    return { ...proj, base: next };
  }

  _opts(o) {
    const opts = typeof o === 'string' ? { key: o } : (o || {});
    return { key: opts.key || null, target: opts.target || this.editTarget, detail: opts.detail || '' };
  }

  // commit(label, mutate, opts|key) -> bool. opts: {target:'base'|'variant', key (coalesce within 900 ms), detail}.
  commit(label, mutate, o) {
    if (!this.project) return false;
    const opts = this._opts(o);
    const next = this._withLevel(this.project, mutate, opts.target);
    return this._record(next, label, opts);
  }

  // setMetaQuiet(mutate(draftProject)): project data that must NOT create an undo step (NETUI check summaries).
  // Saved like any change; undo still restores whole earlier snapshots, so an undo may also restore older summaries.
  setMetaQuiet(mutate) {
    if (!this.project) return false;
    const draft = clone(this.project);
    mutate(draft);
    const next = normalizeProject(draft);
    if (json(next) === json(this.project)) return false;
    this.project = { ...next, updatedAt: now() };
    this._scheduleSave();
    this.emit();
    return true;
  }

  // commitProject(label, mutate(draftProject), {key, detail}) for variants, themes, name, meta.
  commitProject(label, mutate, o) {
    if (!this.project) return false;
    const opts = this._opts(o);
    const draft = clone(this.project);
    const r = mutate(draft);
    const next = normalizeProject(r && typeof r === 'object' ? r : draft);
    if (json(next) === json(this.project)) return false;
    return this._record(next, label, opts);
  }

  _record(next, label, { key, detail }, before = this.project) {
    if (next === before) { if (this.project !== before) { this.project = before; this.emit(); } return false; }
    const t = Date.now();
    const last = this.past[this.past.length - 1];
    if (key && last && last.key === key && t - last.t < COALESCE_MS) last.t = t;
    else {
      this.past.push({ label, detail, before, key, t, ws: this.workspace });
      if (this.past.length > HISTORY_CAP) this.past.shift();
    }
    this.future = [];
    this.project = { ...next, updatedAt: now() };
    this._scheduleSave();
    this.emit();
    return true;
  }

  // Drag session: update() repaints without history; end() records ONE step; cancel() restores.
  drag(label, o) {
    const opts = this._opts(o);
    const start = this.project;
    return {
      update: (mutate) => { this.project = this._withLevel(start, mutate, opts.target); this.emit(); },
      end: () => { const next = this.project; this.project = start; this._record(next === start ? start : next, label, { key: null, detail: opts.detail }, start); },
      cancel: () => { this.project = start; this.emit(); },
    };
  }

  _restore(p) {
    const keep = this.activeVariant;
    const ok = keep && p.variants.some((v) => v.id === keep);
    this.project = { ...p, activeVariant: ok ? keep : (p.activeVariant && p.variants.some((v) => v.id === p.activeVariant) ? p.activeVariant : null) };
  }

  undo() {
    const e = this.past.pop();
    if (!e) return false;
    this.future.push({ label: e.label, detail: e.detail, state: this.project, ws: e.ws });
    this._restore(e.before);
    this._scheduleSave();
    this.emit();
    return true;
  }

  redo() {
    const e = this.future.pop();
    if (!e) return false;
    this.past.push({ label: e.label, detail: e.detail, before: this.project, key: null, t: 0, ws: e.ws });
    this._restore(e.state);
    this._scheduleSave();
    this.emit();
    return true;
  }

  undoTo(i) {
    let guard = 0;
    while (this.past.length > i + 1 && guard++ < HISTORY_CAP) this.undo();
  }

  get history() { return this.past.map((e) => ({ label: e.label, detail: e.detail, ws: e.ws })); }

  // ---------- variants ----------
  setVariant(id) {
    if (!this.project) return;
    const v = id && this.project.variants.find((x) => x.id === id) ? id : null;
    if (v === this.activeVariant) return;
    this.project = { ...this.project, activeVariant: v };
    this._scheduleSave();
    this.emit();
  }

  createVariant({ from = null, name, color, description = '' } = {}) {
    const id = newId('v');
    let patch = {};
    if (from) { const src = this.project.variants.find((v) => v.id === from); if (src) patch = clone(src.patch || {}); }
    const n = this.project.variants.length;
    const src = from && this.project.variants.find((v) => v.id === from);
    this.commitProject('variant.create', (p) => {
      p.variants.push({ id, name: name || (src ? `${src.name} (2)` : `Biến thể ${String.fromCharCode(65 + (n % 26))}`), description: src ? src.description : description,
        color: color || VARIANT_COLORS[(n + 1) % VARIANT_COLORS.length], patch });
      p.activeVariant = id;
    });
    return id;
  }

  updateVariant(id, fields, label = 'variant.edit') {
    return this.commitProject(label, (p) => { const v = p.variants.find((x) => x.id === id); if (v) Object.assign(v, fields); }, { key: 'v:' + id + ':' + Object.keys(fields).join(',') });
  }

  deleteVariant(id) {
    return this.commitProject('variant.delete', (p) => {
      p.variants = p.variants.filter((v) => v.id !== id);
      if (p.activeVariant === id) p.activeVariant = null;
    });
  }

  // Moves the variant's patch into base (variant becomes empty).
  applyVariantToBase(id) {
    return this.commitProject('variant.apply', (p) => {
      if (!p.variants.some((x) => x.id === id)) return;
      const old = clone(p);
      const lvl = resolveVariant(old, id);
      p.base = lvl;
      // every other variant keeps exactly its resolved level
      for (const o of p.variants) o.patch = o.id === id ? {} : diffPatch(lvl, resolveVariant(old, o.id));
    });
  }

  // ---------- maps (Map tab, docs/MAP_TAB.md) ----------
  get mapId() { return mapIdOf(this.project); }
  // Switch the working scene to another map as ONE undoable project change. The current map's base + variants are
  // stashed in project.mapStash[id] (nothing is lost) and the target's stash (or a fresh base from its layout) is loaded.
  setMap(id) {
    if (!this.project || !getMap(id) || !getMap(id).load() || id === this.mapId) return false;
    return this.commitProject('map.switch', (p) => {
      const cur = mapIdOf(p);
      const stash = { ...(p.mapStash || {}) };
      stash[cur] = { base: p.base, variants: p.variants, activeVariant: p.activeVariant };
      const next = stash[id];
      delete stash[id];
      const tpl = templateById(p.template) || templateById('thomoc_map1') || TEMPLATES[0];
      const ud = next ? null : this.mapDefault(id); // "Set as default" of this browser beats the built-in map default
      p.base = next ? next.base : ud ? ud.base : mapBaseLevel(tpl.project.base, id, applyMergePatch);
      p.variants = next ? next.variants : ud ? ud.variants : structuredClone(getMap(id).load().variantsDefault || []);
      p.activeVariant = next ? next.activeVariant : null;
      p.mapStash = stash;
      p.map = id;
    }, { detail: id });
  }

  // "Set as default" (Map tab): the working map's base + variants become this browser's default for that map (used when you switch
  // to a map that is not yet in the project). The Studio is offline and cannot write the repo: the project file is also downloaded.
  mapDefault(id) { try { const v = JSON.parse(localStorage.getItem(`tms.mapDefault.${id}`) || 'null'); return v && v.base ? v : null; } catch { return null; } }
  setMapDefault() {
    const p = this.project;
    if (!p) return false;
    try { localStorage.setItem(`tms.mapDefault.${this.mapId}`, JSON.stringify({ base: p.base, variants: p.variants })); } catch { this.toast('err', 'map.defFail'); return false; }
    this.emit();
    return true;
  }
  clearMapDefault() { try { localStorage.removeItem(`tms.mapDefault.${this.mapId}`); } catch { /* ignore */ } this.emit(); }

  renameProject(name) { return this.commitProject('project.rename', (p) => { p.name = name; }, { key: 'p:name' }); }

  // ---------- legacy level helpers (V1 API, used by viewport.js and the built-in scene panels) ----------
  replaceLevel(next, label) { return this.commit(label, () => normalizeLevel(next)); }

  importText(text) {
    let data;
    try { data = JSON.parse(text); } catch { this.toast('err', 'io.badFile'); return false; }
    if (data && (data.schema === PROJECT_SCHEMA || (data.base && data.variants))) return !!this.importFileText(text);
    if (!data || !Array.isArray(data.trees) || !Array.isArray(data.routes)) { this.toast('err', 'io.badFile'); return false; }
    this.replaceLevel(data, 'import');
    this.toast('ok', 'io.imported');
    return true;
  }

  addRoutePoint(routeId, pos) {
    return this.commit('route.add', (l) => {
      const r = findRoute(l, routeId);
      if (!r) return;
      appendPoint(r, pos);
      const idx = r.points.length - 1;
      movePoint(r, idx, snapToAnchors(r, idx, pos, routeIndex(l)));
      refreshRoute(l, r);
    });
  }
  insertRoutePoint(routeId, index, pos) {
    return this.commit('route.insert', (l) => {
      const r = findRoute(l, routeId);
      if (!r) return;
      insertPoint(r, index, pos);
      movePoint(r, index, snapToAnchors(r, index, pos, routeIndex(l)));
      refreshRoute(l, r);
    });
  }
  deleteRoutePoint(routeId, index) {
    return this.commit('route.delete', (l) => {
      const r = findRoute(l, routeId);
      if (!r || !r.points[index]) return;
      deletePoint(r, index);
      refreshRoute(l, r);
    });
  }
  clearRoute(routeId) {
    return this.commit('route.clear', (l) => {
      const r = findRoute(l, routeId);
      if (!r) return;
      clearPoints(r);
      refreshRoute(l, r);
    });
  }
  dragRoutePoint(routeId, index) {
    const s = this.drag('route.move');
    return {
      update: (pos) => s.update((l) => {
        const r = findRoute(l, routeId);
        if (!r || !r.points[index]) return;
        const y = r.points[index].pos[1];
        movePoint(r, index, snapToAnchors(r, index, [pos[0], y, pos[2]], routeIndex(l)));
        refreshRoute(l, r);
      }),
      end: () => s.end(),
      cancel: () => s.cancel(),
    };
  }
  dragEntity(kind, id) {
    const s = this.drag('entity.move');
    const ori = this.orientation;
    return {
      update: (xz) => s.update((l) => { const t = moveTarget(l, kind, id, ori); if (t) t.set(l, xz); }),
      end: () => s.end(),
      cancel: () => s.cancel(),
    };
  }
  setField(path, value, label = 'field.set', o) {
    const opts = typeof o === 'object' && o ? o : {};
    return this.commit(label, (l) => setPath(l, path, value), { key: 'f:' + path + ':' + this.editTarget, detail: opts.detail || path, target: opts.target });
  }
  nudge(dx, dz) {
    const s = this.sel;
    if (!s) return false;
    if (s.kind === 'route' && s.index != null) {
      const r = findRoute(this.level, s.id);
      if (!r || !r.points[s.index]) return false;
      return this.commit('route.nudge', (l) => {
        const rr = findRoute(l, s.id);
        const p = rr.points[s.index].pos;
        movePoint(rr, s.index, [p[0] + dx, p[1], p[2] + dz]);
        refreshRoute(l, rr);
      }, 'nudge:' + s.id + ':' + s.index);
    }
    const ori = this.orientation;
    const cur = moveTarget(this.level, s.kind, s.id, ori);
    if (!cur) return false;
    const [x, z] = cur.anchor;
    return this.commit('entity.nudge', (l) => { const t = moveTarget(l, s.kind, s.id, ori); if (t) t.set(l, [x + dx, z + dz]); }, 'nudge:' + s.kind + ':' + s.id);
  }

  // ---------- UI state (no history) ----------
  setSel(sel) { this.sel = sel; this.emit(); }
  setTool(tool) { this.tool = tool; this.emit(); }
  setOrientation(o) { this.orientation = o; this.emit(); }
  setUi(patch) { Object.assign(this.ui, patch); this.emit(); }
  setWorkspace(id) {
    if (!WORKSPACES.includes(id)) return;
    this.workspace = id;
    lsSet('lcs.ws', id);
    this.emit();
  }
  get workspaces() { return WORKSPACES; }

  // toast(kind, msgKeyOrText, params, action) or toast({text, kind, params, action:{label, onClick}, duration}).
  // A toast with an action stays 8 s (errors 6 s, others 3.5 s); clicking the action runs onClick and closes it.
  // Returns the toast id (dismissToast(id) closes it early).
  toast(kind, msg, params, action) {
    let duration;
    if (kind && typeof kind === 'object') ({ kind = 'info', text: msg, params, action, duration } = kind);
    kind = kind || 'info';
    const same = !action && this.ui.toasts.find((x) => x.msg === msg && x.kind === kind && !x.action);
    if (same) { same.n = (same.n || 1) + 1; this.emit(); return same.id; }
    const id = Math.random().toString(36).slice(2);
    this.ui.toasts = [...this.ui.toasts, { id, kind, msg, params, action: action && action.label ? action : null }].slice(-4);
    this.emit();
    const ms = duration || (action ? 8000 : kind === 'err' ? 6000 : 3500);
    setTimeout(() => this.dismissToast(id), ms);
    return id;
  }
  dismissToast(id) {
    if (!this.ui.toasts.some((x) => x.id === id)) return;
    this.ui.toasts = this.ui.toasts.filter((x) => x.id !== id);
    this.emit();
  }
}

export const M = new Studio();
if (typeof window !== 'undefined') window.__studio = M;
