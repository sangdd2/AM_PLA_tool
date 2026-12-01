// QA Map_04 (Map8.unity): opens the map, Game view (portrait frame), projects the 4 slots + 4 gates into the frame, 0 console errors.
// usage: node tools/lane.mjs -- node tools/map4_qa_shot.mjs <outDir>
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const out = process.argv[2];
const browser = await launchBrowser();
const errors = [];
try {
  const { page } = await openStudio(browser, { width: 1080, height: 1920 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(() => window.__studio.setMap('map4'));
  await page.waitForTimeout(3500);
  const r = await page.evaluate(() => {
    const vp = window.__vp, L = window.__studio.level.layout;
    window.__studio.setWorkspace('scene'); vp.setView('game'); vp.dirty = true; vp._updateCam();
    const fr = vp._frame, cam = vp.gameCam;
    const proj = (p) => { const v = { x: p[0], y: p[1], z: -p[2] }; const q = new vp.gameCam.position.constructor(v.x, v.y, v.z).project(cam); return [Math.round((q.x * 0.5 + 0.5) * vp.w), Math.round((-q.y * 0.5 + 0.5) * vp.h)]; };
    return { nodes: vp.model.byId.size, frame: { x: fr.x, y: fr.y, w: fr.w, h: fr.h }, slots: L.slots.map((s) => proj(s.pos)), gates: L.gates.map((g) => proj(g.pos)), cam: window.__studio.level.view.camera.gameplay.pos, ortho: window.__studio.level.view.layouts.portrait.orthoSize };
  });
  await page.evaluate(() => { window.__vp.dirty = true; }); await page.waitForTimeout(4000);
  await page.screenshot({ path: out + '/game_portrait.png' });
  console.log(JSON.stringify(r));
  console.log('errors', JSON.stringify(errors));
} finally { await browser.close(); }
process.exit(0);
