// Persistence: IndexedDB `thomoc-studio` / store `kv` (same DB as V1, no version bump). Every call is try/catch with
// an in-memory fallback. Keys:
//   project:<id>     project JSON string (lumbercity.project/2)
//   projects:index   [{id, name, template, updatedAt, createdAt, variants, colors:[...]}] most recent first
//   projects:last    id of the last opened project
//   current          V1 single-level autosave (read once for migration, never deleted)
//   migrated:current '1' after the V1 autosave became a project
// Emergency copy: localStorage `tms.backup` = {id, updatedAt, json} written synchronously when the page is hidden/closed
// with unsaved changes; boot prefers it when it is newer than the IndexedDB copy.
const DB = 'thomoc-studio'; // own DB: a LumberCity Studio opened from the same file:// origin keeps its projects apart
const STORE = 'kv';
const memory = new Map();
let dbP = null;

function open() {
  if (!dbP) {
    dbP = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    });
    dbP.catch(() => { dbP = null; });
  }
  return dbP;
}

function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r ? r.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export async function kvGet(key) {
  try {
    const v = await tx('readonly', (s) => s.get(key));
    return v === undefined ? memory.get(key) : v;
  } catch {
    return memory.get(key);
  }
}

export async function kvSet(key, value) {
  memory.set(key, value);
  try {
    await tx('readwrite', (s) => s.put(value, key));
    return true;
  } catch {
    return false;
  }
}

export async function kvDel(key) {
  memory.delete(key);
  try {
    await tx('readwrite', (s) => s.delete(key));
    return true;
  } catch {
    return false;
  }
}

// ---------- projects ----------
const summary = (p) => ({
  id: p.id, name: p.name, template: p.template || '', createdAt: p.createdAt, updatedAt: p.updatedAt,
  variants: (p.variants || []).length, colors: (p.variants || []).map((v) => v.color).slice(0, 6),
});

export async function listProjects() {
  try {
    const raw = await kvGet('projects:index');
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const writeIndex = (list) => kvSet('projects:index', JSON.stringify(list));

export async function saveProject(project) {
  const ok = await kvSet('project:' + project.id, JSON.stringify(project));
  const list = (await listProjects()).filter((x) => x.id !== project.id);
  list.unshift(summary(project));
  await writeIndex(list);
  await kvSet('projects:last', project.id);
  return ok;
}

export async function loadProject(id) {
  try {
    const raw = await kvGet('project:' + id);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function deleteProject(id) {
  await kvDel('project:' + id);
  await writeIndex((await listProjects()).filter((x) => x.id !== id));
  if ((await kvGet('projects:last')) === id) await kvDel('projects:last');
}

export async function lastProjectId() { return (await kvGet('projects:last')) || null; }
export const forgetLast = () => kvDel('projects:last');

// ---------- emergency backup (synchronous) ----------
export function writeBackup(project) {
  try {
    localStorage.setItem('tms.backup', JSON.stringify({ id: project.id, updatedAt: project.updatedAt, json: JSON.stringify(project) }));
    return true;
  } catch {
    return false;
  }
}
export function readBackup() {
  try {
    const raw = localStorage.getItem('tms.backup');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function clearBackup() {
  try { localStorage.removeItem('tms.backup'); } catch { /* ignore */ }
}
