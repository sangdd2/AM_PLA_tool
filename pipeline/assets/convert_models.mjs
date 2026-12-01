// FBX -> GLB converter (re-runnable). Runs three.js FBXLoader + GLTFExporter inside headless Microsoft Edge
// via playwright-core (no browser download). Reads Unity sources read-only from C:/prj/LumberCity_Tool/Assets.
//
// Usage (from pipeline/assets):
//   node convert_models.mjs            -> writes ../../data/models/*.glb and ../../pipeline/assets/convert_info.json
//   node convert_models.mjs --probe    -> prints FBX units/bounds/clips only (no GLB written)
//   node convert_models.mjs --only=wood_logs,logger
//
// Unit handling: Unity imports FBX with useFileUnits=1, globalScale=1, useFileScale=1, bakeAxisConversion=0.
// => Unity size in meters = FBX vertices * (UnitScaleFactor / 100)  (FBX cm -> m).
//    three.js FBXLoader applies the Z-up rotation itself (UpAxis==2) and stores UnitScaleFactor in userData;
//    this script applies the factor on the wrapper node named after the job (appliedScale in info).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { buildGuidIndex } from './guid_index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const ASSETS = path.resolve(ROOT, 'Assets');
const OUT_MODELS = path.resolve(HERE, '../../data/models');
const args = new Set(process.argv.slice(2));
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null;
const PROBE = args.has('--probe');

// Job table. "glb" jobs export geometry; "clips" jobs only report animation clips (no geometry shipped).
// Paths are relative to Assets/. Duplicate content (3D/Assets_Map.fbx == _Game/Art/Mesh/Assets_Map.fbx, same md5)
// is converted once under the canonical id.
// ThoMoc Map4 (airport) jobs: every FBX a visible or gameplay-toggled renderer of Assets/Scenes/Map4.unity uses
// (from pipeline/scene/scene_graph_report.json "FBX not converted"); the inactive Map_3 root is excluded (docs/ASSETS.md).
const JOBS = [
  { id: 'm4_ground', src: '_Game/Art/Mesh/TestMap4.fbx', cat: 'ground', note: 'Airport ground, runway, terrain blocks, water (Asset_Map4/TestMap4)' },
  { id: 'm4_road', src: '_Game/Art/Mesh/Road.fbx', cat: 'ground', note: 'Taxiway road strips' },
  { id: 'm4_road_text', src: '_Game/Art/Mesh/RoadTest.fbx', cat: 'ground', note: 'Asset_Map4/Text (runway lettering)' },
  { id: 'm4_decor', src: '_Game/Art/Mesh/Assets_Map4.fbx', cat: 'decor', note: 'M4_* decor prefabs: trees, rocks, fences, buoys, boats, lighthouses, umbrellas...' },
  { id: 'm4_pack', src: '_Game/Art/Mesh/Assets_pack.fbx', cat: 'props', note: 'Slot lock rubble, building props, worker hand equipment' },
  { id: 'm4_slot', src: '_Game/Art/Mesh/Asset_Slot.fbx', cat: 'gameplay', note: 'Parking slot / gas slot pad (Asset_Slot)' },
  { id: 'plane_01', src: 'Art/3d/Plane_01.fbx', cat: 'gameplay', note: 'Plane (Bot_1.prefab = PAPlaneManager.planePrefabs[0]); nodes plane_01 + fan' },
  { id: 'plane_02', src: 'Art/3d/Plane_02.fbx', cat: 'gameplay', note: 'Bot_2 plane model; body and propeller' },
  { id: 'plane_05', src: 'Art/3d/Plane_05.fbx', cat: 'gameplay', note: 'Bot_3 plane model' },
  { id: 'plane_05b', src: 'Art/3d/Plane_05 1.fbx', cat: 'gameplay', note: 'Bot_3 plane model (reworked 2026-12-01, Bot_3.prefab)' },
  { id: 'worker', src: '_Game/Animations/MC_Worker/MC_Worker.fbx', cat: 'character', note: 'Fuel attendant (Worker.prefab, skinned); clips baked by worker_clips.mjs' },
  { id: 'scissor_up', src: '_Game/Animations/MC_Worker/Scissor_Up.fbx', cat: 'gameplay', note: 'Scissor lift / fuel truck at the gas slots' },
  { id: 'flag_fish', src: '_Game/Animations/FlagFish/FlagFishWind.fbx', cat: 'decor', note: 'Fish wind-sock flag' },
  { id: 'bld_gas', src: '_Game/Art/Mesh/Building_GasStation_M3.fbx', cat: 'building', note: 'Gas station (gates live here)' },
  { id: 'bld_gas_break', src: '_Game/Art/Mesh/Building_GasStation_M3_Break.fbx', cat: 'building', note: 'Gas station locked/break visual' },
  { id: 'bld_wash', src: '_Game/Art/Mesh/Building_AircraftWash_M3.fbx', cat: 'building', note: 'Aircraft wash' },
  { id: 'bld_wash_building', src: '_Game/Art/Mesh/Building_AircraftWash_Building_M3.fbx', cat: 'building', note: 'Aircraft wash building' },
  { id: 'bld_wash_break', src: '_Game/Art/Mesh/Building_AircraftWash_M3_Break.fbx', cat: 'building', note: 'Aircraft wash break' },
  { id: 'bld_post', src: '_Game/Art/Mesh/Building_PostOffice_M3.fbx', cat: 'building', note: 'Post office' },
  { id: 'bld_post_break', src: '_Game/Art/Mesh/Building_PostOffice_M3_Break.fbx', cat: 'building', note: 'Post office break' },
  { id: 'bld_paint', src: '_Game/Art/Mesh/Building_PaintShop_M3.fbx', cat: 'building', note: 'Paint shop' },
  { id: 'bld_paint_break', src: '_Game/Art/Mesh/Building_PaintShop_M3_Break.fbx', cat: 'building', note: 'Paint shop break' },
  { id: 'bld_food', src: '_Game/Art/Mesh/Building_FoodStore_M3.fbx', cat: 'building', note: 'Food store' },
  { id: 'bld_food_break', src: '_Game/Art/Mesh/Building_FoodStore_M3_Break.fbx', cat: 'building', note: 'Food store break' },
  { id: 'bld_cargo', src: '_Game/Art/Mesh/Building_CargoTerminal_M3.fbx', cat: 'building', note: 'Cargo terminal' },
  { id: 'bld_cargo_break', src: '_Game/Art/Mesh/Building_CargoTerminal_M3_Break.fbx', cat: 'building', note: 'Cargo terminal break' },
];

// ---------- static server ----------
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.fbx': 'application/octet-stream', '.obj': 'text/plain' };
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = null;
      if (u === '/' || u === '/converter.html') file = path.join(HERE, 'converter.html');
      else if (u === '/converter.mjs') file = path.join(HERE, 'converter.mjs');
      else if (u.startsWith('/lib/three/')) file = path.join(HERE, 'node_modules/three', u.slice('/lib/three/'.length));
      else if (u.startsWith('/src/')) {
        const p = path.resolve(ASSETS, u.slice('/src/'.length));
        if (p.startsWith(ASSETS + path.sep)) file = p; // read-only: GET only
      }
      if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// Animation clip FBX files: resolve GUID from the controller-referenced clip GUIDs (see index step).
function unityUrl(rel, port) {
  return `http://127.0.0.1:${port}/src/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

async function main() {
  const srv = await startServer();
  const port = srv.address().port;
  const { findBrowser } = await import('../../tools/browser.mjs');
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.goto(`http://127.0.0.1:${port}/converter.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });

  fs.mkdirSync(OUT_MODELS, { recursive: true });
  // --only merges into convert_info.json (a subset run must not drop the other entries that build_index needs)
  const infoAll = ONLY && !PROBE && fs.existsSync(path.join(HERE, 'convert_info.json')) ? JSON.parse(fs.readFileSync(path.join(HERE, 'convert_info.json'), 'utf8')) : {};
  const log = [];
  for (const job of JOBS) {
    if (ONLY && !ONLY.has(job.id)) continue;
    const url = unityUrl(job.src, port);
    if (!fs.existsSync(path.join(ASSETS, job.src))) { log.push(`MISSING ${job.src}`); continue; }
    const t0 = Date.now();
    let res;
    try {
      // ModelImporter globalScale (Plane_01.fbx: 1.7) multiplies the file-unit scale, like Unity's import
      const globalScale = Number((/globalScale: ([\d.]+)/.exec(fs.readFileSync(path.join(ASSETS, job.src) + '.meta', 'utf8')) || [])[1] || 1);
      res = await page.evaluate(([u, o]) => window.convertFbx(u, o), [url, { unitMode: 'unity', globalScale, rootName: job.id, skipGlb: PROBE || job.mode === 'clips' }])
        .catch((e) => ({ err: e.message }));
    } catch (e) {
      res = { err: e.message };
    }
    if (res.err) { log.push(`ERROR ${job.id}: ${res.err}`); continue; }
    const info = { ...res.info, id: job.id, src: job.src, cat: job.cat, note: job.note, mode: job.mode || 'glb' };
    infoAll[job.id] = info;
    if (!PROBE && res.glb && job.mode !== 'clips') {
      const out = path.join(OUT_MODELS, job.id + '.glb');
      fs.writeFileSync(out, Buffer.from(res.glb, 'base64'));
      info.outBytes = fs.statSync(out).size;
    }
    log.push(`${job.id.padEnd(28)} ${String(info.meshes.length).padStart(3)} meshes  unit=${info.unitScaleFactor}  scale=${info.appliedScale}  size=${info.bounds.size.map((v) => v.toFixed(2)).join('x')}  anims=${info.animations.length}  ${info.outBytes ?? ''}  ${Date.now() - t0}ms`);
  }
  await browser.close();
  srv.close();
  fs.writeFileSync(path.join(HERE, PROBE ? 'probe_info.json' : 'convert_info.json'), JSON.stringify(infoAll, null, 1));
  console.log(log.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
