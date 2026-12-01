#!/usr/bin/env node
// Map_04 data builder (docs/MAP4.md): Assets/Scenes/Map8.unity -> data/maps/map4/map4.json (schema thomoc.map/1).
// Thin driver over the Map_01 pipeline scripts (env SCENE / OUT_DIR / GRAPH / OUT); Map_01 data/ files are never written
// (scene graph, layout, env go to data/maps/map4/; materials run in a scratch copy and only NEW entries are kept).
//   node tools/lane.mjs -- node pipeline/scene/build_map8.mjs [--step convert|graph|layout|materials|bundle|all]   (all = every step, in order)
// Needs headless Chrome/Edge for `convert` (BROWSER_PATH, see tools/browser.mjs). New GLBs land in data/models/m8_*.glb / m8x_*.glb.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const SCENE = 'Assets/Scenes/Map8.unity';
const OUT = path.join(ROOT, 'data/maps/map4');
const rel = (p) => path.relative(ROOT, p);
const step = process.argv.includes('--step') ? process.argv[process.argv.indexOf('--step') + 1] : 'all';
const want = (s) => step === 'all' || step === s;
fs.mkdirSync(OUT, { recursive: true });
const node = (args, env = {}, cwd = ROOT) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
// LC_NESTED_ROOTS: ParkingSlot.prefab's root is a nested Asset_Slot instance; without it the pads float at the origin (expand.mjs)
const env = { LAYOUT_MANAGED_GATES: '1', SCENE, OUT_DIR: rel(OUT), UNITY_ROOT: UNITY, LC_NESTED_ROOTS: '1' };
const readJ = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// FBX Map_01 has no GLB for (id, Assets/-relative source, category). m8x_* = same FBX as an existing model but another keep-list
// (the shipped GLB drops unused mesh nodes; Map5 draws nodes Map4 did not) -> `supplementOf`, only a fallback per node.
const JOBS = [
  ['m8_decor', '_Game/Art/Mesh/Assets_Map7.fbx', 'decor', 'Assets_Map7 (cliff island, water, waterfall, decor)'],
  ['m8_road', '_Game/Art/Mesh/Road_M6.fbx', 'road', 'Road_M6 road pieces'],
  ['m8_decor3', '_Game/Art/Mesh/Asset_Map_3.fbx', 'decor', 'Asset_Map_3 props'],
  ['m8_decor2', '_Game/Art/Mesh/Assets_Map_2.fbx', 'decor', 'Assets_Map_2 props'],
  ['m8_tool', '_Game/Art/Mesh/Tool_asset.fbx', 'props', 'Tool_asset'],
  ['m8_goat', '_Game/Animations/Goat/Goat.fbx', 'props', 'Goat'],
  ...[['gas', 'GasStation_M6'], ['paint', 'PaintShop_M6'], ['repair', 'RepairShop_M6'], ['repair0', 'RepairShop_M0']]
    .flatMap(([k, n]) => [[`m8_bld_${k}`, `_Game/Art/Mesh/Building_${n}.fbx`, 'building', n],
      [`m8_bld_${k}_break`, `_Game/Art/Mesh/Building_${n}_Break.fbx`, 'building', `${n} break`]]),
  ['m8_bld_gas0_break', '_Game/Art/Mesh/Building_GasStation_M0_Break.fbx', 'building', 'GasStation_M0 break'],
  ['m8x_pack', '_Game/Art/Mesh/Assets_pack.fbx', 'props', 'Assets_pack, Map8 keep-list', 'm4_pack'],
  ['m8x_slot', '_Game/Art/Mesh/Asset_Slot.fbx', 'gameplay', 'Asset_Slot, Map8 keep-list (break slot visuals)', 'm4_slot'],
];
const IDS = JOBS.map((j) => j[0]);

function convert() {
  const dir = path.join(ROOT, 'pipeline/assets'), tmp = path.join(dir, '.convert_map4.mjs');
  const anchor = "  { id: 'bld_cargo_break',";
  let src = fs.readFileSync(path.join(dir, 'convert_models.mjs'), 'utf8');
  if (!src.includes(anchor)) throw new Error('convert_models.mjs anchor not found');
  const add = JOBS.map(([id, f, cat, note]) => `  { id: '${id}', src: ${JSON.stringify(f)}, cat: 'map4', note: ${JSON.stringify('MAP4: ' + note)} },`).join('\n');
  fs.writeFileSync(tmp, src.replace(anchor, add + '\n' + anchor));
  try { node([tmp, '--only=' + IDS.join(',')], { UNITY_ROOT: UNITY }, dir); } finally { fs.rmSync(tmp, { force: true }); }
}
function optimize() { node([path.join(ROOT, 'pipeline/assets/optimize_glb.mjs'), ...IDS], { USED_REPORT: path.join(OUT, 'scene_graph_report.json') }, path.join(ROOT, 'pipeline/assets')); }

async function models() { // data/maps/map4/models_additions.json (same entry shape as data/models/index.json)
  const rq = createRequire(path.join(ROOT, 'pipeline/assets/package.json'));
  const { NodeIO } = rq('@gltf-transform/core'), { EXTMeshoptCompression, KHRMeshQuantization } = rq('@gltf-transform/extensions'), { MeshoptDecoder } = rq('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const info = readJ(path.join(ROOT, 'pipeline/assets/convert_info.json'));
  const guidOf = (r) => { const f = path.join(UNITY, r + '.meta'); const m = fs.existsSync(f) && /guid: ([0-9a-f]{32})/.exec(fs.readFileSync(f, 'utf8')); return m ? m[1] : null; };
  const out = [];
  for (const [id, , , , supOf] of JOBS) {
    const v = info[id], file = path.join(ROOT, 'data/models', id + '.glb');
    if (!v || !fs.existsSync(file)) throw new Error('not converted: ' + id);
    let tris = 0, verts = 0;
    for (const m of (await io.read(file)).getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'), idx = p.getIndices(); verts += pos.getCount(); tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3); }
    const unity = 'Assets/' + v.src;
    out.push({ id, cat: v.cat, unity, guid: guidOf(unity), note: v.note, file: `data/models/${id}.glb`, bytes: fs.statSync(file).size, meshCount: v.meshes.length, verts, tris,
      bounds: v.bounds, unitScaleFactor: v.unitScaleFactor, appliedScale: v.appliedScale, clips: v.animations, ...(supOf ? { supplementOf: supOf } : {}) });
  }
  fs.writeFileSync(path.join(OUT, 'models_additions.json'), JSON.stringify(out, null, 1));
}
const graph = () => node([path.join(HERE, 'build_scene_graph.mjs')], env);
const layout = () => node([path.join(HERE, 'airport_layout.mjs')], { LAYOUT_MANAGED_GATES: '1', SCENE, GRAPH: rel(path.join(OUT, 'scene_graph.json')), OUT: rel(path.join(OUT, 'layout.json')) });

// Materials: the Map_01 asset scripts write data/materials.json wholesale, so they run in a scratch copy fed with the Map8 graph;
// only materials Map_01 does not have (+ their textures) are kept: data/maps/map4/materials_additions.json, data/textures/<new>.webp.
const paintMats = () => readJ(path.join(OUT, 'layout.json')).gates.flatMap((g) => g.paint?.materialPaths || []);
function materials() {
  const W = path.join(os.tmpdir(), 'thomoc_map4_work');
  fs.rmSync(W, { recursive: true, force: true });
  for (const d of ['pipeline/assets', 'pipeline/scene', 'data/textures', 'data/models']) fs.mkdirSync(path.join(W, d), { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'pipeline/assets')).filter((n) => n.endsWith('.mjs'))) fs.copyFileSync(path.join(ROOT, 'pipeline/assets', f), path.join(W, 'pipeline/assets', f));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(W, 'node_modules'));
  fs.symlinkSync(path.join(ROOT, 'pipeline/assets/node_modules'), path.join(W, 'pipeline/assets/node_modules'));
  fs.copyFileSync(path.join(ROOT, 'data/models/index.json'), path.join(W, 'data/models/index.json'));
  fs.copyFileSync(path.join(OUT, 'scene_graph.json'), path.join(W, 'data/scene_graph.json'));
  // PaintShop materials (gate.paint.materialPaths) are used by no scene renderer: add them to the scratch report so scan_materials reads them
  const rep = readJ(path.join(OUT, 'scene_graph_report.json'));
  rep.materialPaths = [...new Set([...rep.materialPaths, ...paintMats().flat()])];
  fs.writeFileSync(path.join(W, 'pipeline/scene/scene_graph_report.json'), JSON.stringify(rep));
  const e = { UNITY_ROOT: UNITY };
  for (const s of ['scan_materials', 'convert_textures', 'material_shading']) node([path.join(W, `pipeline/assets/${s}.mjs`)], e, path.join(W, 'pipeline/assets'));
  const mine = readJ(path.join(W, 'data/materials.json')), base = readJ(path.join(ROOT, 'data/materials.json'));
  const have = new Set(base.materials.map((m) => m.name));
  const add = mine.materials.filter((m) => !have.has(m.name) && !String(m.name).startsWith('sprite:'));
  const sprites = readJ(path.join(OUT, 'materials_additions.json')); // sprite materials of the graph pass (build_scene_graph, OUT_DIR mode)
  // a texture that exists under the same name with other bytes (baked terrain colour) gets a map4 name; the material entry follows
  for (const m of [...add, ...sprites]) {
    const f = m.texture?.file, src = f && path.join(W, f), dst = f && path.join(ROOT, f);
    if (f && fs.existsSync(dst) && fs.existsSync(src) && !fs.readFileSync(src).equals(fs.readFileSync(dst))) { m.texture.file = f.replace(/\.webp$/, '_map4.webp'); fs.copyFileSync(src, path.join(ROOT, m.texture.file)); m.texture.srcFile = f; }
  }
  const texFiles = new Set([...add, ...sprites].map((m) => m.texture?.file).filter(Boolean));
  for (const f of texFiles) { const src = path.join(W, f.replace(/_map4\.webp$/, '.webp')), dst = path.join(ROOT, f); if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst); }
  const ti = path.join(ROOT, 'data/textures/index.json'), idx = readJ(ti), idxHave = new Set(idx.map((x) => x.file));
  const newIdx = readJ(path.join(W, 'data/textures/index.json')).filter((x) => texFiles.has(x.file) && !idxHave.has(x.file));
  if (newIdx.length) fs.writeFileSync(ti, JSON.stringify([...idx, ...newIdx], null, 1));
  fs.writeFileSync(path.join(OUT, 'materials_new.json'), JSON.stringify({ materials: add, glbMaterialMap: Object.fromEntries(Object.entries(mine.glbMaterialMap || {}).filter(([k]) => IDS.includes(k))) }, null, 1));
  console.log('materials: new', add.map((m) => m.name).join(', '), '| textures added', newIdx.length);
}

const LEVEL_PATCH = {"view": {"camera": {"gameplay": {"pos": [-160.5, 317.8, -168.6]}, "drag": {"minX": -220.5, "maxX": -100.5, "minY": -228.6, "maxY": -108.6}}, "layouts": {"portrait": {"focus": [28.1, 19.9], "orthoSize": 86}}}};
function bundle() { // data/maps/map4/map4.json = thomoc.map/1
  node([path.join(ROOT, 'pipeline/runtime/build_env.mjs')], { GRAPH: rel(path.join(OUT, 'scene_graph.json')), OUT: rel(path.join(OUT, 'env.json')) });
  const env2 = readJ(path.join(OUT, 'env.json')), env1 = readJ(path.join(ROOT, 'data/env.json'));
  const m1 = new Set(env1.models.map((m) => m.model)), mat1 = new Set(env1.materials);
  const mn = readJ(path.join(OUT, 'materials_new.json')), lay = readJ(path.join(OUT, 'layout.json'));
  const spr = readJ(path.join(OUT, 'materials_additions.json'));
  const paintNames = lay.gates.flatMap((g) => (g.paint?.materials || []).flat()); // PaintShop materials: not on any renderer, so not in env2.materials
  const newMats = [...new Set([...env2.materials, ...paintNames])].filter((m) => !mat1.has(m));
  const defs = [...mn.materials, ...spr].filter((m) => newMats.includes(m.name));
  const sprNames = new Set(spr.map((m) => m.name));
  const missing = [...newMats, ...env2.graph.materialNames.filter((m) => m.startsWith('sprite:') && !mat1.has(m))].filter((m) => !defs.some((d) => d.name === m) && !m.startsWith('fbx:'));
  const graphNodes = new Set(env2.graph.nodes.map((n) => n.i));
  // build_env.mjs drops models only hidden nodes use; Map_04 reveals inactive nodes at runtime (outro UnlockObject), so keep every referenced model
  const gm = readJ(path.join(OUT, 'scene_graph.json')).nodes.map((n) => n.model).filter((m) => m && !m.startsWith('builtin:') && m !== 'sprite');
  const mod2 = [...new Set([...env2.models.map((m) => m.model), ...gm])].sort();
  const dangling = [];
  const chk = (id, what) => { if (id && !graphNodes.has(id)) dangling.push(what + ' ' + id); };
  for (const s of lay.slots) { chk(s.node, 'slot ' + s.id); chk(s.lockedVisual, 'slot.locked ' + s.id); chk(s.unlockedVisual, 'slot.unlocked ' + s.id); }
  for (const g of lay.gates) { chk(g.fuelWorker?.node, 'gate.worker ' + g.id); chk(g.lockedVisual, 'gate.locked ' + g.id); chk(g.unlockedVisual, 'gate.unlocked ' + g.id); }
  chk(lay.planes?.template?.node, 'plane template');
  const bundleObj = {
    schema: 'thomoc.map/1', id: 'map4', label: 'Map_04',
    sceneGraph: env2.graph,
    models: mod2.filter((m) => !m1.has(m)).map((m) => ({ id: m })),
    materials: newMats,
    layout: lay,
    sourceScene: SCENE,
    // Map8 keeps Map8's own camera, which may cut off slots/gates in portrait: move the gameplay camera so the 4 slots + 4 gates fit (QA, docs/MAP4.md)
    levelPatch: LEVEL_PATCH,
    // extras (CORE may ignore): definitions of the new materials (data/materials.json entry shape), GLB index entries, textures they reference
    materialDefs: defs, glbMaterialMap: mn.glbMaterialMap,
    modelDefs: readJ(path.join(OUT, 'models_additions.json')).filter((m) => mod2.includes(m.id)),
    textures: [...new Set(defs.map((m) => m.texture?.file).filter(Boolean))],
  };
  fs.writeFileSync(path.join(OUT, 'map4.json'), JSON.stringify(bundleObj));
  console.log(`map4.json ${fs.statSync(path.join(OUT, 'map4.json')).size} bytes: ${env2.graph.nodes.length} nodes, models +${bundleObj.models.length}, materials +${newMats.length} (sprites ${[...sprNames].length})`);
  if (missing.length) console.warn('WARN materials without a definition:', missing.join(', '));
  if (dangling.length) console.warn('WARN layout nodes missing from the graph:', dangling.join('; '));
}

if (want('convert')) { convert(); }
if (want('models')) await models();
if (want('graph')) {
  graph();                                     // pass 1 (keep-list source)
  if (step === 'all') { optimize(); await models(); graph(); } // optimize with Map5 usedNodes, then pass 2 with the final GLB nodes
}
if (want('optimize') && step === 'optimize') optimize();
if (want('layout')) layout();
if (want('materials')) materials();
if (want('bundle')) bundle();
