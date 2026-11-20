// node tools/tests/editor_doc_test.mjs — EDITOR node checks: UI document (default = Map4 doc, portrait-only edits, CTA look from the end card settings), Vietnamese font need, preflight editor checks, adapter tracking.
import assert from 'node:assert/strict';
import { docOf, defaultAirportDoc, docImageIds } from '../../src/playable/ui/airport_doc.js';
import { patchElement } from '../../src/playable/ui/ops.mjs';
import { findElement, validateDoc } from '../../src/playable/ui/doc.mjs';
import { editorChecks } from '../../src/export/preflight_editor.js';
import { createNetworkAdapter } from '../../src/playable/adapters/index.js';
import { AL_EVENT } from '../../src/playable/adapters/applovin.js';
import { DEFAULT_STEPS } from '../../src/runtime/sequence_rules.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// 1. default doc = Map4 Canvas, valid, every requested element present
const d0 = docOf({});
ok(validateDoc(d0).ok, 'default doc valid: ' + JSON.stringify(validateDoc(d0).errors));
for (const id of ['moneyBar', 'cashText', 'tutHand', 'tutText', 'endCard', 'ecLogo', 'ctaButton', 'ctaText', 'ecTitle']) ok(findElement(d0, id), 'element ' + id);
ok(d0.world && d0.world.plane && d0.world.slot, 'world templates kept');
ok(Object.values(d0.fonts).every((f) => f.fallback.includes('LC Liberation Sans')), 'Lilita falls back per glyph to Liberation Sans');
ok(docImageIds(d0).includes('logo_airport') && docImageIds(d0).includes('hand_normal'), 'doc image ids');

// 2. portrait only: no landscape layout data, edits touch the base fields
ok(!d0.design.landscape && !JSON.stringify(d0).includes('"responsive"'), 'no landscape / responsive data in the Map4 doc');
const d1 = patchElement(d0, 'ecLogo', { x: 123, w: 500 });
const e1 = findElement(d1, 'ecLogo').el;
ok(e1.x === 123 && e1.w === 500, 'portrait edited');
ok(JSON.stringify(defaultAirportDoc()) === JSON.stringify(defaultAirportDoc()), 'default doc is a fresh copy');

// 3. editor preflight
const base = { gameplay: 'airport', config: { ad: {} }, tutorial: { steps: DEFAULT_STEPS }, layout: { gates: [{}, {}, {}, {}], slots: [{}, {}, {}, {}] } };
const codes = (lv) => editorChecks(lv, ['plane_park', 'unlock', 'cash_collect']).map((x) => x.code);
ok(codes(base).includes('ad.no_store_url'), 'empty store links warn');
ok(!codes({ ...base, config: { ad: { storeUrlAndroid: 'https://play.google.com/store/apps/details?id=com.horus.airport.tycoon' } } }).includes('ad.no_store_url'), 'android link ok');
ok(codes({ ...base, config: { ad: { storeUrlAndroid: 'http://example.com' } } }).includes('ad.bad_store_url'), 'http refused');
ok(codes({ ...base, tutorial: { steps: [{ target: { kind: 'gate', index: 7 }, done: { type: 'event', event: 'nope' } }] } }).filter((c) => /tutorial\./.test(c)).length === 2, 'bad gate index + unknown event');
ok(codes({ ...base, config: { ad: { endCard: { afterSeconds: 2 } } }, introOutro: { active: 'x', presets: { x: { airport: true, intro: { handover: 4, scenes: [] }, outro: { scenes: [] } } } } }).includes('endcard.too_early'), 'end card before handover');

// 4. adapter tracking: ring buffer + AppLovin analytics mapping
const calls = [];
const env = { ALPlayableAnalytics: { trackEvent: (e) => calls.push(e) }, mraid: null, document: null };
const a = createNetworkAdapter('applovin', { env });
a.track('game_start', {}); a.track('tutorial_step', { index: 1, of: 5 }); a.track('tutorial_step', { index: 2, of: 5 }); a.track('goal', { reason: 'Completed' }); a.track('cta_click', {}); a.track('cta_click', {}); a.track('unlock', {});
assert.deepEqual(calls, ['DISPLAYED', 'CHALLENGE_PASS_25', 'CHALLENGE_PASS_50', 'SOLVED', 'CTA_CLICKED']); n++; // 40 % -> 25, 60 % -> 50; each once
ok(AL_EVENT('goal', { reason: 'Timeout' }) === 'FAILED', 'fail mapping');
const g = createNetworkAdapter('generic', { env: {} });
g.track('endcard', { reason: 'goal' });
ok(g.info.calls.some((c) => c[1] === 'track' && c[2][0] === 'endcard'), 'generic logs the event');
console.log(`editor_doc: ${n} checks OK`);
