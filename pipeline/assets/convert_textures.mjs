// Texture pass (re-runnable): Unity textures used by data/materials.json + UI sprites -> data/textures/*.webp.
// Reads Unity sources read-only. PNG via sharp; TGA via a small decoder (sharp has no TGA input).
// Max side 1024 (no upscaling), WebP quality 82. Writes data/textures/index.json and adds texture.file to materials.json.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UNITY_ROOT || '/home/sangdd/Game/Tho Moc';
const ASSETS = path.join(ROOT, 'Assets');
const OUT = path.resolve(HERE, '../../data/textures');
const MAT_FILE = path.resolve(HERE, '../../data/materials.json');
const MAX_SIDE = 1024;

// UI sprites (not referenced by the gameplay scene closure): Unity path under Assets/ -> output name.
// ThoMoc Map4: sprites of the world-space canvases (unlock buttons, plane bubbles, refuel progress, cash) + tutorial hand.
const UI = [
  ['Art/UI/Group 127.png', 'ui_unlock_button'],          // SlotP_UP / SlotP_UP2 / SlotG_UP (parking + gas unlock button)
  ['Linh tinh/Vector (3).png', 'ui_buy_panel'],           // BuyGas / PA_BuyConfirm_* background
  ['Linh tinh/Icn_Cash copy 7.png', 'ui_icon_cash'],      // cash icon on buy buttons, Done/Icon
  ['Art/UI/Icn_Cash 2.png', 'ui_icon_cash_collect'],      // Collect popup
  ['Linh tinh/Vector.png', 'ui_bubble'],                  // plane / slot speech bubble (SlotP_mes, Done, Button)
  ['Linh tinh/Vector (1).png', 'ui_bubble_busy'],         // Bot_1 SlotP_mes_Busy
  ['Linh tinh/Vector (2).png', 'ui_progress_bg'],         // InWork ring background
  ['Linh tinh/Group 159.png', 'ui_progress_fill'],        // InWork/Fill (refuel progress)
  ['Art/UI/Automation 2.png', 'ui_icon_fuel'],            // SlotP_mes/Icon (needs fuel)
  ['Linh tinh/Reaction 1.png', 'ui_emoji_angry'],         // SlotP_Gas/Angry (no free slot)
  ['Art/UI/Vector (2).png', 'ui_plane_badge'],            // Bot_1 Canvas/Image
  ['Art/UI/Reaction 1.png', 'ui_plane_emoji'],            // Bot_1 Image/Image
  ['Art/UI/Normal_Hand.png', 'ui_hand_normal'],           // tutorial hand
  ['Art/UI/Task/Rectangle 86.png', 'ui_money_bar'],       // HUD MoneyBar
];

// Uncompressed (type 2) or RLE (type 10) TGA, 24/32 bpp, no color map -> RGBA8.
function decodeTga(b) {
  const idLen = b[0], cmType = b[1], type = b[2];
  const w = b.readUInt16LE(12), h = b.readUInt16LE(14), bpp = b[16], desc = b[17];
  if (cmType !== 0 || ![2, 10].includes(type) || ![24, 32].includes(bpp)) throw new Error(`unsupported TGA type=${type} bpp=${bpp} cm=${cmType}`);
  const bpx = bpp / 8, out = Buffer.alloc(w * h * 4);
  const put = (i, s) => { out[i] = s[2]; out[i + 1] = s[1]; out[i + 2] = s[0]; out[i + 3] = bpx === 4 ? s[3] : 255; };
  let p = 18 + idLen;
  if (type === 2) {
    for (let i = 0; i < w * h; i++, p += bpx) put(i * 4, b.subarray(p, p + bpx));
  } else {
    for (let i = 0; i < w * h;) {
      const hdr = b[p++], n = (hdr & 0x7f) + 1;
      if (hdr & 0x80) { const px = b.subarray(p, p + bpx); p += bpx; for (let k = 0; k < n; k++, i++) put(i * 4, px); }
      else for (let k = 0; k < n; k++, i++, p += bpx) put(i * 4, b.subarray(p, p + bpx));
    }
  }
  if (!(desc & 0x20)) { // bottom-left origin -> flip to top-left
    const stride = w * 4;
    for (let y = 0; y < h / 2; y++) {
      const a = y * stride, c = (h - 1 - y) * stride;
      for (let x = 0; x < stride; x++) { const t = out[a + x]; out[a + x] = out[c + x]; out[c + x] = t; }
    }
  }
  return { data: out, width: w, height: h };
}

function sourceImage(abs) {
  const buf = fs.readFileSync(abs);
  if (/\.tga$/i.test(abs)) {
    const t = decodeTga(buf);
    return sharp(t.data, { raw: { width: t.width, height: t.height, channels: 4 } });
  }
  return sharp(buf);
}

fs.mkdirSync(OUT, { recursive: true });
const mat = JSON.parse(fs.readFileSync(MAT_FILE, 'utf8'));
const jobs = new Map(); // unity path (Assets/...) -> out name
for (const m of mat.materials) if (m.texture) jobs.set(m.texture.unity, path.basename(m.texture.unity).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]+/g, '_').toLowerCase());
for (const [rel, name] of UI) jobs.set('Assets/' + rel, name);

const index = [];
const byHash = new Map(); // identical Unity sources (same md5) share one output file
const used = new Set();
for (const [unity, name0] of jobs) {
  const abs = path.join(ROOT, unity);
  if (!fs.existsSync(abs)) { console.log('MISSING', unity); continue; }
  const hash = crypto.createHash('md5').update(fs.readFileSync(abs)).digest('hex');
  if (byHash.has(hash)) { index.push({ ...byHash.get(hash), unity, dup: true }); continue; }
  let name = name0.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'tex';
  if (used.has(name)) name += '_' + hash.slice(0, 6);
  used.add(name);
  const out = path.join(OUT, name + '.webp');
  const img = sourceImage(abs);
  const meta = await img.metadata();
  const info = await img
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(out);
  const e = { unity, file: `data/textures/${name}.webp`, srcBytes: fs.statSync(abs).size, srcSize: [meta.width, meta.height], width: info.width, height: info.height, bytes: info.size, alpha: !!meta.hasAlpha };
  byHash.set(hash, e);
  index.push(e);
  console.log(name.padEnd(26), `${meta.width}x${meta.height} -> ${info.width}x${info.height}`, `${info.size} bytes`);
}

fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
for (const m of mat.materials) {
  if (!m.texture) continue;
  const e = index.find((x) => x.unity === m.texture.unity);
  if (e) m.texture.file = e.file;
}
fs.writeFileSync(MAT_FILE, JSON.stringify(mat, null, 1));
console.log('textures', index.length, 'total webp bytes', index.filter((x) => !x.dup).reduce((a, x) => a + x.bytes, 0));
