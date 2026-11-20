#!/usr/bin/env node
// Screenshot of an exported playable mid-game (browser job, run under the lane):
//   node tools/lane.mjs -- node pipeline/scene/export_shot.mjs <export.html> <out-prefix> [w h]
// Waits for the intro, taps the canvas centre once (start), then saves <out-prefix>_{4s,9s,14s}.png.
// Env TAPS='x,y@sec;x,y@sec' adds taps (page px) at those times (e.g. the unlock button), SHOTS='4,9,14' the shot times.
import path from 'node:path';
import { launchBrowser, openPage } from '../../tools/browser.mjs';

const [file, prefix, w = '1080', h = '1920'] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  const { page, errors } = await openPage(browser, path.resolve(file), { width: +w, height: +h });
  let t = 0;
  const at = async (sec) => { await page.waitForTimeout((sec - t) * 1000); t = sec; };
  const ev = [[2, 'tap', +w / 2, +h / 2], ...(process.env.TAPS || '').split(';').filter(Boolean).map((x) => { const [xy, sec] = x.split('@'); const [px, py] = xy.split(',').map(Number); return [+sec, 'tap', px, py]; }),
    ...(process.env.SHOTS || '4,9,14').split(',').map((x) => [+x, 'shot'])].sort((a, b) => a[0] - b[0]);
  for (const [sec, kind, px, py] of ev) { await at(sec); if (kind === 'tap') await page.mouse.click(px, py); else await page.screenshot({ path: `${prefix}_${sec}s.png` }); }
  console.log(JSON.stringify({ errors: errors.slice(0, 5) }));
} finally { await browser.close(); }
