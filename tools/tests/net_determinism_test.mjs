// Determinism across the browser (studio) and node builds (NETUI request). The studio bundle embeds the same inputs as
// node: the runtime and boot strings (buildPlayableRuntime / buildBootJs), the full asset pack (buildPack({full:true}),
// serialised as the studio's module source does: zlib + base64, parsed back), data/env.json and the media JSON. This test
// rebuilds those browser-side inputs in node and asserts that exportNetwork gives the same bytes (sha256) for every
// network that matters, on the same project, variant and store URLs. A difference here means the browser and node
// paths diverge in code or in the inputs they embed; a difference between two PROJECTS is not a path difference
// (report.inputs names the content that differs).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { zlibSync, unzlibSync } from 'fflate';
import { exportNetwork } from '../../src/export/networks/index.js';
import { nodeExportDefaults, buildPlayableRuntime, buildBootJs, readMedia } from '../../build/playable_bundle.mjs';
import { buildPack } from '../../build/pack.mjs';
import { ROOT } from '../../build/pack.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8'));
const STORES = { ios: 'https://apps.apple.com/app/id1234567', android: 'https://play.google.com/store/apps/details?id=com.example.lumber' };
const sha = (u8) => crypto.createHash('sha256').update(u8).digest('hex');

// the studio's module source for the pack (build/build.mjs packModuleSource, non-fast): zlib level 9 + base64
function embeddedPack() {
  const json = JSON.stringify(buildPack({ full: true }).pack);
  const b64 = Buffer.from(zlibSync(Buffer.from(json, 'utf8'), { level: 9 })).toString('base64');
  return JSON.parse(Buffer.from(unzlibSync(Buffer.from(b64, 'base64'))).toString('utf8'));
}

const nodeDefaults = nodeExportDefaults();
const media = readMedia();
const browserDefaults = {
  assets: embeddedPack(),
  runtimeJs: buildPlayableRuntime({ minify: true }),
  bootJs: buildBootJs({ minify: true }),
  env: JSON.parse(fs.readFileSync(path.join(ROOT, 'data/env.json'), 'utf8')),
  audioAssets: media.audio,
  uiAssets: media.ui,
};

let checks = 0;
const cases = [
  { network: 'facebook', variantId: 'nhanh' },
  { network: 'google', variantId: null },
  { network: 'mintegral_zip', variantId: 'nhanh' },
  { network: 'tiktok', variantId: null },
];
for (const c of cases) {
  const opts = { ...c, storeUrls: STORES, themes: project.themes };
  const a = exportNetwork(project, { ...opts, ...nodeDefaults });
  const b = exportNetwork(project, { ...opts, ...browserDefaults });
  assert.equal(sha(b.artifact.data), sha(a.artifact.data), `${c.network}/${c.variantId}: browser and node bytes differ`);
  assert.equal(b.artifact.bytes, a.artifact.bytes, `${c.network}: sizes differ`);
  assert.deepEqual(b.report.parts, a.report.parts, `${c.network}: parts differ`);
  // a second node run is also identical (no hidden state between calls)
  const again = exportNetwork(project, { ...opts, ...nodeDefaults });
  assert.equal(sha(again.artifact.data), sha(a.artifact.data), `${c.network}: node run is not repeatable`);
  checks += 3;
  console.log(`  identical ${c.network}/${c.variantId ?? 'base'}: ${a.artifact.type} ${a.artifact.bytes} B sha ${sha(a.artifact.data).slice(0, 16)}`);
}
console.log(`net determinism: ${cases.length} network/variant pairs byte-identical in browser and node paths, ${checks} checks`);
