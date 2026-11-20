#!/usr/bin/env node
// Map_4 water bank-distance bake: runs bake_water_map3.mjs (same mechanism, docs/MAP3.md "Water foam") retargeted to map4 by literal
// replacement of its map/path constants (every anchor must match). Needs the built dist that registers map4 (node build/build.mjs).
// Re-run AFTER build_map4.mjs / map4_flow.mjs (they rewrite map4.json and drop the `Warter 1` texture/water fields).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
// `--nobank`: strip the bank map from 'Warter 1 M4' (plain lambert) instead of baking.
if (process.argv.includes('--nobank')) {
  const f = path.join(HERE, '../../data/maps/map4/map4.json'), b = JSON.parse(fs.readFileSync(f, 'utf8'));
  const w = b.materials.find((m) => m.name === 'Warter 1 M4'); delete w.texture; delete w.water; w.shading = { ...w.shading, kind: 'lambert' };
  b.textures = (b.textures || []).filter((t) => !/water_bank/.test(t)); fs.writeFileSync(f, JSON.stringify(b));
  console.log('map4: water without bank map'); process.exit(0);
}
let src = fs.readFileSync(path.join(HERE, 'bake_water_map3.mjs'), 'utf8');
for (const [a, b] of [["WATER = 'Warter 1'", "WATER = 'Warter 1 M4'"], ["LAND_RE = '^M_(Terrain|Color 3)'", "LAND_RE = '^M_Terrain'"], ["setMap('map3')", "setMap('map4')"], ['t_map3_water_bank.webp', 't_map4_water_bank.webp'], ["data/maps/map3/map3.json", "data/maps/map4/map4.json"],
  ["data/maps/map3/water_bank.json", "data/maps/map4/water_bank.json"], ['baked: Map_3 water', 'baked: Map_4 water'], ['not in map3.json', 'not in map4.json']]) {
  if (!src.includes(a)) throw new Error('bake_water_map3.mjs anchor not found: ' + a);
  src = src.split(a).join(b);
}
const tmp = path.join(HERE, '.map4_bake_water.mjs');
fs.writeFileSync(tmp, src);
try { await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
// Map_4's widest water quad is near square, so the quad axis is ambiguous: take the flow direction from the river paths (summed start->end, XZ) instead.
{
  const ROOT = path.resolve(HERE, '../..'), f = path.join(ROOT, 'data/maps/map4/map4.json'), wf = path.join(ROOT, 'data/maps/map4/water_bank.json');
  const b = JSON.parse(fs.readFileSync(f, 'utf8')), d = [0, 0];
  for (const p of b.river.paths) { d[0] += p[p.length - 1][0] - p[0][0]; d[1] += p[p.length - 1][2] - p[0][2]; }
  const n = Math.hypot(...d), flow = d.map((v) => +(v / n).toFixed(4));
  b.materials.find((m) => m.name === 'Warter 1 M4').water.flow = flow; fs.writeFileSync(f, JSON.stringify(b));
  const w = JSON.parse(fs.readFileSync(wf, 'utf8')); w.water.flow = flow; fs.writeFileSync(wf, JSON.stringify(w, null, 1));
  console.log('map4 water flow from river paths', flow);
}
