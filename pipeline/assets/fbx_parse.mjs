// Minimal binary FBX reader (no deps besides node:zlib). Returns the node tree and a model hierarchy with the
// properties Unity uses for import: Lcl TRS, pre/post rotation, pivots, rotation order, geometric transforms.
import fs from 'node:fs';
import zlib from 'node:zlib';

export function readFbxTree(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 18) !== 'Kaydara FBX Binary') throw new Error('not a binary FBX: ' + file);
  const version = b.readUInt32LE(23);
  const big = version >= 7500;
  let o = 27;
  function readNode() {
    const end = big ? Number(b.readBigUInt64LE(o)) : b.readUInt32LE(o);
    const np = big ? Number(b.readBigUInt64LE(o + 8)) : b.readUInt32LE(o + 4);
    o += big ? 24 : 12;
    const nl = b[o]; o += 1;
    if (end === 0) return null;
    const name = b.toString('latin1', o, o + nl); o += nl;
    const props = [];
    for (let i = 0; i < np; i++) props.push(readProp());
    const children = [];
    while (o < end) { const c = readNode(); if (!c) break; children.push(c); }
    o = end;
    return { name, props, children };
  }
  function arr(kind, size) {
    const len = b.readUInt32LE(o), enc = b.readUInt32LE(o + 4), cl = b.readUInt32LE(o + 8); o += 12;
    let data = b.subarray(o, o + cl); o += cl;
    if (enc === 1) data = zlib.inflateSync(data);
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const p = i * size;
      out[i] = kind === 'd' ? data.readDoubleLE(p) : kind === 'f' ? data.readFloatLE(p) : kind === 'i' ? data.readInt32LE(p)
        : kind === 'l' ? Number(data.readBigInt64LE(p)) : data[p] !== 0;
    }
    return out;
  }
  function readProp() {
    const t = String.fromCharCode(b[o]); o += 1;
    let v;
    switch (t) {
      case 'Y': v = b.readInt16LE(o); o += 2; break;
      case 'C': v = b[o] !== 0; o += 1; break;
      case 'I': v = b.readInt32LE(o); o += 4; break;
      case 'F': v = b.readFloatLE(o); o += 4; break;
      case 'D': v = b.readDoubleLE(o); o += 8; break;
      case 'L': v = b.readBigInt64LE(o); o += 8; break;
      case 'S': case 'R': { const n = b.readUInt32LE(o); o += 4; v = t === 'S' ? b.toString('utf8', o, o + n) : b.subarray(o, o + n); o += n; break; }
      case 'd': v = arr('d', 8); break; case 'f': v = arr('f', 4); break; case 'i': v = arr('i', 4); break;
      case 'l': v = arr('l', 8); break; case 'b': v = arr('b', 1); break;
      default: throw new Error('fbx prop type ' + t + ' at ' + o);
    }
    return v;
  }
  const top = [];
  while (o < b.length - 200) { const n = readNode(); if (!n) break; top.push(n); }
  return { version, top };
}

const child = (n, name) => n?.children.find((c) => c.name === name);
function props70(n) {
  const out = {};
  for (const p of child(n, 'Properties70')?.children || []) {
    if (p.name !== 'P') continue;
    out[p.props[0]] = p.props.slice(4);
  }
  return out;
}
const v3 = (p, d) => (p ? [p[0], p[1], p[2]] : d);

// Model hierarchy: [{uid, name, type, parent(uid|0), children[], props:{...}, mesh:{uid,name}|null, materials:[names]}]
export function readFbx(file) {
  const { version, top } = readFbxTree(file);
  const objs = child({ children: top }, 'Objects');
  const conns = child({ children: top }, 'Connections');
  const gs = props70(child({ children: top }, 'GlobalSettings'));
  const byId = new Map();
  for (const o of objs.children) {
    const uid = o.props[0];
    const [nm, cls] = String(o.props[1]).split('\x00\x01');
    byId.set(uid, { uid, kind: o.name, name: nm, cls, sub: o.props[2], node: o });
  }
  const models = new Map();
  for (const x of byId.values()) {
    if (x.kind !== 'Model') continue;
    const P = props70(x.node);
    models.set(x.uid, {
      uid: x.uid, name: x.name, type: x.sub, parent: 0n, children: [], mesh: null, materials: [],
      t: v3(P['Lcl Translation'], [0, 0, 0]), r: v3(P['Lcl Rotation'], [0, 0, 0]), s: v3(P['Lcl Scaling'], [1, 1, 1]),
      pre: v3(P.PreRotation, [0, 0, 0]), post: v3(P.PostRotation, [0, 0, 0]),
      rotOffset: v3(P.RotationOffset, [0, 0, 0]), rotPivot: v3(P.RotationPivot, [0, 0, 0]),
      scaleOffset: v3(P.ScalingOffset, [0, 0, 0]), scalePivot: v3(P.ScalingPivot, [0, 0, 0]),
      geoT: v3(P.GeometricTranslation, [0, 0, 0]), geoR: v3(P.GeometricRotation, [0, 0, 0]), geoS: v3(P.GeometricScaling, [1, 1, 1]),
      rotOrder: P.RotationOrder ? P.RotationOrder[0] : 0, rotActive: P.RotationActive ? P.RotationActive[0] : 0,
      inheritType: P.InheritType ? P.InheritType[0] : 0, visibility: P.Visibility ? P.Visibility[0] : 1,
    });
  }
  for (const c of conns?.children || []) {
    if (c.name !== 'C') continue;
    const [kind, src, dst] = c.props;
    if (kind !== 'OO') continue;
    const s = byId.get(src), d = byId.get(dst);
    if (s?.kind === 'Model' && (dst === 0n || d?.kind === 'Model')) {
      const m = models.get(src); m.parent = dst; if (dst !== 0n) models.get(dst).children.push(src);
    } else if (s?.kind === 'Geometry' && d?.kind === 'Model') {
      models.get(dst).mesh = { uid: src, name: s.name };
    } else if (s?.kind === 'Material' && d?.kind === 'Model') {
      models.get(dst).materials.push(s.name);
    }
  }
  const settings = {
    upAxis: gs.UpAxis?.[0], upAxisSign: gs.UpAxisSign?.[0], frontAxis: gs.FrontAxis?.[0], frontAxisSign: gs.FrontAxisSign?.[0],
    coordAxis: gs.CoordAxis?.[0], coordAxisSign: gs.CoordAxisSign?.[0], unitScaleFactor: gs.UnitScaleFactor?.[0] ?? 1,
    originalUnitScaleFactor: gs.OriginalUnitScaleFactor?.[0],
  };
  const roots = [...models.values()].filter((m) => m.parent === 0n).map((m) => m.uid);
  return { version, settings, models, roots };
}
