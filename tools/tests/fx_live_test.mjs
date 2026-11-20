// @browser
// FXAUDIO (docs/FX.md): the airport effects in a real exported ad (generic network). Plays the template with the bot through
// controls.step (fixed 1/30 s frames), screenshots the 5 key moments to data/_shots/fx_live_*.png, counts WebGL draw calls per
// frame (fx on vs off) and the CPU cost of a frame, checks the effects fired, no page error, export < 5 MB, and that the sim
// event stream is identical with effects on and off (view only). Browser suite: node tools/lane.mjs -- node tools/tests/fx_live_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportPlayable } from '../../src/export/index.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { launchBrowser } from '../browser.mjs';
import { loadGameplay } from '../../src/games/loader.js';

await loadGameplay('airport');
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const shots = path.join(ROOT, 'data/_shots');
fs.mkdirSync(shots, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fxlive-'));
const out = exportPlayable(project, { ...nodeExportDefaults(), network: 'generic' });
const file = path.join(dir, 'ad.html');
fs.writeFileSync(file, out.html);
const bytes = Buffer.byteLength(out.html);
assert.ok(bytes < 5_000_000, `export ${bytes} B >= 5 MB`);

// counts draw calls of the frame in progress (reset by the test before each step)
const GL_PROBE = `(() => { window.__draws = 0; for (const P of [WebGLRenderingContext.prototype, window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean))
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = P[k]; if (f) P[k] = function (...a) { window.__draws++; return f.apply(this, a); }; } })();`;

const browser = await launchBrowser();
const MOMENTS = [
  // [shot name, event type, delay after it (sim s)]
  ['mid_fuel', 'fuel_start', 1.4], ['cash_collect', 'cash_collect', 0.75], ['unlock', 'unlock', 0.3], ['takeoff', 'takeoff', 0.55], ['end', 'end', 0.9],
];
async function run(fxOn) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(GL_PROBE);
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__PLAYABLE__ && ['running', 'error'].includes(window.__PLAYABLE__.state), null, { timeout: 60000 });
  await page.mouse.click(30, 420); // first tap = audio unlock gesture (empty ground: no sim command, same in both runs)
  await page.waitForTimeout(300);
  await page.evaluate((on) => {
    const g = window.__PLAYABLE__.game; g.pause(); g.audio.resume(); g.controls.seek(0); g.controls.autoplay(true); // same start in both runs (the ad ran in real time until here) // stepped by hand; audio keeps running (a suspended context never ends its voices)
    const fx = [...document.querySelectorAll('div')].find((d) => d.__fx).__fx;
    if (!on) fx.set({ intensity: 0, on: { fuelStream: false, uiJuice: false } });
    window.__fxMs = 0;   // CPU of the fx calls of the frame in progress
    for (const k of ['update', 'onSimEvents']) { const f = fx[k]; fx[k] = (...a) => { const t = performance.now(); try { return f(...a); } finally { window.__fxMs += performance.now() - t; } }; }
  }, fxOn);
  const taken = {}, frames = [];
  const queued = [];
  let done = false;
  for (let i = 0; i < 2400 && !done; i++) {
    const r = await page.evaluate(() => {
      const g = window.__PLAYABLE__.game, n0 = g.controls.getEvents().length;
      window.__draws = 0; window.__fxMs = 0;
      const t0 = performance.now();
      g.controls.step(1 / 30);
      const ms = performance.now() - t0;
      return { t: g.controls.t, ms, fxMs: window.__fxMs, draws: window.__draws, evs: g.controls.getEvents().slice(n0).map((e) => e.type), done: g.controls.done, phase: g.sim.phase };
    });
    frames.push(r);
    if (fxOn) {
      for (const [name, type, after] of MOMENTS) if (!taken[name] && !queued.some((q) => q.name === name) && r.evs.includes(type)) queued.push({ name, at: i + Math.round(after / 0.04) }); // frames: sim time stops at the end card, view frames go on
      for (const q of queued.filter((x) => i >= x.at)) {
        await page.waitForTimeout(q.name === 'end' ? 900 : 120); // DOM float text / starburst / confetti rain are CSS animations (wall time)
        await page.screenshot({ path: path.join(shots, `fx_live_${q.name}.png`) });
        taken[q.name] = r.t; queued.splice(queued.indexOf(q), 1);
      }
    }
    if (r.phase === 'ended' && (!fxOn || taken.end)) done = true;
  }
  const info = await page.evaluate(() => ({ audio: window.__PLAYABLE__.game.audioLog.map((r) => ({ id: r.id, action: r.action, loopStart: r.loopStart, reason: r.reason })), events: window.__PLAYABLE__.game.controls.getEvents(), fx: [...document.querySelectorAll('div')].find((d) => d.__fx).__fx.stats() }));
  await page.close();
  return { frames, taken, errors, ...info };
}

const on = await run(true);
const off = await run(false);
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });

const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const sum = (r) => {
  const d = r.frames.map((f) => f.draws), ms = r.frames.slice(10).map((f) => f.ms);
  const fm = r.frames.slice(10).map((f) => f.fxMs);
  return { fxMsP50: +pct(fm, 0.5).toFixed(3), fxMsP95: +pct(fm, 0.95).toFixed(3), fxMsMax: +Math.max(...fm).toFixed(2), frames: r.frames.length, drawsMax: Math.max(...d), drawsP50: pct(d, 0.5), msP50: +pct(ms, 0.5).toFixed(1), msP95: +pct(ms, 0.95).toFixed(1) };
};
const A = sum(on), B = sum(off);
console.log('fx on ', JSON.stringify(A), JSON.stringify(on.fx));
console.log('fx off', JSON.stringify(B));
console.log('shots at', JSON.stringify(on.taken));
assert.deepEqual(on.errors, [], 'page errors (fx on): ' + on.errors.join(' | '));
assert.deepEqual(off.errors, [], 'page errors (fx off): ' + off.errors.join(' | '));
for (const [name] of MOMENTS) assert.ok(on.taken[name] != null, `moment ${name} never happened`);
// audio: unlocked by the first tap, the bgm loops on the catalog loop points, the sim events play their sounds
const music = on.audio.find((r) => r.action === 'music'), played = {};
for (const r of on.audio) if (r.action === 'play') played[r.id] = (played[r.id] || 0) + 1;
console.log('audio', JSON.stringify({ music, played, skipped: on.audio.filter((r) => r.action === 'skip').map((r) => r.id + ':' + r.reason) }));
assert.ok(music && music.loopStart === 0.0501, 'bgm did not start on the catalog loop points');
for (const id of ['plane_spawn', 'takeoff', 'cash_collect', 'unlock', 'end']) assert.ok(played[id] > 0, `sound ${id} never played`);
// view only: the sim never sees the effects
assert.equal(JSON.stringify(on.events), JSON.stringify(off.events), 'sim events differ with effects on / off');
// budget (docs/FX_PLAN.md §3): <= 16 extra draw calls with every effect of a frame active
assert.ok(A.drawsMax - B.drawsMax <= 16, `fx adds ${A.drawsMax - B.drawsMax} draw calls at peak (> 16)`);
console.log(`fx_live_test ok: export ${bytes} B, +${A.drawsMax - B.drawsMax} draws at peak, fx CPU p50 ${A.fxMsP50} ms p95 ${A.fxMsP95} ms max ${A.fxMsMax} ms per frame (SwiftShader, 2-core box)`);
