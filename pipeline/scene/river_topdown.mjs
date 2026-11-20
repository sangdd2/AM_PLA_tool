#!/usr/bin/env node
// Top-down check image of the Map1_River mapping (level frame = Asset_Map001-local, see river_map.mjs). Plain rasteriser
// (node zlib PNG writer, no browser, no three.js): every mapped object is drawn at its level x/z position in a colour per
// role, belts as segments, zone footprints as rectangles. Used to compare the mapping against the Unity positions it was
// read from (scene_river.json world positions converted with the same frame).
//   node pipeline/scene/river_topdown.mjs <out.png>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = process.argv[2] || path.join(HERE, '.cache/river_topdown.png');
const scene = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/scene_river.json'), 'utf8'));
const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/river_scene_map.json'), 'utf8'));
const ORIGIN = map.frame.origin, A = (map.frame.rootEulerY * Math.PI) / 180;
const toLevel = ([x, z]) => { const dx = x - ORIGIN[0], dz = z - ORIGIN[2]; return [dx * Math.cos(A) - dz * Math.sin(A), dx * Math.sin(A) + dz * Math.cos(A)]; };

const W = 900, H = 900, X0 = -120, X1 = 120, Z0 = -100, Z1 = 90; // metres
const S = W / (X1 - X0);
const img = new Uint8Array(W * H * 3).fill(255);
const px = (x, z) => [Math.round((x - X0) * S), Math.round((Z1 - z) * S)];
const put = (ix, iy, c) => { if (ix < 0 || iy < 0 || ix >= W || iy >= H) return; const k = (iy * W + ix) * 3; img[k] = c[0]; img[k + 1] = c[1]; img[k + 2] = c[2]; };
const disc = (x, z, r, c) => { const [cx, cy] = px(x, z); const R = Math.max(1, Math.round(r * S)); for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= R * R) put(cx + dx, cy + dy, c); };
const rect = (x, z, w, d, rotDeg, c) => { // footprint outline, rotated by rotDeg (level yaw)
  const t = (rotDeg * Math.PI) / 180, cs = Math.cos(t), sn = Math.sin(t);
  const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * cs + v * sn, z - u * sn + v * cs]);
  for (let i = 0; i < 4; i++) line(pts[i], pts[(i + 1) % 4], c);
};
const line = (a, b, c) => { const [x0, y0] = px(a[0], a[1]), [x1, y1] = px(b[0], b[1]); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) put(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c); };
const grid = () => { for (let m = -120; m <= 120; m += 10) { const c = m === 0 ? [150, 150, 150] : [232, 232, 232]; line([m, Z0], [m, Z1], c); } for (let m = -100; m <= 90; m += 10) line([X0, m], [X1, m], m === 0 ? [150, 150, 150] : [232, 232, 232]); };

const C = { ground: [200, 200, 200], scenery: [60, 150, 60], fence: [120, 90, 60], machine: [30, 90, 230], zone_in: [0, 170, 0], zone_out: [0, 120, 255], pad: [255, 140, 0], pad2: [220, 0, 0], money: [240, 200, 0], truck: [200, 0, 200], belt: [255, 0, 0], camera: [0, 0, 0], river: [0, 200, 255] };
grid();
// ground pieces (Layout_Level1 + builtin plane, as bounding-box centres: small dots)
for (const o of scene.objects) {
  if (o.layer === 'ground' || o.layer === 'scenery' || o.layer === 'fence' || o.layer === 'ads') {
    const [x, z] = toLevel([o.world.pos[0], o.world.pos[2]]);
    const col = o.layer === 'fence' ? C.fence : o.layer === 'ground' ? C.ground : C.scenery;
    disc(x, z, o.layer === 'ground' ? 0.4 : 0.25, col);
  }
}
// river: the Sông mesh pivot (plane pivot only)
const river = scene.objects.find((o) => o.name === 'Sông');
if (river) { const [x, z] = toLevel([river.world.pos[0], river.world.pos[2]]); disc(x, z, 2, C.river); }
for (const m of map.machines) { const x = m.centerLevel[0], z = m.centerLevel[2]; rect(x, z, 4, 4, 0, C.machine); disc(x, z, 0.6, C.machine); }
for (const z of map.inputZones) { rect(z.centerLevel[0], z.centerLevel[2], z.footprint.sizeMetres[0], z.footprint.sizeMetres[1], z.yawLevelDeg, C.zone_in); }
for (const z of map.outputZones) { rect(z.centerLevel[0], z.centerLevel[2], z.footprint.sizeMetres[0], z.footprint.sizeMetres[1], z.yawLevelDeg, C.zone_out); }
for (const p of map.pads) { const c = p.kind === 'level2' ? C.pad2 : C.pad; rect(p.centerLevel[0], p.centerLevel[2], p.footprint.sizeMetres[0], p.footprint.sizeMetres[1], p.yawLevelDeg, c); }
if (map.money) rect(map.money.centerLevel[0], map.money.centerLevel[2], map.money.footprint.sizeMetres[0], map.money.footprint.sizeMetres[1], map.money.yawLevelDeg, C.money);
for (const t of map.trucks) disc(t.centerLevel[0], t.centerLevel[2], 1.2, C.truck);
for (const b of map.belts) { line([b.startLevel[0], b.startLevel[2]], [b.endLevel[0], b.endLevel[2]], C.belt); disc(b.startLevel[0], b.startLevel[2], 0.3, C.belt); }
// camera waypoints are not on the layout plane (y 137-150): skipped, listed in the doc.

// ---- PNG ----
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1); }
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, png);
console.log(`wrote ${OUT} (${png.length} bytes), scale ${S.toFixed(2)} px/m, x ${X0}..${X1}, z ${Z0}..${Z1}`);
