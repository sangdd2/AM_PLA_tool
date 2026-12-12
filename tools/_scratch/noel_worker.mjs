import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__studio.setWorkspace('preview'));
  await page.waitForFunction(() => window.__playtest && window.__playtest.sim, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const bank = window.__playtest.view?.bank || window.__vp?.bank;
    const rig = bank.cloneScene('worker'); const out = []; const bones = [];
    rig.traverse((o) => { if (o.isBone) bones.push(o.name); if (o.isMesh) out.push({ n: o.name, skinned: !!o.isSkinnedMesh, mats: [].concat(o.material).map((m) => ({ name: m.name, color: m.color?.getHexString(), map: !!m.map, mapImg: m.map?.image?.width })), tris: o.geometry.index?.count / 3, bb: (o.geometry.computeBoundingBox(), o.geometry.boundingBox.min.toArray().concat(o.geometry.boundingBox.max.toArray()).map((x) => +x.toFixed(2))) }); });
    return { out, bones: bones.join(',') };
  });
  const url = await page.evaluate(() => { const bank = window.__playtest.view?.bank || window.__vp?.bank; const rig = bank.cloneScene('worker'); let m; rig.traverse((o) => { if (o.isMesh) m = o.material; }); const im = m.map.image; const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c.toDataURL('image/png'); });
  (await import('node:fs')).writeFileSync('/tmp/worker_tex.png', Buffer.from(url.split(',')[1], 'base64'));
  console.log(Object.keys(r));
} finally { await browser.close(); }
process.exit(0);
