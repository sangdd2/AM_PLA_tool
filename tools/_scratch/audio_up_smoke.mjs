// scratch: ThoMocStudio audio upload smoke. usage: node tools/_scratch/audio_up_smoke.mjs <shot.png>
import { launchBrowser } from '../browser.mjs';
import { openStudio } from '../tests/scene_util.mjs';
import { encodeWav, probe, b64ToBytes } from '../../src/runtime/audio_engine.js';
const SR = 48000, N = SR, L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < N; i++) { L[i] = 0.35 * Math.sin((2 * Math.PI * 523 * i) / SR); R[i] = L[i]; }
const wav = Buffer.from(encodeWav([L, R], SR, 16).bytes);
const browser = await launchBrowser();
try {
  const { page } = await openStudio(browser);
  page.on('pageerror', (e) => console.log('PAGEERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
  await page.evaluate(() => window.__studio.setWorkspace('audio'));
  await page.waitForSelector('[data-audio-lab]', { timeout: 30000 });
  if (!(await page.locator('.dk-whead [title="Restore"]').count()) && await page.locator('.dk-head[data-dz="bottom"] [title="Maximize"]').count()) await page.locator('.dk-head[data-dz="bottom"] [title="Maximize"]').click();
  await page.waitForTimeout(800);
  const n = await page.locator('[data-upload-ev]').count();
  console.log('event upload buttons', n, 'up-lib', await page.locator('[data-al="up-lib"]').count(), 'up-bgm', await page.locator('[data-al="up-bgm"]').count());
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-upload-ev="cash_collect"]').first().click()]);
  await fc.setFiles({ name: 'Tiếng tiền.wav', mimeType: 'audio/wav', buffer: wav });
  await page.waitForSelector('[data-al="up-dialog"]');
  await page.locator('[data-al="up-after"] [data-after-bytes]').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: process.argv[2] + '_dialog.png' });
  await page.locator('[data-al="up-apply"]').click();
  await page.waitForSelector('[data-al="up-dialog"]', { state: 'detached' });
  const r = await page.evaluate(() => { const l = window.__studio.level; return { ups: Object.keys(l.audioUploads || {}), ev: (l.audio || {}).events }; });
  console.log(JSON.stringify(r));
  const e = r.ups[0] && (await page.evaluate((id) => window.__studio.level.audioUploads[id], r.ups[0]));
  console.log('probe', e && JSON.stringify(probe(b64ToBytes(e.b64))));
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.argv[2] + '_after.png' });
} finally { await browser.close(); }
process.exit(0);
