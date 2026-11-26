#!/usr/bin/env node
// Asset pack builder (CONTRACTS §4). Node only: reads ROOT/data and hands it to src/export/pack.js.
//
//   node build/pack.mjs                          full pack -> dist/assets.pack.json
//   node build/pack.mjs --level L.json [--env E.json] [-o out.json]   pruned to what the level needs
//
// Exports: readSourcePack(), buildPack({level, env, full}) -> {pack, report}
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectPack, collectModelIds, collectMaterialNames } from '../src/export/pack.js';

import { PLANE_MODELS } from '../src/games/airport/plane_models.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

/** Read every model GLB and texture named by the data indices. Bytes are Uint8Array. */
export function readSourcePack(root = ROOT) {
  const read = (rel) => new Uint8Array(fs.readFileSync(path.join(root, rel)));
  // SHELL: data/ is produced by SCENE (pipeline/); a missing index = empty (the studio still builds and runs on placeholders)
  const opt = (rel, def) => (fs.existsSync(path.join(root, rel)) ? JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) : def);
  const index = opt('data/models/index.json', { models: [] });
  const materials = opt('data/materials.json', { materials: [] });
  const texIndex = opt('data/textures/index.json', []);
  const models = {};
  for (const m of index.models) if (m.file && fs.existsSync(path.join(root, m.file))) models[m.id] = read(m.file);
  const textures = {};
  const texFiles = new Set(texIndex.map((t) => t.file));
  for (const m of materials.materials) if (m.texture && m.texture.file) texFiles.add(m.texture.file);
  // MAP tab: additions of data/maps/*/map*.json (docs/MAP2.md): models, materials, texture files
  const mapsDir = path.join(root, 'data/maps');
  for (const d of fs.existsSync(mapsDir) ? fs.readdirSync(mapsDir) : []) {
    const dir = path.join(mapsDir, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).filter((x) => /^map.*\.json$/.test(x))) {
      const mp = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      for (const m of [...(mp.models || []), ...(mp.modelDefs || [])].filter((x) => x && typeof x === 'object' && x.file)) if (!index.models.some((x) => x.id === m.id)) { index.models.push(m); if (m.file && fs.existsSync(path.join(root, m.file))) models[m.id] = read(m.file); }
      for (const m of [...(mp.materials || []), ...(mp.materialDefs || [])].filter((x) => x && typeof x === 'object' && x.name)) if (!materials.materials.some((x) => x.name === m.name)) { materials.materials.push(m); if (m.texture && m.texture.file) texFiles.add(m.texture.file); }
      for (const tf of mp.textures || []) texFiles.add(tf);
      if (mp.glbMaterialMap) materials.glbMaterialMap = { ...(materials.glbMaterialMap || {}), ...Object.fromEntries(Object.entries(mp.glbMaterialMap).filter(([id]) => !(materials.glbMaterialMap || {})[id])) };
    }
  }
  for (const f of [...texFiles].sort()) if (fs.existsSync(path.join(root, f))) textures[f] = read(f);
  return { index, materials, models, textures };
}

/**
 * Build a pack for a level (and env). Without level/env, or with full:true, everything is included.
 * extraTextures: texture files (e.g. 'data/textures/ui_icon_cash.webp') to force in.
 */
export function buildPack({ level = null, env = null, full = false, extraTextures = [], source = null } = {}) {
  const src = source || readSourcePack();
  if (full || (!level && !env)) return selectPack(src, { full: true, extraTextures });
  const modelIds = new Set([...collectModelIds(level), ...collectModelIds(env), ...(level && level.gameplay === 'airport' ? [...PLANE_MODELS, 'worker'] : [])]); // SHELL: the airport view's actor models
  const materialNames = collectMaterialNames(env);
  return selectPack(src, { modelIds, materialNames, extraTextures });
}

function parseArgs(argv) {
  const a = { level: null, env: null, full: false, out: path.join(ROOT, 'dist/assets.pack.json') };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--level') a.level = argv[++i];
    else if (v === '--env') a.env = argv[++i];
    else if (v === '--full') a.full = true;
    else if (v === '-o') a.out = path.resolve(argv[++i]);
    else throw new Error(`unknown arg ${v}`);
  }
  return a;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = parseArgs(process.argv.slice(2));
  const level = a.level ? JSON.parse(fs.readFileSync(a.level, 'utf8')) : null;
  const env = a.env ? JSON.parse(fs.readFileSync(a.env, 'utf8')) : null;
  const { pack, report } = buildPack({ level, env, full: a.full || (!level && !env) });
  const json = JSON.stringify(pack);
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  fs.writeFileSync(a.out, json);
  console.log(`pack: ${report.models.length} models, ${report.textures.length} textures, ${report.materials.length} materials -> ${path.relative(ROOT, a.out)} (${json.length} bytes)`);
  if (report.missingModels.length) console.warn(`missing models: ${report.missingModels.join(', ')}`);
}
