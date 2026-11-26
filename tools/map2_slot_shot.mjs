// scratch QA: Map_02 parking-slot area in the Scene tab. usage: node tools/map2_slot_shot.mjs <out.png>
import { launchBrowser } from './browser.mjs';
import { openStudio } from './tests/scene_util.mjs';
const out = process.argv[2];
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  await page.evaluate(() => window.__studio.setMap('map2'));
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => {
    const vp = window.__vp, all = [...vp.model.byId.values()];
    const ids = all.map((n) => n.id);
    const byName = (n) => all.filter((x) => x.name === n).map((x) => x.id);
    const slots = ['P_Slot_0', 'P_Slot_1', 'P_Slot_2', 'P_Slot_3'].flatMap(byName);
    window.__studio.setWorkspace('scene');
    vp.topDown(); vp.focusNodes(slots); vp.selectNode(slots[0]); vp.dirty = true;
    const kids = slots.map((id) => all.filter((x) => x.parentId === id).map((x) => x.name));
    const pos = (id) => { const o = vp.world.getNodeObject(id); o.updateMatrixWorld(true); return [o.matrixWorld.elements[12], o.matrixWorld.elements[14]].map((v) => +v.toFixed(1)); };
    const as = slots.map((id) => { const c = all.find((x) => x.parentId === id && x.name === 'Asset_Slot'); return c ? [pos(id), pos(c.id)] : null; });
    return { as, slots, kids, nodeKeys: ids.length };
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out });
  console.log(JSON.stringify(r));
} finally { await browser.close(); }
process.exit(0);
