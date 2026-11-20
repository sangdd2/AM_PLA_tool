#!/usr/bin/env node
// Map_3 data builder (docs/MAP3.md). Thin driver over build_map2.mjs (scene/id are parameters there; Map_1/Map_2 data are never touched):
//   1. models_additions.json = the 'map3' GLBs of convert_info.json + the Map_2 whole-FBX GLBs Map_3 also uses (m2_toy)
//   2. build_map2.mjs --scene Map3_Long --id map3 for steps graph, materials, bundle, terrain
//   3. label/notes fixed + `river` block (river_block.mjs) written into data/maps/map3/map3.json
//   node pipeline/scene/build_map3.mjs [--step models|graph|bundle|river|all]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const SCENE = 'Assets/Scenes/Map3_Long.unity', OUT = path.join(ROOT, 'data/maps/map3');
const i = process.argv.indexOf('--step'), step = i > 0 ? process.argv[i + 1] : 'all';
const want = (s) => step === 'all' || step === s;
fs.mkdirSync(OUT, { recursive: true });

if (want('models')) {
  const rq = createRequire(path.join(ROOT, 'pipeline/assets/package.json'));
  const { NodeIO } = rq('@gltf-transform/core'), { EXTMeshoptCompression, KHRMeshQuantization } = rq('@gltf-transform/extensions'), { MeshoptDecoder } = rq('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const info = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/assets/convert_info.json'), 'utf8'));
  const guidOf = (r) => { const f = path.join(UNITY, r + '.meta'); const m = fs.existsSync(f) && /guid: ([0-9a-f]{32})/.exec(fs.readFileSync(f, 'utf8')); return m ? m[1] : null; };
  const out = [];
  for (const [id, v] of Object.entries(info)) {
    if (v.cat !== 'map3') continue;
    const file = path.join(ROOT, 'data/models', id + '.glb'), doc = await io.read(file);
    let tris = 0, verts = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'), idx = p.getIndices(); verts += pos.getCount(); tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3); }
    const unity = 'Assets/' + v.src;
    out.push({ id, cat: v.cat, unity, guid: guidOf(unity), note: v.note, file: `data/models/${id}.glb`, bytes: fs.statSync(file).size, meshCount: v.meshes.length, verts, tris, bounds: v.bounds, unitScaleFactor: v.unitScaleFactor, appliedScale: v.appliedScale, clips: v.animations });
  }
  const m2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/map2/models_additions.json'), 'utf8')); // Map_2 GLBs shared with Map_3 (read only)
  for (const m of m2) if (m.id === 'm2_toy') out.push(m);
  fs.writeFileSync(path.join(OUT, 'models_additions.json'), JSON.stringify(out, null, 1));
  console.log('models_additions', out.map((m) => m.id + ' ' + m.bytes).join(', '));
}
const b2 = (s) => execFileSync(process.execPath, [path.join(HERE, 'build_map2.mjs'), '--scene', SCENE, '--id', 'map3', '--step', s], { stdio: 'inherit' });
if (want('graph')) b2('graph');
if (want('bundle')) { b2('materials'); b2('bundle'); b2('terrain'); } // build_map2 'terrain' only touches Map_2 names (no-op here); map3 terrain below
if (want('terrain') || want('bundle')) { // M_Terrain_Lumber3 = Horus 4-detail terrain (same bake as build_map2 terrain step, mask T_Mask3); Warter 1 drawn by the toon water shader (no bank map)
  const { default: sharp } = await import(pathToFileURL(createRequire(path.join(ROOT, 'pipeline/assets/package.json')).resolve('sharp')).href);
  const NAME = 'M_Terrain_Lumber3', TEX = 'data/textures/t_terrain_lumber3_baked.webp';
  const txt = fs.readFileSync(path.join(UNITY, `Assets/_Game/Art/Material/Lumber/${NAME}.mat`), 'utf8');
  const col = (k) => { const m = new RegExp(String.raw`- ${k}: \{r: ([\d.e-]+), g: ([\d.e-]+), b: ([\d.e-]+)`).exec(txt); return m ? m.slice(1, 4).map(Number) : [1, 1, 1]; };
  const on = (i) => new RegExp(`- _Toggle${i}: 1`).test(txt);
  const maskPath = path.join(UNITY, 'Assets/_Game/Art/Texture/Lumber/T_Mask3.png');
  const maskGuid = /- _Mask:\s*\n\s*m_Texture: \{fileID: \d+, guid: (\w+)/.exec(txt)[1];
  if (!new RegExp('guid: ' + maskGuid).test(fs.readFileSync(maskPath + '.meta', 'utf8'))) throw new Error('mask guid is not T_Mask3.png');
  if (/- _(Base|Tex[1-4]):\s*\n\s*m_Texture: \{fileID: [1-9]/.test(txt)) throw new Error('detail textures need sampling');
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const S = 512, info = await sharp(maskPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(info.data, { raw: info.info }).resize(S, S, { kernel: 'lanczos3' }).raw().toBuffer();
  const base = col('_Color').map(lin), layers = [1, 2, 3].map((i) => ({ on: on(i), c: col('_Color' + i).map(lin) }));
  const o = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i++) { let c = base.slice(); layers.forEach((l, k) => { if (l.on) { const m = lin(small[i * 4 + k] / 255); c = c.map((v, j) => v + (l.c[j] - v) * m); } }); for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(srgb(c[j]) * 255); }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 85 }).toFile(path.join(ROOT, TEX));
  const f = path.join(OUT, 'map3.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.materials = b.materials.map((m) => (m.name === NAME ? { ...m, color: '#ffffff', texture: { unity: 'Assets/_Game/Art/Texture/Lumber/T_Mask3.png', tiling: [1, 1], offset: [0, 0], file: TEX, baked: 'terrain colour layers lerped by _Mask in linear space' }, shading: { ...m.shading, color: '#ffffff', map: true } }
    : m.name === 'Warter 1' ? { ...m, shading: { ...m.shading, kind: 'water' } } : m));
  b.textures = [...new Set([...(b.textures || []), TEX])];
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map3 terrain/water materials updated');
}
if (want('river') || want('bundle')) {
  const { buildRiverBlock } = await import(pathToFileURL(path.join(HERE, 'map3_river_block.mjs')).href);
  const f = path.join(OUT, 'map3.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.label = 'Map_3'; b.generated = 'pipeline/scene/build_map3.mjs'; b.river = buildRiverBlock(path.join(UNITY, SCENE), path.join(OUT, 'scene_graph.json'));
  if (b.levelPatch) { // level.river (docs/MAP3_RIVER.md) + the logger's tree->source routes end at riverPoint (where it throws logs into the river)
    b.levelPatch.river = b.river;
    const { buildLogger2 } = await import(pathToFileURL(path.join(HERE, 'map3_logger2_block.mjs')).href); // 2nd logger (docs/MAP3_LOGGERS_DATA.md), additive
    const l2 = buildLogger2(path.join(UNITY, SCENE), path.join(HERE, '.cache/raw_map3/data/level_default.json'));
    for (const r of b.levelPatch.routes || []) {
      if (!/PATreeController\.routeFromTreeToSource$/.test(r.id)) continue;
      const rp = l2 && l2.logger2.trees.some((t) => r.id.startsWith(t + '.')) ? l2.logger2.riverPoint : b.river.riverPoint; // lane-2 trees end at riverPoint2
      const last = r.points[r.points.length - 1].pos, d = Math.hypot(...rp.map((v, k) => v - last[k]));
      if (d < 0.05) continue;
      r.points.push({ name: 'RiverPoint', pos: rp.slice() }); r.pointCount = r.points.length; r.lengthM = Math.round((r.lengthM + d) * 1e4) / 1e4;
    }
  }
  for (const s of (b.levelPatch && b.levelPatch.truckSlots) || []) if (s.yawOffset === undefined) s.yawOffset = 0; // parking yaw offset (parking_yaw_offset_test): 0 = Unity heading; a re-run used to drop it
  if (b.levelPatch) { // 2nd logger: level.logger2 + its 3 trees as full level.trees entries (a keyed patch cannot add items) + graph nodes tagged as entities
    const { buildLogger2 } = await import(pathToFileURL(path.join(HERE, 'map3_logger2_block.mjs')).href);
    const { applyMergePatch } = await import(pathToFileURL(path.join(ROOT, 'src/shared/project.js')).href);
    const l2 = buildLogger2(path.join(UNITY, SCENE), path.join(HERE, '.cache/raw_map3/data/level_default.json'));
    if (l2) {
      const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/lumbercity_default.project.json'), 'utf8')).base;
      const ids = new Set(l2.logger2.trees);
      b.levelPatch.trees = [...applyMergePatch(base.trees, b.levelPatch.trees).filter((t) => !ids.has(t.id)), ...l2.trees];
      b.levelPatch.logger2 = l2.logger2;
      const tag = (g) => { // same node shape as logger 1 / trees 1-3 (kind entity, layer gameplay) so the runtime finds them via entity.id
        const set = (n, e) => { if (!n) return; n.kind = 'entity'; n.entity = e; n.layer = 'gameplay'; const st = [n.id]; while (st.length) { const x = st.pop(); for (const c of g.nodes) if (c.parentId === x) { c.layer = 'gameplay'; st.push(c.id); } } }; // children too (entityAncestor rule of build_scene_graph)
        set(g.nodes.find((n) => n.parentId === null && n.unityKey === l2.logger2.id), { kind: 'logger', id: l2.logger2.id });
        for (const t of l2.trees) set(g.nodes.find((n) => n.parentId === null && n.unityKey === t.id), { kind: 'tree', id: t.id });
      };
      tag(b.sceneGraph); const gf = path.join(OUT, 'scene_graph.json'), g = JSON.parse(fs.readFileSync(gf, 'utf8')); tag(g); fs.writeFileSync(gf, JSON.stringify(g));
      console.log('logger2', l2.logger2.id, 'trees', l2.logger2.trees.join(','));
    }
  }
  if (b.camera) b.camera.note = 'gameplay = the scene Main Camera (Map_1 convention); see docs/MAP3.md';
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map3.json river block written', Object.keys(b.river));
}
