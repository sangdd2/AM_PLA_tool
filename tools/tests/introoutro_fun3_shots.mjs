// @browser
// Exported ad with preset 'fun3' (Vui nhộn 3 – Toàn cảnh) on Map_01 and Map_02 (portrait 390x844): outro frames -> data/_shots/fun3_<map>_<t>.png.
// Checks: fun3 active, the camera zooms OUT (overview) and every ground point of the map layout is on screen from the arrival until the
// end card, the camera orbits (pose changes), end card shown, export < 5 MB, 0 console errors.   node tools/lane.mjs -- node tools/tests/introoutro_fun3_shots.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
fs.mkdirSync(SHOTS, { recursive: true });
const checks = [], errs = [];
const check = (n, ok, d = '') => { checks.push({ n, ok: !!ok, d }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + d)); };
const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
// fraction of the map's slot / gate points inside the screen (NDC |x|,|y| < 1) + camera zoom
const PROBE = `(() => { const g = window.__PLAYABLE__.game, cam = g.view.camera, L = g.level.layout || {}, T = cam.position.constructor;
  const pts = [...(L.slots || []), ...(L.gates || [])].map((o) => o.pos);
  let inn = 0; for (const p of pts) { const v = new T(p[0], p[1], -p[2]).project(cam); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) inn++; }
  return { zoom: +cam.zoom.toFixed(3), x: +cam.position.x.toFixed(1), z: +cam.position.z.toFixed(1), inside: inn, of: pts.length }; })()`;
const browser = await launchBrowser();
let failed = null;
for (const map of ['map1', 'map2']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fun3-'));
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
    if (map !== 'map1') { p.map = map; p.base.layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/map2/map2.json'), 'utf8')).layout; }
    p.base.introOutro = { active: 'fun3', presets: {} };
    const pf = path.join(dir, 'p.json'); fs.writeFileSync(pf, JSON.stringify(p));
    execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), pf, '--network', 'generic', '-o', dir], { stdio: 'pipe' });
    const html = fs.readdirSync(dir).find((f) => f.endsWith('.html'));
    const size = fs.statSync(path.join(dir, html)).size;
    check(`${map} export < 5 MB (${size} B)`, size < 5e6);
    const o = await openPage(browser, path.join(dir, html), { width: 390, height: 844, isMobile: true });
    errs.push(...o.errors);
    const page = o.page;
    await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.pause(); g.controls.autoplay(true); });
    const seq = () => page.evaluate(() => { const q = window.__PLAYABLE__.game.view.sequence; return { preset: q.preset && q.preset.id, goalAt: q.goalAt }; });
    check(`${map} preset fun3 active`, (await seq()).preset === 'fun3');
    await page.evaluate(STEP(8)); const play = await page.evaluate(PROBE);
    for (let i = 0; i < 400 && (await seq()).goalAt === null; i++) await page.evaluate(STEP(1));
    check(`${map} goal reached`, (await seq()).goalAt !== null);
    let e = 0; const at = {};
    for (const t of [0.1, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.5, 2.9, 3.3, 3.7, 4.2]) {
      await page.evaluate(STEP(t - e)); e = t;
      await page.screenshot({ path: path.join(SHOTS, `fun3_${map}_${String(t).replace('.', '_')}.png`) });
      at[t] = await page.evaluate(PROBE);
    }
    console.log(map, 'play', JSON.stringify(play), '2.1', JSON.stringify(at[2.1]), '3.7', JSON.stringify(at[3.7]));
    check(`${map} overview: zoom out (${at[2.1].zoom} < ${play.zoom})`, at[2.1].zoom < play.zoom * 0.85);
    check(`${map} whole map on screen at 2.1 / 3.7 s`, at[2.1].inside === at[2.1].of && at[3.7].inside === at[3.7].of, `${at[2.1].inside}/${at[2.1].of} ${at[3.7].inside}/${at[3.7].of}`);
    check(`${map} camera orbits (pose changes 2.1 -> 3.7 s)`, Math.hypot(at[3.7].x - at[2.1].x, at[3.7].z - at[2.1].z) > 1);
    check(`${map} end card DOM`, await page.evaluate(() => !!document.querySelector('[data-endcard],[data-ui="endcard"]')));
    await page.context().close();
  } catch (x) { failed = x; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
await browser.close();
check('zero console errors', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
if (checks.some((c) => !c.ok)) process.exit(1);
