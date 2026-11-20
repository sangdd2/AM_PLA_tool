#!/usr/bin/env node
// Adds `shading` to every entry of data/materials.json from the Unity .mat + shader (read-only), and bakes the
// custom terrain shader (Horus/Terrain with 4 detail layers) into a colour texture. Run after scan_materials.mjs.
//   node pipeline/assets/material_shading.mjs
// shading = { kind:'lambert'|'standard'|'toon'|'unlit'|'skip', color:'#rrggbb' (sRGB, as serialized), map:bool,
//             metallic, smoothness, shader }   — consumed by src/runtime/assets.js (docs/FIDELITY.md §4).
// Shader mapping: builtin 10703 Mobile/Diffuse -> lambert(map); Custom/Mobile/ColorDiffuse -> lambert(_Color * map);
// builtin 46 Standard -> MeshStandardMaterial(_Color, _Metallic, _Glossiness); CleanToon / TCP2 -> toon (approximated
// by lambert); particles / Thrust / TMP -> skip (not drawn as meshes); terrain -> lambert with the baked texture.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const MJ = path.join(ROOT, 'data/materials.json');
const mats = JSON.parse(fs.readFileSync(MJ, 'utf8'));

const guidPath = new Map();
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.meta')) { const g = /^guid: (\w+)/m.exec(fs.readFileSync(p, 'utf8')); if (g) guidPath.set(g[1], p.slice(0, -5)); } } };
walk(path.join(UNITY, 'Assets'));

const num = (txt, k, d) => { const m = new RegExp(`- ${k}: (-?[\\d.e-]+)`).exec(txt); return m ? Number(m[1]) : d; };
const color = (txt, k) => { const m = new RegExp(`- ${k}: \\{r: ([\\d.e-]+), g: ([\\d.e-]+), b: ([\\d.e-]+), a: ([\\d.e-]+)\\}`).exec(txt); return m ? m.slice(1, 5).map(Number) : null; };
const tex = (txt, k) => { const m = new RegExp(`- ${k}:\\s*\\n\\s*m_Texture: \\{fileID: (\\d+)(?:, guid: (\\w+))?`).exec(txt); return m && m[2] ? guidPath.get(m[2]) || null : null; };
const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

async function bakeTerrain(txt, out) {
  const maskPath = tex(txt, '_Mask');
  const base = color(txt, '_Color') || [1, 1, 1, 1];
  const layers = [1, 2, 3, 4].map((i) => ({ on: num(txt, `_Toggle${i}`, 0) === 1, c: color(txt, `_Color${i}`) || [1, 1, 1, 1], tex: tex(txt, `_Tex${i}`) }));
  if (!maskPath || layers.some((l) => l.on && l.tex) || tex(txt, '_Base')) return null; // detail textures would need sampling
  const img = sharp(maskPath).ensureAlpha();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const S = 512; // the colour field is smooth: 512 px keeps it
  const small = await sharp(data, { raw: info }).resize(S, S, { kernel: 'lanczos3' }).raw().toBuffer();
  const o = Buffer.alloc(S * S * 3);
  const lin = (c) => c.slice(0, 3).map(toLin);
  const cb = lin(base), cl = layers.map((l) => lin(l.c));
  for (let i = 0; i < S * S; i++) {
    let c = cb.slice();
    for (let k = 0; k < 4; k++) {
      if (!layers[k].on) continue;
      const m = toLin(small[i * 4 + k] / 255); // sRGB mask texture, sampled linear in Unity's Linear colour space
      c = c.map((v, j) => v + (cl[k][j] - v) * m);
    }
    for (let j = 0; j < 3; j++) o[i * 3 + j] = Math.round(toSrgb(c[j]) * 255);
  }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 85 }).toFile(out);
  return { maskPath: path.relative(UNITY, maskPath).split(path.sep).join('/'), size: S };
}

for (const m of mats.materials) {
  const p = path.join(UNITY, m.unity);
  if (!fs.existsSync(p)) continue;
  const txt = fs.readFileSync(p, 'utf8');
  const sh = /m_Shader: \{fileID: (\d+)(?:, guid: (\w+))?/.exec(txt);
  const fid = sh?.[1], sg = sh?.[2];
  const shaderPath = sg && sg !== '0000000000000000f000000000000000' ? guidPath.get(sg) : null;
  const shaderName = shaderPath ? (/Shader "([^"]+)"/.exec(fs.readFileSync(shaderPath, 'utf8')) || [])[1] : `builtin:${fid}`;
  const c = color(txt, '_Color') || [1, 1, 1, 1];
  const s = { shader: shaderName, color: hex(c), map: !!(m.texture && m.texture.file) };
  if (shaderName === 'builtin:10703') { s.kind = 'lambert'; s.color = '#ffffff'; } // Mobile/Diffuse has no _Color
  else if (/ColorDiffuse/.test(shaderName)) s.kind = 'lambert';
  else if (shaderName === 'builtin:46') { s.kind = 'standard'; s.metallic = num(txt, '_Metallic', 0); s.smoothness = num(txt, '_Glossiness', 0.5); }
  else if (/Toon|TCP2/i.test(shaderName)) s.kind = 'toon';
  else if (/Terrain with 4 detail/.test(shaderName)) {
    s.kind = 'lambert'; s.color = '#ffffff';
    const out = path.join(ROOT, 'data/textures/t_terrain_lumber1_baked.webp');
    const r = await bakeTerrain(txt, out);
    if (r) { m.texture = { unity: r.maskPath, tiling: [1, 1], offset: [0, 0], file: 'data/textures/t_terrain_lumber1_baked.webp', baked: 'terrain colour layers lerped by _Mask in linear space' }; s.map = true; }
  } else s.kind = /Particle|Thrust|TMP|TextMeshPro|UI|Sprite/i.test(shaderName) ? 'skip' : 'lambert';
  m.shading = s;
}
fs.writeFileSync(MJ, JSON.stringify(mats, null, 1));
console.log(mats.materials.map((m) => `${m.name}: ${m.shading?.kind} ${m.shading?.shader} ${m.shading?.color}${m.shading?.map ? ' map' : ''}`).join('\n'));

// ---- default materials of FBX slots the scene never overrides ------------------------------------------------------
// FBX imported with materialImportMode 0 (None) get Unity's Default-Material (Standard, white, smoothness 0.5) in every
// slot; scenes override slot 0 (e.g. M_Color 3) but extra slots (floor quads of the break buildings) keep the default.
// glbMaterialMap['*'] (the common slot-0 material) must not paint those slots with the palette.
{
  const { readFbx } = await import('./fbx_parse.mjs');
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
  if (!mats.materials.some((m) => m.name === 'Default-Material')) {
    mats.materials.push({ name: 'Default-Material', unity: 'Resources/unity_builtin_extra/Default-Material', shader: 'builtin:46', shaderClass: 'lit', renderMode: 'opaque', color: '#ffffff', alpha: 1, texture: null,
      shading: { kind: 'standard', shader: 'builtin:46', color: '#ffffff', map: false, metallic: 0, smoothness: 0.5 } });
  }
  const added = [];
  for (const m of index.models) {
    if (!/\.fbx$/i.test(m.unity)) continue;
    const abs = path.join(UNITY, m.unity);
    const meta = fs.readFileSync(abs + '.meta', 'utf8');
    if (!/materialImportMode: 0/.test(meta)) continue;
    const ext = new Set([...meta.matchAll(/name: ([^\r\n]*)\r?\n\s+second: \{fileID/g)].map((x) => x[1].trim()));
    const fbx = readFbx(abs);
    const first = new Set(), later = new Set();
    for (const n of fbx.models.values()) n.materials.forEach((x, i) => (i === 0 ? first : later).add(x));
    const map = (mats.glbMaterialMap[m.id] ||= {});
    for (const x of later) if (!first.has(x) && !ext.has(x) && !(x in map)) { map[x] = 'Default-Material'; added.push(`${m.id}:${x}`); }
  }
  fs.writeFileSync(MJ, JSON.stringify(mats, null, 1));
  console.log('Default-Material slots:', added.join(', '));
}
