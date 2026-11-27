// @browser
// Outro sounds are Sound-track blocks of the preset (deletable): pure expansion has goal/cash/end sfx blocks + ownAudio, fx.removed drops them;
// in an exported ad the outro plays ONLY those sounds (no sim-event takeoff / plane_spawn after the goal), and deleting them silences it.
// Also: the editor outro preview keeps the sequence's goal (it plays the outro live instead of freezing on the end card).
//   node tools/lane.mjs -- node tools/tests/introoutro_audio_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expandOutroFx } from '../../src/shared/outrofx.js';
import { BUILTIN_PRESETS } from '../../src/runtime/sequence_presets.js';
import { loadGameplay } from '../../src/games/loader.js';
import { launchBrowser, openPage } from '../browser.mjs';
await loadGameplay('airport');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sfx = (p) => ((p.outro && p.outro.scenes) || []).filter((b) => b.track === 'sfx').map((b) => b.id);
for (const id of ['fun', 'fun2', 'fun3', 'celebration', 'playful']) {
  const e = expandOutroFx({ ...BUILTIN_PRESETS[id], id }, {});
  assert.ok(e.outro.ownAudio && sfx(e).includes('c_sfx_goal') && sfx(e).includes('c_sfx_end'), `${id}: outro sound blocks`);
  const r = expandOutroFx({ ...BUILTIN_PRESETS[id], id, fx: { ...BUILTIN_PRESETS[id].fx, removed: sfx(e) } }, {});
  assert.deepEqual(sfx(r), [], `${id}: deleted sounds stay deleted`);
}
console.log('ok pure');

const STEP = (s) => `(() => { const g = window.__PLAYABLE__.game; const n = Math.round(${s} / 0.02); for (let i = 0; i < n; i++) g.controls.step(0.02); return g.sim.t; })()`;
const browser = await launchBrowser();
const run = async (removeAll) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-au-'));
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
    const e = expandOutroFx({ ...BUILTIN_PRESETS.fun2, id: 'fun2' }, {});
    p.base.introOutro = { active: 'fun2', presets: removeAll ? { fun2: { ...BUILTIN_PRESETS.fun2, fx: { ...BUILTIN_PRESETS.fun2.fx, removed: sfx(e) } } } : {} };
    const pf = path.join(dir, 'p.json'); fs.writeFileSync(pf, JSON.stringify(p));
    execFileSync('node', [path.join(ROOT, 'build/export-cli.mjs'), pf, '--network', 'generic', '-o', dir], { stdio: 'pipe' });
    const o = await openPage(browser, path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.html'))), { width: 390, height: 844, isMobile: true });
    const page = o.page;
    await page.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await page.mouse.click(20, 20); // audio gesture
    await page.evaluate(() => { const g = window.__PLAYABLE__.game; g.pause(); g.controls.autoplay(true); });
    await page.evaluate(STEP(8));
    for (let i = 0; i < 400 && (await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt)) === null; i++) await page.evaluate(STEP(1));
    const gt = await page.evaluate(() => window.__PLAYABLE__.game.view.sequence.goalAt);
    assert.ok(gt !== null, 'goal reached');
    await page.evaluate(STEP(8));
    const ids = await page.evaluate((g) => window.__PLAYABLE__.game.audioLog.filter((x) => x.t >= g - 1e-6).filter((x) => x.action === 'play' || x.action === 'skip').map((x) => (x.src === 'audition' ? '' : 'sim:') + x.id), gt) // skip = voice cap in headless; the block sounds are 'audition' plays;
    if (process.env.AU_DEBUG) console.log(gt, JSON.stringify(await page.evaluate(() => window.__PLAYABLE__.game.audioLog.slice(-6))));
    await page.context().close();
    return ids;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
const on = await run(false);
console.log('outro sounds', JSON.stringify(on));
assert.ok(on.length > 0 && on.every((i) => ['cash_collect', 'end', 'goal'].includes(i)), 'only the timeline sounds play in the outro');
const off = await run(true);
assert.deepEqual(off, [], 'deleting the sound blocks silences the outro');
console.log('ok export');

const { openShell, ensureProject } = await import('./shell_util.mjs');
const { page } = await openShell(browser, { width: 1440, height: 900 });
await ensureProject(page);
await page.evaluate(() => { window.__studio.commit('t', (lv) => { lv.introOutro = { active: 'fun2', presets: {} }; }); window.__studio.setWorkspace('introoutro'); });
await page.waitForTimeout(2500);
await page.evaluate(() => window.__ioPreview.playOutro('completed'));
await page.waitForTimeout(500);
const gAt = await page.evaluate(() => window.__ioPreview.playable.view.sequence.goalAt);
assert.ok(gAt !== null, 'editor outro preview keeps the goal (outro plays, not frozen on the end card)');
await browser.close();
console.log('ok editor');
