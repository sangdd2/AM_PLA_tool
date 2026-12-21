// scratch GPA-1169/1171 v2: before/after shots (same frame via step()), mean RGB, plane pattern proof. usage: node w1168_v2.mjs <before.html> <after.html> <outDir>
import fs from 'node:fs';
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
const [before, after, out] = process.argv.slice(2);
const b = await launchBrowser();
const res = {};
for (const [tag, file] of [['before', before], ['after', after]]) for (const [o, w, h] of [['port', 390, 844], ['land', 844, 390]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o === 'port' ? 2 : 1 });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file://' + file + '?lcbot=1');
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  await page.evaluate(() => { const c = window.__PLAYABLE__.game.controls; c.setSpeed(1); });
  await page.waitForTimeout(9000);
  const f = `${out}/v2_${tag}_${o}.png`;
  const buf = await page.screenshot();
  const st = await sharp(buf).removeAlpha().stats();
  const m = st.channels.map((c) => Math.round(c.mean));
  await sharp(buf).resize({ width: o === 'port' ? 390 : 844 }).png({ palette: true, colors: 96 }).toFile(f);
  res[`${tag}_${o}`] = { meanRGB: m, errs: errs.length };
  if (tag === 'after' && o === 'port') {
    const v = await page.evaluate(() => { const g = window.__PLAYABLE__.game; const sc = g.view && (g.view.scene || (g.view.world && g.view.world.root)); return { viewKeys: Object.keys(g.view || {}).slice(0, 30), hasScene: !!sc }; });
    res.viewInfo = v;
  }
  await ctx.close();
}
await b.close(); fs.writeFileSync(`${out}/v2_stats.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
process.exit(0);
