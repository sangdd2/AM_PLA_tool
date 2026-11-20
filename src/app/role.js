// Studio role (VE / UA / DEV). Plumbing only: every role currently sees and edits everything.
const KEY = 'lcs.role';
export const ROLES = ['VE', 'UA', 'DEV'];

let current = null;
const listeners = new Set();

function read() {
  try {
    const r = globalThis.localStorage?.getItem(KEY);
    if (ROLES.includes(r)) return r;
  } catch { /* storage blocked: fall back to default */ }
  return 'DEV';
}

export function getRole() {
  if (current === null) current = read();
  return current;
}

export function setRole(r) {
  if (!ROLES.includes(r)) throw new Error(`invalid role: ${r}`);
  current = r;
  try { globalThis.localStorage?.setItem(KEY, r); } catch { /* not persisted; in-memory still set */ }
  for (const fn of [...listeners]) fn(r);
  return r;
}

export function onRole(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// shortcut: all roles allowed, add a per-role panel table here when permissions are defined
export function can(role, panelId) { return true; }
