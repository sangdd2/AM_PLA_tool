// exportPlayable (node side, CONTRACTS_V2 §6): per-variant determinism, variants differ (level + theme), payload
// round trip, no external references, audio when asked, used-only models/UI (FIDELITY R3), size limit, network
// profiles, refusal of broken levels, plain (uncompressed) layout, exportVariants + zip.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportPlayable, ExportError, SIZE_BUDGET_BYTES } from '../../src/export/index.js';
import { exportVariants, zipExports } from '../../src/export/variants.js';
import { decodeContainer } from '../../src/export/container.js';
import { shipIntroOutro } from '../../src/shared/introoutro.js'; // INTROOUTRO
import '../../src/runtime/sequence_presets.js'; // INTROOUTRO: built-in presets
import { scanExternal, pageTexts } from '../../src/export/preflight.js';
import { normalizeLevel, defaultLevel } from '../../src/shared/index.js';
import { resolveVariant } from '../../src/shared/project.js';
import { usedClips } from '../../src/shared/audio.js';
import { nodeExportDefaults } from '../../build/playable_bundle.mjs';
import { ROOT } from '../../build/pack.mjs';
import { mappedMaterialNames, ALWAYS_KEEP_MATERIALS } from '../../src/export/pack.js';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

// Test limit (NOTES.md "Export size"): measured 1,827,0xx bytes (1.74 MiB) per variant with all 12 sounds;
// 2.5 MiB leaves ~0.75 MiB for models/textures/UI that variants add, and stays under the 4.0 MiB budget / 5 MB caps.
const TEST_LIMIT = 2.5 * 1024 * 1024;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
// a variant with another theme + scene changes (added node)
// project-owned theme (bold + the lumber icon on the money pill: an image the runtime does not bundle)
const bold = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/themes/lumber_bold.json'), 'utf8'));
project.themes = { ...(project.themes || {}), bold_custom: { ...bold, id: 'bold_custom', name: 'Bold custom', components: { ...bold.components, 'hud.money': { ...bold.components['hud.money'], icon: { ...bold.components['hud.money'].icon, image: 'emoji_angry' } } } } };
project.variants.push({ id: 'bold', name: 'Bold', color: '#ffb41f', patch: {
  ui: { theme: 'bold_custom' }, params: { startingCash: 55 },
  addedNodes: [{ id: 'added.1', name: 'Cargo 1', model: 'bld_cargo', parentId: null, pos: [-20, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] }],
} });
const defaults = nodeExportDefaults();
const parts = (html) => Object.fromEntries([...html.matchAll(/<script id="lc-z-([a-z]+)" type="application\/octet-stream">([^<]*)<\/script>/g)].map((m) => [m[1], decodeContainer(m[2])]));
const mediaOf = (html) => JSON.parse(html.slice(html.indexOf('window.__LC_MEDIA__=') + 20, html.indexOf(';</' + 'script>', html.indexOf('window.__LC_MEDIA__='))));

// 1. per-variant determinism, size, round trip, no external refs
const out = {};
for (const v of [null, 'nhanh', 'bold']) {
  const a = exportPlayable(project, { ...defaults, variantId: v });
  const b = exportPlayable(project, { ...defaults, variantId: v });
  ok(a.html === b.html, `${v}: export is not deterministic`);
  ok(a.bytes === Buffer.byteLength(a.html), `${v}: bytes does not match html length`);
  ok(a.bytes < TEST_LIMIT, `${v}: ${a.bytes} bytes, over the ${TEST_LIMIT} test limit`);
  ok(a.bytes < SIZE_BUDGET_BYTES, `${v}: over the size budget`);
  const p = parts(a.html);
  ok(['meta', 'level', 'env', 'models', 'runtime'].every((k) => p[k]), `${v}: payload parts missing`);
  ok(JSON.stringify(p.level.json) === JSON.stringify(shipIntroOutro(normalizeLevel(resolveVariant(project, v)))), `${v}: level in the page is not the resolved variant`); // INTROOUTRO: + the active intro/outro preset materialised
  ok(Object.keys(p.models.blobs).sort().join() === [...a.report.models].sort().join(), `${v}: models in the page != report`);
  const ext = scanExternal(a.html, []);
  ok(ext.refs.length === 0, `${v}: external references ${JSON.stringify(ext.refs.slice(0, 3))}`);
  ok(!/<script[^>]+src=|<link\b|<img\b[^>]*src=\s*["']?https?:|url\(\s*['"]?https?:/i.test(pageTexts(a.html).map((t) => t.text).join('\n')), `${v}: remote load in page`);
  out[v || 'base'] = a;
  const sb = { ...a.report.sizeBreakdown };
  delete sb.uncompressed;
  console.log(`${v || 'base'}: ${a.bytes} bytes (${(a.bytes / 1048576).toFixed(3)} MiB) ${JSON.stringify(sb)} models=${a.report.models.length} textures=${a.report.textures.length} sounds=${a.report.audio.ids.length} ui+${a.report.uiImages.added.length}`);
}

// 2. variants differ meaningfully: level data and theme
{
  const L = (v) => parts(out[v].html).level.json;
  ok(L('nhanh').params.planeSpawnInterval !== L('base').params.planeSpawnInterval, 'nhanh level data equals base');
  ok(out.bold.report.theme.id === 'bold_custom' && out.bold.report.theme.own && out.base.report.theme.id === 'lumber_classic', 'theme not switched by the variant');
  ok(out.bold.report.uiImages.used.join() !== out.base.report.uiImages.used.join(), 'bold theme uses the same UI images as classic');
  ok(parts(out.bold.html).meta.json.themes.bold_custom && parts(out.base.html).meta.json.themes === null, 'project theme not shipped');
  ok(out.bold.report.uiImages.added.includes('emoji_angry'), 'emoji_angry not added');
  for (const id of out.bold.report.uiImages.added) ok(mediaOf(out.bold.html).ui.data[id], `UI image ${id} not embedded`);
  ok(out.bold.report.uiImages.missing.length === 0, `missing UI images ${out.bold.report.uiImages.missing}`);
  // Every airport variant needs all three pooled plane prefabs and the worker.
  ok(out.bold.report.models.includes('bld_cargo'), 'added node model bld_cargo not shipped');
  for (const variant of Object.values(out)) {
    ok(['plane_01', 'plane_02', 'plane_05b', 'worker'].every((m) => variant.report.models.includes(m)), 'airport actor models not shipped');
  }
}

// 3. audio: included by default (used sounds only), excluded when not asked; OGG listed for the iOS warning
{
  const m = mediaOf(out.base.html);
  // AUDIO (docs/AUDIO.md §5): exactly the clips the enabled events + bgm reference (Unity defaults: 7 clips + bgm)
  const wantClips = usedClips(normalizeLevel(resolveVariant(project, null))).all;
  ok(m.audio && Object.keys(m.audio.sounds).sort().join() === wantClips.join() && out.base.report.audio.ids.join() === wantClips.join() && wantClips.length >= 5, 'audio not embedded');
  ok(out.base.report.audio.ogg.length > 0 || Object.values(m.audio.sounds).every((s) => s.mime !== 'audio/ogg'), 'OGG list wrong');
  const silent = exportPlayable(project, { ...defaults, audio: false });
  ok(mediaOf(silent.html).audio === null && silent.bytes < out.base.bytes - 50000, 'audio:false still embeds audio');
  const noMusic = structuredClone(project);
  // AUDIO: level.audio.music is the music bus (juice.audio is only the legacy source normalizeLevel migrates)
  noMusic.base.audio = { ...(noMusic.base.audio || {}), music: 0 };
  ok(!exportPlayable(noMusic, { ...defaults }).report.audio.ids.includes('bgm'), 'music 0 still ships bgm');
  const legacy = structuredClone(project);
  delete legacy.base.audio;
  legacy.base.juice = { ...(legacy.base.juice || {}), audio: { master: 1, sfx: 1, music: 0 } };
  ok(!exportPlayable(legacy, { ...defaults }).report.audio.ids.includes('bgm'), 'legacy juice.audio.music 0 (no level.audio) still ships bgm');
  console.log(`audio: ${out.base.report.audio.ids.length} sounds, ${out.base.report.sizeBreakdown.audio} bytes; without audio ${silent.bytes} bytes`);
}

// 4. material pruning (ASSETS R3): every texture of every mapped material of every included model is embedded
{
  const r = out.base;
  const src = defaults.assets;
  const meta = parts(r.html).meta.json.pack;
  const tex = mediaOf(r.html).textures;
  ok(meta.materials.glbMaterialMap && meta.materials.glbFlatNodes, 'glbMaterialMap / glbFlatNodes not shipped');
  const byName = new Map();
  for (const m of src.materials.materials) (byName.get(m.name) || byName.set(m.name, []).get(m.name)).push(m);
  let links = 0;
  for (const id of r.report.models) {
    for (const name of mappedMaterialNames(id, src.models[id], src.materials)) {
      ok(r.report.materials.includes(name), `model ${id}: mapped material "${name}" pruned`);
      for (const m of byName.get(name) || []) {
        if (!m.texture || !m.texture.file || !src.textures[m.texture.file]) continue;
        ok(tex[m.texture.file], `model ${id}: texture ${m.texture.file} of "${name}" not embedded`);
        links++;
      }
    }
  }
  for (const name of ALWAYS_KEEP_MATERIALS) ok(r.report.materials.includes(name), `${name} pruned`);
  console.log(`textures: ${r.report.textures.length} embedded, ${links} material->texture links checked`);
}

// 5. network profiles, level input, plain layout
for (const network of ['generic', 'mraid', 'luna']) {
  const r = exportPlayable(project, { ...defaults, network });
  ok(r.html.includes(`window.__NETWORK__={"id":"${network}"}`), `${network} profile not in page`);
}
{
  const studioLevel = defaultLevel(); // a bare airport level (no project)
  ok(exportPlayable(studioLevel, { ...defaults, force: true }).bytes > 0, 'level input failed');
  const plain = exportPlayable(project, { ...defaults, compress: false });
  ok(plain.html.includes('window.__LEVEL__=') && !plain.html.includes('lc-z-'), 'plain layout wrong');
  console.log(`plain (compress:false) ${plain.bytes} bytes vs compressed ${out.base.bytes}`);
}

// 6. broken level refused without force
{
  const broken = structuredClone(project);
  broken.base.params.rewardPerPlane = 0; // airport.param.reward (error)
  assert.throws(() => exportPlayable(broken, { ...defaults }), (e) => e instanceof ExportError, 'broken level was not refused');
  checks++;
}

// 7. exportVariants + zip (deterministic)
{
  const list = exportVariants(project, { ...defaults, variantIds: [null, 'nhanh'] });
  ok(list.length === 2 && list.every((x) => x.html && !x.error), 'exportVariants failed');
  ok(list[0].html === out.base.html && list[1].html === out.nhanh.html, 'exportVariants differs from exportPlayable');
  const z1 = zipExports(list), z2 = zipExports(list);
  ok(Buffer.compare(Buffer.from(z1.bytes), Buffer.from(z2.bytes)) === 0, 'zip not deterministic');
  ok(z1.files.includes('report.json') && z1.files.length === 3, 'zip content');
  console.log(`zip of 2 variants: ${z1.bytes.length} bytes`);
}

console.log(`export_test ok (${checks} checks)`);
