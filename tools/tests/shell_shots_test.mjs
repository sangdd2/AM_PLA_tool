// @browser
// SHELL screenshots of every workspace (1440x900) + responsive checks (1280x720, 1920x1080) -> data/_shots/shell_*.png.
// Asserts: no element overflows the window horizontally, no empty workspace, zero console errors.
//   node tools/lane.mjs -- node tools/tests/shell_shots_test.mjs
import path from 'node:path';
import { launchBrowser, openShell, ensureProject, SHOTS } from './shell_util.mjs';

const browser = await launchBrowser();
let failed = 0;
const fail = (msg) => { failed++; console.log('FAIL ' + msg); };
// elements wider than the viewport or sticking out on the right (layout overlap / overflow).
// A box is judged by the part an overflow-clipping ancestor lets through (what the user can see): the Preview's
// CSS3D camera element is scaled by the ortho zoom (right=7209) inside two overflow:hidden layers, and is never shown.
const overflow = (page) => page.evaluate(() => {
  const W = window.innerWidth;
  const bad = [];
  for (const el of document.querySelectorAll('.app *, .start *')) {
    if (!el.getClientRects().length) continue;
    // the UI workspace content belongs to the UI agent when its editor is mounted (reported, not failed here)
    if (document.querySelector('.root').dataset.real.includes('uiEditor') && el.closest('[data-workspace="ui"]')) continue;
    const r = el.getBoundingClientRect();
    let left = r.left, right = r.right;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ov = getComputedStyle(p).overflowX; // only hidden/clip cut content off; auto/scroll keep it reachable
      if (ov !== 'hidden' && ov !== 'clip') continue;
      const pr = p.getBoundingClientRect();
      left = Math.max(left, pr.left);
      right = Math.min(right, pr.right);
    }
    if (right <= left) continue; // fully clipped: not visible
    if (r.width > 0 && right > W + 1 && getComputedStyle(el).position !== 'fixed') bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right=${Math.round(right)}`);
  }
  return bad.slice(0, 5);
});
const nonEmpty = (page, ws) => page.evaluate((w) => {
  const el = document.querySelector(`[data-workspace="${w}"]`);
  return !!el && el.innerText.trim().length > 20;
}, ws);

try {
  const { page, errors } = await openShell(browser, { width: 1440, height: 900 });
  const shot = async (name, wait = 400) => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(SHOTS, name) });
    const o = await overflow(page);
    if (o.length) fail(`${name} overflow: ${o.join(', ')}`);
    console.log('wrote', path.join('data/_shots', name));
  };
  await shot('shell_start.png');
  // self-check of the overflow probe: an unclipped box past the window edge must be flagged (and a clipped one must not)
  await page.evaluate(() => { const host = document.querySelector('.start') || document.querySelector('.app'); const d = document.createElement('div'); d.className = '__probe'; d.style.cssText = 'position:absolute;left:0;top:0;width:3000px;height:10px'; host.appendChild(d); });
  if (!(await overflow(page)).length) fail('overflow probe did not flag an unclipped 3000px box');
  await page.evaluate(() => document.querySelectorAll('.__probe').forEach((n) => n.remove()));
  await page.locator('[data-template="thomoc_map1"]').click();
  await ensureProject(page);
  await shot('shell_scene.png', 1200);
  // toast with an action (R4): visible button, click runs onClick and closes the toast
  await page.evaluate(() => { window.__toastHit = 0; window.__studio.toast({ kind: 'err', text: 'Đường bị đứt sau khi di chuyển', action: { label: 'Hoàn tác', onClick: () => { window.__toastHit++; } } }); });
  await shot('shell_toast_action.png', 300);
  await page.locator('[data-toast-action]').click();
  if ((await page.evaluate(() => window.__toastHit)) !== 1 || (await page.locator('[data-toast-action]').count()) !== 0) fail('toast action click');

  // variant active for the editing workspaces: shows the override markers
  await page.evaluate(() => { const M = window.__studio; M.setVariant(M.project.variants[0].id); M.setField('params.startingCash', 50); });
  for (const ws of ['gameplay', 'ui', 'timeline', 'variants']) {
    await page.evaluate((w) => window.__studio.setWorkspace(w), ws);
    await shot(`shell_${ws}.png`, ws === 'ui' ? 1500 : 600);
    if (!(await nonEmpty(page, ws))) fail(`${ws} workspace is empty`);
  }
  await page.evaluate(() => window.__studio.setWorkspace('preview'));
  await page.waitForFunction(() => window.__playtest && (window.__playtest.game ? window.__playtest.game.sim : window.__playtest.sim), null, { timeout: 60000 });
  await page.locator('.pv-bar .tog').click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__preview && window.__preview.seek(30));
  await shot('shell_preview.png', 1500);
  await page.evaluate(() => window.__studio.setWorkspace('publish'));
  await page.locator('[data-pick="base"]').click();
  await page.waitForFunction(() => /MB/.test((document.querySelector('[data-est]') || {}).textContent || ''), null, { timeout: 60000 });
  await shot('shell_publish.png', 300);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('bien the');
  await shot('shell_palette.png', 300);
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await shot('shell_shortcuts.png', 300);
  await page.keyboard.press('Escape');

  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const ws of ['gameplay', 'variants', 'timeline', 'preview']) {
      await page.evaluate((x) => window.__studio.setWorkspace(x), ws);
      await shot(`shell_${ws}_${w}.png`, ws === 'preview' ? 1200 : 500);
    }
  }
  console.log(`console/page errors during shots: ${errors.length}`);
  if (errors.length) { console.log(errors.join('\n')); failed++; }
} catch (e) {
  failed++;
  console.error('FATAL', e.message);
} finally {
  await browser.close();
}
console.log(failed ? `FAIL shell_shots (${failed})` : 'PASS shell_shots');
process.exit(failed ? 1 : 0);
