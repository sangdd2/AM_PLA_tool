// @browser
// Airport view in an EXPORTED playable (generic HTML from file://), played by real pointer taps on the world bubbles
// (docs/VIEW.md §5): fuel attendant clips (Walking rate = ground speed / clip foot speed, Refueling while the hose is on),
// slot / gate locked vs unlocked visuals follow the sim, plane bubbles + unlock pins with hit areas >= 44 px that never
// overlap, end card buttons >= 44 px, animated props found, zero console errors. Portrait 390x844 and landscape 844x390.
// Shots: data/_shots/view_<o>_<step>.png.   node tools/lane.mjs -- node tools/tests/airport_view_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage, pixelStats } from '../browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-view-'));
execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), path.join(ROOT, 'data/templates/thomoc_map1.project.json'), '--network', 'generic', '-o', dir], { stdio: 'pipe' });
const html = fs.readdirSync(dir).find((f) => f.endsWith('.html'));
const bytes = fs.statSync(path.join(dir, html)).size;
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
check(`export < 5 MB (${bytes} B)`, bytes < 5e6);
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await launchBrowser();
const errors = [];
let failed = null;
// sim steps without rendering every step (fast), then one view frame
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
try {
  for (const [w, h, o] of [[390, 844, 'portrait'], [844, 390, 'landscape']]) {
    const { page, errors: errs } = await openPage(browser, path.join(dir, html), { width: w, height: h, isMobile: true });
    errors.push(errs);
    await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await page.evaluate(() => window.__PLAYABLE__.game.pause());
    const stats = () => page.evaluate(() => window.__PLAYABLE__.game.controls.stats());
    const snap = () => page.evaluate(() => window.__PLAYABLE__.game.sim.snapshot());
    // tap = a real touch at the centre of the DOM element carrying data-btn (world bubble / pin / HUD button)
    const tap = async (btn) => {
      const r = await page.evaluate((b) => { const e = [...document.querySelectorAll(`[data-btn="${b}"]`)].find((x) => x.offsetParent !== null || x.getClientRects().length); if (!e) return null; const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, w: q.width, h: q.height }; }, btn);
      if (!r) return null;
      await page.touchscreen.tap(r.x, r.y);
      await page.evaluate(STEP(0.02));
      return r;
    };
    let s0 = await stats();
    check(`${o}: props animated (lifts ${s0.lifts}, flags ${s0.flags})`, s0.lifts >= 4 && s0.flags >= 1);
    // play: first tutorial target each 0.5 s, by touch, 40 s of sim
    const taps = [];
    let walkSeen = null, refuelSeen = false, visualsBad = [], unlockedOk = false, overlap = [], small = [];
    for (let k = 0; k < 80; k++) {
      await page.evaluate(STEP(0.5));
      const s = await snap();
      const st = await stats();
      // visuals follow the sim
      for (const [kind, list] of [['slot', s.slots], ['gate', s.gates]]) for (const x of list) if (st.locked[kind + x.index] !== !x.unlocked) visualsBad.push(kind + x.index + '@' + s.t.toFixed(1));
      // clips follow worker.anim; Walking rate = speed / foot speed
      for (const g of s.gates) {
        if (!g.worker) continue;
        const clip = st.workerClips[g.index];
        if (g.worker.anim === 'Walking' && clip === 'Walking' && g.worker.speed > 1 && !walkSeen) walkSeen = { speed: g.worker.speed, rate: st.workerRates[g.index] };
        if (g.worker.anim === 'Refueling' && clip === 'Refueling') refuelSeen = true;
      }
      const m = await page.evaluate(() => window.__PLAYABLE__.game.view.ui.measure().filter((x) => x.component && x.component.startsWith('world.')));
      for (const x of m) { if (x.occludedBy.length) overlap.push(x.elementId + '>' + x.occludedBy.join('+') + '@' + s.t.toFixed(1)); if (x.interactive && x.minTouchPx < 44) small.push(x.elementId + ':' + x.minTouchPx); }
      const tt = s.tutorial && s.tutorial.target;
      let btn = null;
      if (tt && tt.kind === 'plane') btn = 'truck.' + tt.id;
      else if (tt) btn = tt.kind === 'slot_unlock' ? 'unlock.0' : 'unlock.1';
      else { const p = s.planes.find((x) => x.tappable); if (p) btn = 'truck.' + p.id; else { const ub = s.slots.some((x) => !x.unlocked && x.canUnlock) ? 'unlock.0' : s.gates.some((x) => !x.unlocked && x.canUnlock) ? 'unlock.1' : null; btn = ub; } }
      if (btn) { const before = s.cash; const r = await tap(btn); if (r) taps.push({ t: +s.t.toFixed(1), btn, w: Math.round(r.w), h: Math.round(r.h) }); const a = await snap(); if (btn.startsWith('unlock.') && a.cash < before) unlockedOk = true; }
      if (k === 6 || k === 30) await page.screenshot({ path: path.join(SHOTS, `view_${o}_${k === 6 ? 'early' : 'mid'}.png`) });
      if (s.phase !== 'play') break;
    }
    const s1 = await snap();
    check(`${o}: real taps drove the game (${taps.length} taps, cash ${s1.cash}, served ${s1.planesServed})`, taps.length >= 6 && s1.planesServed >= 1, JSON.stringify(taps.slice(0, 8)));
    check(`${o}: an unlock bought by tapping its pin`, unlockedOk);
    check(`${o}: worker Walking clip at speed (rate ${walkSeen && walkSeen.rate} for ${walkSeen && walkSeen.speed} m/s)`, walkSeen && walkSeen.rate > 0.25 && walkSeen.rate < 4);
    check(`${o}: worker Refueling clip while refueling`, refuelSeen);
    check(`${o}: locked / unlocked visuals follow the sim`, !visualsBad.length, visualsBad.slice(0, 6).join(' '));
    check(`${o}: world bubbles never overlap`, !overlap.length, overlap.slice(0, 6).join(' '));
    check(`${o}: world tap areas >= 44 px`, !small.length && taps.every((t) => Math.min(t.w, t.h) >= 44), small.slice(0, 6).join(' ') + ' taps:' + taps.filter((t) => Math.min(t.w, t.h) < 44).slice(0, 4).map((t) => t.btn + ':' + t.w + 'x' + t.h).join(','));
    const png = await page.screenshot({ path: path.join(SHOTS, `view_${o}_play.png`) });
    check(`${o}: canvas non-blank`, (await pixelStats(png)).nonBlank);
    // end card (bot to the end), end-card buttons >= 44 px
    await page.evaluate(() => window.__PLAYABLE__.game.controls.autoplay(true));
    for (let i = 0; i < 40 && (await snap()).phase !== 'ended'; i++) await page.evaluate(STEP(3));
    await page.evaluate(STEP(1.2));
    await page.screenshot({ path: path.join(SHOTS, `view_${o}_end.png`) });
    const em = await page.evaluate(() => window.__PLAYABLE__.game.view.ui.measure().filter((x) => x.elementId.startsWith('endcard') && x.interactive));
    check(`${o}: end card buttons >= 44 px`, em.length && em.every((x) => x.minTouchPx >= 44), JSON.stringify(em.map((x) => x.elementId + ':' + x.minTouchPx)));
    await page.context().close();
  }
} catch (e) { failed = e; } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
const all = errors.flat();
check('zero console errors', all.length === 0, JSON.stringify(all.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' ' + c.detail));
if (checks.some((c) => !c.ok)) process.exit(1);
console.log(`airport_view_test ok (${checks.length} checks)`);
