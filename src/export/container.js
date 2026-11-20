// Compressed payload of an exported playable (BUILD). Pure, fflate only: same bytes in node and in the browser.
//
//   encodeContainer({json, blobs:{name: Uint8Array|string}}) -> base64 string
//       bytes = 'LCZ1' + u32le(headerLen) + header(JSON utf8: {json, blobs:{name:[offset,len]}}) + blob bytes,
//       deflated (raw, level 9), then base64.
//   decodeContainer(base64) -> {json, blobs:{name: Uint8Array}}   (used by src/playable/boot.js, preflight, tests)
//
// Media that is already compressed (webp, mp3/ogg, woff2) stays outside (base64 in the page).
import { deflateSync, inflateSync, strToU8, strFromU8 } from 'fflate';

const MAGIC = [0x4c, 0x43, 0x5a, 0x31]; // LCZ1

function b64encode(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64decode(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

// Base85 (ASCII85-style, 5 chars per 4 bytes = 1.25x; base64 is 1.333x). The alphabet skips the characters that
// matter in an HTML script body and in an attribute: < > & " ' \ `. A payload written this way starts with 'b85:'.
const B85 = (() => {
  const skip = '<>&"\'\\`';
  let s = '';
  for (let c = 33; c <= 126 && s.length < 85; c++) if (skip.indexOf(String.fromCharCode(c)) < 0) s += String.fromCharCode(c);
  return s;
})();
const B85_INDEX = (() => {
  const m = {};
  for (let i = 0; i < B85.length; i++) m[B85.charCodeAt(i)] = i;
  return m;
})();
export const B85_PREFIX = 'b85:';

export function b85encode(u8) {
  const out = [];
  for (let i = 0; i < u8.length; i += 4) {
    const n = Math.min(4, u8.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? u8[i + k] : 0);
    const digits = new Array(5);
    for (let k = 4; k >= 0; k--) {
      digits[k] = B85[v % 85];
      v = Math.floor(v / 85);
    }
    out.push(digits.slice(0, n + 1).join(''));
  }
  return B85_PREFIX + out.join('');
}

export function b85decode(s) {
  const body = s.slice(B85_PREFIX.length);
  const chunks = [];
  let total = 0;
  for (let i = 0; i < body.length; i += 5) {
    const m = Math.min(5, body.length - i);
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + (k < m ? B85_INDEX[body.charCodeAt(i + k)] : 84);
    const bytes = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    const keep = m - 1;
    chunks.push(bytes.slice(0, keep));
    total += keep;
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) for (const b of c) out[p++] = b;
  return out;
}

export function encodeContainer({ json, blobs = {} }) {
  const names = Object.keys(blobs);
  const parts = names.map((n) => (typeof blobs[n] === 'string' ? strToU8(blobs[n]) : blobs[n]));
  const index = {};
  let off = 0;
  names.forEach((n, i) => { index[n] = [off, parts[i].length]; off += parts[i].length; });
  const header = strToU8(JSON.stringify({ json, blobs: index }));
  const total = 8 + header.length + off;
  const buf = new Uint8Array(total);
  buf.set(MAGIC, 0);
  new DataView(buf.buffer).setUint32(4, header.length, true);
  buf.set(header, 8);
  let p = 8 + header.length;
  for (const u of parts) { buf.set(u, p); p += u.length; }
  return { b64: b85encode(deflateSync(buf, { level: 9, mem: 8 })), raw: total };
}

export function decodeContainer(text) {
  const s = String(text);
  const buf = inflateSync(s.indexOf(B85_PREFIX) === 0 ? b85decode(s) : b64decode(s));
  for (let i = 0; i < 4; i++) if (buf[i] !== MAGIC[i]) throw new Error('payload: bad magic');
  const hl = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(4, true);
  const head = JSON.parse(strFromU8(buf.subarray(8, 8 + hl)));
  const base = 8 + hl;
  const blobs = {};
  for (const [n, [o, l]] of Object.entries(head.blobs)) blobs[n] = buf.subarray(base + o, base + o + l);
  return { json: head.json, blobs };
}

export const textOf = (u8) => strFromU8(u8);
