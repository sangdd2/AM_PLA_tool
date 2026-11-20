// Plays every sample in samples/ by real touch taps (portrait 1080x1920, landscape 1920x1080 = CSS 360x640 / 640x360 @ DPR 3) to the end card + CTA;
// counts non-file requests; shots samples/shots/, report samples/play_report.json. node tools/lane.mjs -- node tools/play_samples.mjs [filter] [portrait|landscape]
// node play_samples.mjs [filter]   -> ROOT/samples/shots/*.png + ROOT/samples/play_report.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { unzipSync } = createRequire(ROOT + '/package.json')('fflate');
const { launchBrowser } = await import(pathToFileURL(path.join(ROOT, 'tools/browser.mjs')).href);
const SAMPLES = path.join(ROOT, 'samples');
const SHOTS = path.join(SAMPLES, 'shots');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-play-')); // google zip unpacked here
fs.mkdirSync(SHOTS, { recursive: true });
const filter = process.argv[2] || '';
const onlyOrient = process.argv[3] || '';
const files = fs.readdirSync(SAMPLES).filter((f) => /^thomoc_map1_.*\.(html|zip)$/.test(f) && f.includes(filter)).sort();
const ORIENTS = [{ id: 'portrait', w: 360, h: 640 }, { id: 'landscape', w: 640, h: 360 }].filter((o) => !onlyOrient || o.id === onlyOrient);
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const MOCK = `(() => {
  window.__opened = [];
  window.open = (u) => { window.__opened.push('open:' + u); return null; };
  const n = location.hash.slice(1);
  if (n === 'applovin' || n === 'unity') { const l = {}; window.mraid = { getState: () => 'default', addEventListener: (k, f) => { (l[k] = l[k] || []).push(f); }, removeEventListener() {}, open: (u) => window.__opened.push('mraid:' + u), isViewable: () => true, getVersion: () => '3.0' }; }
  if (n === 'mintegral') { window.install = () => window.__opened.push('mintegral:install'); window.gameReady = () => {}; window.gameEnd = () => {}; window.gameClose = () => {}; setTimeout(() => window.gameStart && window.gameStart(), 300); }
  if (n === 'google') { window.ExitApi = { exit: () => window.__opened.push('google:ExitApi.exit') }; }
})();`;

const report = fs.existsSync(path.join(SAMPLES, 'play_report.json')) ? JSON.parse(fs.readFileSync(path.join(SAMPLES, 'play_report.json'), 'utf8')) : [];
const browser = await launchBrowser();
try {
  for (const f of files) {
    const network = f.split('.')[1];
    let url = pathToFileURL(path.join(SAMPLES, f)).href;
    if (f.endsWith('.zip')) {
      const d = path.join(TMP, f.replace(/\W/g, '_'));
      fs.mkdirSync(d, { recursive: true });
      const z = unzipSync(fs.readFileSync(path.join(SAMPLES, f)));
      for (const [n, b] of Object.entries(z)) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), b); }
      url = pathToFileURL(path.join(d, Object.keys(z).find((n) => n.endsWith('.html')))).href;
    }
    for (const o of ORIENTS) {
      const tag = `${f.replace(/^thomoc_map1_/, '').replace(/\.(html|zip)$/, '')}_${o.id}`;
      const shot = (s) => page.screenshot({ path: path.join(SHOTS, `${tag}_${s}.png`) });
      const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
      const ext = [];
      await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('file:')) return r.continue(); ext.push(u); return r.abort(); });
      const page = await ctx.newPage();
      page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u) && !ext.includes(u)) ext.push(u); });
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(MOCK);
      const t0 = Date.now();
      await page.goto(url + '#' + network, { waitUntil: 'commit' });
      let firstMs = null;
      for (let k = 0; k < 200 && firstMs === null; k++) { try { await shot('0_0ms'); firstMs = Date.now() - t0; } catch { await new Promise((r) => setTimeout(r, 20)); } }
      await page.waitForFunction(() => window.__PLAYABLE__ && ['running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 90000 });
      await page.waitForTimeout(500);
      await shot('1_loaded');
      const loadMs = Date.now() - t0;
      await page.evaluate(() => window.__PLAYABLE__.game.controls.setSpeed(2));
      let taps = 0, got = { mid: false, cash: false, unlock: false };
      const deadline = Date.now() + 300000;
      let endVisible = false, atEnd = null, lastTap = null;
      for (;;) {
        const st = await page.evaluate(() => {
          const e = document.querySelector('[data-endcard]'); const r = e && e.getBoundingClientRect();
          const c = window.__PLAYABLE__.game.controls;
          return { t: c.t, state: window.__PLAYABLE__.state, end: !!(r && r.width > 10 && getComputedStyle(e).display !== 'none'), cash: c.getEvents().some((x) => x.type === 'cash_collect') };
        });
        if (st.end) { endVisible = true; atEnd = await page.evaluate(() => ({ n: window.__PLAYABLE__.ctaCount || 0, last: window.__PLAYABLE__.lastCta, t: window.__PLAYABLE__.game.controls.t })); break; }
        if (Date.now() > deadline) break;
        if (!got.mid && st.t >= 6) { await shot('2_mid'); got.mid = true; }
        if (!got.cash && st.cash) { await shot('3_cash'); got.cash = true; }
        const target = await page.evaluate(() => {
          const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? r : null; };
          const pick = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = vis(e); if (r) { const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit))) return { x, y, id: e.dataset.btn }; } } return null; };
          return pick('[data-btn$=".confirm"]') || pick('[data-btn^="truck."][data-guided="1"]') || pick('[data-btn][data-state="guided"]') || pick('[data-btn^="unlock"][data-state="affordable"]') || pick('[data-btn^="truck."][data-state="collect"]') || pick('[data-btn^="truck."][data-state="ready"]');
        });
        if (target) {
          await page.touchscreen.tap(target.x, target.y); taps++; lastTap = { id: target.id, t: st.t };
          if (!got.unlock && /^unlock/.test(target.id)) { await page.waitForTimeout(250); await shot('4_unlock'); got.unlock = true; }
        }
        await page.waitForTimeout(200);
      }
      let cta = null, host = null, ctaBefore = null;
      if (endVisible) {
        await page.waitForTimeout(900);
        await shot('5_endcard');
        cta = await page.evaluate(() => {
          for (const e of document.querySelectorAll('[data-endcard] [data-btn="cta"], [data-btn="cta"]')) {
            const r = e.getBoundingClientRect();
            if (r.width > 4 && r.height > 4 && getComputedStyle(e).display !== 'none') { const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit))) return { x, y }; }
          }
          return null;
        });
        ctaBefore = await page.evaluate(() => window.__PLAYABLE__.ctaCount || 0);
        if (cta) { await page.touchscreen.tap(cta.x, cta.y); await page.waitForTimeout(400); }
      }
      const fin = await page.evaluate(() => { const c = window.__PLAYABLE__.game.controls; return { t: c.t, playerTaps: c.getTaps().length, reason: (window.__PLAYABLE__.game.sim.result || {}).reason || null, ctaCount: window.__PLAYABLE__.ctaCount, lastCta: window.__PLAYABLE__.lastCta, opened: window.__opened, state: window.__PLAYABLE__.state }; });
      await ctx.close();
      const r = { sample: f, orient: o.id, firstShotMs: firstMs, loadMs, tapsSent: taps, ctaBefore, atEnd, lastTap, ...fin, endCard: endVisible, ctaTapped: !!cta, shots: got, externalRequests: ext, errors };
      const i = report.findIndex((x) => x.sample === f && x.orient === o.id);
      if (i >= 0) report[i] = r; else report.push(r);
      fs.writeFileSync(path.join(SAMPLES, 'play_report.json'), JSON.stringify(report, null, 1));
      console.log(JSON.stringify(r));
    }
  }
} finally {
  await browser.close();
}
