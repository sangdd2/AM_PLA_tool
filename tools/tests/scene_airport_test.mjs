// @browser
// Scene tab (ThoMoc): the Map4 scene graph loads, multi-select (click + Shift toggle) moves both nodes as ONE undo step through
// the gizmo matrix path, the move reaches the resolved level (sceneOverrides) and undo restores it; the Sân bay tab edits
// level.layout; the 'Camera game' view and the Preview share the airport camera. 0 console errors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';
import { buildStudio } from '../../build/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist/_test/ThoMocStudio.html'); // tests never overwrite the user's dist build
if (!process.env.SHELL_NO_BUILD) await buildStudio({ fast: true, quiet: true, out: DIST });
let n = 0;
const ok = (c, m, info) => { if (!c) throw new Error(m + (info ? ' ' + JSON.stringify(info) : '')); n++; console.log('ok', m); };

const browser = await launchBrowser();
try {
  const { page, errors } = await openPage(browser, DIST, { width: 1440, height: 900 });
  await page.waitForSelector('text=Tạo dự án', { timeout: 30000 });
  await page.locator('text=Tạo dự án').first().click({ force: true });
  await page.waitForFunction(() => window.__vp && window.__vp.world && window.__studio && window.__studio.level, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const M = window.__studio, v = window.__vp;
    const roots = window.__scene.model().roots.filter((r) => r.children.length || r.model); const nodes = roots.slice(0, 2).map((x) => x.id); // two top-level objects
    v.selectNode(nodes[0]);
    v.selectNode(nodes[1], { toggle: true });
    const sel = { ids: (M.sel && (M.sel.ids || M.sel.nodes)) || [] }; // multi-selection of the store
    const before = nodes.map((id) => v.world.nodeInfo(id).world.pos);
    const D = new (v.pivot.matrix.constructor)().makeTranslation(5, 0, 0); // +5 m three x = +5 m Unity x
    const hist0 = M.history.length;
    v.applyMatrix(D, sel.ids);
    const ov = nodes.map((id) => (M.level.sceneOverrides[id] || {}).pos);
    const steps = M.history.length - hist0;
    M.undo();
    const after = nodes.map((id) => (M.level.sceneOverrides[id] || {}).pos || null);
    return { nodes, selected: sel.ids, before, ov, steps, after, gameplay: M.level.gameplay };
  });
  ok(r.gameplay === 'airport', 'template is the airport');
  ok(r.selected.length === 2, 'two nodes selected', r);
  ok(r.ov.every((p, i) => p && Math.abs(p[0] - r.before[i][0] - 5) < 1e-3), 'both nodes moved +5 m x', r);
  ok(r.steps === 1, 'one undo step for the group move', r);
  ok(r.after.every((p) => p === null), 'undo restores both', r);
  // Sân bay tab: edit gate 1 x through the panel input
  await page.locator('[data-right="airport"]').click();
  const gx = await page.evaluate(() => window.__studio.level.layout.gates[0].pos[0]);
  const inp = page.locator('[data-airport="gates.0.pos"] input').first();
  await inp.fill(String(gx + 3));
  await inp.press('Enter');
  await page.waitForTimeout(300);
  ok(Math.abs(await page.evaluate(() => window.__studio.level.layout.gates[0].pos[0]) - gx - 3) < 1e-6, 'Sân bay tab edits level.layout');
  // camera game = the Preview's camera function
  const cam = await page.evaluate(() => { const v = window.__vp; v.setView('game'); v._updateCam(); return { p: v.camera.position.toArray(), fov: v.camera.fov }; });
  ok(Math.abs(cam.p[0] + 250) < 0.01 && Math.abs(cam.p[1] - 323) < 0.01 && Math.abs(cam.p[2] - 110) < 0.01 && cam.fov === 40, 'Camera game = PAIntroCamera gameplay pose', cam);
  fs.mkdirSync(path.join(ROOT, 'data/_shots'), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, 'data/_shots/scene_airport.png') });
  ok(errors.length === 0, 'no console errors', errors.slice(0, 5));
} finally {
  await browser.close();
}
console.log(`scene_airport_test ok (${n} checks)`);
