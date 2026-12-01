// Embeds the Unity material colour texture into the GLB materials of models the game spawns itself (bank.cloneScene():
// planes, the fuel attendant). Scene-graph nodes get their materials from data/materials.json at runtime; cloned actors
// keep the GLB materials, which convert_models.mjs left untextured (white). Run after optimize_glb.mjs (+ worker_clips.mjs).
//   node pipeline/assets/embed_textures.mjs
// Per GLB material: glbMaterialMap[model][fbxName] ?? ['*'] -> Unity material -> texture.file (WebP, EXT_texture_webp),
// baseColor = shading.color, roughness 1, metalness 0 (closest three Standard to Unity Mobile/Diffuse + toon ramp).
// The image is flipped vertically: GLTFExporter kept the FBX UVs (v up) and GLTFLoader samples with flipY=false.
// Idempotent: the texture is rebuilt from data/textures each run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const selected = process.argv.slice(2);
const MODELS = ['plane_01', 'plane_02', 'plane_05', 'plane_05b', 'worker'].filter((id) => !selected.length || selected.includes(id));
const mats = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression, EXTTextureWebP])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const srgbHex = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

for (const id of MODELS) {
  const file = path.join(ROOT, 'data/models', id + '.glb');
  const before = fs.statSync(file).size;
  const doc = await io.read(file);
  const root = doc.getRoot();
  root.listTextures().forEach((t) => t.dispose());
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const map = mats.glbMaterialMap[id] || {};
  const texCache = new Map();
  for (const m of root.listMaterials()) {
    const unity = map[m.getName()] ?? map['*'];
    const um = mats.materials.find((x) => x.name === unity);
    if (!um) { console.warn(`${id}: no Unity material for ${m.getName()}`); continue; }
    m.setRoughnessFactor(1).setMetallicFactor(0);
    m.setBaseColorFactor([...srgbHex(um.shading?.color || um.color || '#ffffff'), 1]);
    if (!um.texture?.file) { m.setBaseColorTexture(null); continue; }
    if (!texCache.has(um.texture.file)) {
      const img = await sharp(path.join(ROOT, um.texture.file)).flip().webp({ quality: 82 }).toBuffer();
      texCache.set(um.texture.file, doc.createTexture(path.basename(um.texture.file)).setImage(img).setMimeType('image/webp'));
    }
    m.setBaseColorTexture(texCache.get(um.texture.file));
    m.setExtras({ ...m.getExtras(), unityMaterial: unity });
  }
  await io.write(file, doc);
  console.log(`${id}: ${before} -> ${fs.statSync(file).size} bytes, ${root.listMaterials().map((m) => `${m.getName()}=${m.getExtras().unityMaterial || '-'}`).join(', ')}`);
}

// index.json bytes follow the files
const INDEX = path.join(ROOT, 'data/models/index.json');
const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
for (const m of idx.models) if (MODELS.includes(m.id)) { m.bytes = fs.statSync(path.join(ROOT, m.file)).size; m.embeddedTexture = true; }
fs.writeFileSync(INDEX, JSON.stringify(idx, null, 1));
