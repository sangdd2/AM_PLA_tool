// QA Map_03 (slots are QueueSlot*, not P_Slot_*): Scene tab shots + Hierarchy checks + saves the Map_03 project JSON. usage: node tools/lane.mjs -- node tools/map3_qa_shot.mjs <outDir> [project.json]
import fs from 'node:fs';
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const out = process.argv[2], projOut = process.argv[3];
const browser = await launchBrowser();
const errors = [];
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(() => window.__studio.setMap('map3'));
  await page.waitForTimeout(3500);
  const r = await page.evaluate(() => {
    const vp = window.__vp, all = [...vp.model.byId.values()];
    const byName = (n) => all.filter((x) => x.name === n).map((x) => x.id);
    const slots = ['QueueSlot', 'QueueSlot (1)', 'QueueSlot (7)', 'QueueSlot (6)'].flatMap(byName);
    const kids = slots.map((id) => all.filter((x) => x.parentId === id).map((x) => x.name));
    const L = window.__studio.level.layout;
    const cam = window.__studio.level.view.camera;
    window.__studio.setWorkspace('scene');
    vp.topDown(); vp.focusNodes(slots); vp.selectNode(slots[0]); vp.dirty = true;
    return { nodes: all.length, slots: slots.length, kids, layoutSlots: (L.slots || []).map((s) => s.pos || s.position || s), gates: (L.gates || []).map((s) => s.pos || s.position || s).slice(0, 4), cam: cam.gameplay, drag: cam.drag };
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out + '/slots_top.png' });
  await page.evaluate(() => { window.__vp.dirty = true; });
  console.log(JSON.stringify(r));
  if (projOut) fs.writeFileSync(projOut, await page.evaluate(() => JSON.stringify(window.__studio.project)));
  console.log('errors', JSON.stringify(errors));
} finally { await browser.close(); }
process.exit(0);
