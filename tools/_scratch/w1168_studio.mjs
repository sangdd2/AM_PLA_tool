// scratch GPA-1169..1172: Studio (dist build) Scene shots of Noel props + counts. usage: node tools/_scratch/w1168_studio.mjs <outDir>
import fs from 'node:fs';
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
const out = process.argv[2];
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await page.evaluate(() => window.__studio.setMap('map2noel'));
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__studio.setWorkspace('scene'));
  await page.waitForTimeout(1500);
  const shot = async (name, id, dist, pitch, yaw) => {
    await page.evaluate(([id, dist, pitch, yaw]) => { const vp = window.__vp, o = vp.world.getNodeObject(id); const p = new (o.position.constructor)(); o.getWorldPosition(p); vp.target.copy(p); vp.dist = dist; vp.pitch = pitch; vp.yaw = yaw; vp.dirty = true; }, [id, dist, pitch, yaw]);
    await page.waitForTimeout(1200); await page.evaluate(() => { window.__vp.dirty = true; }); await page.waitForTimeout(600);
    await sharp(await page.screenshot()).png({ palette: true, colors: 128 }).toFile(`${out}/${name}.png`);
  };
  await shot('studio_sign', 'noel_sign_1', 28, 0.35, 0.3);
  await shot('studio_tree', 'noel_maintree', 70, 0.5, 0.5);
  await shot('studio_snowman', 'noel_snowman_1', 25, 0.4, 0.5);
  await shot('studio_gifts', 'noel_gifts_1', 30, 0.5, 0.5);
  console.log(JSON.stringify(await page.evaluate(() => {
    const r = window.__vp.world.root, snow = r.getObjectByName('noel-snow'), trees = r.getObjectByName('noel-trees');
    const hats = []; r.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xd8202a && o.geometry.type === 'ConeGeometry') hats.push(1); });
    return { snowCount: snow && snow.geometry.instanceCount, treeInst: trees && trees.children.map((c) => c.count), hatCones: hats.length, noelNodes: window.__vp.world.nodeIds().filter((i) => i.startsWith('noel_')) };
  })));
  await page.screenshot({ path: `${out}/_studio_full.png` });
} finally { await browser.close(); }
process.exit(0);
