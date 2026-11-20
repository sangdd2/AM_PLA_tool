#!/usr/bin/env node
// Builds data/river_library.json (CONTRACTS_V10 §1): one entry per placeable model for the river library.
//   node pipeline/assets/river_library_build.mjs          (node only; run river_thumbs.mjs after it)
// Sources: data/models/index.json (existing + split parts), pipeline/assets/river_split_info.json (per-part names/nodes),
// data/materials.json (glbMaterialMap per model). Names and categories are in pipeline/assets/river_library_names.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
const split = JSON.parse(fs.readFileSync(path.join(HERE, 'river_split_info.json'), 'utf8'));
const names = JSON.parse(fs.readFileSync(path.join(HERE, 'river_library_names.json'), 'utf8'));
const byId = new Map(index.models.map((m) => [m.id, m]));

// Existing river-relevant models (whole composites or single meshes), with category and optional node.
// Composites that are split (cr_*, tp_*) are listed below as parts; the composite entry stays as one extra item.
const WHOLE = ['log_wood', 'truck_1', 'truck_2', 'truck_3', 'forklift', 'helicopter', 'glow_column', 'road_test',
  'river_slot', 'slot_asset', 'slot_pad', 'sawmill_layout', 'sawmill_m1_machine', 'cutting_machine', 'sawmill_m1_building', 'sawmill_m1_building_break',
  'cutting_building', 'cutting_building_break', 'machine_chipping_m2_lv1', 'machine_chipping_m2_lv2', 'machine_chipping_m2_lv3',
  'machine_debarking_yard_m1', 'tree_props_a', 'tree_props_m2'];

// road_test: "Text" mesh (Text.prefab), not a placeable piece. glow_column: material unknown (flat grey), VFX only.
const SKIP_WHOLE = new Set(['road_test', 'glow_column']);

// Heuristic category for split parts (no name in river_library_names.json): size only, reviewed on the contact sheet.
function guessCategory(id, [x, y, z]) {
  const foot = Math.max(x, z), thin = Math.min(x, z);
  if (id.startsWith('tp_')) return 'nature';
  if (y < 0.25 && foot >= 2) return foot >= 10 ? 'ground' : 'road';
  if (y >= 12 && foot >= 10) return 'building'; // Creative kit is airport-kit scale (crates 5-15 m, see RIVER_ASSETS Round 4)
  if (thin < 0.25 && foot >= 2) return 'fence';
  return 'prop';
}

const items = [];
const add = (id, source, node, offset = [0, 0, 0]) => {
  const m = byId.get(id);
  if (!m) throw new Error(`missing model ${id}`);
  const n = names[id] || {};
  const size = (m.bounds && m.bounds.size) || [0, 0, 0];
  const mats = Object.values(mj.glbMaterialMap[id] || {}).filter((v) => v);
  items.push({
    id: node ? `${id}#${node}` : id,
    name: { vi: n.vi || `Chi tiết ${id}`, en: n.en || `Kit part ${id}` }, // generic names for split parts: see river_library_names.json
    category: n.category || guessCategory(id, size),
    model: id,
    ...(node ? { node } : {}),
    materials: [...new Set(mats)],
    thumb: `data/textures/river_thumbs/${(node ? `${id}_${node}` : id).replace(/[^\w-]/g, '_')}.webp`,
    size: size.map((v) => +v.toFixed(3)),
    source,
    offset, // base-centre position of this part inside the composite (metres); parts are baked, so no rot/scale
    bytes: fs.statSync(path.join(ROOT, 'data/models', id + '.glb')).size,
  });
};

for (const id of WHOLE) if (!SKIP_WHOLE.has(id)) add(id, byId.get(id).unity);
for (const prefix of ['cr', 'tp']) {
  const info = split[prefix];
  if (!info) continue;
  for (const p of info.pieces) add(p.id, `${info.src}#${p.node}`, undefined, p.offset);
}

// Ids must be unique and every item needs a material (CONTRACTS_V10 §1)
const seen = new Set();
for (const it of items) { if (seen.has(it.id)) throw new Error(`duplicate ${it.id}`); seen.add(it.id); }
const out = path.join(ROOT, 'data/river_library.json');
fs.writeFileSync(out, JSON.stringify(items, null, 1) + '\n');
const bytes = items.reduce((a, it) => a + (it.bytes || 0), 0);
console.log(`river_library.json: ${items.length} items, GLB bytes ${bytes}`);
