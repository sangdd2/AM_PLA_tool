// @browser
// "Đường đi" tab (Scene dock) in the BUILT studio: route list, drag a waypoint in the Cảnh viewport with the mouse (one undo step),
// add a point by clicking the route, delete it, speed field, undo/redo; then the EDITED project is exported and the exported playable's
// plane really passes through the dragged point, and every plane's NOSE (rendered fan node) points along its velocity
// (outside genuine reverse legs): angle < 10 deg on steady frames. Shots data/_shots/route_editor.png, route_plane_entering.png (1080x1920).
//   node tools/lane.mjs -- node tools/tests/route_editor_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { launchBrowser, openPage } from '../browser.mjs';
import { ROOT, SHOTS, openStudio } from './scene_util.mjs';

let n = 0;
const ok = (c, m, info) => { if (!c) throw new Error(m + (info ? ' ' + JSON.stringify(info) : '')); n++; console.log('ok', m); };
const browser = await launchBrowser();
const errors = [];
let moved = null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-route-'));
try {
  const { page, errors: errs } = await openStudio(browser, { width: 1440, height: 900 });
  errors.push(errs);
  await page.locator('[data-right="routepath"]').click();
  await page.waitForSelector('[data-scene="routes"]');
  const nRoutes = await page.locator('[data-route]').count();
  ok(nRoutes === 25, '25 routes listed', nRoutes);
  await page.locator('[data-route="slotToGate:0>0"]').click();
  await page.waitForTimeout(500);
  await page.locator('[data-pt="Lane_3 (1)"]').click();
  await page.waitForTimeout(400);
  const scr = await page.evaluate(() => { const v = window.__vp, p = window.__studio.level.layout.points['Lane_3 (1)'].pos, s = v.project(p), r = v.canvas.getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1], p }; });
  ok(scr.x > 0 && scr.y > 0, 'waypoint visible in the viewport', scr);
  await page.screenshot({ path: path.join(SHOTS, 'route_editor.png') });
  const hist0 = await page.evaluate(() => window.__studio.history.length);
  await page.mouse.move(scr.x, scr.y);
  await page.mouse.down();
  await page.mouse.move(scr.x + 40, scr.y + 25, { steps: 6 });
  await page.mouse.move(scr.x + 80, scr.y + 50, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ p: window.__studio.level.layout.points['Lane_3 (1)'].pos, h: window.__studio.history.length, rs: window.__studio.level.layout.routesSampled.slotToGate['0>0'] }));
  moved = after.p;
  ok(Math.hypot(after.p[0] - scr.p[0], after.p[2] - scr.p[2]) > 3, 'dragging moved the waypoint', { from: scr.p, to: after.p });
  ok(after.h === hist0 + 1, 'one undo step for the drag', { hist0, h: after.h });
  ok(after.rs.some((q) => Math.hypot(q[0] - after.p[0], q[2] - after.p[2]) < 1e-3), 'routesSampled passes through the new point');
  await page.screenshot({ path: path.join(SHOTS, 'route_editor_dragged.png') });
  await page.locator('[data-route-act="undo"]').click();
  ok(await page.evaluate((p) => { const q = window.__studio.level.layout.points['Lane_3 (1)'].pos; return q[0] === p[0] && q[2] === p[2]; }, scr.p), 'undo restores the point');
  await page.locator('[data-route-act="redo"]').click();
  ok(await page.evaluate((p) => Math.abs(window.__studio.level.layout.points['Lane_3 (1)'].pos[0] - p[0]) < 1e-6, moved), 'redo re-applies it');
  // add a point by clicking next to the route, then delete it
  await page.locator('[data-route-act="add"]').click();
  const mid = await page.evaluate(() => { const v = window.__vp, r = v.canvas.getBoundingClientRect(), pts = window.__studio.level.layout.routesSampled.slotToGate['0>0'], q = pts[Math.floor(pts.length / 4)], s = v.project(q); return { x: r.left + s[0], y: r.top + s[1] }; });
  const cnt0 = await page.evaluate(() => Object.keys(window.__studio.level.layout.points).length);
  await page.mouse.click(mid.x, mid.y);
  await page.waitForTimeout(300);
  const cnt1 = await page.evaluate(() => Object.keys(window.__studio.level.layout.points).length);
  ok(cnt1 === cnt0 + 1, 'click in add mode inserts a waypoint', { cnt0, cnt1 });
  await page.locator('[data-route-act="del"]').click();
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => Object.keys(window.__studio.level.layout.points).length) === cnt0, 'delete removes it');
  // speed field
  await page.locator('[data-route-speed] input').fill('1.5');
  await page.locator('[data-route-speed] input').press('Enter');
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.__studio.level.layout.routeSpeed?.slotToGate === 1.5), 'speed x1.5 stored in the layout');
  await page.evaluate(() => { const l = window.__studio.level.layout; l.routeSpeed = undefined; });
  // export the edited project
  const proj = await page.evaluate(() => { const M = window.__studio; return JSON.stringify(M.project); });
  const pj = path.join(tmp, 'edited.project.json');
  // drop the speed edit so the timing below is the plain geometry
  const P = JSON.parse(proj);
  const lv = P.level || P.base || P;
  if (lv.layout) delete lv.layout.routeSpeed;
  fs.writeFileSync(pj, JSON.stringify(P));
  execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), pj, '--network', 'generic', '-o', tmp], { stdio: 'pipe' });
  const html = fs.readdirSync(tmp).find((f) => f.endsWith('.html'));
  const bytes = fs.statSync(path.join(tmp, html)).size;
  ok(bytes < 5e6, `export < 5 MB (${bytes} B)`);
  // exported playable at 1080x1920
  const ex = await openPage(browser, pathToFileURL(path.join(tmp, html)).href, { width: 1080, height: 1920 });
  errors.push(ex.errors);
  await ex.page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await ex.page.evaluate(() => window.__PLAYABLE__.game.pause());
  const res = await ex.page.evaluate((target) => {
    const g = window.__PLAYABLE__.game, sim = g.sim, view = g.view, ang = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    const prev = new Map(), vh = new Map(); let frames = 0, steady = 0, over10 = 0, worst = 0, minD = 1e9, shot = false;
    const out = { shots: [] };
    const nose = (id) => { const o = view.fxHost.plane(id); if (!o) return null; o.updateMatrixWorld(true); let fan = null; o.traverse((x) => { if (!fan && /^fan/i.test(x.name)) fan = x; }); if (!fan) return null; const a = new view.fxHost.THREE.Vector3().setFromMatrixPosition(o.matrixWorld), b = new view.fxHost.THREE.Vector3().setFromMatrixPosition(fan.matrixWorld); return [b.x - a.x, -(b.z - a.z)]; }; // three -> Unity (x, z)
    for (let i = 0; i < 1100 && !sim.done; i++) {
      const s0 = sim.snapshot();
      const w = s0.planes.find((p) => p.state === 'Waiting' && p.indicator === 'ready'), rd = s0.planes.find((p) => p.state === 'ReadyToLeave');
      if (i === 0) sim.cmd.unlock('gate', 0);
      if (rd) sim.cmd.tapPlane(rd.id); else if (w) sim.cmd.tapPlane(w.id);
      g.controls.step(0.02);
      for (const p of sim.snapshot().planes) {
        if (p.state === 'MovingToGate') minD = Math.min(minD, Math.hypot(p.pos[0] - target[0], p.pos[2] - target[2]));
        const q = prev.get(p.seq); prev.set(p.seq, { pos: p.pos, yaw: p.yaw });
        if (p.state === 'Entering' && !shot && p.pos[0] < 30 && p.pos[0] > 10) { shot = true; out.enterT = sim.t; out.enterId = p.id; }
        if (!q || p.speed <= 0.5 || p.reversing) continue;
        const dx = p.pos[0] - q.pos[0], dz = p.pos[2] - q.pos[2];
        if (Math.hypot(dx, dz) < 1e-3) continue;
        const vy = (Math.atan2(dx, dz) * 180) / Math.PI, h = vh.get(p.seq) || []; h.push(vy); if (h.length > 25) h.shift(); vh.set(p.seq, h);
        const nz = nose(p.id); if (!nz) continue;
        const ny = (Math.atan2(nz[0], nz[1]) * 180) / Math.PI, d = ang(ny, vy), rate = ang(p.yaw, q.yaw) / 0.02;
        frames++; worst = Math.max(worst, d);
        if (rate < 30) { steady++; if (d > 10) over10++; }
      }
    }
    return { ...out, frames, steady, over10, worst: +worst.toFixed(1), minD: +minD.toFixed(2) };
  }, moved);
  console.log(JSON.stringify(res));
  ok(res.steady > 300, 'enough steady frames sampled', res);
  ok(res.over10 === 0, 'rendered nose within 10 deg of the velocity on every steady frame', res);
  ok(res.minD < 1.5, 'exported plane passes through the dragged waypoint', res);
  // shot: a plane entering, 1080x1920
  await ex.page.evaluate(() => window.__PLAYABLE__.game.restart && window.__PLAYABLE__.game.restart());
  await ex.page.evaluate(() => window.__PLAYABLE__.game.pause());
  await ex.page.evaluate(() => { const g = window.__PLAYABLE__.game; for (let i = 0; i < 90; i++) g.controls.step(0.02); });
  fs.mkdirSync(SHOTS, { recursive: true });
  const url = await ex.page.evaluate(() => window.__PLAYABLE__.game.screenshot());
  fs.writeFileSync(path.join(SHOTS, 'route_plane_entering.png'), Buffer.from(url.split(',')[1], 'base64'));
  ok(errors.flat().length === 0, 'no console errors', errors.flat().slice(0, 3));
} finally { await browser.close(); }
console.log(`ok route_editor (${n})`);
