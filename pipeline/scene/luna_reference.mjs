// Reference screenshots of the Unity scene rendered by the Luna develop build that Unity's Luna exporter left in
// <unity>/LunaTemp/stage4/develop (read-only; served from memory, external requests blocked). Optional oracle for
// docs/FIDELITY.md: if the folder is missing the script exits 0 with a note.
// Usage (browser job): node tools/lane.mjs -- node pipeline/scene/luna_reference.mjs [--wait 6000]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const DIR = path.join(UNITY, 'LunaTemp/stage4/develop');
const OUT = path.join(ROOT, 'data/_shots');
const waitArg = process.argv.indexOf('--wait');
const WAIT = waitArg > 0 ? Number(process.argv[waitArg + 1]) : 9000;
// --fresh: serve the newest Luna export stages over the develop build (stage3 assets + stage2 js are rebuilt on every
// Luna export; stage4/develop may be older than the scene)
const FRESH = process.argv.includes('--fresh');
const OVERLAY = FRESH ? [['/assets/', path.join(UNITY, 'LunaTemp/stage3/assets')], ['/js/', path.join(UNITY, 'LunaTemp/stage2/js')]] : [];
if (!fs.existsSync(path.join(DIR, 'iframe.html'))) { console.log('no Luna develop build; skipped'); process.exit(0); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.css': 'text/css', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let p = path.resolve(DIR, '.' + (u === '/' ? '/iframe.html' : u));
  for (const [pre, dir] of OVERLAY) if (u.startsWith(pre)) { const q = path.resolve(dir, '.' + u.slice(pre.length - 1)); if (fs.existsSync(q) && !fs.statSync(q).isDirectory()) p = q; }
  if (!(p.startsWith(path.resolve(DIR)) || OVERLAY.some(([, d]) => p.startsWith(path.resolve(d)))) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await launchBrowser();
try {
  for (const [w, h] of [[886, 1920], [1920, 886]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const errors = [];
    await page.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/iframe.html');
    await page.waitForTimeout(WAIT);
    const f = path.join(OUT, `luna_ref${FRESH ? '_fresh' : ''}_${w}x${h}.png`);
    await page.screenshot({ path: f });
    console.log('wrote', f, 'errors', errors.slice(0, 3));
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}
