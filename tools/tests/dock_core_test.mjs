// Pure-logic test of the dock layout model + store (no browser). node tools/tests/dock_core_test.mjs
import assert from 'node:assert/strict';
import * as M from '../../src/app/dock/model.mjs';
import { createStore } from '../../src/app/dock/store.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const P = [{ id: 'a', defaultZone: 'left' }, { id: 'b', defaultZone: 'left' }, { id: 'c', defaultZone: 'bottom' }, { id: 'd', defaultZone: 'float' }];
let s = M.reconcile(M.emptyLayout(), P);
assert.deepEqual(s.zones.left.tabs, ['a', 'b']); assert.equal(s.zones.left.active, 'b');
assert.deepEqual(M.locate(s, 'c'), { zone: 'bottom', index: 0 }); assert.ok(M.locate(s, 'd').float);

s = M.placeTab(s, 'a', 'right'); assert.deepEqual(s.zones.left.tabs, ['b']); assert.equal(s.zones.right.active, 'a');
s = M.placeTab(s, 'b', 'right', 0); assert.deepEqual(s.zones.right.tabs, ['b', 'a']);
s = M.placeTab(s, 'b', 'right', 2); assert.deepEqual(s.zones.right.tabs, ['a', 'b']);   // same-zone reorder
s = M.closePanel(s, 'a'); assert.equal(M.locate(s, 'a'), null);
assert.equal(M.locate(M.reconcile(s, P), 'a'), null, 'closed stays closed');
s = M.reveal(s, 'a', P[0]); assert.deepEqual(M.locate(s, 'a'), { zone: 'left', index: 0 });

s = M.floatPanel(s, 'a', { w: 300 }); assert.equal(s.floats.find((f) => f.id === 'a').w, 300); assert.equal(s.zones.left.tabs.includes('a'), false);
s = M.moveFloat(s, 'a', { x: 5.4, y: 7 }); assert.equal(s.floats.find((f) => f.id === 'a').x, 5);
s = M.pipPanel(s, 'a'); const pf = s.floats.find((f) => f.id === 'a'); assert.ok(pf.pip); assert.equal(pf.w, 320);
assert.equal(s.floats.filter((f) => f.id === 'a').length, 1);
const c = M.clampFloat({ ...pf, x: 9999, y: -5 }, { w: 800, h: 600 }); assert.ok(c.x + c.w <= 800 && c.y === 0);
s = M.placeTab(s, 'a', 'top'); assert.equal(s.floats.some((f) => f.id === 'a'), false); assert.ok(s.zones.top.open);

s = M.setMax(s, 'a'); assert.equal(s.max, 'a'); s = M.closePanel(s, 'a'); assert.equal(s.max, null);
s = M.setZone(s, 'left', { size: 301.6, open: false }); assert.equal(s.zones.left.size, 302); assert.equal(s.zones.left.open, false);
assert.equal(M.reconcile(s, [P[2]]).zones.left.tabs.length, 0, 'vanished panels removed');
const before = JSON.stringify(s); M.placeTab(s, 'c', 'top'); assert.equal(JSON.stringify(s), before, 'immutable');
assert.equal(M.zoneSize('left', 5000, { w: 1000, h: 800 }), 500);

// store: persistence, subscribe, corrupt/blocked storage
const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const st = createStore({ storage }); let n = 0; const un = st.subscribe(() => n++);
st.set((x) => M.reconcile(x, P)); assert.equal(n, 1); st.set(st.get()); assert.equal(n, 1, 'no-op set is silent');
assert.deepEqual(createStore({ storage }).get().zones.left.tabs, ['a', 'b'].filter((i) => st.get().zones.left.tabs.includes(i)));
un(); st.set((x) => M.setZone(x, 'left', { size: 1 })); assert.equal(n, 1);
mem.set('lc.dock.layout.v1', '{bad'); assert.equal(createStore({ storage }).get().floats.length, 0);
const boom = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
const bs = createStore({ storage: boom }); bs.set((x) => M.floatPanel(x, 'q')); bs.reset();
console.log('dock_core_test OK');
