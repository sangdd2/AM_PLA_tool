// @browser
// Gate camera: when the next gate's unlock button shows (previous gate open + affordable, Unity rule) the camera glides to that gate, holds
// ~hold s, glides back to the gameplay pose; once per appearance; gates only (a slot button never pans); not during the intro; off by
// level.tutorial.gateCam = false; a drag cancels it; seek-safe (re-run from t = 0 gives the same result).
// Shots data/_shots/gatecam_{before,gate,back}_<map>.png.   node tools/lane.mjs -- node tools/tests/gate_cam_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const errs = []; let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + d)); };
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
// camera position + NDC of the first locked gate (null when none) + whether its unlock button is in the DOM
const PROBE = `(() => { const g = window.__PLAYABLE__.game, cam = g.view.camera, s = g.sim.snapshot(), T = cam.position.constructor;
  const gate = (s.gates || []).find((x) => !x.unlocked); let n = null;
  if (gate) { const v = new T(gate.pos[0], gate.pos[1], -gate.pos[2]).project(cam); n = [+v.x.toFixed(2), +v.y.toFixed(2)]; }
  const btn = [...document.querySelectorAll('[data-btn^="unlock.1"],[data-btn^="unlock"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden'; });
  return { t: +g.sim.t.toFixed(2), x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2), gate: n, canUnlock: !!(gate && gate.canUnlock), slotCan: (s.slots || []).some((x) => !x.unlocked && x.canUnlock), btn }; })()`;
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const browser = await launchBrowser();
async function open(map, tweak) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-gc-'));
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
  if (map !== 'map1') { p.map = map; p.base.layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/map2/map2.json'), 'utf8')).layout; }
  p.base.params = { ...(p.base.params || {}), startingCash: 99999 };
  p.base.tutorial = { ...(p.base.tutorial || {}), enabled: false, own: true, steps: [] }; // no tutorial: the Unity rule decides the button
  tweak && tweak(p);
  const pf = path.join(dir, 'p.json'); fs.writeFileSync(pf, JSON.stringify(p));
  execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), pf, '--network', 'generic', '-o', dir], { stdio: 'pipe' });
  const o = await openPage(browser, path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.html'))), { width: 390, height: 844, isMobile: true });
  errs.push(...o.errors);
  await o.page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await o.page.evaluate(() => window.__PLAYABLE__.game.pause());
  return { page: o.page, dir };
}
for (const map of ['map1', 'map2']) {
  const { page, dir } = await open(map);
  try {
    const run = async () => { // t -> probe samples every 0.25 s up to 9 s
      const out = []; await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0));
      for (let i = 0; i < 36; i++) { await page.evaluate(STEP(0.25)); out.push(await page.evaluate(PROBE)); }
      return out;
    };
    const S = await run(), play = S[S.length - 1]; // the gameplay pose = where the camera ends up
    const at = (t) => S.find((x) => x.t >= t - 1e-6);
    const pre = S.filter((x) => x.t >= 2.6 && x.t <= 2.9);
    check(`${map} no gate pan before the handover (camera = gameplay at 2.6-2.9 s)`, pre.every((x) => d3(x, play) < 0.05), JSON.stringify(pre.map((x) => [x.t, x.x])));
    const moved = S.filter((x) => x.t > 2.5 && d3(x, play) > 3);
    check(`${map} camera glides to the gate after the intro (${moved.length} samples moved)`, moved.length > 0 && moved[0].t >= 2.95);
    const mid = S.filter((x) => x.gate && x.t > 3.6 && x.t < 4.8).sort((a, b) => Math.hypot(a.gate[0], a.gate[1]) - Math.hypot(b.gate[0], b.gate[1]))[0];
    check(`${map} the gate is near the screen centre while holding`, mid && Math.abs(mid.gate[0]) < 0.4 && Math.abs(mid.gate[1]) < 0.4, JSON.stringify(mid));
    const last = S[S.length - 1];
    check(`${map} back on the gameplay camera at the end (${d3(last, play).toFixed(3)} m)`, d3(last, play) < 0.5, JSON.stringify([last, play]));
    const lastMove = moved[moved.length - 1];
    check(`${map} lasted ~1.5-3.5 s then once only (last moved ${lastMove.t}, first ${moved[0].t})`, lastMove.t - moved[0].t > 1.2 && lastMove.t < 8, '');
    // seek-safe: a second run from t = 0 gives the same samples
    const S2 = await run();
    check(`${map} deterministic / seek-safe (2nd run identical)`, JSON.stringify(S) === JSON.stringify(S2));
    // seek into the hold window: the gate is already framed (instant), later back to play
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0)); await page.evaluate(STEP(3.8));
    await page.screenshot({ path: path.join(SHOTS, `gatecam_gate_${map}.png`) });
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0)); await page.evaluate(STEP(2.5));
    await page.screenshot({ path: path.join(SHOTS, `gatecam_before_${map}.png`) });
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0)); await page.evaluate(STEP(8.5));
    await page.screenshot({ path: path.join(SHOTS, `gatecam_back_${map}.png`) });
    // gates only: all gates open, slot still locked + affordable -> no pan
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0));
    await page.evaluate(() => { const g = window.__PLAYABLE__.game; for (const x of g.sim.snapshot().gates) g.sim.cmd.unlock('gate', x.index); });
    await page.evaluate(STEP(3.2)); const base = await page.evaluate(PROBE); let worst = 0, slotShown = false;
    for (let i = 0; i < 16; i++) { await page.evaluate(STEP(0.25)); const q = await page.evaluate(PROBE); worst = Math.max(worst, d3(q, base)); slotShown ||= q.slotCan; }
    check(`${map} slot button alone never pans (slot affordable: ${slotShown}, max move ${worst.toFixed(3)} m)`, slotShown && worst < 1e-3);
  } finally { await page.context().close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
// switch off + drag cancel (map1)
{
  const { page, dir } = await open('map1', (p) => { p.base.tutorial.gateCam = false; });
  try {
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0));
    await page.evaluate(STEP(2.9)); const a = await page.evaluate(PROBE); let worst = 0; // after the intro glide
    for (let i = 0; i < 24; i++) { await page.evaluate(STEP(0.25)); worst = Math.max(worst, d3(await page.evaluate(PROBE), a)); }
    check(`map1 gateCam=false: camera never moves (${worst.toFixed(3)})`, worst < 1e-6);
  } finally { await page.context().close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
{
  const { page, dir } = await open('map1');
  try {
    await page.evaluate(() => window.__PLAYABLE__.game.controls.seek(0)); await page.evaluate(STEP(3.4));
    const mid = await page.evaluate(PROBE);
    // a real drag on the canvas
    await page.mouse.move(195, 500); await page.mouse.down(); await page.mouse.move(150, 450, { steps: 4 });
    const during = await page.evaluate(PROBE); await page.mouse.up();
    await page.evaluate(STEP(3));
    const after = await page.evaluate(PROBE);
    check(`map1 a drag cancels the gate cam (stays where the player left it: ${d3(during, after).toFixed(2)} m)`, d3(during, after) < 2, JSON.stringify([mid, during, after]));
  } finally { await page.context().close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
await browser.close();
check('zero console errors', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
process.exit(bad ? 1 : 0);
