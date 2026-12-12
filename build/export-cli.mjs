#!/usr/bin/env node
// Export playable HTML(s) from a project (ThoMoc project, schema lumbercity.project/2) or a level JSON (CONTRACTS_V2 §6, NETCORE docs/NETWORKS.md).
//
//   node build/export-cli.mjs <project.json|level.json> --variant <id> --network <id>|--all -o <dir|file>
//                             [--store-ios url] [--store-android url] [--store-default url] [--force] [--no-audio] [--env env.json]
//   node build/export-cli.mjs <project.json|level.json> [--all-variants] [--network generic|mraid|luna] [-o out.html | -o dir]
//                             [--zip] [--force] [--no-audio] [--preflight] [--env env.json]
//
// Networks (--network <id> | --all): one artifact per profile (html or zip) through src/export/networks; --all exports
// every paid network (PAID_IDS) into -o <dir> with SIZES.txt and one bundle zip. The report is printed: size, basis,
// % of limit, errors, warnings, verification tier. Exit 1 when a network's report has errors.
// Variants (--all-variants, the earlier --all): base + every variant into -o <dir> (default dist/export/); --zip also
// writes <dir>/<project>_<network>.zip. Level: one HTML. --preflight prints the preflight list and fails (exit 1) on errors.
// Exit 0 ok, 1 refused/failed, 2 usage.
import fs from 'node:fs';
import path from 'node:path';
import { exportPlayable, ExportError } from '../src/export/index.js';
import { exportVariants, zipExports, variantFileName } from '../src/export/variants.js';
import { preflight } from '../src/export/preflight.js';
import { exportNetwork, exportAllNetworks, PROFILE_IDS, PAID_IDS } from '../src/export/networks/index.js';
import { isProject } from '../src/shared/project.js';
import { mapEnv, mapIdOf, registerMapBundle } from '../src/shared/maps.js';
import { NOEL_ID, makeMap2Noel } from '../src/shared/map2_noel.js';
import { nodeExportDefaults } from './playable_bundle.mjs';
import { ROOT } from './pack.mjs';
import { loadGameplay } from '../src/games/loader.js';
await loadGameplay('airport'); // registers the airport gameplay + its view (the Studio loader does this lazily)

const USAGE = 'usage: node build/export-cli.mjs <project.json|level.json> [--variant <id>] [--network <id>|--all] [-o out] [--store-ios url] [--store-android url] [--store-default url] [--force] [--no-audio] [--env env.json] [--map data/maps/<id>/<id>.json] | [--all-variants] [--zip] [--preflight]';

function parseArgs(argv) {
  const o = { network: null, force: false, out: null, input: null, env: null, map: null, variant: null, allVariants: false, all: false,
    zip: false, audio: true, preflight: false, storeUrls: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--network') o.network = argv[++i];
    else if (a === '-o') o.out = argv[++i];
    else if (a === '--force') o.force = true;
    else if (a === '--env') o.env = argv[++i];
    else if (a === '--map') o.map = argv[++i];
    else if (a === '--variant') o.variant = argv[++i];
    else if (a === '--all') o.all = true;
    else if (a === '--all-variants') o.allVariants = true;
    else if (a === '--zip') o.zip = true;
    else if (a === '--no-audio') o.audio = false;
    else if (a === '--preflight') o.preflight = true;
    else if (a === '--store-ios') o.storeUrls.ios = argv[++i];
    else if (a === '--store-android') o.storeUrls.android = argv[++i];
    else if (a === '--store-default') o.storeUrls.default = argv[++i];
    else if (a.startsWith('-')) throw new Error(`unknown flag ${a}`);
    else if (!o.input) o.input = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  if (!o.input) throw new Error(USAGE);
  if (o.network && o.all) throw new Error('use either --network <id> or --all, not both');
  if (o.network && !PROFILE_IDS.includes(o.network)) throw new Error(`unknown network "${o.network}" (known: ${PROFILE_IDS.join(', ')})`);
  return o;
}

const mb = (n) => (n / 1048576).toFixed(3);
function printReport(file, r) {
  const sb = r.report.sizeBreakdown;
  console.log(`exported ${file}`);
  console.log(`  ${r.report.variantId || 'base'} · ${r.report.network} · ${r.bytes} bytes (${mb(r.bytes)} MB)`);
  console.log(`  runtime ${mb(sb.runtime)}, models ${mb(sb.packModels)}, textures ${mb(sb.packTextures)}, audio ${mb(sb.audio)}, env ${mb(sb.env)}, level ${mb(sb.level)}, ui ${mb(sb.ui)}, other ${mb(sb.packIndexAndMaterials + sb.boot + sb.shell)} MB`);
  console.log(`  models ${r.report.models.length}, textures ${r.report.textures.length}, sounds ${r.report.audio.ids.length}, issues ${JSON.stringify(r.report.issues)}`);
  for (const w of r.report.warnings) console.log(`  ${w}`);
}

function printNetwork(x) {
  const r = x.report;
  console.log(`  ${x.artifact.name} (${x.artifact.type}) ${x.artifact.bytes} bytes; basis ${r.limitBasis}: ${r.sizeBytes} of ${r.limitBytes} = ${r.pctOfLimit} %`);
  console.log(`  ok ${r.ok} · confidence ${r.confidence} · verified ${r.verified.tier} (${r.verified.checks} checks) · spec ${r.specChecked} · preview: ${r.previewTool}`);
  for (const f of [].concat(r.errors, r.warnings, r.info.filter((i) => i.code !== 'I_LEVEL_NOTE'))) console.log(`  [${f.severity}] ${f.code}: ${f.message_en}`);
}

let args;
try {
  args = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

try {
  const inPath = path.resolve(args.input);
  const input = JSON.parse(fs.readFileSync(inPath, 'utf8'));
  const defaults = nodeExportDefaults();
  if (args.env) defaults.env = JSON.parse(fs.readFileSync(path.resolve(args.env), 'utf8'));
  else if (defaults.env) { // MAP tab: --map <bundle>, else the bundle of the project's map (Map_01 = data/env.json, unchanged)
    const mid = mapIdOf(input);
    const srcId = mid === NOEL_ID ? 'map2' : mid; // Map_02_Noel is derived from the Map_02 bundle
    const mapFile = args.map || (mid !== 'map1' ? path.join(ROOT, `data/maps/${srcId}/${srcId}.json`) : null);
    if (mapFile) {
      if (!fs.existsSync(path.resolve(mapFile))) throw new Error(`map bundle not found: ${mapFile} (project map ${mid})`);
      let bundle = JSON.parse(fs.readFileSync(path.resolve(mapFile), 'utf8'));
      if (mid === NOEL_ID) bundle = makeMap2Noel(bundle);
      registerMapBundle(bundle.id, bundle);
      defaults.env = mapEnv(defaults.env, bundle.id);
    }
  }
  const base = path.basename(inPath).replace(/(\.project|\.lcproj)?\.json$/, '');
  const variantId = isProject(input) && args.variant && args.variant !== 'base' ? args.variant : null;
  let failed = 0;

  if (args.network || args.all) {
    const opts = { ...defaults, variantId, storeUrls: Object.keys(args.storeUrls).length ? args.storeUrls : undefined, force: args.force, audio: args.audio };
    if (args.all) {
      const dir = path.resolve(args.out || path.join(ROOT, 'dist', 'networks', base));
      fs.mkdirSync(dir, { recursive: true });
      const all = exportAllNetworks(input, { ...opts, networks: PAID_IDS });
      for (const r of all.results) {
        console.log(`[${r.network}]`);
        if (!r.result) {
          failed++;
          console.log(`  refused: ${r.error}`);
          continue;
        }
        const sub = path.join(dir, r.network);
        fs.mkdirSync(sub, { recursive: true });
        fs.writeFileSync(path.join(sub, r.result.artifact.name), r.result.artifact.data);
        printNetwork(r.result);
        if (!r.result.report.ok) failed++;
      }
      fs.writeFileSync(path.join(dir, 'SIZES.txt'), all.sizes.rows.map((row) => row.join('\t')).join('\n') + '\n');
      fs.writeFileSync(path.join(dir, all.bundle.name), all.bundle.data);
      console.log(`bundle ${path.join(dir, all.bundle.name)} (${all.bundle.bytes} bytes); sizes ${path.join(dir, 'SIZES.txt')}`);
    } else {
      const x = exportNetwork(input, { ...opts, network: args.network });
      const out = path.resolve(args.out || path.join(ROOT, 'dist', 'networks'));
      const isFile = /\.(html?|zip)$/i.test(out);
      const target = isFile ? out : path.join(out, x.artifact.name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, x.artifact.data);
      console.log(`exported ${target}`);
      printNetwork(x);
      if (!x.report.ok) failed++;
    }
  } else if (isProject(input) && args.allVariants) {
    const dir = path.resolve(args.out || path.join(ROOT, 'dist', 'export'));
    fs.mkdirSync(dir, { recursive: true });
    const list = exportVariants(input, { ...defaults, network: args.network || 'generic', force: args.force, audio: args.audio });
    for (const x of list) {
      if (x.error) { failed++; console.error(`${x.file}: export refused: ${x.error}`); continue; }
      const f = path.join(dir, x.file);
      fs.writeFileSync(f, x.html);
      printReport(f, x);
    }
    if (args.zip) {
      const z = zipExports(list);
      const zf = path.join(dir, variantFileName(input, null, args.network || 'generic').replace('_base_', '_').replace(/\.html$/, '.zip'));
      fs.writeFileSync(zf, z.bytes);
      console.log(`zip ${zf}: ${z.bytes.length} bytes, ${z.files.length} files`);
    }
  } else {
    const r = exportPlayable(input, { ...defaults, network: 'generic', variantId, force: args.force, audio: args.audio });
    const name = isProject(input) ? variantFileName(input, variantId, 'generic') : `${base}.generic.html`;
    const out = path.resolve(args.out || path.join(ROOT, 'dist', name));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, r.html);
    printReport(out, r);
    if (args.preflight) {
      const list = preflight(input, variantId, { ...defaults, network: 'generic', force: args.force, html: r.html });
      for (const i of list) console.log(`  [${i.severity}] ${i.code}: ${i.message_en}`);
      if (list.some((i) => i.severity === 'error')) failed++;
    }
  }
  if (failed) process.exit(1);
} catch (e) {
  if (e instanceof ExportError) {
    console.error(`export refused: ${e.message}`);
    for (const i of e.issues.filter((x) => x.severity === 'error')) console.error(`  ${i.code}: ${i.message}`);
  } else {
    console.error(`export failed: ${e.message}`);
  }
  process.exit(1);
}
