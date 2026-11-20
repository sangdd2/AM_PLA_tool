// ASSET-R3: Unity conveyor inputs (Assets/Creative, read-only) -> data/river_conveyor_material.json + textures.
//   node pipeline/assets/conveyor_material.mjs        (from the studio root; no browser)
// Reads bangchuyen3.mat (floats/colours/texture refs by NAME), Conveyo.shader (Properties defaults),
// bangchuyen.png (albedo -> data/textures/river_conveyor_albedo.webp) and derives the arrow mask
// (no arrow mask texture exists in Creative: see maskNote in the JSON).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = path.resolve(HERE, '../..');
const CREATIVE = 'C:/prj/LumberCity_Tool/Assets/Creative';
const sharp = createRequire(path.join(STUDIO, 'package.json'))('sharp');

const matTxt = fs.readFileSync(path.join(CREATIVE, 'bangchuyen3.mat'), 'utf8');
const shaderTxt = fs.readFileSync(path.join(CREATIVE, 'Conveyo.shader'), 'utf8');
const shaderMeta = fs.readFileSync(path.join(CREATIVE, 'Conveyo.shader.meta'), 'utf8');
const matMeta = fs.readFileSync(path.join(CREATIVE, 'bangchuyen3.mat.meta'), 'utf8');
const pngMeta = fs.readFileSync(path.join(CREATIVE, 'bangchuyen.png.meta'), 'utf8');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// saved floats: "    - _Name: value" (first match is the saved property list)
const floatOf = (name) => { const m = new RegExp('^\\s*- ' + esc(name) + ': (-?[\\d.eE+-]+)\\s*$', 'm').exec(matTxt); return m ? Number(m[1]) : null; };
const colorOf = (name) => { const m = new RegExp('^\\s*- ' + esc(name) + ': \\{r: ([\\d.-]+), g: ([\\d.-]+), b: ([\\d.-]+), a: ([\\d.-]+)\\}', 'm').exec(matTxt); return m ? [1, 2, 3, 4].map((i) => Number(m[i])) : null; };
// texture entry: "    - _Name:\n        m_Texture: {fileID: 2800000, guid: <g>, type: 3}\n        m_Scale: {x: X, y: Y}"
const texOf = (name) => {
  const re = new RegExp('- ' + esc(name) + ':\\s*\\n\\s*m_Texture: \\{fileID: (\\d+)(?:, guid: (\\w+))?[^\\n]*\\n\\s*m_Scale: \\{x: ([\\d.-]+), y: ([\\d.-]+)\\}');
  const m = re.exec(matTxt);
  return m ? { fileID: Number(m[1]), guid: m[2] || null, scale: [Number(m[3]), Number(m[4])] } : null;
};
// Properties defaults in Conveyo.shader: "_GlowIntensity ("...", Range(0, 50)) = 10.0"
const shaderDefault = (name) => { const m = new RegExp('^\\s*' + esc(name) + '\\s*\\(.*\\)\\s*=\\s*([\\d.-]+)', 'm').exec(shaderTxt); return m ? Number(m[1]) : null; };
const guidOf = (meta) => (/guid: (\w+)/.exec(meta) || [])[1];

const shaderGuidMat = (/m_Shader: \{fileID: \d+, guid: (\w+)/.exec(matTxt) || [])[1];
const report = {
  schema: 'lumbercity.river_conveyor_material/1',
  source: {
    material: 'Assets/Creative/bangchuyen3.mat', materialGuid: guidOf(matMeta),
    shaderFile: 'Assets/Creative/Conveyo.shader', shaderFileGuid: guidOf(shaderMeta),
    matShaderGuid: shaderGuidMat, pngGuid: guidOf(pngMeta),
  },
  shaderLinkOk: shaderGuidMat === guidOf(shaderMeta),
  floats: {
    _ScrollSpeed: floatOf('_ScrollSpeed'), _GlowSpeed: floatOf('_GlowSpeed'), _GlowPulseCount: floatOf('_GlowPulseCount'),
    _GlowDutyCycle: floatOf('_GlowDutyCycle'), _GlowIntensity: floatOf('_GlowIntensity'), _Glossiness: floatOf('_Glossiness'), _Metallic: floatOf('_Metallic'),
  },
  colors: { _Color: colorOf('_Color'), _GlowColor: colorOf('_GlowColor') },
  textures: { _MainTex: texOf('_MainTex'), _ArrowMaskTex: texOf('_ArrowMaskTex'), _MaskTex: texOf('_MaskTex'), _GlowShapeMask: texOf('_GlowShapeMask') },
  shaderDefaults: { _GlowIntensity: shaderDefault('_GlowIntensity'), _GlowPulseCount: shaderDefault('_GlowPulseCount'), _ScrollSpeed: shaderDefault('_ScrollSpeed') },
  fixedFadePercentage: Number(/FIXED_FADE_PERCENTAGE\s+([\d.]+)/.exec(shaderTxt)[1]),
  albedoFile: 'Assets/Creative/bangchuyen.png',
};
report.albedoGuidInMaterial = report.textures._MainTex ? report.textures._MainTex.guid : null;
report.albedoMatchesMaterial = report.albedoGuidInMaterial === report.source.pngGuid;
report.maskSource = 'derived';
report.maskNote = 'No arrow mask in Creative: _ArrowMaskTex is unset; the _MainTex, _MaskTex and _GlowShapeMask guids are not in the project and _MainTex is not bangchuyen.png. Mask derived from bangchuyen.png: white stripes (L>=225) = 1, grey stripes (L=195) = 0. ASSUMPTION: white stripes are the arrows.';

fs.writeFileSync(path.join(STUDIO, 'data/river_conveyor_material.json'), JSON.stringify(report, null, 1) + '\n');

// textures: albedo as webp (quality 82, convert_textures convention; 540x908 is under the 1024 cap) and the derived mask
const TEX = path.join(STUDIO, 'data/textures');
const src = path.join(CREATIVE, 'bangchuyen.png');
const alb = await sharp(src).webp({ quality: 82 }).toFile(path.join(TEX, 'river_conveyor_albedo.webp'));
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const mask = Buffer.alloc(info.width * info.height);
for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4] >= 225 ? 255 : 0;
const mk = await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } }).webp({ lossless: true }).toFile(path.join(TEX, 'river_conveyor_mask.webp'));
console.log(JSON.stringify({ floats: report.floats, colors: report.colors, shaderLinkOk: report.shaderLinkOk, albedoMatchesMaterial: report.albedoMatchesMaterial,
  mainTexScale: report.textures._MainTex && report.textures._MainTex.scale, albedo: { bytes: alb.size, w: alb.width, h: alb.height }, mask: { bytes: mk.size, w: mk.width, h: mk.height } }, null, 1));
