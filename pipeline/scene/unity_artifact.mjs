// Minimal reader for Unity 2022 imported-asset artifacts (SerializedFile v22, Library/Artifacts/xx/<hash>), read-only.
// Used only as an ORACLE for the FBX fileID derivation (pathID <-> GameObject name / Transform parent).
// Returns objects [{pathID (BigInt), classID, data(Buffer)}] and helpers for GameObject / Transform.
import fs from 'node:fs';

export function readSerialized(file) {
  const b = fs.readFileSync(file);
  let version = b.readUInt32BE(8);
  let o, metaEnd, dataOffset, le;
  if (version >= 22) {
    le = b[16] === 0;
    const metaSize = b.readUInt32BE(20);
    dataOffset = Number(b.readBigUInt64BE(32));
    o = 48; metaEnd = o + metaSize;
  } else throw new Error('unsupported serialized version ' + version);
  const r = {
    u8: () => b[o++], i16: () => { const v = le ? b.readInt16LE(o) : b.readInt16BE(o); o += 2; return v; },
    i32: () => { const v = le ? b.readInt32LE(o) : b.readInt32BE(o); o += 4; return v; },
    u32: () => { const v = le ? b.readUInt32LE(o) : b.readUInt32BE(o); o += 4; return v; },
    i64: () => { const v = le ? b.readBigInt64LE(o) : b.readBigInt64BE(o); o += 8; return v; },
    cstr: () => { const e = b.indexOf(0, o); const s = b.toString('utf8', o, e); o = e + 1; return s; },
    align: () => { o = (o + 3) & ~3; },
  };
  const unityVersion = r.cstr();
  r.i32(); // platform
  const typeTree = r.u8() !== 0;
  const nTypes = r.i32();
  const types = [];
  for (let i = 0; i < nTypes; i++) {
    const classID = r.i32(); r.u8(); const scriptIdx = r.i16();
    if (classID === 114 || scriptIdx >= 0) o += 16;
    o += 16;
    if (typeTree) {
      const nn = r.i32(), sb = r.i32();
      o += nn * 32 + sb;
      const nd = r.i32(); o += nd * 4;
    }
    types.push(classID);
  }
  const nObj = r.i32();
  const objects = [];
  for (let i = 0; i < nObj; i++) {
    r.align();
    const pathID = r.i64(); const start = Number(r.i64()); const size = r.u32(); const ti = r.i32();
    objects.push({ pathID, classID: types[ti], data: b.subarray(dataOffset + start, dataOffset + start + size), le });
  }
  return { unityVersion, objects };
}

const rd = (d, le) => ({
  o: 40, // editor header: m_ObjectHideFlags + m_CorrespondingSourceObject + m_PrefabInstance + m_PrefabAsset
  i32() { const v = le ? d.readInt32LE(this.o) : d.readInt32BE(this.o); this.o += 4; return v; },
  i64() { const v = le ? d.readBigInt64LE(this.o) : d.readBigInt64BE(this.o); this.o += 8; return v; },
  f() { const v = le ? d.readFloatLE(this.o) : d.readFloatBE(this.o); this.o += 4; return v; },
  str() { const n = this.i32(); const s = d.toString('utf8', this.o, this.o + n); this.o = (this.o + n + 3) & ~3; return s; },
  pptr() { const f = this.i32(); const p = this.i64(); return p; },
});
export function gameObjectInfo(obj) {
  const r = rd(obj.data, obj.le);
  const n = r.i32(); const comps = [];
  for (let i = 0; i < n; i++) comps.push(r.pptr());
  r.i32(); // layer
  return { components: comps, name: r.str() };
}
export function transformInfo(obj) {
  const r = rd(obj.data, obj.le);
  const go = r.pptr();
  const q = [r.f(), r.f(), r.f(), r.f()], p = [r.f(), r.f(), r.f()], s = [r.f(), r.f(), r.f()];
  r.i32(); // m_ConstrainProportionsScale (2022, bool aligned to 4)
  const n = r.i32(); const children = [];
  for (let i = 0; i < n; i++) children.push(r.pptr());
  const father = r.pptr();
  return { go, rot: q, pos: p, scale: s, children, father };
}
