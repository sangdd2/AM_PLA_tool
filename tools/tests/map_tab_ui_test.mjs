// Map tab in the built studio: the tab exists, Map_02 is disabled without a bundle, a registered (fake) bundle enables it,
// switching swaps level.layout + the viewport env, undo returns to Map_01 (docs/MAP_TAB.md).
import fs from 'node:fs';
import { launchBrowser } from '../browser.mjs';
import { openStudio } from './scene_util.mjs';
const EXPECT_NODES = JSON.parse(fs.readFileSync(new URL('../../data/maps/map2/map2.json', import.meta.url), 'utf8')).sceneGraph.nodes.length;
const browser = await launchBrowser();
let n = 0;
const ok = (c, m, info) => { if (!c) throw new Error(m + (info ? ' ' + JSON.stringify(info) : '')); n++; console.log('ok', m); };
try {
  const { page } = await openStudio(browser);
  await page.click('[data-right="map"]');
  const st = () => page.evaluate(() => ({ dis2: document.querySelector('[data-map="map2"]').disabled, on: document.querySelector('.seg button.on[data-map]')?.dataset.map, label: document.querySelector('[data-map="map1"]').textContent }));
  let s = await st();
  ok(s.label === 'Map_01' && s.on === 'map1', 'Map_01 selected', s);
  // real embedded bundle (build/build.mjs registers data/maps/map2/map2.json): button enabled, graph node count = bundle's
  ok(!s.dis2, 'Map_02 button enabled with the real bundle', s);
  await page.click('[data-map="map2"]');
  await page.waitForTimeout(1500);
  const real = await page.evaluate(() => { const g = window.__vp.env.graph; return { id: window.__studio.mapId, nodes: Object.keys(g.nodes || {}).length || (g.n && g.n.length) || 0, cam: window.__studio.level.view.camera.gameplay.pos }; });
  ok(real.id === 'map2' && real.nodes === EXPECT_NODES && Math.abs(real.cam[0] + 155.6) < 0.1, `real Map_02: ${EXPECT_NODES} nodes + Map5 camera`, real);
  await page.evaluate(() => window.__studio.undo());
  ok(await page.evaluate(() => window.__studio.mapId === 'map1'), 'undo back to Map_01 (real)');
  // Map_03: button exists; when data/maps/map3/map3.json is embedded it is enabled and switching loads its graph
  const m3file = new URL('../../data/maps/map3/map3.json', import.meta.url);
  const has3 = fs.existsSync(m3file);
  ok(await page.evaluate(() => { const b = document.querySelector('[data-map="map3"]'); return !!b && b.textContent === 'Map_03'; }), 'Map_03 button present');
  ok(await page.evaluate(() => document.querySelector('[data-map="map3"]').disabled) === !has3, `Map_03 enabled iff bundle embedded (${has3})`);
  if (has3) {
    const n3 = JSON.parse(fs.readFileSync(m3file, 'utf8')).sceneGraph.nodes.length;
    await page.click('[data-map="map3"]');
    await page.waitForTimeout(1500);
    const r3 = await page.evaluate(() => { const g = window.__vp.env.graph; return { id: window.__studio.mapId, nodes: Object.keys(g.nodes || {}).length || (g.n && g.n.length) || 0 }; });
    ok(r3.id === 'map3' && r3.nodes === n3, `real Map_03: ${n3} nodes`, r3);
    await page.evaluate(() => window.__studio.undo());
  }
  // Map_04: button exists; when data/maps/map4/map4.json is embedded it is enabled and switching loads its graph
  const m4file = new URL('../../data/maps/map4/map4.json', import.meta.url);
  const has4 = fs.existsSync(m4file);
  ok(await page.evaluate(() => { const b = document.querySelector('[data-map="map4"]'); return !!b && b.textContent === 'Map_04'; }), 'Map_04 button present');
  ok(await page.evaluate(() => document.querySelector('[data-map="map4"]').disabled) === !has4, `Map_04 enabled iff bundle embedded (${has4})`);
  if (has4) {
    const n4 = JSON.parse(fs.readFileSync(m4file, 'utf8')).sceneGraph.nodes.length;
    await page.click('[data-map="map4"]');
    await page.waitForTimeout(1500);
    const r4 = await page.evaluate(() => { const g = window.__vp.env.graph; return { id: window.__studio.mapId, nodes: Object.keys(g.nodes || {}).length || (g.n && g.n.length) || 0 }; });
    ok(r4.id === 'map4' && r4.nodes === n4, `real Map_04: ${n4} nodes`, r4);
    await page.evaluate(() => window.__studio.undo());
  }
  const r = await page.evaluate(() => {
    const M = window.__studio;
    const lo = structuredClone(M.level.layout);
    lo.entryTrunk = lo.entryTrunk.map(([x, y, z]) => [x + 1000, y, z]);
    const env = window.__vp.env;
    window.__maps.registerMapBundle('map2', { id: 'map2', label: 'Map_02', sceneGraph: env.graph, models: [], materials: [], layout: lo });
    const e0 = lo.entryTrunk[0][0];
    return { e0 };
  });
  await page.click('[data-right="inspector"]'); await page.click('[data-right="map"]'); // re-render
  await page.waitForFunction(() => !document.querySelector('[data-map="map2"]').disabled, null, { timeout: 5000 });
  await page.click('[data-map="map2"]');
  const a = await page.evaluate(() => ({ id: window.__studio.mapId, x: window.__studio.level.layout.entryTrunk[0][0], proj: window.__studio.project.map }));
  ok(a.id === 'map2' && a.x === r.e0 && a.proj === 'map2', 'switch to Map_02 loads its layout', a);
  await page.evaluate(() => window.__studio.undo());
  const b = await page.evaluate(() => ({ id: window.__studio.mapId, x: window.__studio.level.layout.entryTrunk[0][0] }));
  ok(b.id === 'map1' && Math.abs(b.x - (r.e0 - 1000)) < 1e-6, 'undo returns to Map_01 layout', b);
  console.log(`map_tab_ui_test ok (${n})`);
} finally { await browser.close(); }
process.exit(0);
