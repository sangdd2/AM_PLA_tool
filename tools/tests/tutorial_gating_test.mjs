// @browser
// Unlock pins / price bubbles are hidden until the tutorial step that introduces them is active (docs/TUTORIAL_GATING.md).
// Exported generic HTML, iPhone 14 emulation, REAL touch taps on the guided target: 5 taps finish the 5 default steps.
// Screenshots data/_shots/tut_{0s,step2,step4,done}.png.   node tools/lane.mjs -- node tools/tests/tutorial_gating_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { launchBrowser } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';
await loadGameplay('airport');

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tut-gate-'));
const file = path.join(dir, 'p.html');
fs.writeFileSync(file, exportPlayable(project, { ...nodeExportDefaults(), variantId: null, network: 'generic' }).html);
const SHOT = (n) => path.join(ROOT, 'data/_shots', `tut_${n}.png`);

const probe = () => {
  const g = window.__PLAYABLE__.game, s = g.view.sequence.rules.state;
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.right < 0 || r.left > innerWidth) return null; for (let n = e; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return null; } return r; };
  const unlocks = [...document.querySelectorAll('[data-btn^="unlock"]')].filter(vis).map((e) => e.dataset.btn);
  return { t: g.controls.t, id: s.stepId, active: s.active, done: s.done, target: s.target, unlocks: [...new Set(unlocks)] };
};
const tapTarget = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.left < innerWidth && r.top < innerHeight && r.right > 0 && r.bottom > 0 ? r : null; };
  const pick = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = vis(e); if (r) { const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit))) return { x, y }; } } return null; };
  return pick('[data-btn^="truck."][data-guided="1"]') || pick('[data-btn][data-state="guided"]');
};

const browser = await launchBrowser();
let failed = 0;
const step = async (name, fn) => { try { console.log('ok  ', name, JSON.stringify(await fn())); } catch (e) { failed++; console.log('FAIL', name, e.message); } };
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await page.waitForFunction(() => window.__PLAYABLE__.game.controls.t > 0.05, null, { timeout: 30000 });
  await page.screenshot({ path: SHOT('0s') });
  const seen = [];
  await step('0 s: no unlock pin / price bubble', async () => { const p = await page.evaluate(probe); assert.deepEqual(p.unlocks, []); return { t: +p.t.toFixed(2) }; });
  await page.evaluate(() => window.__PLAYABLE__.game.controls.setSpeed(2));
  let dragShot = false, dragT0 = null, taps = 0, seenFor = 0, shot2 = false, shot4 = false, bad = 0, firstUnlockAt = null, guard = Date.now() + 240000;
  while (Date.now() < guard) {
    const p = await page.evaluate(probe);
    seen.push(p);
    if (p.unlocks.length && !p.done) { firstUnlockAt ??= { t: +p.t.toFixed(2), id: p.id }; if (!(p.active && p.target && (p.target.kind === 'gate' || p.target.kind === 'slot'))) { bad++; console.log('BAD', JSON.stringify(p)); } }
    if (p.id === 'drag' && p.active) { dragT0 ??= p.t; if (!dragShot) { dragShot = true; await page.screenshot({ path: SHOT('drag') }); } }
    if (p.done) break;
    if (p.id === 'dispatch' && p.active && !shot2) { shot2 = true; await page.screenshot({ path: SHOT('step2') }); }
    if (p.id === 'gate1' && p.active && p.unlocks.length && !shot4) { shot4 = true; await page.screenshot({ path: SHOT('step4') }); }
    const tt = await page.evaluate(tapTarget);
    seenFor = tt ? seenFor + 1 : 0; // a human needs > 0.5 s to react to a newly shown target (pins animate in)
    if (tt && seenFor >= 3) { seenFor = 0; await page.touchscreen.tap(tt.x, tt.y); taps++; console.log('tap', taps, p.id, +p.t.toFixed(1)); }
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: SHOT('done') });
  const end = await page.evaluate(probe);
  await step('pins only while an unlock step targets them', async () => { assert.equal(bad, 0); assert.ok(firstUnlockAt, 'unlock pin never shown'); assert.equal(firstUnlockAt.id, 'gate0'); return firstUnlockAt; });
  await step('5 real taps finish the 5 tap steps (+ timer step 6)', async () => { assert.ok(end.done, 'not done ' + JSON.stringify(end)); assert.equal(taps, 5); return { taps, t: +end.t.toFixed(1) }; });
  await step('step 6 "Drag to view map" shown without a tap, hidden after 2.5 s (game time)', async () => { assert.ok(dragT0 !== null, 'never shown'); assert.ok(end.t - dragT0 >= 2.4, 'hidden too early'); return { shownAt: +dragT0.toFixed(1), doneAt: +end.t.toFixed(1) }; });
  await step('screenshots step 2 and step 4 taken', async () => { assert.ok(shot2 && shot4); return {}; });
  await step('no console errors', async () => { assert.deepEqual(errors, []); return {}; });
} finally { await browser.close(); }
process.exit(failed ? 1 : 0);
