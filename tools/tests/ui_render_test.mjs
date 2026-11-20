// @browser
// UI (browser): createUI renders both themes in 390x844 and 844x390 with REAL sim snapshots (src/shared) for each
// unlock state (locked / poor / affordable / guided / unlocked) plus collect, reward and end card; measure() checks;
// font loads; zero console errors. Writes data/_shots/ui_<theme>_<w>x<h>_<scenario>.png (look at them).
//   node tools/lane.mjs -- node tools/tests/ui_render_test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { launchBrowser, openPage, pixelStats } from '../browser.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: node-side exports read the registry

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SHOTS = path.join(ROOT, 'data', '_shots');
const bundle = (await esbuild.build({
  entryPoints: [path.join(HERE, 'fixtures', 'ui_render_entry.js')], bundle: true, format: 'esm', write: false,
  absWorkingDir: ROOT, logLevel: 'silent', loader: { '.json': 'json' },
})).outputFiles[0].text;
const HTML = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<link rel="icon" href="data:,"><style>html,body{margin:0;background:#000;overflow:hidden}</style>'
  + '<div id="app"></div><script type="module" src="/bundle.js"></script>';
const files = { '/': ['text/html', HTML], '/bundle.js': ['text/javascript', bundle] };
const server = http.createServer((req, res) => {
  const f = files[req.url.split('?')[0]];
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': f[0] + '; charset=utf-8' }).end(f[1]);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
const browser = await launchBrowser();
const errors = [];
const out = {};
let failed = null;
try {
  for (const [w, h, o] of [[390, 844, 'portrait'], [844, 390, 'landscape']]) {
    const { page, errors: errs } = await openPage(browser, base, { width: w, height: h });
    errors.push(errs);
    const font = await page.evaluate(() => window.__ready);
    check(`font loads (${o})`, font === true, String(font));
    for (const theme of ['lumber_classic', 'lumber_bold']) {
      const lang = theme === 'lumber_bold' ? 'vi' : 'en';
      for (const scen of ['locked', 'poor', 'affordable', 'guided', 'unlocked', 'collect', 'reward', 'endcard']) {
        const r = await page.evaluate((a) => window.__render(a), { theme, orientation: o, w, h, scen, lang, noAnim: scen !== 'reward' });
        const name = `ui_${theme.replace('lumber_', '')}_${w}x${h}_${scen}`;
        const png = await page.screenshot({ type: 'png' });
        fs.mkdirSync(SHOTS, { recursive: true });
        fs.writeFileSync(path.join(SHOTS, name + '.png'), png);
        const st = await pixelStats(png);
        check(`${name} non-blank`, st.nonBlank);
        if (['locked', 'poor', 'affordable', 'guided', 'unlocked'].includes(scen)) {
          check(`${name} shows a ${scen} unlock button`, r.states.some((s) => s.startsWith('unlock.') && s.endsWith(':' + scen)), JSON.stringify(r.states));
        }
        if (scen === 'collect') check(`${name} truck button in collect state`, r.states.some((x) => /^truck.[^:]+:collect$/.test(x)), JSON.stringify(r.states)); // UIBTN: per-truck button replaces the global dispatch
        if (scen === 'endcard') check(`${name} end card CTA >= 44 px`, r.measure.some((m) => m.elementId === 'endcard.cta' && m.minTouchPx >= 44), JSON.stringify(r.measure.map((m) => m.elementId + ':' + m.minTouchPx)));
        const bad = r.measure.filter((m) => m.overflow || m.tooSmall || m.outsideSafe);
        check(`${name} no overflow / small target / outside safe`, bad.length === 0, JSON.stringify(bad.map((m) => ({ id: m.elementId, of: m.overflow, t: m.minTouchPx, os: m.outsideSafe, r: m.rect }))));
        // PINFIX / F1: a truck pin never moves to avoid UI (docs/PINFIX.md), so an overlap that involves a truck pin is an
        // informational warning (the editor's ui.pin_overlap), printed below; overlaps between other elements still fail
        const isPin = (id) => id.startsWith('truck.');
        const ov = r.measure.map((m) => ({ id: m.elementId, o: m.occludedBy.filter((x) => !isPin(x) && !isPin(m.elementId)) })).filter((m) => m.o.length);
        check(`${name} no overlaps (non-pin UI)`, ov.length === 0, JSON.stringify(ov.map((m) => m.id + '>' + m.o.join('+'))));
        const pinOv = [...new Set(r.measure.flatMap((m) => m.occludedBy.filter((x) => isPin(x) || isPin(m.elementId)).map((x) => [m.elementId, x].sort().join('|'))))];
        if (pinOv.length) console.log(`INFO ${name} ui.pin_overlap (warning, not a failure): ${pinOv.join(' ')}`);
        out[name] = { states: r.states, n: r.measure.length };
      }
    }
    // safe area (notch) pushes the top pills down
    const r = await page.evaluate((a) => window.__render(a), { theme: 'lumber_classic', orientation: o, w, h, scen: 'locked', safeArea: { top: 47, bottom: 34 } });
    const money = r.measure.find((m) => m.elementId === 'money');
    check(`safe area respected (${o})`, money && money.rect.y >= 47 && !r.measure.some((m) => m.outsideSafe), JSON.stringify(money && money.rect));
  }
} catch (e) { failed = e; } finally {
  await browser.close();
  server.close();
}
const allErr = errors.flat();
check('zero console errors', allErr.length === 0, JSON.stringify(allErr.slice(0, 5)));
console.log(JSON.stringify(out));
if (failed) { console.error(failed); process.exit(1); }
for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.ok ? '' : ' ' + c.detail));
const bad = checks.filter((c) => !c.ok);
if (bad.length) { console.error(bad.length + ' check(s) failed'); process.exit(1); }
console.log(`ui_render_test ok (${checks.length} checks)`);
