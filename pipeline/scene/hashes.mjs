// 64-bit hash helpers used to reproduce Unity's hash-based FBX-internal fileIDs (BigInt, little-endian).
const M64 = (1n << 64n) - 1n;
const rot = (x, k) => ((x << BigInt(k)) | (x >> BigInt(64 - k))) & M64;
const u64 = (b, o) => b.readBigUInt64LE(o);

// SpookyHash V2 (Bob Jenkins), the algorithm behind Unity's Hash128. Returns [h1, h2].
const SC = 0xdeadbeefdeadbeefn;
function shortMix(h) {
  const R = [[2,3,0,50],[3,0,1,52],[0,1,2,30],[1,2,3,41],[2,3,0,54],[3,0,1,48],[0,1,2,38],[1,2,3,37],[2,3,0,62],[3,0,1,34],[0,1,2,5],[1,2,3,36]];
  for (const [i, j, k, r] of R) { h[i] = rot(h[i], r); h[i] = (h[i] + h[j]) & M64; h[k] ^= h[i]; }
}
function shortEnd(h) {
  const R = [[3,2,15],[0,3,52],[1,0,26],[2,1,51],[3,2,28],[0,3,9],[1,0,47],[2,1,54],[3,2,32],[0,3,25],[1,0,63]];
  for (const [i, j, r] of R) { h[i] ^= h[j]; h[j] = rot(h[j], r); h[i] = (h[i] + h[j]) & M64; }
}
function mix(data, o, s) {
  const R = [[0,2,10,11,1,11],[1,3,11,0,2,32],[2,4,0,1,3,43],[3,5,1,2,4,31],[4,6,2,3,5,17],[5,7,3,4,6,28],[6,8,4,5,7,39],[7,9,5,6,8,57],[8,10,6,7,9,55],[9,11,7,8,10,54],[10,0,8,9,11,22],[11,1,9,10,0,46]];
  for (const [a, b, c, d, e, r] of R) {
    s[a] = (s[a] + u64(data, o + a * 8)) & M64; s[b] ^= s[c]; s[d] ^= s[a]; s[a] = rot(s[a], r); s[d] = (s[d] + s[e]) & M64;
  }
}
function endPartial(h) {
  const R = [[11,1,10,44],[0,2,11,15],[1,3,0,34],[2,4,1,21],[3,5,2,38],[4,6,3,33],[5,7,4,10],[6,8,5,13],[7,9,6,38],[8,10,7,53],[9,11,8,42],[10,0,9,54]];
  for (const [a, b, c, r] of R) { h[a] = (h[a] + h[b]) & M64; h[c] ^= h[a]; h[b] = rot(h[b], r); }
}
export function spooky128(buf, seed1 = 0n, seed2 = 0n) {
  const len = buf.length;
  if (len < 192) {
    const h = [seed1, seed2, SC, SC];
    let o = 0, rem = len % 32;
    if (len > 15) {
      const end = Math.floor(len / 32) * 32;
      for (; o < end; o += 32) {
        h[2] = (h[2] + u64(buf, o)) & M64; h[3] = (h[3] + u64(buf, o + 8)) & M64; shortMix(h);
        h[0] = (h[0] + u64(buf, o + 16)) & M64; h[1] = (h[1] + u64(buf, o + 24)) & M64;
      }
      if (rem >= 16) { h[2] = (h[2] + u64(buf, o)) & M64; h[3] = (h[3] + u64(buf, o + 8)) & M64; shortMix(h); o += 16; rem -= 16; }
    }
    h[3] = (h[3] + (BigInt(len) << 56n)) & M64;
    const p8 = (i) => BigInt(buf[o + i]);
    const add = (i, v) => { h[i] = (h[i] + v) & M64; };
    switch (rem) {
      case 15: add(3, p8(14) << 48n);
      case 14: add(3, p8(13) << 40n);
      case 13: add(3, p8(12) << 32n);
      case 12: add(3, BigInt(buf.readUInt32LE(o + 8))); add(2, u64(buf, o)); break;
      case 11: add(3, p8(10) << 16n);
      case 10: add(3, p8(9) << 8n);
      case 9: add(3, p8(8));
      case 8: add(2, u64(buf, o)); break;
      case 7: add(2, p8(6) << 48n);
      case 6: add(2, p8(5) << 40n);
      case 5: add(2, p8(4) << 32n);
      case 4: add(2, BigInt(buf.readUInt32LE(o))); break;
      case 3: add(2, p8(2) << 16n);
      case 2: add(2, p8(1) << 8n);
      case 1: add(2, p8(0)); break;
      case 0: add(2, SC); add(3, SC);
    }
    shortEnd(h);
    return [h[0], h[1]];
  }
  const s = [seed1, seed2, SC, seed1, seed2, SC, seed1, seed2, SC, seed1, seed2, SC];
  let o = 0;
  const blocks = Math.floor(len / 96) * 96;
  for (; o < blocks; o += 96) mix(buf, o, s);
  const rem = len - blocks;
  const last = Buffer.alloc(96);
  buf.copy(last, 0, o, len);
  last[95] = rem;
  for (let i = 0; i < 12; i++) s[i] = (s[i] + u64(last, i * 8)) & M64;
  endPartial(s); endPartial(s); endPartial(s);
  return [s[0], s[1]];
}

// xxHash64
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n, P4 = 9650029242287828579n, P5 = 2870177450012600261n;
const mul = (a, b) => (a * b) & M64;
const round = (acc, v) => mul(rot((acc + mul(v, P2)) & M64, 31), P1);
const merge = (acc, v) => (mul(acc ^ round(0n, v), P1) + P4) & M64;
export function xxh64(buf, seed = 0n) {
  const len = buf.length; let o = 0, h;
  if (len >= 32) {
    let v1 = (seed + P1 + P2) & M64, v2 = (seed + P2) & M64, v3 = seed, v4 = (seed - P1) & M64;
    for (; o <= len - 32; o += 32) { v1 = round(v1, u64(buf, o)); v2 = round(v2, u64(buf, o + 8)); v3 = round(v3, u64(buf, o + 16)); v4 = round(v4, u64(buf, o + 24)); }
    h = (rot(v1, 1) + rot(v2, 7) + rot(v3, 12) + rot(v4, 18)) & M64;
    h = merge(h, v1); h = merge(h, v2); h = merge(h, v3); h = merge(h, v4);
  } else h = (seed + P5) & M64;
  h = (h + BigInt(len)) & M64;
  for (; o + 8 <= len; o += 8) h = (mul(rot(h ^ round(0n, u64(buf, o)), 27), P1) + P4) & M64;
  if (o + 4 <= len) { h = (mul(rot(h ^ mul(BigInt(buf.readUInt32LE(o)), P1), 23), P2) + P3) & M64; o += 4; }
  for (; o < len; o++) h = mul(rot(h ^ mul(BigInt(buf[o]), P5), 11), P1);
  h ^= h >> 33n; h = mul(h, P2); h ^= h >> 29n; h = mul(h, P3); h ^= h >> 32n;
  return h;
}

// MD4 (RFC 1320), returns 16-byte Buffer.
export function md4(msg) {
  const ml = msg.length, n = ((ml + 8) >> 6) + 1;
  const b = Buffer.alloc(n * 64); msg.copy(b); b[ml] = 0x80;
  b.writeUInt32LE((ml * 8) >>> 0, n * 64 - 8); b.writeUInt32LE(Math.floor(ml / 0x20000000), n * 64 - 4);
  let A = 0x67452301, B = 0xefcdab89, C = 0x98badcfe, D = 0x10325476;
  const rl = (x, s) => (x << s) | (x >>> (32 - s));
  for (let i = 0; i < n; i++) {
    const X = []; for (let j = 0; j < 16; j++) X.push(b.readUInt32LE(i * 64 + j * 4));
    let a = A, bb = B, c = C, d = D;
    const F = (x, y, z) => (x & y) | (~x & z), G = (x, y, z) => (x & y) | (x & z) | (y & z), H = (x, y, z) => x ^ y ^ z;
    for (const k of [0, 4, 8, 12]) { a = rl((a + F(bb, c, d) + X[k]) | 0, 3); d = rl((d + F(a, bb, c) + X[k + 1]) | 0, 7); c = rl((c + F(d, a, bb) + X[k + 2]) | 0, 11); bb = rl((bb + F(c, d, a) + X[k + 3]) | 0, 19); }
    for (const k of [0, 1, 2, 3]) { a = rl((a + G(bb, c, d) + X[k] + 0x5a827999) | 0, 3); d = rl((d + G(a, bb, c) + X[k + 4] + 0x5a827999) | 0, 5); c = rl((c + G(d, a, bb) + X[k + 8] + 0x5a827999) | 0, 9); bb = rl((bb + G(c, d, a) + X[k + 12] + 0x5a827999) | 0, 13); }
    for (const k of [0, 2, 1, 3]) { a = rl((a + H(bb, c, d) + X[k] + 0x6ed9eba1) | 0, 3); d = rl((d + H(a, bb, c) + X[k + 8] + 0x6ed9eba1) | 0, 9); c = rl((c + H(d, a, bb) + X[k + 4] + 0x6ed9eba1) | 0, 11); bb = rl((bb + H(c, d, a) + X[k + 12] + 0x6ed9eba1) | 0, 15); }
    A = (A + a) | 0; B = (B + bb) | 0; C = (C + c) | 0; D = (D + d) | 0;
  }
  const out = Buffer.alloc(16); out.writeInt32LE(A, 0); out.writeInt32LE(B, 4); out.writeInt32LE(C, 8); out.writeInt32LE(D, 12);
  return out;
}
export const toSigned = (x) => (x >= (1n << 63n) ? x - (1n << 64n) : x);
