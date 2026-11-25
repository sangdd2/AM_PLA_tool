// @browser
// Plane bubble stacking follows the PARKING SLOT (slot index 0 lowest .. last slot on top), not arrival order.
// Exports map1, steps the sim with no taps so planes park, unlocks slots when affordable, then reads the computed
// z-index of each plane bubble: strictly increasing with slot index. Shot: data/_shots/bubble_zorder.png.
//   node tools/lane.mjs -- node tools/tests/bubble_zorder_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-zo-'));
const proj = path.join(dir, 'rich.project.json'); // rich copy: cash for every slot
fs.writeFileSync(proj, fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8').replaceAll('"startingCash": 0', '"startingCash": 100000'));
execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), proj, '--network', 'generic', '-o', dir], { stdio: 'pipe' });
const html = fs.readdirSync(dir).find((f) => f.endsWith('.html'));
fs.mkdirSync(path.join(ROOT, 'data', '_shots'), { recursive: true });
const browser = await launchBrowser();
let ok = false, msg = '';
try {
  const { page } = await openPage(browser, path.join(dir, html), { width: 390, height: 844, isMobile: true });
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await page.evaluate(() => window.__PLAYABLE__.game.pause());
  let best = null;
  for (let k = 0; k < 30 && !(best && best.rows.length >= 3); k++) {
    const r = await page.evaluate(() => {
      const g = window.__PLAYABLE__.game;
      for (let i = 0; i < 25; i++) g.controls.step(0.02);
      const s = g.sim.snapshot();
      for (const [kind, list] of [['slot', s.slots]]) for (const x of list) if (!x.unlocked && x.canUnlock) g.sim.cmd.unlock(kind, x.index);
      g.view.update(g.sim.snapshot(), g.sim.t, 0.02, []);
      const rows = [];
      for (const p of s.planes) {
        if (p.slot == null || p.state !== 'Waiting') continue;
        let e = document.querySelector(`[data-ui="truck.${p.id}"]`) || document.querySelector(`.wd-item[data-wd-item="plane:${p.seq ?? p.id}"]`) || document.querySelector(`[data-btn="truck.${p.id}"]`); // world doc box, else DOM pin
        while (e && !(e.style && e.style.zIndex)) e = e.parentElement;
        if (e) rows.push({ id: p.id, seq: p.seq, slot: p.slot, z: +getComputedStyle(e).zIndex });
      }
      return { t: s.t, rows };
    });
    if (!best || r.rows.length > best.rows.length) best = r;
  }
  const dbg = await page.evaluate(() => { const s = window.__PLAYABLE__.game.sim.snapshot(); return { t: s.t, phase: s.phase, planes: s.planes.map((p) => [p.id, p.state, p.slot, p.tappable]), slots: s.slots.map((x) => x.unlocked), cash: s.cash, wdOn: !!window.__PLAYABLE__.game.view.bubbles, pins: [...document.querySelectorAll('.lcui-tbtn,.lcui-el[data-ui^="truck"],[data-ui]')].map((e) => e.dataset.ui + ':' + e.style.zIndex).filter((x) => /truck/.test(x)), boxes: [...document.querySelectorAll('.wd-box')].map((e) => e.style.zIndex + ':' + e.style.display + ':' + (e.querySelector('[data-btn]')||{dataset:{}}).dataset.btn) }; });
  console.log(JSON.stringify(dbg));
  const rows = [...best.rows].sort((a, b) => a.slot - b.slot);
  console.log(JSON.stringify(rows));
  const inc = rows.every((r, i) => i === 0 || r.z > rows[i - 1].z);
  const arrivalDiffers = rows.some((r, i) => i && r.seq < rows[i - 1].seq);
  const unl = await page.evaluate(() => [...document.querySelectorAll('[data-btn^="unlock"]')].map((e) => { let n = e; while (n && !(n.style && n.style.zIndex)) n = n.parentElement; return n ? +getComputedStyle(n).zIndex : 0; }));
  const unlockOnTop = unl.length === 0 || Math.max(...unl) > Math.max(...rows.map((r) => r.z));
  console.log('unlock z', JSON.stringify(unl), 'unlockOnTop', unlockOnTop);
  // collect state shows the reward: dispatch every waiting plane, run until a pin shows '+<amount>'
  // collect state: force the first parked plane's indicator to 'collect' in a snapshot copy and read the pin text
  const amt = await page.evaluate(() => { const g = window.__PLAYABLE__.game; const s = JSON.parse(JSON.stringify(g.sim.snapshot())); const p = s.planes.find((x) => x.slot != null); if (!p) return null; p.indicator = 'collect'; p.tappable = true; p.state = 'ReadyToLeave'; g.view.update(s, g.sim.t, 0.02, []); const e = document.querySelector(`[data-ui="truck.${p.id}"]`); return e ? e.textContent : null; });
  console.log('collect amount text:', JSON.stringify(amt));
  await page.screenshot({ path: path.join(ROOT, 'data', '_shots', 'bubble_zorder.png') });
  ok = rows.length >= 2 && inc && unlockOnTop && /\+\s*\$?\d/.test(amt || ''); msg = `parked ${rows.length}, z strictly increasing by slot: ${inc}, arrival order differs from slot order: ${arrivalDiffers}`;
} finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
console.log(ok ? 'PASS ' + msg : 'FAIL ' + msg);
process.exit(ok ? 0 : 1);
