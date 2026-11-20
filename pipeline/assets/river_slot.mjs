#!/usr/bin/env node
// river_slot: the Drop/Out slot tile (CONTRACTS_V10 §2) from Assets/Creative/Slot.prefab.
// Asset_Slot.fbx instance ("Output (1)", local scale 0.4, material Grey) -> data/models/slot_asset.glb with the 0.4 baked
// into the root node, written as data/models/river_slot.glb and indexed (append only). Node-only (no browser).
// Not included: the Plane.005 sub-mesh of Layout_Level0 (scale 1.5, Ry 90, M_Color 3); its prefab-level transform is not
// reproducible from the GLB alone (see RIVER_ASSETS Round 4). shortcut: slot tile without the Layout plane, upgrade by baking it into this GLB.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MODELS = path.join(ROOT, 'data/models');
const PREFAB_SCALE = 0.4; // Slot.prefab: Output (1) m_LocalScale

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(path.join(MODELS, 'slot_asset.glb'));
const root = doc.getRoot();
const node = root.listNodes().find((n) => n.getName() === 'slot_asset') || root.listNodes().find((n) => n.getMesh());
if (!node) throw new Error('slot_asset node not found');
const s = node.getScale();
node.setScale(s.map((v) => v * PREFAB_SCALE));
const out = path.join(MODELS, 'river_slot.glb');
await io.write(out, doc);

const ix = JSON.parse(fs.readFileSync(path.join(MODELS, 'index.json'), 'utf8'));
const base = ix.models.find((m) => m.id === 'river_slot');
const size = [base.bounds.size[0] * PREFAB_SCALE, base.bounds.size[1], base.bounds.size[2] * PREFAB_SCALE].map((v) => +v.toFixed(4));
const entry = { ...base, file: 'data/models/river_slot.glb', bytes: fs.statSync(out).size, bounds: { ...base.bounds, size }, appliedScale: 1, note: `${base.note} river_slot.glb: Output (1) scale 0.4 baked into the root node (ASSET-R4).` };
ix.models = ix.models.filter((m) => m.id !== 'river_slot').concat([entry]);
fs.writeFileSync(path.join(MODELS, 'index.json'), JSON.stringify(ix, null, 1));
console.log(`river_slot.glb: ${entry.bytes} bytes, size ${size.join(' x ')} m`);
