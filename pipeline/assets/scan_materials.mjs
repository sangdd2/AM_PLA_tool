// Parses the Unity .mat files reached by scan_scene.mjs and writes data/materials.json (read-only on Unity).
// Per material: name, shader (project file or Unity builtin), shader class (lit | unlit | transparent),
// _Color (sRGB hex + alpha), _MainTex (Unity path + tiling/offset), and the renderers that use it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGuidIndex } from './guid_index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const relA = (abs) => abs.slice(ROOT.length + 1);
const gi = buildGuidIndex(ROOT);
// ThoMoc: material assets come from the Map4 scene graph (pipeline/scene/build_scene_graph.mjs report.materialPaths)
const ROOT_T = path.resolve(HERE, '../..');
const graphReport = JSON.parse(fs.readFileSync(path.resolve(HERE, '../scene/scene_graph_report.json'), 'utf8'));
const graph = JSON.parse(fs.readFileSync(path.join(ROOT_T, 'data/scene_graph.json'), 'utf8'));
const hex = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
const shaderCache = new Map();
// Unity shader -> class. Transparent if Queue/Blend says so; unlit if Unlit; everything else lit (Lambert/Standard).
function shaderClass(shaderPath, mode) {
  if (mode === 2 || mode === 3) return 'transparent';
  if (!shaderPath) return 'lit'; // builtin Standard: lit (mode decided above)
  if (!shaderCache.has(shaderPath)) {
    const t = fs.existsSync(path.join(ROOT, shaderPath)) ? fs.readFileSync(path.join(ROOT, shaderPath), 'utf8') : '';
    const cls = /"Queue"\s*=\s*"Transparent|Blend\s+SrcAlpha/.test(t) ? 'transparent' : /Unlit|Lighting\s+Off/.test(t) ? 'unlit' : 'lit';
    shaderCache.set(shaderPath, { cls, name: (/Shader\s+"([^"]+)"/.exec(t) || [])[1] ?? path.basename(shaderPath) });
  }
  return shaderCache.get(shaderPath).cls;
}

// usage per material name (scene renderers), and per model the most used material ('*' default of glbMaterialMap)
const usedBy = new Map(), perModel = {};
for (const n of graph.nodes) for (const m of n.materials || []) {
  if (!m) continue;
  const u = usedBy.get(m) || { meshes: new Set(), instances: 0 }; u.meshes.add(`${n.model}|${n.node}`); u.instances++; usedBy.set(m, u);
  if (n.model && !n.model.startsWith('builtin:') && n.model !== 'sprite' && !m.startsWith('fbx:')) { const c = (perModel[n.model] ||= {}); c[m] = (c[m] || 0) + 1; }
}
const prefabMaterials = { plane_02: 'M_Plane_02', plane_05: 'M_Plane_05' };
const matPaths = new Set([...graphReport.materialPaths.filter((p) => p.endsWith('.mat')),
  ...Object.values(prefabMaterials).map((m) => 'Assets/Material/' + m + '.mat')]);
const materials = [];
for (const rel of matPaths) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) continue;
  const t = fs.readFileSync(abs, 'utf8');
  const name = (/m_Name:\s*(.*)/.exec(t) || [])[1]?.trim() ?? path.basename(rel, '.mat');
  const sh = /m_Shader:\s*\{fileID:\s*(-?\d+),\s*guid:\s*([0-9a-f]{32})/.exec(t);
  const shaderPath = sh && sh[2] !== '0000000000000000f000000000000000' && gi.get(sh[2]) ? relA(gi.get(sh[2])) : null;
  const floats = Object.fromEntries([...(t.split('m_Floats:')[1]?.split('m_Colors:')[0] ?? '').matchAll(/- (_\w+): ([\d.e+-]+)/g)].map((m) => [m[1], +m[2]]));
  const colors = Object.fromEntries([...(t.split('m_Colors:')[1] ?? '').matchAll(/- (_\w+): \{r: ([\d.e+-]+), g: ([\d.e+-]+), b: ([\d.e+-]+), a: ([\d.e+-]+)\}/g)].map((m) => [m[1], m.slice(2, 6).map(Number)]));
  const main = /- _MainTex:\s*\n\s*m_Texture:\s*\{fileID:\s*(-?\d+)(?:,\s*guid:\s*([0-9a-f]{32}))?[^\n]*\n\s*m_Scale:\s*\{x:\s*([\d.-]+),\s*y:\s*([\d.-]+)\}\s*\n\s*m_Offset:\s*\{x:\s*([\d.-]+),\s*y:\s*([\d.-]+)\}/.exec(t);
  const texPath = main && main[2] && gi.get(main[2]) ? relA(gi.get(main[2])) : null;
  const mode = floats._Mode ?? 0;
  const c = colors._Color ?? colors._BaseColor ?? [1, 1, 1, 1];
  const u = usedBy.get(name);
  materials.push({
    name,
    unity: rel,
    shader: shaderPath ?? (sh ? `builtin:${sh[1]}` : null),
    shaderClass: shaderClass(shaderPath, mode),
    renderMode: ['opaque', 'cutout', 'fade', 'transparent'][mode] ?? String(mode),
    color: '#' + hex(c[0]) + hex(c[1]) + hex(c[2]),
    alpha: +c[3].toFixed(3),
    texture: texPath ? { unity: texPath, tiling: [+main[3], +main[4]], offset: [+main[5], +main[6]] } : null,
    usedBy: u ? { renderers: u.meshes.size, instances: u.instances, meshes: [...u.meshes].slice(0, 8) } : null,
  });
}

// GLB material (FBX material name) -> Unity material, per model: '*' = the material the scene uses most on that model
// (renderers carry their own m_Materials; this map only serves nodes added from the asset library).
const glbMaterialMap = Object.fromEntries(Object.entries(perModel).map(([id, c]) => [id, { '*': Object.entries(c).sort((x, y) => y[1] - x[1])[0][0] }]));
for (const [id, name] of Object.entries(prefabMaterials)) glbMaterialMap[id] = { '*': name };
const glbFlatNodes = [];
// Renderers that use a material embedded in an FBX (materialImportMode 2): the node names the FBX file. All such FBX in Map4
// embed T_color_palettes_3 (checked: Building_PostOffice_M3_Break.fbx), so they alias the palette material.
// shortcut: alias by observation, not by reading the FBX material; upgrade if an embedded material with another texture appears.
const palette = materials.find((m) => m.name === 'M_Color 3');
for (const p of graphReport.materialPaths.filter((x) => /\.fbx$/i.test(x))) if (palette) materials.push({ ...palette, name: path.basename(p).replace(/\.mat$/, ''), unity: palette.unity, embeddedIn: p });
const keepSprites = fs.existsSync(path.join(ROOT_T, 'data/materials.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT_T, 'data/materials.json'), 'utf8')).materials.filter((m) => String(m.name).startsWith('sprite:')) : [];
materials.push(...keepSprites);

const out = {
  generated: new Date().toISOString(),
  note: 'Colors are Unity linear-or-gamma values as stored (_Color). Textures are shipped as data/textures/*.webp (see pipeline/assets/convert_textures.mjs). Shader class: lit = Lambert/Standard, unlit, transparent (Mode 2/3 or blended). Match GLB material by name.',
  materials,
  glbMaterialMap,
  glbFlatNodes,
};
fs.writeFileSync(path.resolve(HERE, '../../data/materials.json'), JSON.stringify(out, null, 1));
console.log(materials.map((m) => `${m.name.padEnd(34)} ${m.shaderClass.padEnd(11)} ${m.color} a${m.alpha} tex=${m.texture ? path.basename(m.texture.unity) : '-'} shader=${m.shader ?? '-'} inst=${m.usedBy?.instances ?? 0}`).join('\n'));
