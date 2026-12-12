// @browser
// Audio upload on the BUILT studio (dist/_test, file://), real file chooser + clicks on the Audio tab (docs/AUDIO.md §14):
//  variant rush -> event upload (WAV 48 kHz stereo -> MP3 mono 128 kb/s, options change the result, audition, apply = the event
//  plays it) -> BGM upload (MP3 input, music defaults) -> library upload (OGG from the Unity project) -> error paths (corrupt, > 10 MB)
//  -> save + reload persists -> event audition plays the uploaded clip -> Publish: the export ships the clip bytes once (audio bank),
//  the embedded level has no audioUploads, preflight has 0 errors -> exported page, network blocked, plays it.
// Screenshots data/_shots/audio_upload_tab.png, audio_upload_dialog.png, audio_upload_dialog_en.png. Nothing is listened to.
//   node tools/lane.mjs -- node tools/tests/audio_upload_ui_test.mjs     (SHELL_NO_BUILD=1 reuses dist)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, openShell, ensureProject, waitBoot, stepper, ROOT, SHOTS } from './shell_util.mjs';
import { decodeContainer } from '../../src/export/container.js';
import { encodeWav, probe, b64ToBytes } from '../../src/runtime/audio_engine.js';
import { convertAudio } from '../../src/app/audio_lab/convert.js';
import { preflight } from '../../src/export/preflight.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';

const { step, results } = stepper();
const shot = (n) => path.join(SHOTS, n);
const S = (page, fn, arg) => page.evaluate(fn, arg);

// inputs made in code: 48 kHz stereo WAV (0.25 s silence + 0.8 s tone + 0.25 s silence), its MP3 (stereo 128), the Unity chop.ogg
const SR = 48000, lead = SR / 4, tone = Math.round(SR * 0.8), N = lead * 2 + tone;
const L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < tone; i++) { L[lead + i] = 0.35 * Math.sin((2 * Math.PI * 523 * i) / SR); R[lead + i] = 0.35 * Math.sin((2 * Math.PI * 784 * i) / SR); }
const wav = Buffer.from(encodeWav([L, R], SR, 16).bytes);
const mp3In = Buffer.from((await convertAudio(wav, 'music', { channels: 'stereo', kbps: 128, trimSilence: false, normalize: false })).bytes);
const ogg = fs.readFileSync(path.join(ROOT, '../../Assets/SFX/sfx_chop.ogg'));

const browser = await launchBrowser();
const report = {};
let page, errors;
const choose = async (selector, file) => {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator(selector).first().click()]);
  await fc.setFiles(file);
};
// the Audio tab is a small bottom dock by default: the user maximizes it (dock button), so does the test
const maximize = async () => { await page.waitForSelector('[data-audio-lab]'); if (!(await page.locator('.dk-whead [title="Restore"]').count())) await page.locator('.dk-head[data-dz="bottom"] [title="Maximize"]').click(); await page.waitForTimeout(300); };
const restore = async () => { if (await page.locator('.dk-whead [title="Restore"]').count()) await page.locator('.dk-whead [title="Restore"]').click(); };
const afterOf = () => page.locator('[data-al="up-after"] [data-after-bytes]');
const waitAfter = async () => { await afterOf().waitFor({ timeout: 30000 }); await page.waitForTimeout(450); return afterOf(); };
const attrs = async () => { const a = await waitAfter(); const g = async (n) => +(await a.getAttribute(n)); return { bytes: await g('data-after-bytes'), rate: await g('data-after-rate'), ch: await g('data-after-ch'), kbps: await g('data-after-kbps') }; };
try {
  ({ page, errors } = await openShell(browser, { width: 1440, height: 900 }));
  await ensureProject(page, 'lumbercity_default');

  await step('Audio tab on variant rush shows the upload buttons', async () => {
    await S(page, () => window.__studio.setVariant('rush'));
    await page.evaluate(() => window.__studio.setWorkspace('audio'));
    await page.waitForSelector('[data-audio-lab] [data-ev="cash.collect"]', { timeout: 30000 });
    await maximize();
    const n = await page.locator('[data-upload-ev]').count();
    for (const s of ['[data-al="up-lib"]', '[data-al="up-bgm"]']) if (!(await page.locator(s).count())) throw new Error('missing ' + s);
    if (n < 15) throw new Error('event upload buttons ' + n);
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot('audio_upload_tab.png') });
    return { eventButtons: n };
  });

  let evId = null;
  await step('event upload: WAV 48 kHz stereo -> MP3 mono 128 kb/s (Luna), options change the result, audition, apply', async () => {
    await choose('[data-upload-ev="cash.collect"]', { name: 'Tiếng tiền.wav', mimeType: 'audio/wav', buffer: wav });
    await page.waitForSelector('[data-al="up-dialog"]');
    const a = await attrs();
    const before = await page.locator('[data-al="up-before"]').textContent();
    if (a.ch !== 1 || a.rate !== 48000 || a.kbps !== 128 || !(a.bytes < wav.length / 5)) throw new Error(JSON.stringify({ a, before }));
    const stats = await page.locator('[data-al="up-stats"]').textContent();
    if (!/giải mã thử/.test(stats)) throw new Error('no decode proof: ' + stats);
    const dec = +/giải mã thử ([\d.]+) s/.exec(stats)[1];
    await page.screenshot({ path: shot('audio_upload_dialog.png') });
    await page.selectOption('[data-al="up-kbps"]', '96'); // mono 96 kb/s keeps 48 kHz
    const a96 = await attrs();
    if (!(a96.bytes < a.bytes) || a96.kbps !== 96) throw new Error(JSON.stringify({ a, a96 }));
    await page.selectOption('[data-al="up-ch"]', 'stereo');
    const st = await attrs();
    if (st.ch !== 2) throw new Error('stereo ' + JSON.stringify(st));
    await page.selectOption('[data-al="up-ch"]', 'mono');
    await page.selectOption('[data-al="up-kbps"]', '128');
    const back = await attrs();
    await page.locator('[data-al="up-play-out"]').click();
    await page.waitForSelector('[data-al="up-play-out"].on', { timeout: 5000 });
    await page.locator('[data-al="up-play-src"]').click();
    await page.waitForSelector('[data-al="up-play-src"].on', { timeout: 5000 });
    await page.locator('[data-al="up-name"]').fill('Tiếng tiền');
    await page.locator('[data-al="up-apply"]').click();
    await page.waitForSelector('[data-al="up-dialog"]', { state: 'detached' });
    const r = await S(page, () => { const v = window.__studio.variant.patch; return { ups: Object.keys(v.audioUploads || {}), ev: (v.audio || {}).events, baseUps: window.__studio.project.base.audioUploads || null }; });
    evId = r.ups[0];
    const e = r.ev['cash.collect'];
    if (r.ups.length !== 1 || evId !== 'up_tieng_tien' || e.clip !== evId || e.enabled !== true || r.baseUps) throw new Error(JSON.stringify(r));
    const entry = await S(page, (id) => window.__studio.variant.patch.audioUploads[id], evId);
    const pr = probe(b64ToBytes(entry.b64));
    if (entry.mime !== 'audio/mpeg' || pr.codec !== 'mp3' || pr.channels !== 1 || pr.sampleRate !== 48000 || Math.abs(entry.meta.duration - dec) > 0.08) throw new Error(JSON.stringify({ pr, meta: entry.meta, dec }));
    report.event = { id: evId, bytes: pr.bytes, from: wav.length, decodedS: dec, metaS: entry.meta.duration, kbps: pr.bitrate };
    return report.event;
  });

  await step('the uploaded clip shows in the library + editor with its info (no WAV editing controls)', async () => {
    await page.waitForSelector(`[data-editor="${evId}"] [data-al="up-info"]`, { timeout: 10000 });
    const row = await page.locator(`[data-clip="${evId}"]`).textContent();
    const hasCtl = await page.locator(`[data-editor="${evId}"] [data-al="gain"]`).count();
    const optVal = await page.locator('[data-ev="cash.collect"] select[data-ev-field="clip"]').inputValue();
    if (!/tải lên/.test(row) || hasCtl || optVal !== evId) throw new Error(JSON.stringify({ row, hasCtl, optVal }));
    await page.screenshot({ path: shot('audio_upload_editor.png') });
    return { row: row.slice(0, 60) };
  });

  let bgmId = null;
  await step('BGM upload: MP3 input -> music defaults (mono 64 kb/s), becomes the BGM', async () => {
    await choose('[data-al="up-bgm"]', { name: 'nhạc nền.mp3', mimeType: 'audio/mpeg', buffer: mp3In });
    const a = await attrs();
    const kind = await page.locator('[data-al="up-kind"]').inputValue();
    if (kind !== 'music' || a.ch !== 1 || a.kbps !== 64 || a.rate !== 48000) throw new Error(JSON.stringify({ kind, a }));
    await page.locator('[data-al="up-apply"]').click();
    await page.waitForSelector('[data-al="up-dialog"]', { state: 'detached' });
    const r = await S(page, () => ({ ups: Object.keys(window.__studio.variant.patch.audioUploads), bgm: window.__studio.variant.patch.audio.bgm }));
    bgmId = r.ups.find((x) => x !== evId);
    if (r.bgm.clip !== bgmId || r.bgm.enabled !== true) throw new Error(JSON.stringify(r));
    const sel = await page.locator('select[data-bgm="clip"]').inputValue();
    if (sel !== bgmId) throw new Error('bgm select ' + sel);
    return { id: bgmId, ...a };
  });

  await step('library upload: OGG from the Unity project (browser decodes it), no event assigned', async () => {
    const evBefore = await S(page, () => JSON.stringify(window.__studio.variant.patch.audio.events));
    await choose('[data-al="up-lib"]', { name: 'chop moi.ogg', mimeType: 'audio/ogg', buffer: ogg });
    const a = await attrs();
    if (a.ch !== 1 || a.kbps !== 128 || !(a.bytes > 0)) throw new Error(JSON.stringify(a));
    await page.locator('[data-al="up-apply"]').click();
    await page.waitForSelector('[data-al="up-dialog"]', { state: 'detached' });
    const r = await S(page, () => ({ ups: Object.keys(window.__studio.variant.patch.audioUploads), ev: JSON.stringify(window.__studio.variant.patch.audio.events) }));
    if (r.ups.length !== 3 || !r.ups.includes('up_chop_moi') || r.ev !== evBefore) throw new Error(JSON.stringify(r));
    return { ogg: ogg.length, mp3: a.bytes };
  });

  await step('errors: corrupt file and a file over 10 MB are refused with a clear message', async () => {
    await choose('[data-al="up-lib"]', { name: 'hong.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not audio at all, just text bytes'.repeat(20)) });
    await page.waitForSelector('[data-al="up-error"]', { timeout: 15000 });
    const t1 = await page.locator('[data-al="up-error"]').textContent();
    if (!/Không giải mã được/.test(t1) || (await page.locator('[data-al="up-apply"]').isEnabled())) throw new Error('corrupt: ' + t1);
    await page.locator('[data-al="up-cancel"]').click();
    await choose('[data-al="up-lib"]', { name: 'to.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(10 * 1024 * 1024 + 10) });
    await page.waitForSelector('[data-al="up-error"]', { timeout: 15000 });
    const t2 = await page.locator('[data-al="up-error"]').textContent();
    if (!/quá lớn/.test(t2)) throw new Error('large: ' + t2);
    await page.locator('[data-al="up-cancel"]').click();
    const n = await S(page, () => Object.keys(window.__studio.variant.patch.audioUploads).length);
    if (n !== 3) throw new Error('uploads changed ' + n);
    return { corrupt: t1.slice(0, 50), large: t2.slice(0, 50) };
  });

  await step('undo removes the last upload; redo restores it; delete button removes a clip and resets its event', async () => {
    await S(page, () => window.__studio.undo());
    const a = await S(page, () => Object.keys((window.__studio.variant.patch.audioUploads || {})).length);
    await S(page, () => window.__studio.redo());
    const b = await S(page, () => Object.keys((window.__studio.variant.patch.audioUploads || {})).length);
    if (a !== 2 || b !== 3) throw new Error(`undo ${a} redo ${b}`);
    await page.locator('[data-clip="up_chop_moi"]').click();
    await page.waitForSelector('[data-editor="up_chop_moi"] [data-al="up-del"]');
    await page.locator('[data-al="up-del"]').click();
    await page.waitForTimeout(300);
    const r = await S(page, () => ({ ups: Object.keys(window.__studio.variant.patch.audioUploads), a: !!document.querySelector('[data-clip="up_chop_moi"]') }));
    if (r.ups.length !== 2 || r.a) throw new Error(JSON.stringify(r));
    return r;
  });

  await step('save + reload: uploads persist and the event still selects its clip', async () => {
    const before = await S(page, async () => { await window.__studio.flush(); return JSON.stringify(window.__studio.project.variants.find((v) => v.id === 'rush').patch.audioUploads); });
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    const after = await S(page, () => JSON.stringify(window.__studio.project.variants.find((v) => v.id === 'rush').patch.audioUploads));
    if (after !== before) throw new Error('audioUploads changed over reload');
    await page.evaluate(() => window.__studio.setWorkspace('audio'));
    await page.waitForSelector('[data-ev="cash.collect"] select[data-ev-field="clip"]');
    await maximize();
    const sel = await page.locator('[data-ev="cash.collect"] select[data-ev-field="clip"]').inputValue();
    if (sel !== evId) throw new Error('select shows ' + sel);
    return { bytes: after.length };
  });

  await step('event audition plays the uploaded clip (runtime log)', async () => {
    await page.locator('[data-ev="cash.collect"] [data-audition]').click();
    await page.waitForFunction(() => { const l = window.__audioLab.lab(); return l && l.log().some((x) => x.id === 'cash.collect' && x.action === 'play'); }, null, { timeout: 8000 });
    const r = await S(page, () => { const l = window.__audioLab.lab(); return { p: l.log().find((x) => x.id === 'cash.collect' && x.action === 'play'), st: l.state() }; });
    if (r.p.clip !== 'up_tieng_tien' || r.st.ctxState !== 'running') throw new Error(JSON.stringify(r));
    return { clip: r.p.clip, ctx: r.st.ctxState };
  });

  let html = null, projectJson = null;
  await step('Publish: export ships the uploaded clips once, level has no audioUploads, preflight 0 errors', async () => {
    await restore();
    await page.evaluate(() => window.__studio.setWorkspace('publish'));
    const btn = page.locator('[data-export-one="rush"]');
    await btn.waitFor({ timeout: 60000 });
    for (let i = 0; i < 240 && !(await page.evaluate(() => !!(document.querySelector('[data-export-one="rush"]') && !document.querySelector('[data-export-one="rush"]').disabled))); i++) await page.waitForTimeout(500);
    await S(page, () => { window.__lastExport = null; });
    await btn.click();
    for (let i = 0; i < 240 && !(await page.evaluate(() => !!(window.__lastExport && window.__lastExport.html))); i++) await page.waitForTimeout(500);
    html = await S(page, () => window.__lastExport.html);
    projectJson = await S(page, () => JSON.stringify(window.__studio.project));
    const media = JSON.parse(html.slice(html.indexOf('window.__LC_MEDIA__=') + 20, html.indexOf(';</' + 'script>', html.indexOf('window.__LC_MEDIA__='))));
    const parts = Object.fromEntries([...html.matchAll(/<script id="lc-z-([a-z]+)" type="application\/octet-stream">([^<]*)<\/script>/g)].map((m) => [m[1], decodeContainer(m[2])]));
    const proj = JSON.parse(projectJson);
    const stored = proj.variants.find((v) => v.id === 'rush').patch.audioUploads;
    const got = Object.keys(media.audio.sounds).sort();
    if (!got.includes(evId) || !got.includes(bgmId) || got.includes('cash') || got.includes('bgm')) throw new Error('clips ' + got);
    if (media.audio.sounds[evId].b64 !== stored[evId].b64 || media.audio.sounds[evId].mime !== 'audio/mpeg') throw new Error('bytes differ');
    if (html.split(stored[evId].b64.slice(0, 160)).length !== 2) throw new Error('clip bytes embedded more than once');
    if (/audioUploads/.test(JSON.stringify(parts.level.json))) throw new Error('level carries audioUploads');
    const pf = preflight(proj, 'rush', { ...nodeExportDefaults(), network: 'luna' });
    const bad = pf.filter((i) => i.severity === 'error' || /^audio\.(upload_format|not_prepared)/.test(i.code));
    if (bad.length) throw new Error(JSON.stringify(bad));
    fs.writeFileSync(shot('audio_upload_export.html'), html);
    report.export = { bytes: Buffer.byteLength(html), clips: got, audioKB: Math.round(JSON.stringify(media.audio).length / 1024) };
    return report.export;
  });

  await step('exported HTML, network blocked: the uploaded clip plays on cash.collect, 0 decode failures', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const blocked = [];
    await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:')) r.continue(); else { blocked.push(u); r.abort(); } });
    const p = await ctx.newPage();
    const errs = [];
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(pathToFileURL(shot('audio_upload_export.html')).href + '?lcbot=1', { waitUntil: 'load' });
    await p.waitForFunction(() => window.__PLAYABLE__ && window.__PLAYABLE__.state === 'running', null, { timeout: 60000 });
    await p.mouse.click(10, 10);
    await p.waitForFunction(() => { const g = window.__PLAYABLE__.game; return g && g.audio.log().some((x) => x.id === 'cash.collect' && x.action === 'play'); }, null, { timeout: 90000 });
    const r = await p.evaluate(() => { const g = window.__PLAYABLE__.game; return { play: g.audio.log().find((x) => x.id === 'cash.collect' && x.action === 'play'), st: g.audio.state(), skipped: window.__PLAYABLE__.audioSkipped, bgm: g.audio.log().some((x) => x.action === 'start' && x.id === 'bgm') }; });
    await ctx.close();
    if (r.play.clip !== evId || r.st.failed.length || r.st.decoded !== report.export.clips.length || blocked.length || errs.length || r.skipped.length) throw new Error(JSON.stringify({ r, blocked: blocked.length, errs }));
    return { clip: r.play.clip, decoded: r.st.decoded, bgm: r.bgm };
  });

  await step('English dialog screenshot + no horizontal overflow', async () => {
    await S(page, () => { localStorage.setItem('lcs.lang', 'en'); });
    await page.reload({ waitUntil: 'load' });
    await waitBoot(page);
    await page.evaluate(() => window.__studio.setWorkspace('audio'));
    await page.waitForSelector('[data-ev="cash.collect"]');
    for (const b of await page.locator('.dk-win .dk-whead [title="Close"]').all()) await b.click(); // the Publish window of the previous step is restored by the reload
    await maximize();
    await choose('[data-upload-ev="ui.tap"]', { name: 'click.wav', mimeType: 'audio/wav', buffer: wav });
    await waitAfter();
    await page.screenshot({ path: shot('audio_upload_dialog_en.png') });
    const txt = await page.locator('.al-dlg-h h3').textContent();
    await page.locator('[data-al="up-cancel"]').click();
    await S(page, () => localStorage.setItem('lcs.lang', 'vi'));
    const over = await S(page, () => document.documentElement.scrollWidth > window.innerWidth);
    if (!/Upload audio/.test(txt) || over) throw new Error(JSON.stringify({ txt, over }));
    return { title: txt };
  });

  await step('no console errors', async () => { if (errors.length) throw new Error(errors.slice(0, 5).join(' | ')); return { errors: 0 }; });
} finally {
  fs.writeFileSync(path.join(SHOTS, 'audio_upload_report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
const bad = results.filter((r) => r[1] !== 'PASS').length;
console.log(bad ? `audio_upload_ui_test: ${bad} FAILED` : `audio_upload_ui_test ok (${results.length} steps)`);
process.exit(bad ? 1 : 0);
