import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(2000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const rig = window.__vp.bank.cloneScene('worker');
    rig.updateMatrixWorld(true);
    const head = rig.getObjectByName('Head_M');
    const before = head.children.length;
    const hp = head.position.toArray(), hw = head.getWorldPosition(new head.position.constructor()).toArray();
    window.__noel.santaWorker(rig, { workers: { enabled: true } });
    const g = head.children[head.children.length - 1];
    const names = []; rig.traverse((o) => names.push(o.type + ':' + o.name));
    return { before, after: head.children.length, hp, hw, g: g && { pos: g.position.toArray(), scale: g.scale.toArray(), kids: g.children.length }, rigScale: rig.scale.toArray(), top: names.slice(0, 6) };
  })));
} finally { await browser.close(); }
process.exit(0);
