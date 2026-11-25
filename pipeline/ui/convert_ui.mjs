#!/usr/bin/env node
// UI asset conversion for ThoMoc Studio (owner UI/AUDIO/FX, docs/UI_ASSETS.md). Reads the Unity project (READ-ONLY) and writes:
//   data/ui/<id>.webp        the sprites Map4.unity's UI uses (downscaled for phones, WebP)
//   data/ui/index.json       [{id, unity, file, width, height, srcSize, bytes, slice, sliceSource, alpha, use}]
//   data/ui/embedded.json    {meta:{id:{w,h,slice}}, data:{id: base64 webp}} (studio UI editor + export pick from here)
//   data/ui/embedded_core.json  the ids the built-in themes (data/themes) reference (bundled into the runtime)
//   data/fonts/lilita_one.woff2 / .ttf  subset of Assets/LilitaOne-Regular.ttf (the TMP source font of every Map4 text)
//   data/fonts/index.json    [{id, family, weight, file, bytes, b64, coverage:[[from,to]...], licence, unity}] (first = bundled in every ad)
//   data/fonts/fonts_extra.json {id: base64 woff2} optional fonts (Liberation Sans, full Vietnamese)
// The studio-ui/1 document of the Map4 layout is written by ./map4_ui_doc.mjs (run it after this script).
// Font subsetting and WOFF2 writing are done here in plain JS (no new dependency): glyph ids are retained,
// unused glyph outlines are emptied, cmap is rebuilt (format 4), GSUB/FFTM are dropped, post becomes 3.0,
// and the WOFF2 container uses the null transform for glyf/loca with Brotli from node:zlib.
//
//   node pipeline/ui/convert_ui.mjs [--unity "/home/sangdd/Game/Tho Moc"] [--fonts-only] [--core-only]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argUnity = process.argv.indexOf('--unity');
const UNITY = argUnity > 0 ? process.argv[argUnity + 1] : path.resolve(ROOT, '..', '..');
const UI_SRC = path.join(UNITY, 'Assets');
const OUT_UI = path.join(ROOT, 'data/ui');
const OUT_FONT = path.join(ROOT, 'data/fonts');
const UI_KEYS = ['image', 'pressed', 'trackImage', 'boxImage', 'tickImage', 'fillImage', 'glowImage', 'cashImage', 'claimImage']; // theme keys that name a data/ui sprite

// id, source file (under Assets), max output size (longest side, px), optional slice heuristic (top,right,bottom,left in SOURCE px),
// use (where Map4 shows it), tint [r,g,b,a] baked into the pixels (the Unity Image colour; studio-ui has no tint). Ids shared with LumberCity Studio keep the same art role (same Unity sprite family), so its themes resolve.
const LC = '../../LumberCity_Tool/Assets/';
const SPRITES = [
  ['icon_cash', 'Linh tinh/Icn_Cash copy 7.png', 112, null, 'HUD MoneyBar coin, flying coin (Prefab/Money.prefab), price tags, plane collect bubble'],
  ['hand_normal', 'Art/UI/Normal_Hand.png', 240, null, 'tutorial hand Tut1 frame 0 (ImageTut1 0.3 s), end card hand'],
  ['hand_clicked', 'Art/UI/Clicked_Hand.png', 240, null, 'tutorial hand frame 1'],
  ['pin_green', 'Linh tinh/Vector.png', 124, null, 'plane bubble: ready to dispatch (SlotP_mes) / collect (Done)'],
  ['pin_orange', 'Linh tinh/Vector (1).png', 124, null, 'plane bubble: all gates busy (SlotP_mes_Busy)'],
  ['pin_dark', 'Linh tinh/Vector (2).png', 124, null, 'plane bubble: servicing, under the radial fill (InWork)'],
  ['pin_progress', 'Linh tinh/Group 159.png', 124, null, 'plane bubble radial fill (InWork/Fill, Image type Filled)'],
  ['pin_unlock', 'Art/UI/Group 127.png', 101, null, 'unlock launcher pin over a locked gate / parking slot (SlotP_UP, UIPulse)'],
  ['bubble_white', 'Linh tinh/Vector (3).png', 212, null, 'price tag (BuyGas / BuyP, tint #FEE4D5) and the old Late popup'],
  ['bubble_speech', 'Art/UI/Vector (2).png', 138, null, 'no-slot emoji bubble over a plane (BillboardUI)'],
  ['emoji_angry', 'Linh tinh/Reaction 1.png', 128, null, 'angry face in the no-slot bubble'],
  ['icon_runner', 'Art/UI/Automation 2.png', 84, null, 'icon inside the dispatch bubble (SlotP_mes / Busy)'],
  ['bar_dark', 'Art/UI/Task/Rectangle 86.png', 745, null, 'HUD MoneyBar / DiamondBar background (sliced; Unity tint black 58% baked)', [0, 0, 0, 0.5803922]],
  ['icon_gem', 'Art/UI/Gemini_Generated_Image_66qggv66qggv66qg-removebg-preview.png', 128, null, 'HUD DiamondBar gem'],
  ['cloud', 'Map3/Cloud1.png', 900, null, 'cloud intro (4 clouds, CloudIntro)'],
  ['logo_airport', 'Linh tinh/Logo 4.png', 640, null, 'end card logo (ButtonTween pulse)'],
  ['endcard_panel', 'Linh tinh/BG.png', 400, null, 'end card sand band (rotated -90, 447x5839)'],
  ['endcard_stripe', 'Art/UI/Rectangle 55.png', 360, null, 'end card orange stripes (sliced; Unity tint #FFB100 baked)', [1, 0.69461465, 0, 1]],
  ['endcard_plane', 'Linh tinh/Gemini_Generated_Image_qtxc58qtxc58qtxc-Photoroom.png', 1000, null, 'end card hero plane'],
  ['button_green', 'Linh tinh/Button.png', 208, null, 'end card CTA "PLAY NOW" (sliced, ButtonTween pulse)'],
  // Linh tinh extras (UI art not used by Map4 yet; the UI editor picker offers them)
  ['panel_white', 'Linh tinh/Group 148.png', 512, null, 'white rounded panel with black outline (sliced 36 px, Unity spriteBorder)'],
  ['bubble_dark', 'Linh tinh/Bubble Progress_1 1.png', 512, null, 'dark grey speech bubble with tail (plane bubble base)'],
  ['ring_green', 'Linh tinh/Bubble Progress_2 1.png', 512, null, 'green ring (progress ring)'],
  ['icon_game', 'Linh tinh/thumb-Iconn.png', 360, null, 'game app icon (store thumbnail, 360x360)'],
  ['button_playnow', 'Linh tinh/playnow.png', 512, null, 'green "PLAY NOW" button, wide variant (3:1)'],
  // Task bar (TaskLayer.prefab / TaskItem.prefab / Milestone.prefab of the LumberCity Unity project, read-only; paths relative to this project's Assets/)
  ['task_bar', LC + '_Game/Art/UILayers/Task/Task bar_1.png', 512, null, 'task bar track (Slider/Root/FillBackground, stretched)'],
  ['task_fill', LC + '_Game/Art/UI/Rectangle 88.png', 130, null, 'task bar fill (Slider/Fill, sliced 30, Unity tint #88DC38 baked)', [0.53333336, 0.8627451, 0.21960786, 1]],
  ['task_icon', LC + 'Resources/NewUI/Task/Icn_Task 1.png', 128, null, 'task bar clipboard icon (TaskBoard/IconTaskBoard)'],
  ['task_card', LC + '_Game/Art/UILayers/Task/TaskBg.png', 248, null, 'task card (TaskItem root)'],
  ['task_track', LC + '_Game/Art/UILayers/Task/TaskFill.png', 212, null, 'task card progress track (TaskItem/Slider/Background)'],
  ['task_fill_card', LC + '_Game/Art/UI/Box_Task_3 1.png', 123, null, 'task card progress fill (TaskItem/Slider/Fill)'],
  ['task_claim', LC + '_Game/Art/UILayers/Task/Component 6.png', 248, null, 'task card claim state (CompleteBtn)'],
  ['task_claim_glow', LC + '_Game/Art/UI/Rectangle 97.png', 150, null, 'task card claim glow (CompleteBtn/Outline, sliced 60)'],
  ['task_ms_box', LC + '_Game/Art/UILayers/Task/TaskReward.png', 76, null, 'milestone box, locked (Milestone/Brown)'],
  ['task_ms_done', LC + '_Game/Art/UILayers/Task/Task bar_4.png', 76, null, 'milestone box, reached (Milestone/CompleteMark/Green)'],
  ['task_ms_tick', LC + '_Game/Art/UILayers/Task/Tick 4.png', 44, null, 'milestone tick (CompleteMark/Image)'],
  ['task_ms_icon', LC + 'Resources/NewUI/Icn_Diamond_Header 1.png', 68, null, 'milestone reward diamond (Milestone/Icon)'],
];
// Vietnamese picker labels (shown as the tooltip of each sprite in the UI editor picker); ids without one show their id
const VI_LABEL = { panel_white: 'Khung trắng bo góc', bubble_dark: 'Bong bóng xám', ring_green: 'Vòng tròn xanh', button_playnow: 'Nút PLAY NOW (dài)', icon_game: 'Icon game (thumb-Iconn)' };


function metaBorder(file) {
  const t = fs.readFileSync(file + '.meta', 'utf8');
  const m = t.match(/spriteBorder: \{x: ([\d.]+), y: ([\d.]+), z: ([\d.]+), w: ([\d.]+)\}/);
  if (!m) return null;
  const [l, b, r, top] = m.slice(1).map(Number); // Unity: x=left, y=bottom, z=right, w=top
  return l || b || r || top ? [top, r, b, l] : null;
}

async function convertSprites() {
  fs.mkdirSync(OUT_UI, { recursive: true });
  const index = [];
  const embedded = {};
  for (const [id, src, maxSide, heur, use, tint] of SPRITES) {
    const file = path.join(UI_SRC, src);
    if (!fs.existsSync(file)) { console.warn('missing', src); continue; }
    const meta = await sharp(file).metadata();
    const k = Math.min(1, maxSide / Math.max(meta.width, meta.height));
    const w = Math.max(1, Math.round(meta.width * k)), h = Math.max(1, Math.round(meta.height * k));
    let img = sharp(file).resize(w, h, { kernel: 'lanczos3' }).ensureAlpha();
    if (tint) { const { data, info } = await img.raw().toBuffer({ resolveWithObject: true }); for (let i = 0; i < data.length; i++) data[i] = Math.round(data[i] * tint[i % 4]); img = sharp(data, { raw: info }); }
    const buf = await img.webp({ quality: 86, alphaQuality: 90, effort: 6 }).toBuffer();
    const out = path.join(OUT_UI, id + '.webp');
    fs.writeFileSync(out, buf);
    const border = metaBorder(file);
    const slice = border || heur || null;
    index.push({
      id, unity: 'Assets/' + src, file: 'data/ui/' + id + '.webp', width: w, height: h,
      srcSize: [meta.width, meta.height], bytes: buf.length,
      // slice in OUTPUT pixels (CSS border-image order: top, right, bottom, left)
      slice: slice ? slice.map((v) => Math.round(v * k)) : null,
      sliceSource: border ? 'unity.spriteBorder' : heur ? 'heuristic' : null,
      alpha: !!meta.hasAlpha, use, ...(tint ? { tintBaked: tint } : {}), ...(VI_LABEL[id] ? { label: VI_LABEL[id] } : {}),
    });
    embedded[id] = buf.toString('base64');
  }
  fs.writeFileSync(path.join(OUT_UI, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  fs.writeFileSync(path.join(OUT_UI, 'embedded.json'), JSON.stringify(embedded) + '\n');
  // core = every image id referenced by the built-in themes (bundled into the runtime by src/ui/builtin_assets.js)
  const used = new Set();
  const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (UI_KEYS.includes(k) && typeof v === 'string' && v) used.add(v); else walk(v); } };
  const tdir = path.join(ROOT, 'data/themes');
  if (fs.existsSync(tdir)) for (const f of fs.readdirSync(tdir).filter((x) => x.endsWith('.json'))) walk(JSON.parse(fs.readFileSync(path.join(tdir, f), 'utf8')));
  const meta = Object.fromEntries(index.map((e) => [e.id, { w: e.width, h: e.height, slice: e.slice, ...(e.label ? { label: e.label } : {}) }]));
  const core = Object.fromEntries(Object.entries(embedded).filter(([k]) => used.has(k)));
  fs.writeFileSync(path.join(OUT_UI, 'embedded_core.json'), JSON.stringify({ meta: Object.fromEntries(Object.entries(meta).filter(([k]) => used.has(k))), data: core }) + '\n');
  fs.writeFileSync(path.join(OUT_UI, 'embedded.json'), JSON.stringify({ meta, data: embedded }) + '\n');
  console.log('core images:', Object.keys(core).join(', '), Object.values(core).reduce((a, b) => a + b.length, 0), 'b64 chars');
  return index;
}

// ---------------------------------------------------------------------------------------------- font
function findFont() {
  // the TMP asset's m_SourceFontFileGUID points at the TTF that was used to bake the SDF atlas
  const tmp = path.join(UNITY, 'Assets/LilitaOne-Regular SDF.asset');
  const guid = fs.existsSync(tmp) ? (fs.readFileSync(tmp, 'utf8').match(/m_SourceFontFileGUID: (\w+)/) || [])[1] : null;
  for (const c of [path.join(UNITY, 'Assets/LilitaOne-Regular.ttf'), path.join(UNITY, 'Assets/Scenes/LilitaOne-Regular.ttf')]) {
    const m = fs.existsSync(c + '.meta') ? fs.readFileSync(c + '.meta', 'utf8').match(/^guid: (\w+)/m) : null;
    if (m && (!guid || m[1] === guid)) return { file: c, guid: m[1] };
  }
  return null;
}

const KEEP_RANGES = [[0x20, 0x7e], [0xa0, 0x17f], [0x2010, 0x2044], [0x20ac, 0x20ac], [0x2122, 0x2122], [0x2212, 0x2212]];
const DROP_TABLES = new Set(['GSUB', 'FFTM', 'DSIG']);

function readTables(b) {
  const n = b.readUInt16BE(4);
  const T = {};
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    T[b.toString('latin1', o, o + 4)] = b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12));
  }
  return T;
}

function readCmap(cm) {
  const map = new Map();
  const nt = cm.readUInt16BE(2);
  for (let i = 0; i < nt; i++) {
    const pid = cm.readUInt16BE(4 + i * 8), eid = cm.readUInt16BE(6 + i * 8), off = cm.readUInt32BE(8 + i * 8);
    if (!(pid === 3 && eid === 1) && pid !== 0) continue;
    if (cm.readUInt16BE(off) !== 4) continue;
    const s = off, sc = cm.readUInt16BE(s + 6) / 2;
    const endO = s + 14, startO = endO + sc * 2 + 2, deltaO = startO + sc * 2, roO = deltaO + sc * 2;
    for (let k = 0; k < sc; k++) {
      const end = cm.readUInt16BE(endO + k * 2), start = cm.readUInt16BE(startO + k * 2);
      const delta = cm.readInt16BE(deltaO + k * 2), ro = cm.readUInt16BE(roO + k * 2);
      for (let u = start; u <= end && u !== 0xffff; u++) {
        let g;
        if (ro === 0) g = (u + delta) & 0xffff;
        else {
          g = cm.readUInt16BE(roO + k * 2 + ro + (u - start) * 2);
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) map.set(u, g);
      }
    }
  }
  return map;
}

function buildCmap(map) {
  const cps = [...map.keys()].sort((a, b) => a - b);
  const segs = [];
  for (const u of cps) {
    const g = map.get(u), last = segs[segs.length - 1];
    if (last && u === last.end + 1 && g === last.g0 + (u - last.start)) last.end = u;
    else segs.push({ start: u, end: u, g0: g });
  }
  segs.push({ start: 0xffff, end: 0xffff, g0: 1, last: true });
  const sc = segs.length, len = 16 + sc * 8;
  const t = Buffer.alloc(len);
  let es = 1, ent = 0;
  while (es * 2 <= sc) { es *= 2; ent++; }
  t.writeUInt16BE(4, 0); t.writeUInt16BE(len, 2); t.writeUInt16BE(0, 4);
  t.writeUInt16BE(sc * 2, 6); t.writeUInt16BE(es * 2, 8); t.writeUInt16BE(ent, 10); t.writeUInt16BE(sc * 2 - es * 2, 12);
  segs.forEach((s, i) => {
    t.writeUInt16BE(s.end, 14 + i * 2);
    t.writeUInt16BE(s.start, 16 + sc * 2 + i * 2);
    t.writeUInt16BE(s.last ? 1 : ((s.g0 - s.start) & 0xffff), 16 + sc * 4 + i * 2);
    t.writeUInt16BE(0, 16 + sc * 6 + i * 2);
  });
  const head = Buffer.alloc(4 + 2 * 8);
  head.writeUInt16BE(0, 0); head.writeUInt16BE(2, 2);
  head.writeUInt16BE(0, 4); head.writeUInt16BE(3, 6); head.writeUInt32BE(20, 8);
  head.writeUInt16BE(3, 12); head.writeUInt16BE(1, 14); head.writeUInt32BE(20, 16);
  return Buffer.concat([head, t]);
}

function subsetFont(src, keepRanges = KEEP_RANGES, dropTables = DROP_TABLES) {
  const T = readTables(src);
  const longLoca = T.head.readInt16BE(50) === 1;
  const numGlyphs = T.maxp.readUInt16BE(4);
  const locaAt = (i) => (longLoca ? T.loca.readUInt32BE(i * 4) : T.loca.readUInt16BE(i * 2) * 2);
  const cmap = readCmap(T.cmap);
  const keepMap = new Map([...cmap].filter(([u]) => keepRanges.some(([a, b]) => u >= a && u <= b)));
  const keep = new Set([0, ...keepMap.values()]);
  // composite glyph components
  const stack = [...keep];
  while (stack.length) {
    const g = stack.pop();
    const a = locaAt(g), e = locaAt(g + 1);
    if (e <= a || T.glyf.readInt16BE(a) >= 0) continue;
    let p = a + 10;
    for (;;) {
      const flags = T.glyf.readUInt16BE(p), gi = T.glyf.readUInt16BE(p + 2);
      if (!keep.has(gi)) { keep.add(gi); stack.push(gi); }
      p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
      if (!(flags & 0x20)) break;
    }
  }
  const parts = [];
  const loca = Buffer.alloc((numGlyphs + 1) * 4);
  let off = 0;
  for (let g = 0; g < numGlyphs; g++) {
    loca.writeUInt32BE(off, g * 4);
    if (keep.has(g)) {
      const d = T.glyf.subarray(locaAt(g), locaAt(g + 1));
      parts.push(d);
      off += d.length;
      if (off % 4) { const pad = 4 - (off % 4); parts.push(Buffer.alloc(pad)); off += pad; }
    }
  }
  loca.writeUInt32BE(off, numGlyphs * 4);
  const head = Buffer.from(T.head);
  head.writeInt16BE(1, 50); // long loca
  head.writeUInt32BE(0, 8); // checkSumAdjustment fixed below
  const post = Buffer.from(T.post.subarray(0, 32));
  post.writeUInt32BE(0x00030000, 0);
  const tables = {};
  for (const [tag, data] of Object.entries(T)) if (!dropTables.has(tag)) tables[tag] = Buffer.from(data);
  Object.assign(tables, { glyf: Buffer.concat(parts), loca, head, post, cmap: buildCmap(keepMap) });
  return { tables, keepMap, kept: keep.size, numGlyphs };
}

const pad4 = (n) => (n + 3) & ~3;
function checksum(buf) {
  let s = 0;
  const b = Buffer.concat([buf, Buffer.alloc(pad4(buf.length) - buf.length)]);
  for (let i = 0; i < b.length; i += 4) s = (s + b.readUInt32BE(i)) >>> 0;
  return s;
}

function writeSfnt(tables) {
  const tags = Object.keys(tables).sort();
  const n = tags.length;
  let es = 1, sel = 0;
  while (es * 2 <= n) { es *= 2; sel++; }
  const hdr = Buffer.alloc(12 + n * 16);
  hdr.writeUInt32BE(0x00010000, 0); hdr.writeUInt16BE(n, 4); hdr.writeUInt16BE(es * 16, 6); hdr.writeUInt16BE(sel, 8); hdr.writeUInt16BE(n * 16 - es * 16, 10);
  let off = hdr.length;
  const bodies = [];
  tags.forEach((tag, i) => {
    const d = tables[tag];
    hdr.write(tag, 12 + i * 16, 'latin1');
    hdr.writeUInt32BE(checksum(d), 16 + i * 16);
    hdr.writeUInt32BE(off, 20 + i * 16);
    hdr.writeUInt32BE(d.length, 24 + i * 16);
    bodies.push(d, Buffer.alloc(pad4(d.length) - d.length));
    off += pad4(d.length);
  });
  const font = Buffer.concat([hdr, ...bodies]);
  // head.checkSumAdjustment
  const headOff = hdr.readUInt32BE(20 + tags.indexOf('head') * 16);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headOff + 8);
  tables.head.writeUInt32BE(font.readUInt32BE(headOff + 8), 8);
  return font;
}

const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB'];
function base128(n) {
  const out = [];
  do { out.unshift(n & 0x7f); n = Math.floor(n / 128); } while (n > 0);
  for (let i = 0; i < out.length - 1; i++) out[i] |= 0x80;
  return Buffer.from(out);
}
function writeWoff2(tables, sfntSize) {
  const tags = Object.keys(tables).sort();
  const dir = [];
  for (const tag of tags) {
    const k = KNOWN.indexOf(tag);
    const nullXf = tag === 'glyf' || tag === 'loca' ? 3 << 6 : 0; // glyf/loca: transform version 3 = null transform
    dir.push(Buffer.from([(k >= 0 ? k : 63) | nullXf]));
    if (k < 0) dir.push(Buffer.from(tag, 'latin1'));
    dir.push(base128(tables[tag].length));
  }
  const stream = Buffer.concat(tags.map((t) => tables[t]));
  const comp = zlib.brotliCompressSync(stream, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_FONT, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: stream.length } });
  const dirBuf = Buffer.concat(dir);
  const total = pad4(48 + dirBuf.length + comp.length);
  const h = Buffer.alloc(48);
  h.write('wOF2', 0, 'latin1');
  h.writeUInt32BE(0x00010000, 4); h.writeUInt32BE(total, 8); h.writeUInt16BE(tags.length, 12); h.writeUInt16BE(0, 14);
  h.writeUInt32BE(sfntSize, 16); h.writeUInt32BE(comp.length, 20); h.writeUInt16BE(1, 24); h.writeUInt16BE(0, 26);
  const out = Buffer.concat([h, dirBuf, comp]);
  return Buffer.concat([out, Buffer.alloc(total - out.length)]);
}

function ranges(cps) {
  const s = [...cps].sort((a, b) => a - b), out = [];
  for (const u of s) { const l = out[out.length - 1]; if (l && u === l[1] + 1) l[1] = u; else out.push([u, u]); }
  return out;
}

// Lilita One (TMP source font of every Map4 text: LilitaOne-Regular SDF / SDF_noneOuline): the default UI font, bundled in
// every ad (data/fonts/index.json carries its b64). A TTF of the same subset is written next to it for tools that want one.
function convertLilita() {
  const found = findFont();
  if (!found) { console.warn('font: LilitaOne-Regular.ttf not found; the UI uses its system rounded fallback stack'); return null; }
  const src = fs.readFileSync(found.file);
  const { tables, keepMap, kept, numGlyphs } = subsetFont(src, KEEP_VI);
  const sfnt = writeSfnt(tables);
  const woff2 = writeWoff2(tables, sfnt.length);
  const id = 'lilita_one';
  fs.writeFileSync(path.join(OUT_FONT, id + '.woff2'), woff2);
  fs.writeFileSync(path.join(OUT_FONT, id + '.ttf'), sfnt);
  return {
    id, family: 'TM Lilita One', weight: 400, style: 'normal', file: 'data/fonts/' + id + '.woff2', ttf: 'data/fonts/' + id + '.ttf', bytes: woff2.length,
    srcBytes: src.length, sfntBytes: sfnt.length, glyphsKept: kept, glyphsTotal: numGlyphs,
    unity: path.relative(UNITY, found.file).split(path.sep).join('/'), tmpAsset: 'Assets/LilitaOne-Regular SDF.asset', guid: found.guid,
    coverage: ranges(keepMap.keys()),
    licence: 'Lilita One, (c) 2011 Juan Montoreano, SIL Open Font License 1.1 (Google Fonts): embedding in apps, ads and web content is allowed. '
      + 'Text with characters it does not cover (Vietnamese stacked diacritics) is drawn entirely in the fallback stack (src/ui/fonts.js).',
    b64: woff2.toString('base64'),
  };
}

// Liberation Sans (TextMesh Pro's bundled font, SIL OFL 1.1): full Vietnamese coverage. Optional UI font: its data lives
// in data/fonts/fonts_extra.json and is shipped in an ad only when the theme / level.ui.overrides use its family.
const KEEP_VI = [[0x20, 0x7e], [0xa0, 0x17f], [0x1a0, 0x1a1], [0x1af, 0x1b0], [0x300, 0x303], [0x309, 0x309], [0x323, 0x323],
  [0x1ea0, 0x1ef9], [0x2010, 0x2044], [0x20ab, 0x20ac], [0x2122, 0x2122], [0x2212, 0x2212]];
function convertLiberation() {
  const file = path.join(UNITY, 'Assets/TextMesh Pro/Fonts/LiberationSans.ttf');
  if (!fs.existsSync(file)) { console.warn('font: LiberationSans.ttf not found'); return null; }
  const src = fs.readFileSync(file);
  const { tables, keepMap, kept, numGlyphs } = subsetFont(src, KEEP_VI, new Set([...DROP_TABLES, 'GPOS', 'GDEF']));
  const sfnt = writeSfnt(tables);
  const woff2 = writeWoff2(tables, sfnt.length);
  const id = 'liberation_sans';
  fs.writeFileSync(path.join(OUT_FONT, id + '.woff2'), woff2);
  const meta = fs.existsSync(file + '.meta') ? fs.readFileSync(file + '.meta', 'utf8').match(/^guid: (\w+)/m) : null;
  return {
    id, family: 'LC Liberation Sans', weight: 400, style: 'normal', file: 'data/fonts/' + id + '.woff2', bytes: woff2.length,
    srcBytes: src.length, sfntBytes: sfnt.length, glyphsKept: kept, glyphsTotal: numGlyphs,
    unity: path.relative(UNITY, file).split(path.sep).join('/'), guid: meta ? meta[1] : null, optional: true, vi: true,
    coverage: ranges(keepMap.keys()),
    licence: 'Liberation Sans, (c) 2012 Red Hat, Inc., SIL Open Font License 1.1 (Assets/TextMesh Pro/Fonts/LiberationSans - OFL.txt): '
      + 'embedding in apps and web content is allowed. Regular weight only (bold is synthesized by the browser).',
  };
}

function convertFonts() {
  fs.mkdirSync(OUT_FONT, { recursive: true });
  const museo = convertLilita();
  const lib = convertLiberation();
  const extra = {};
  if (lib) extra[lib.id] = fs.readFileSync(path.join(ROOT, lib.file)).toString('base64');
  fs.writeFileSync(path.join(OUT_FONT, 'index.json'), JSON.stringify([museo, lib].filter(Boolean), null, 1) + '\n');
  fs.writeFileSync(path.join(OUT_FONT, 'fonts_extra.json'), JSON.stringify(extra) + '\n');
  return [museo, lib].filter(Boolean);
}

// --core-only (UIBTN): rewrite data/ui/embedded_core.json from data/ui/embedded.json (images the built-in themes use)
// without reading Unity; used after a theme starts using another data/ui sprite.
if (process.argv.includes('--core-only')) {
  const all = JSON.parse(fs.readFileSync(path.join(OUT_UI, 'embedded.json'), 'utf8'));
  const used = new Set();
  const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (UI_KEYS.includes(k) && typeof v === 'string' && v) used.add(v); else walk(v); } };
  const tdir = path.join(ROOT, 'data/themes');
  for (const f of fs.readdirSync(tdir).filter((x) => x.endsWith('.json'))) walk(JSON.parse(fs.readFileSync(path.join(tdir, f), 'utf8')));
  const ids = Object.keys(all.data).filter((k) => used.has(k));
  fs.writeFileSync(path.join(OUT_UI, 'embedded_core.json'), JSON.stringify({ meta: Object.fromEntries(ids.map((k) => [k, all.meta[k]])), data: Object.fromEntries(ids.map((k) => [k, all.data[k]])) }) + '\n');
  console.log('core images:', ids.join(', '), ids.reduce((a, k) => a + all.data[k].length, 0), 'b64 chars');
  process.exit(0);
}
// --fonts-only: re-subset the fonts without touching data/ui
const sprites = process.argv.includes('--fonts-only') ? [] : await convertSprites();
const fonts = convertFonts();
const tot = sprites.reduce((a, s) => a + s.bytes, 0);
if (sprites.length) console.log(`ui: ${sprites.length} sprites, ${tot} bytes (webp)` + sprites.map((s) => `\n  ${s.id.padEnd(16)} ${String(s.width).padStart(4)}x${String(s.height).padEnd(4)} ${String(s.bytes).padStart(6)} B${s.slice ? '  slice ' + s.slice.join(',') + ' (' + s.sliceSource + ')' : ''}`).join(''));
for (const font of fonts) console.log(`font: ${font.id} ${font.bytes} bytes woff2 (source ${font.srcBytes}, sfnt subset ${font.sfntBytes}), ${font.glyphsKept}/${font.glyphsTotal} glyphs`);
