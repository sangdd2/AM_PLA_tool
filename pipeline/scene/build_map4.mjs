#!/usr/bin/env node
// Map_4 data builder (docs/MAP4.md). Same recipe as build_map3.mjs (thin driver over build_map2.mjs --scene Map4_Long --id map4), Map_1..3 data untouched.
// Differences: the Net no longer feeds a conveyor but a CarryLogMachine (PARiver.collectMode = 1) -> river.collect (map4_river_block.mjs), no river.conveyor.
//   node pipeline/scene/build_map4.mjs [--step models|graph|bundle|terrain|river|all]   then map4_flow.mjs, map4_introoutro.mjs, map4_decor.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || 'C:/prj/LumberCity_Tool';
const SCENE = 'Assets/Scenes/Map4_Long.unity', OUT = path.join(ROOT, 'data/maps/map4');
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
    if (v.cat !== 'map4') continue;
    const file = path.join(ROOT, 'data/models', id + '.glb'), doc = await io.read(file);
    let tris = 0, verts = 0;
    for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'), idx = p.getIndices(); verts += pos.getCount(); tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3); }
    const unity = 'Assets/' + v.src;
    out.push({ id, cat: v.cat, unity, guid: guidOf(unity), note: v.note, file: `data/models/${id}.glb`, bytes: fs.statSync(file).size, meshCount: v.meshes.length, verts, tris, bounds: v.bounds, unitScaleFactor: v.unitScaleFactor, appliedScale: v.appliedScale, clips: v.animations });
  }
  // GLBs of Map_2 / Map_3 that Map_4 shares (entries copied, files read only)
  const have = new Set(out.map((m) => m.id));
  for (const [f, ids] of [['map2', ['m2_toy']], ['map3', ['m3_assets_pack', 'm3_conveyor_net']]]) for (const m of JSON.parse(fs.readFileSync(path.join(ROOT, `data/maps/${f}/models_additions.json`), 'utf8'))) if (ids.includes(m.id) && !have.has(m.id)) out.push(m);
  fs.writeFileSync(path.join(OUT, 'models_additions.json'), JSON.stringify(out, null, 1));
  console.log('models_additions', out.map((m) => m.id + ' ' + m.bytes).join(', '));
}
const b2 = (s) => execFileSync(process.execPath, [path.join(HERE, 'build_map2.mjs'), '--scene', SCENE, '--id', 'map4', '--step', s], { stdio: 'inherit', env: { ...process.env, LC_NESTED_ROOTS: '1' } });
if (want('graph')) b2('graph');
if (want('bundle')) { b2('materials'); b2('bundle'); }
if (want('terrain') || want('bundle')) { // M_Terrain_Lumber4 = Horus 4-detail terrain (mask T_Mask4, 2 toggles on); Warter 1 drawn by the toon water shader
  const { default: sharp } = await import(pathToFileURL(createRequire(path.join(ROOT, 'pipeline/assets/package.json')).resolve('sharp')).href);
  const WNEW = 'Warter 1 M4', NAME = 'M_Terrain_Lumber4', TEX = 'data/textures/t_terrain_lumber4_baked.webp';
  const txt = fs.readFileSync(path.join(UNITY, `Assets/_Game/Art/Material/Lumber/${NAME}.mat`), 'utf8');
  const col = (k) => { const m = new RegExp(String.raw`- ${k}: \{r: ([\d.e-]+), g: ([\d.e-]+), b: ([\d.e-]+)`).exec(txt); return m ? m.slice(1, 4).map(Number) : [1, 1, 1]; };
  const on = (i) => new RegExp(`- _Toggle${i}: 1`).test(txt);
  const maskPath = path.join(UNITY, 'Assets/_Game/Art/Texture/Lumber/T_Mask4.png');
  const maskGuid = /- _Mask:\s*\n\s*m_Texture: \{fileID: \d+, guid: (\w+)/.exec(txt)[1];
  if (!new RegExp('guid: ' + maskGuid).test(fs.readFileSync(maskPath + '.meta', 'utf8'))) throw new Error('mask guid is not T_Mask4.png');
  if (/- _(Base|Tex[1-4]):\s*\n\s*m_Texture: \{fileID: [1-9]/.test(txt)) throw new Error('detail textures need sampling');
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const S = 512, info = await sharp(maskPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(info.data, { raw: info.info }).resize(S, S, { kernel: 'lanczos3' }).raw().toBuffer();
  const base = col('_Color').map(lin), layers = [1, 2, 3].map((i) => ({ on: on(i), c: col('_Color' + i).map(lin) }));
  const o = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i++) { let c = base.slice(); layers.forEach((l, k) => { if (l.on) { const m = lin(small[i * 4 + k] / 255); c = c.map((v, j) => v + (l.c[j] - v) * m); } }); for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(srgb(c[j]) * 255); }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 85 }).toFile(path.join(ROOT, TEX));
  const f = path.join(OUT, 'map4.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.materials = b.materials.map((m) => (m.name === NAME ? { ...m, color: '#ffffff', texture: { unity: 'Assets/_Game/Art/Texture/Lumber/T_Mask4.png', tiling: [1, 1], offset: [0, 0], file: TEX, baked: 'terrain colour layers lerped by _Mask in linear space' }, shading: { ...m.shading, color: '#ffffff', map: true } }
    : m.name === 'Warter 1' ? { ...m, name: WNEW, shading: { ...m.shading, kind: 'water' } } : m)); // own name: the pack merge is first-wins by name, so a shared 'Warter 1' would take Map_3's bank map (white river)
  for (const nd of b.sceneGraph.nodes) if (nd.materials) nd.materials = nd.materials.map((x) => (x === 'Warter 1' ? WNEW : x));
  // Layout_Level3.fbx imports no materials (materialImportMode 0): a renderer the scene does not override (Plane.024) is Unity's Default-Material (white), not the glbMaterialMap fallback M_Color 3
  for (const nd of b.sceneGraph.nodes) if (nd.model === 'm4_layout_level3' && nd.materials) nd.materials = nd.materials.map((x) => (typeof x === 'string' && x.startsWith('fbx:') ? 'Default-Material' : x));
  b.textures = [...new Set([...(b.textures || []), TEX])];
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map4 terrain/water materials updated');
}
if (want('river') || want('bundle')) {
  const { buildRiverBlock } = await import(pathToFileURL(path.join(HERE, 'map4_river_block.mjs')).href);
  const { buildLogger2 } = await import(pathToFileURL(path.join(HERE, 'map3_logger2_block.mjs')).href); // 2nd logger: same components in Map4_Long
  const { applyMergePatch } = await import(pathToFileURL(path.join(ROOT, 'src/shared/project.js')).href);
  const f = path.join(OUT, 'map4.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  const gf = path.join(OUT, 'scene_graph.json');
  b.label = 'Map_4'; b.generated = 'pipeline/scene/build_map4.mjs'; b.river = buildRiverBlock(path.join(UNITY, SCENE), gf);
  const l2 = buildLogger2(path.join(UNITY, SCENE), path.join(HERE, '.cache/raw_map4/data/level_default.json'));
  if (b.levelPatch) {
    b.levelPatch.river = b.river;
    for (const r of b.levelPatch.routes || []) { // the logger's tree->source routes end at riverPoint (lane-2 trees at riverPoint2), as in Map_3
      if (!/PATreeController\.routeFromTreeToSource$/.test(r.id)) continue;
      const rp = l2 && l2.logger2.trees.some((t) => r.id.startsWith(t + '.')) ? l2.logger2.riverPoint : b.river.riverPoint;
      const last = r.points[r.points.length - 1].pos, d = Math.hypot(...rp.map((v, k) => v - last[k]));
      if (d < 0.05) continue;
      r.points.push({ name: 'RiverPoint', pos: rp.slice() }); r.pointCount = r.points.length; r.lengthM = Math.round((r.lengthM + d) * 1e4) / 1e4;
    }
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
  if (b.camera) b.camera.note = 'gameplay = the scene Main Camera (Map_1 convention); see docs/MAP4.md';
  fs.writeFileSync(f, JSON.stringify(b));
  console.log('map4.json river block written', Object.keys(b.river));
}

// Map_4 user default (docs/MAP4.md "User default"): applied LAST so no step above overwrites the user-tuned levelPatch/baseLevel.
execFileSync(process.execPath, [path.join(HERE, 'map4_user_default.mjs')], { stdio: 'inherit' });
