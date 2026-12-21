// scratch GPA-1172: intro timeline (state/track + frames at ~0.6/1.5/2.5 s) and ?fps=1 shots. usage: node w1168_intro_fps.mjs <file.html> <outDir> <tag>
import fs from 'node:fs';
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
const [file, out, tag] = process.argv.slice(2);
const b = await launchBrowser(); const res = {};
for (const [o, w, h] of [['port', 390, 844], ['land', 844, 390]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(); const log = [], errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
  await page.exposeFunction('__log', (s) => log.push(s));
  await page.addInitScript(() => {
    const t0 = performance.now(), L = (s) => window.__log(((performance.now() - t0) / 1000).toFixed(2) + 's ' + s);
    window.mraid = { getState: () => 'default', isViewable: () => true, addEventListener: (e, f) => { if (e === 'ready') setTimeout(f, 0); }, removeEventListener() {}, open: (u) => L('mraid.open ' + u), getVersion: () => '2.0', useCustomClose() {}, close() {} };
    window.addEventListener('lc:track', (e) => L('track ' + e.detail.name));
    let st = ''; setInterval(() => { const g = window.__PLAYABLE__ && window.__PLAYABLE__.game; const s = window.__PLAYABLE__ && window.__PLAYABLE__.state; const ph = g && g.sim ? g.sim.snapshot().phase + '/intro=' + (g.sim.snapshot().intro ? 1 : 0) : ''; const k = s + ' ' + ph; if (k !== st) { st = k; L('state ' + k); } }, 50);
  });
  await page.goto('file://' + file + '?fps=1');
  await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
  const shots = [];
  for (const [i, ms] of [[0, 400], [1, 900], [2, 1000]]) { await page.waitForTimeout(ms); const f = `${out}/${tag}_intro_${o}_${i}.png`; await sharp(await page.screenshot()).png({ palette: true, colors: 32, effort: 10 }).toFile(f); shots.push(f); }
  await page.waitForTimeout(12000);
  const fps = await page.evaluate(() => ({ shown: document.getElementById('lc-fps') && document.getElementById('lc-fps').textContent, host: window.__PLAYABLE__.fps }));
  const f = `${out}/${tag}_fps_${o}.png`; await sharp(await page.screenshot()).png({ palette: true, colors: 32, effort: 10 }).toFile(f);
  res[o] = { errs: errs.length, fps, log: log.filter((x) => !/mraid/.test(x)).slice(0, 14) };
  await ctx.close();
}
await b.close(); fs.writeFileSync(`${out}/${tag}_intro_fps.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1)); process.exit(0);
