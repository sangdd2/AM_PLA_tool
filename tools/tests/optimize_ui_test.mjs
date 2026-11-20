// @browser
// OPTIMIZE UI (docs/OPTIMIZE.md): Start page CTA + 3-step tour, Tối ưu tab (presets measured from real exports, per-network
// budget, per-variant settings, undo), Model Lab (worker clips, wireframe, detail slider = baked tier tris), Audio Lab on
// the airport catalog with the audio tier. Screenshots data/_shots/opt_*.png. 0 console errors.
//   node tools/lane.mjs -- node tools/tests/optimize_ui_test.mjs
import path from 'node:path';
import { openShell, launchBrowser, stepper, SHOTS } from './shell_util.mjs';

const browser = await launchBrowser();
const { step, results } = stepper();
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `opt_${name}.png`) });
const until = (page, fn, arg, timeout = 120000) => page.waitForFunction(fn, arg, { timeout, polling: 250 });
try {
  const { page, errors } = await openShell(browser, { width: 1500, height: 920 });
  await step('start page: Map_1 CTA, tour button, 3 steps, help bubbles', async () => {
    await page.waitForSelector('[data-start="map1"]');
    const n = await page.evaluate(() => ({ steps: document.querySelectorAll('.st-step').length, help: document.querySelectorAll('.start .op-help').length }));
    if (n.steps !== 3 || n.help < 2) throw new Error(JSON.stringify(n));
    await page.hover('.start .op-help');
    await shot(page, 'start');
    return n;
  });
  await step('tour: 3 steps highlight scene, bottom tabs, preview/export', async () => {
    await page.evaluate(() => { try { localStorage.removeItem('thomoc-tour-done'); } catch { /* */ } });
    await page.click('[data-start="tour"]');
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await page.waitForSelector(`.tour-card[data-tour-step="${i}"]`, { timeout: 60000 });
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => { const s = document.querySelector('.tour-spot').getBoundingClientRect(); return [Math.round(s.width), Math.round(s.height)]; });
      if (r[0] < 40 || r[1] < 20) throw new Error('spotlight too small ' + r);
      seen.push(r);
      await shot(page, `tour${i + 1}`);
      await page.click('[data-tour="next"]');
    }
    if (await page.$('.tour-card')) throw new Error('tour did not close');
    return seen;
  });
  await page.waitForFunction(() => window.__studio && window.__studio.project && document.querySelector('.dk-centre'), null, { timeout: 90000 });
  let presets;
  await step('Tối ưu tab: presets + 13 networks measured from real exports', async () => {
    await page.click('.dk-tab[title="Tối ưu"]');
    await page.waitForSelector('[data-optimize]');
    await until(page, () => document.querySelectorAll('[data-optimize] [data-net]').length >= 13 && !document.querySelector('.op-busy'), null, 240000);
    presets = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-preset]')].map((b) => [b.dataset.preset, +b.querySelector('[data-preset-bytes]').dataset.presetBytes])));
    if (!(presets.light < presets.balanced && presets.balanced < presets.best)) throw new Error(JSON.stringify(presets));
    return presets;
  });
  await step('preset Nhẹ nhất: level.optimize, current bar = light bytes, Meta under 2 MB, one undo step', async () => {
    const h0 = await page.evaluate(() => window.__studio.past.length);
    await page.click('[data-preset="light"]');
    await until(page, (want) => { const n = document.querySelector('[data-net="generic"]'); return n && +n.dataset.bytes < want && !document.querySelector('.op-busy'); }, presets.best, 240000);
    const r = await page.evaluate(() => ({ opt: window.__studio.level.optimize, nets: Object.fromEntries([...document.querySelectorAll('[data-net]')].map((n) => [n.dataset.net, +n.dataset.bytes])), past: window.__studio.past.length }));
    await page.waitForTimeout(1500); // mini preview frames
    await shot(page, 'tab_light');
    await page.click('.dk-zone.dk-bottom .dk-head .dk-b[title="Maximize"]');
    await page.waitForTimeout(5000);
    await shot(page, 'tab_light_max');
    await page.click('.dk-max .dk-b[title="Restore"]');
    if (!r.opt || r.opt.preset !== 'light' || r.past !== h0 + 1) throw new Error(JSON.stringify(r));
    if (!(r.nets.facebook < 2000000)) throw new Error('facebook ' + r.nets.facebook);
    return r.nets;
  });
  await step('per variant: variant "nhanh" = balanced, base keeps light; undo restores', async () => {
    const r = await page.evaluate(() => {
      const M = window.__studio;
      M.setVariant('nhanh');
      return true;
    });
    await page.click('[data-preset="balanced"]');
    const s = await page.evaluate(() => { const M = window.__studio; const v = M.level.optimize; const b = M.resolve(null).optimize; M.undo(); const u = M.level.optimize; M.setVariant(null); return { v, b, undone: u }; });
    if (s.v.preset !== 'balanced' || s.b.preset !== 'light' || (s.undone && s.undone.preset !== 'light')) throw new Error(JSON.stringify(s));
    return { r, ...s };
  });
  await step('Model Lab: worker clips play, wireframe, detail 50% = baked tris', async () => {
    await page.click('[data-op="modellab"]');
    await page.waitForSelector('[data-model-lab]');
    await page.click('[data-model="worker"]');
    await until(page, () => document.querySelector('[data-clip="Walking"]'), null, 60000);
    await page.click('[data-clip="Walking"]');
    await page.evaluate(() => { const el = document.querySelector('[data-ml="detail"]'); el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await until(page, () => +document.querySelector('[data-ml-after-tris]').dataset.mlAfterTris === 1014 && +document.querySelector('[data-ml-tris]').dataset.mlTris === 1014, null, 60000);
    await page.waitForTimeout(800);
    await shot(page, 'modellab_worker50');
    await page.click('[data-ml="wire"]');
    await page.waitForTimeout(500);
    await shot(page, 'modellab_worker50_wire');
    const r = await page.evaluate(() => ({ opt: window.__studio.level.optimize, playing: window.__modelLab.st.playing }));
    if (r.opt.models.worker !== 50 || r.playing !== 'Walking') throw new Error(JSON.stringify(r));
    await page.click('[data-model="plane_01"]');
    await until(page, () => +document.querySelector('[data-ml-tris]').dataset.mlTris > 0 && document.querySelector('.ml-row.on[data-model="plane_01"]'), null, 60000);
    await page.waitForTimeout(800);
    await shot(page, 'modellab_plane');
    return r;
  });
  await step('Audio Lab: airport clips listed, light tier lowers the audio bytes', async () => {
    await page.evaluate(() => { const w = [...document.querySelectorAll('.dk-win')].find((x) => x.querySelector('[data-model-lab]')); if (w) w.querySelector('.dk-b[title="Close"]').click(); });
    await page.click('.dk-tab[title="Âm thanh"]');
    await page.waitForSelector('[data-audio-bytes]');
    await page.$eval('[data-clip="cash"]', (el) => { el.scrollIntoView(); el.click(); });
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => ({ clips: document.querySelectorAll('.al-clip').length, bytes: +document.querySelector('[data-audio-bytes]').dataset.audioBytes }));
    await shot(page, 'audiolab');
    const best = await page.evaluate(() => { window.__studio.commit('t', (l) => { l.optimize = { preset: 'best' }; return l; }); return true; });
    await page.waitForTimeout(400);
    const b2 = await page.evaluate(() => +document.querySelector('[data-audio-bytes]').dataset.audioBytes);
    await page.evaluate(() => window.__studio.undo());
    if (r.clips < 9 || !(r.bytes < b2)) throw new Error(JSON.stringify({ ...r, best: b2 }));
    return { ...r, bestBytes: b2, best };
  });
  await step('no console errors', async () => {
    const bad = errors.filter((e) => !/WebGL|GPU stall|GL Driver/i.test(e));
    if (bad.length) throw new Error(bad.slice(0, 5).join(' || '));
  });
} finally {
  await browser.close();
}
const failed = results.filter((r) => r[1] === 'FAIL');
console.log(`optimize_ui_test: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
