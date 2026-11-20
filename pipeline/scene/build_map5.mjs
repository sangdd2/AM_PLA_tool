#!/usr/bin/env node
// Map_5 data builder (docs/MAP5.md). Same recipe as build_map3.mjs (thin driver over build_map2.mjs --scene Map5_Long --id map5), Map_1..3 data untouched.
// Differences: logs go to a Cableway (PACableway) instead of river -> net -> machine: river.collect mode 'cableway' (map5_river_block.mjs).
//   node pipeline/scene/build_map5.mjs [--step convert|models|graph|bundle|terrain|river|all]   then map5_flow.mjs, map5_introoutro.mjs
//   `convert` (not part of `all`: needs headless Edge) runs pipeline/assets/convert_models.mjs for the MAP5 jobs below + optimize_glb.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const SCENE = 'Assets/Scenes/Map5_Long.unity', OUT = path.join(ROOT, 'data/maps/map5');
const i = process.argv.indexOf('--step'), step = i > 0 ? process.argv[i + 1] : 'all';
const want = (s) => step === 'all' || step === s;
fs.mkdirSync(OUT, { recursive: true });

// MAP5 whole-FBX models Map_1..4 do not have. Appended to convert_models.mjs JOBS in a temporary copy (that file stays untouched).
const JOBS5 = [['m5_asset_m5', 'asset_M5'], ['m5_layout_level4', 'Layout_Level4'], ['m5_nav_map4', 'Nav_Map4'], ['m5_ropeway_cabin', 'Ropeway_Cabin_Machine'], ['m5_ropeway_cabin_break', 'Ropeway_Cabin_Machine_Break'],
  ['m5_bld_sawmill_m5', 'Building_Sawmill_M5'], ['m5_bld_sawmill_m5_break', 'Building_Sawmill_M5_Break'], ['m5_bld_debark_m5', 'Building_DebarkingYard_M5'], ['m5_bld_debark_m5_break', 'Building_DebarkingYard_M5_Break']];
if (step === 'convert') {
  const dir = path.join(ROOT, 'pipeline/assets'), tmp = path.join(dir, '.convert_map5.mjs');
  const anchor = "note: 'MAP4: Penguin.fbx (decor, 7 renderers in Map4_Long)' },";
  let src = fs.readFileSync(path.join(dir, 'convert_models.mjs'), 'utf8').split('C:/prj/LumberCity_Tool').join(UNITY).replace("channel: 'msedge'", process.env.CHROME_BIN ? `executablePath: ${JSON.stringify(process.env.CHROME_BIN)}` : "channel: 'msedge'"); // CHROME_BIN: Linux box without Edge
  if (!src.includes(anchor)) throw new Error('convert_models.mjs anchor not found');
  src = src.replace(anchor, anchor + '\n' + JOBS5.map(([id, f]) => `  { id: '${id}', src: '_Game/Art/Mesh/Lumber/${f}.fbx', cat: 'map5', note: 'MAP5: ${f}' },`).join('\n'));
  fs.writeFileSync(tmp, src);
  try { const ids = JOBS5.map((j) => j[0]); execFileSync(process.execPath, [tmp, '--only=' + ids.join(',')], { cwd: dir, stdio: 'inherit' }); execFileSync(process.execPath, [path.join(dir, 'optimize_glb.mjs'), ...ids], { cwd: dir, stdio: 'inherit' }); } finally { fs.rmSync(tmp, { force: true }); }
}
if (want('models')) {
  const rq = createRequire(path.join(ROOT, 'pipeline/assets/package.json'));
  const { NodeIO } = rq('@gltf-transform/core'), { EXTMeshoptCompression, KHRMeshQuantization } = rq('@gltf-transform/extensions'), { MeshoptDecoder } = rq('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const info = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/assets/convert_info.json'), 'utf8'));
  const guidOf = (r) => { const f = path.join(UNITY, r + '.meta'); const m = fs.existsSync(f) && /guid: ([0-9a-f]{32})/.exec(fs.readFileSync(f, 'utf8')); return m ? m[1] : null; };
  const out = [];
  for (const [id, v] of Object.entries(info)) {
    if (v.cat !== 'map5') continue;
    const file = path.join(ROOT, 'data/models', id + '.glb'), doc = await io.read(file);
    let tris = 0, verts = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'), idx = p.getIndices(); verts += pos.getCount(); tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3); }
    const unity = 'Assets/' + v.src;
    out.push({ id, cat: v.cat, unity, guid: guidOf(unity), note: v.note, file: `data/models/${id}.glb`, bytes: fs.statSync(file).size, meshCount: v.meshes.length, verts, tris, bounds: v.bounds, unitScaleFactor: v.unitScaleFactor, appliedScale: v.appliedScale, clips: v.animations });
  }
  // GLBs of Map_2..4 that Map_5 shares (entries copied, files read only); same-guid duplicates are dropped by build_map2's merged index
  const have = new Set(out.map((m) => m.id));
  for (const f of ['map2', 'map3', 'map4']) for (const m of JSON.parse(fs.readFileSync(path.join(ROOT, `data/maps/${f}/models_additions.json`), 'utf8'))) if (!have.has(m.id) && (f !== 'map2' || ['m2_toy', 'm2_tree_m2'].includes(m.id)) && !/carry_machine|conveyor_net_break/.test(m.id)) { out.push(m); have.add(m.id); }
  fs.writeFileSync(path.join(OUT, 'models_additions.json'), JSON.stringify(out, null, 1));
  console.log('models_additions', out.map((m) => m.id + ' ' + m.bytes).join(', '));
}
const b2 = (s) => execFileSync(process.execPath, [path.join(HERE, 'build_map2.mjs'), '--scene', SCENE, '--id', 'map5', '--step', s], { stdio: 'inherit', env: { ...process.env, LC_NESTED_ROOTS: '1' } });
if (want('graph')) b2('graph');
if (want('bundle')) { b2('materials'); b2('bundle'); }
if (want('terrain') || want('bundle')) { // M_Terrain_Lumber5 = Horus 4-detail terrain (mask T_Mask5, 2 toggles on: baked to one colour map); Warter 1 drawn by the toon water shader (no bank map)
  const { default: sharp } = await import(pathToFileURL(createRequire(path.join(ROOT, 'pipeline/assets/package.json')).resolve('sharp')).href);
  const WNEW = 'Warter 1 M5', NAME = 'M_Terrain_Lumber5', TEX = 'data/textures/t_terrain_lumber5_baked.webp';
  const txt = fs.readFileSync(path.join(UNITY, `Assets/_Game/Art/Material/Lumber/${NAME}.mat`), 'utf8');
  const col = (k) => { const m = new RegExp(String.raw`- ${k}: \{r: ([\d.e-]+), g: ([\d.e-]+), b: ([\d.e-]+)`).exec(txt); return m ? m.slice(1, 4).map(Number) : [1, 1, 1]; };
  const on = (i) => new RegExp(`- _Toggle${i}: 1`).test(txt);
  const maskPath = path.join(UNITY, 'Assets/_Game/Art/Texture/Lumber/T_Mask5.png');
  const maskGuid = /- _Mask:\s*\n\s*m_Texture: \{fileID: \d+, guid: (\w+)/.exec(txt)[1];
  if (!new RegExp('guid: ' + maskGuid).test(fs.readFileSync(maskPath + '.meta', 'utf8'))) throw new Error('mask guid is not T_Mask5.png');
  if (/- _(Base|Tex[1-4]):\s*\n\s*m_Texture: \{fileID: [1-9]/.test(txt)) throw new Error('detail textures need sampling');
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const S = 512, info = await sharp(maskPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(info.data, { raw: info.info }).resize(S, S, { kernel: 'lanczos3' }).raw().toBuffer();
  const base = col('_Color').map(lin), layers = [1, 2, 3].map((i) => ({ on: on(i), c: col('_Color' + i).map(lin) }));
  const o = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i++) { let c = base.slice(); layers.forEach((l, k) => { if (l.on) { const m = lin(small[i * 4 + k] / 255); c = c.map((v, j) => v + (l.c[j] - v) * m); } }); for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(srgb(c[j]) * 255); }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 85 }).toFile(path.join(ROOT, TEX));
  const f = path.join(OUT, 'map5.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.materials = b.materials.map((m) => (m.name === NAME ? { ...m, color: '#ffffff', texture: { unity: 'Assets/_Game/Art/Texture/Lumber/T_Mask5.png', tiling: [1, 1], offset: [0, 0], file: TEX, baked: 'terrain colour layers lerped by _Mask in linear space' }, shading: { ...m.shading, color: '#ffffff', map: true } }
    : m.name === 'Warter 1' ? { ...m, name: WNEW, shading: { ...m.shading, kind: 'water' } } : m)); // own name: the pack merge is first-wins by name, so a shared 'Warter 1' would take Map_3's bank map (white river)
  for (const nd of b.sceneGraph.nodes) if (nd.materials) nd.materials = nd.materials.map((x) => (x === 'Warter 1' ? WNEW : x));
  // Layout_Level4.fbx imports no materials (materialImportMode 0): a renderer the scene does not override (Plane.024) is Unity's Default-Material (white), not the glbMaterialMap fallback M_Color 3
  for (const nd of b.sceneGraph.nodes) if (nd.model === 'm5_layout_level4' && nd.materials) nd.materials = nd.materials.map((x) => (typeof x === 'string' && x.startsWith('fbx:') ? 'Default-Material' : x));
  b.textures = [...new Set([...(b.textures || []), TEX])];
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map5 terrain/water materials updated');
}
if (want('river') || want('bundle')) {
  const { buildRiverBlock } = await import(pathToFileURL(path.join(HERE, 'map5_river_block.mjs')).href);
  const { buildLogger2 } = await import(pathToFileURL(path.join(HERE, 'map3_logger2_block.mjs')).href); // 2nd logger: same components in Map5_Long
  const { applyMergePatch } = await import(pathToFileURL(path.join(ROOT, 'src/shared/project.js')).href);
  const f = path.join(OUT, 'map5.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  const gf = path.join(OUT, 'scene_graph.json');
  b.label = 'Map_5'; b.generated = 'pipeline/scene/build_map5.mjs'; b.river = buildRiverBlock(path.join(UNITY, SCENE), gf, UNITY, path.join(HERE, '.cache'));
  const l2 = buildLogger2(path.join(UNITY, SCENE), path.join(HERE, '.cache/raw_map5/data/level_default.json'));
  if (b.levelPatch) {
    b.levelPatch.river = b.river;
    // Map_5: tree->source routes are NOT extended to a riverPoint (the logger walks to the cableway throw points, river.collect.cableway)
    for (const s of b.levelPatch.truckSlots || []) if (s.yawOffset === undefined) s.yawOffset = 0;
    if (l2) {
      const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/lumbercity_default.project.json'), 'utf8')).base;
      const ids = new Set(l2.logger2.trees);
      b.levelPatch.trees = [...applyMergePatch(base.trees, b.levelPatch.trees).filter((t) => !ids.has(t.id)), ...l2.trees];
      b.levelPatch.logger2 = l2.logger2;
      const tag = (g) => {
        const set = (n, e) => { if (!n) return; n.kind = 'entity'; n.entity = e; n.layer = 'gameplay'; const st = [n.id]; while (st.length) { const x = st.pop(); for (const c of g.nodes) if (c.parentId === x) { c.layer = 'gameplay'; st.push(c.id); } } };
        set(g.nodes.find((n) => n.parentId === null && n.unityKey === l2.logger2.id), { kind: 'logger', id: l2.logger2.id });
        for (const t of l2.trees) set(g.nodes.find((n) => n.parentId === null && n.unityKey === t.id), { kind: 'tree', id: t.id });
      };
      tag(b.sceneGraph); const g = JSON.parse(fs.readFileSync(gf, 'utf8')); tag(g); fs.writeFileSync(gf, JSON.stringify(g));
      console.log('logger2', l2.logger2.id, 'trees', l2.logger2.trees.join(','));
    }
  }
  if (b.camera) b.camera.note = 'gameplay = the scene Main Camera (Map_1 convention); see docs/MAP5.md';
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map5.json river block written', Object.keys(b.river));
}

