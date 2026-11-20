// Map_5 river block (docs/MAP5.md): the loggers throw onto a Cableway (PACableway, a PARiver subclass) instead of river -> net -> machine.
// -> level.river = { enabled, maxLogs, speed, collect: { mode: 'cableway', cableway } } (Unity metres / degrees). Read-only on the scene.
// The 4 route transforms are stripped prefab transforms (CableWayFactory.prefab): their world pose comes from the full prefab expansion (expand.mjs), like the graph builder does.
import fs from 'node:fs';
import { buildProjectIndex } from './unity_yaml.mjs';
import { createState, expandScene } from './expand.mjs';

const G_CABLE = '2454f407eee34b60b110b8e5d2ead406';
const r3 = (v) => Math.round(v * 1e3) / 1e3;
const EASE = { 1: 'linear', 2: 'inSine', 3: 'outSine', 4: 'inOutSine', 5: 'inQuad', 6: 'outQuad' }; // DOTween Ease enum (0 = unset)
const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }; // column-major
const trs = (p, q, s) => { const [x, y, z, w] = q, [sx, sy, sz] = s; return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, p[0], p[1], p[2], 1]; };

export function buildRiverBlock(sceneFile, graphFile, unityRoot, cacheDir) {
  process.env.LC_NESTED_ROOTS = '1';
  const txt = fs.readFileSync(sceneFile, 'utf8'), blocks = new Map();
  for (const x of txt.split(/^--- !u!/m)) { const m = /^\d+ &(\d+)/.exec(x); if (m) blocks.set(m[1], x); }
  const S = createState(buildProjectIndex(unityRoot), { fbx: { cacheDir } });
  expandScene(S, sceneFile);
  const N = S.nodes, memo = new Map();
  const v = (o, d) => [o?.x ?? d, o?.y ?? d, o?.z ?? d].map(Number);
  const keyOf = (id) => { // a stripped prefab transform ({fileID} in the scene, body in the prefab) -> expanded node key `/<instance>#<source fileID>`
    const t = blocks.get(id) || '', inst = /m_PrefabInstance: \{fileID: (\d+)/.exec(t), src = /m_CorrespondingSourceObject: \{fileID: (\d+)/.exec(t);
    return t.includes(' stripped') && inst && src ? `/${inst[1]}#${src[1]}` : id;
  };
  const world = (k) => { // Unity world matrix of an expanded transform key
    if (memo.has(k)) return memo.get(k);
    const n = N.get(k) || N.get('#' + k); if (!n) throw new Error('transform not found: ' + k);
    const b = n.body, q = [b.m_LocalRotation?.x ?? 0, b.m_LocalRotation?.y ?? 0, b.m_LocalRotation?.z ?? 0, b.m_LocalRotation?.w ?? 1].map(Number);
    const L = trs(v(b.m_LocalPosition, 0), q, v(b.m_LocalScale, 1)), m = n.parentKey ? mul(world(n.parentKey), L) : L;
    memo.set(k, m); return m;
  };
  const pose = (id) => { const m = world(keyOf(id)); return { pos: [m[12], m[13], m[14]].map(r3), yaw: r3(((Math.atan2(m[8], m[10]) * 180) / Math.PI + 360) % 360) }; }; // yaw = atan2(forward.x, forward.z)
  const cw = [...blocks.values()].filter((b) => b.startsWith('114 &') && b.includes('guid: ' + G_CABLE));
  if (cw.length !== 1) throw new Error('expected exactly one PACableway, found ' + cw.length);
  const b = cw[0];
  const num = (k) => { const m = new RegExp(String.raw`^  ${k}: (-?[0-9.e-]+)`, 'm').exec(b); if (!m) throw new Error('PACableway field missing: ' + k); return Number(m[1]); };
  const vec = (k, n3) => { const m = new RegExp(String.raw`^  ${k}: \{x: (-?[\d.e-]+), y: (-?[\d.e-]+)(?:, z: (-?[\d.e-]+))?`, 'm').exec(b); if (!m) throw new Error('PACableway vec missing: ' + k); return (n3 ? [m[1], m[2], m[3]] : [m[1], m[2]]).map(Number); };
  const ref = (k) => (new RegExp(String.raw`^  ${k}: \{fileID: (-?\d+)`, 'm').exec(b) || [])[1];
  const refs = (k) => { const i = b.indexOf(`\n  ${k}:\n`); const out = []; if (i < 0) return out; for (const ln of b.slice(i + 1).split('\n').slice(1)) { const m = /^  - \{fileID: (-?\d+)\}/.exec(ln); if (!m) break; out.push(m[1]); } return out; };
  const route = Object.fromEntries(['outLoad', 'outUnload', 'backStart', 'backEnd'].map((k) => [k, pose(ref(k)).pos])); // stripped refs resolve to the expanded prefab nodes
  const throwPoints = refs('throwPoints').map((id) => { const p = pose(id); return { pos: p.pos, yaw: p.yaw }; });
  const g = JSON.parse(fs.readFileSync(graphFile, 'utf8')), cabinNodeKeys = [];
  const nameOf = (id) => (/m_Name: (.*)/.exec(blocks.get(/m_GameObject: \{fileID: (\d+)/.exec(blocks.get(id))[1]))[1]).trim();
  const holder = g.nodes.find((n) => n.name === 'Cableway Cabins');
  for (const id of refs('cabins')) { // Cabin0..7 = children of "Cableway Cabins" (kept in the graph because their `cabin` mesh child resolves to m5_ropeway_cabin)
    const nm = nameOf(id), node = holder && g.nodes.find((n) => n.parentId === holder.id && n.name === nm);
    if (!node) throw new Error('cabin node not in the scene graph (run build_map5 --step convert|models|graph first): ' + nm);
    cabinNodeKeys.push(node.id);
  }
  const cableway = {
    ...route, cabinNodeKeys, throwPoints,
    cabinCapacity: num('cabinCapacity'), loadDwellSeconds: num('loadDwellSeconds'), stepSeconds: num('stepSeconds'), reservationSeconds: num('reservationSeconds'),
    maxLogsPerCabin: num('maxLogsPerCabin'), stackOrigin: vec('stackOrigin', true), stackSpacing: vec('stackSpacing', false), stackColumns: num('stackColumns'), logEuler: vec('logEuler', true),
    unloadJumpPower: num('unloadJumpPower'), unloadJumpDuration: num('unloadJumpDuration'), unloadJumpInterval: num('unloadJumpInterval'), unloadJumpEase: EASE[num('unloadJumpEase')] || 'outQuad',
  };
  // second PARiver (GameManager > River, collectMode 1): reported, not used (no logger references it)
  return { enabled: true, maxLogs: num('maxLogsOnRiver'), speed: num('riverSpeed'), collect: { mode: 'cableway', cableway } };
}
