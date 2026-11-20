#!/usr/bin/env node
// Role plumbing: default, set/get, persistence, invalid role rejected, subscribe/unsubscribe, can() allows all.
//   node tools/tests/role_test.mjs
import assert from 'node:assert/strict';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

// Dynamic import so the stub exists before role.js first reads storage.
const { ROLES, getRole, setRole, onRole, can } = await import('../../src/app/role.js');

assert.deepEqual(ROLES, ['VE', 'UA', 'DEV']);
assert.equal(getRole(), 'DEV', 'default role is DEV');

assert.equal(setRole('UA'), 'UA');
assert.equal(getRole(), 'UA');
assert.equal(store.get('lcs.role'), 'UA', 'role persisted to localStorage');

assert.throws(() => setRole('ADMIN'), /invalid role/);
assert.throws(() => setRole(undefined), /invalid role/);
assert.equal(getRole(), 'UA', 'invalid role leaves current role unchanged');

const seen = [];
const off = onRole((r) => seen.push(r));
setRole('VE');
setRole('DEV');
assert.deepEqual(seen, ['VE', 'DEV'], 'subscriber notified on each change');
off();
setRole('UA');
assert.deepEqual(seen, ['VE', 'DEV'], 'unsubscribed listener not called');

for (const r of ROLES) for (const p of ['timeline', 'publish', 'anything']) assert.equal(can(r, p), true);

console.log('role_test: ok');
