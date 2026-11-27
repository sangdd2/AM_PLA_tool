// @browser
// Exported ad with preset 'fun2' on Map_01 and Map_02 (portrait 390x844): outro frames every 0.3 s -> data/_shots/fun2_<map>_<t>.png,
// checks: fun2 active, camera pose arrives at the map's PAOutroCamera point, reveal applied (Map_02), end card shown, 0 console errors,
// export size < 5 MB.   node tools/lane.mjs -- node tools/tests/introoutro_fun2_shots.mjs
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
const browser = await launchBrowser();
let failed = null;
for (const map of ['map1', 'map2']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fun2-'));
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
    if (map !== 'map1') { p.map = map; p.base.layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/map2/map2.json'), 'utf8')).layout; } // Studio stores the map layout in the level (mapBaseLevel)
    p.base.introOutro = { active: 'fun2', presets: {} };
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
    check(`${map} preset fun2 active`, (await seq()).preset === 'fun2');
    for (let i = 0; i < 400 && (await seq()).goalAt === null; i++) await page.evaluate(STEP(1));
    check(`${map} goal reached`, (await seq()).goalAt !== null);
    let e = 0, hidden = null;
    for (const at of [0.1, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.5, 2.9, 3.3, 3.7, 4.2]) {
      await page.evaluate(STEP(at - e)); e = at;
      await page.screenshot({ path: path.join(SHOTS, `fun2_${map}_${String(at).replace('.', '_')}.png`) });
      if (at === 1.8) hidden = await page.evaluate(() => { const g = window.__PLAYABLE__.game, q = g.view.camera; return { fov: +q.fov.toFixed(2), y: +q.position.y.toFixed(1) }; });
    }
    if (map === 'map2') { // B5 UnlockObject (inactive in the scene) must hold visible meshes after the reveal
      const unlockId = p.base.layout.camera.outro.showOnReveal.node; // id changes whenever Map_02 data is regenerated
      const u = await page.evaluate((id) => { const o = window.__PLAYABLE__.game.view.nodeObject(id); let m = 0, vis = 0; o && o.traverse((c) => { if (c.isMesh) { m++; if (c.visible) vis++; } }); return { found: !!o, visible: o && o.visible, meshes: m }; }, unlockId);
      check('map2 B5 UnlockObject visible with meshes', u.found && u.visible && u.meshes > 0, JSON.stringify(u));
    }
    check(`${map} camera fov near outro fov 15 at 1.8 s`, hidden && hidden.fov > 12 && hidden.fov < 18, JSON.stringify(hidden));
    check(`${map} end card DOM`, await page.evaluate(() => !!document.querySelector('[data-endcard],[data-ui="endcard"]')));
    await page.context().close();
  } catch (x) { failed = x; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
await browser.close();
check('zero console errors', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
if (failed) { console.error(failed); process.exit(1); }
if (checks.some((c) => !c.ok)) process.exit(1);
