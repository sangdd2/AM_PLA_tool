#!/usr/bin/env node
// Sets the Unity material of each Layout_Level1 part (lay_NNN) from its scene renderer (scene_river.json), instead of the palette
// default used by river_layout_split.mjs. Adds the two materials that were missing from materials.json (colour = Unity _Color;
// no texture: M_Terrain_Lumber2's _MainTex is an unresolved guid, Warter's is a water FX texture, not used here).
//   node pipeline/scene/river_lay_materials.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const scene = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river.json'), 'utf8'));
const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/materials.json'), 'utf8'));
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const NEW = {
  M_Terrain_Lumber2: { color: hex(0.52088743, 0.6415094, 0.24510503), unity: 'Assets/_Game/Art/Material/Lumber/M_Terrain_Lumber2.mat' },
  Warter: { color: hex(0.24644002, 0.39785737, 0.735849), unity: 'Assets/_Game/Art/Material/Warter.mat' },
};
for (const [name, v] of Object.entries(NEW)) {
  if (mj.materials.find((x) => x.name === name)) continue;
  mj.materials.push({ name, unity: v.unity, shader: 'builtin:standard', shaderClass: 'lit', renderMode: 'opaque', color: v.color, alpha: 1, texture: null,
    usedBy: { renderers: 0, instances: 0, meshes: ['Assets/_Game/Art/Mesh/Lumber/Layout_Level1.fbx'] },
    shading: { shader: 'builtin:standard', color: v.color, map: false, kind: 'standard', metallic: 0, smoothness: 0 } });
}
const byMat = { 'M_Color 3.mat': 'M_Color 3', 'M_Terrain_Lumber2.mat': 'M_Terrain_Lumber2', 'Warter.mat': 'Warter' };
const changed = [];
for (const o of scene.objects) {
  const id = o.mesh && o.mesh.modelId;
  if (!id || !/^lay_/.test(id)) continue;
  const file = (o.materialPaths || [])[0] ? path.basename(o.materialPaths[0]) : null;
  const name = byMat[file] || (file === 'M_road_3.mat' ? 'M_Color 3' : null); // road kept on palette: no Unity road texture in materials.json
  if (!name) continue;
  mj.glbMaterialMap[id] = { '*': name };
  changed.push(`${id}=${name}`);
}
fs.writeFileSync(path.join(ROOT, 'data/materials.json'), JSON.stringify(mj, null, 1));
console.log(changed.join(' '));
