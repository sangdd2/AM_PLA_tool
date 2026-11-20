// Bakes the logger's real Unity clips into data/models/logger.glb (docs/LOGGER.md).
// Run after convert_models.mjs + optimize_glb.mjs. Re-runnable and deterministic: only the GLB JSON chunk changes
// (scenes[0].extras.lcClips is replaced); the BIN chunk (geometry, skin, inverse binds) stays byte-identical.
//
//   node pipeline/assets/logger_clips.mjs     -> rewrites data/models/logger.glb, updates index.json models[logger].clips
//
// Source of truth: the Unity AnimationClip assets (.anim, generic rig) that Worker.controller plays (state -> clip by GUID;
// the FBX takes are all "Take 001"; Idle/Walking come from MC_Lumber_*.anim, not from MC_Worker_Idle/Walk).
// Conversion Unity local TRS -> GLB (three FBXLoader space) local TRS, per bone:
//   Unity imports the FBX with x mirrored and cm -> m baked into translations (FIDELITY §2), so
//   p_glb = (-px, py, pz) * 100,  q_glb = (qx, -qy, -qz, qw)   (checked: constant bone offsets equal the GLB rest).
// Sampling: 30 fps (m_SampleRate of every clip; all keys lie on that grid), Unity Hermite evaluation, quaternion
// hemisphere continuity. Format (scene extras -> three gltf.scene.userData.lcClips, decoded by src/runtime/logger_view.js):
//   { v:1, fps, bones:[name], clips:[{name, source, state, duration, frames, rot:[bone], pos:[bone], r:[off,len], p:[off,len]}],
//     data: base64 }   rotation block = frames*rot.length quaternions, track-major, meshopt QUATERNION filter (16 bit) +
//   vertex codec (stride 8); translation block = frames*pos.length vec3 (cm), EXPONENTIAL filter (16 bit) + vertex codec.
// Why not glTF animations: 530 samplers cost ~200 KB of glTF JSON (measured); this block is a few tens of KB.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder } from 'meshoptimizer';
import { parseAnim, evalCurve } from './unity_anim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const UNITY = process.env.UNITY_ROOT || path.resolve(ROOT, '../..');
const GLB = path.join(ROOT, 'data/models/logger.glb');
const INDEX = path.join(ROOT, 'data/models/index.json');
const FPS = 30;
const POS_EPS = 0.01; // cm: a translation track only where the clip moves the bone off its rest offset

// clip name = Worker.controller state name when the controller plays it, else the .anim name
export const LOGGER_CLIPS = [
  { name: 'Idle', anim: 'Assets/3D/MC_Lumber/MC_Lumber_Idle1.anim', state: 'Idle' },
  { name: 'Walking', anim: 'Assets/3D/MC_Lumber/MC_Lumber_Run.anim', state: 'Walking' },
  { name: 'Chopping', anim: 'Assets/3D/MC_Worker/MC_Worker_TreeChoppingNew.anim', state: 'Chopping' },
  { name: 'CarryWalking', anim: 'Assets/3D/MC_Worker/MC_Worker_carry_Walk.anim', state: 'CarryWalking' },
  { name: 'CarryIdle', anim: 'Assets/3D/MC_Worker/MC_Worker_carry_idle.anim', state: 'MC_Worker_carry_idle' },
  { name: 'Painting', anim: 'Assets/3D/MC_Worker/MC_Worker_Color.anim', state: 'Painting' },
  { name: 'MC_Worker_Walk', anim: 'Assets/3D/MC_Worker/MC_Worker_Walk.anim', state: null },
  { name: 'MC_Worker_Idle', anim: 'Assets/3D/MC_Worker/MC_Worker_Idle.anim', state: null },
  { name: 'MC_Worker_TreeChopping', anim: 'Assets/3D/MC_Worker/MC_Worker_TreeChopping.anim', state: null },
  { name: 'MC_Worker_ForkLift_Drive', anim: 'Assets/3D/MC_Worker/MC_Worker_ForkLift_Drive.anim', state: null },
];

const toGlbPos = (v) => [-v[0] * 100, v[1] * 100, v[2] * 100];
const toGlbQuat = (v) => { const n = Math.hypot(v[0], v[1], v[2], v[3]) || 1; return [v[0] / n, -v[1] / n, -v[2] / n, v[3] / n]; };

export function readGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const rest = buf.subarray(20 + jsonLen); // BIN chunk (header + data), kept verbatim
  return { json, rest };
}
export function writeGlb(json, rest) {
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (js.length % 4)) % 4;
  js = Buffer.concat([js, Buffer.alloc(pad, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + rest.length, 8);
  head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, js, rest]);
}

// ---- gait measure (in 'root' space, GLB units = cm, +z = forward): FK of both legs on the baked samples.
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const u = [q[0], q[1], q[2]], w = q[3];
  const t = [2 * (u[1] * v[2] - u[2] * v[1]), 2 * (u[2] * v[0] - u[0] * v[2]), 2 * (u[0] * v[1] - u[1] * v[0])];
  return [v[0] + w * t[0] + u[1] * t[2] - u[2] * t[1], v[1] + w * t[1] + u[2] * t[0] - u[0] * t[2], v[2] + w * t[2] + u[0] * t[1] - u[1] * t[0]]; };
// footSpeed: clip ground speed (cm per clip second) that best keeps the support foot still (see below);
// the view plays a walk clip at timeScale = groundSpeed / (footSpeed * rig scale).
function footGait(json, order, bones, frames, rot, rq, pos, pv) {
  const parent = new Map();
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => parent.set(c, i)));
  const bi = new Map(bones.map((n, b) => [n, b]));
  const local = (b, f) => {
    const n = json.nodes[order[b]];
    const ri = rot.indexOf(b), pi = pos.indexOf(b);
    const q = ri >= 0 ? rq.slice((ri * frames + f) * 4, (ri * frames + f) * 4 + 4) : (n.rotation || [0, 0, 0, 1]);
    const t = pi >= 0 ? pv.slice((pi * frames + f) * 3, (pi * frames + f) * 3 + 3) : (n.translation || [0, 0, 0]);
    return { q, t };
  };
  const world = (name, f) => { // position in 'root' space
    const chain = [];
    for (let i = order[bi.get(name)]; i !== undefined && json.nodes[i].name !== 'root'; i = parent.get(i)) chain.unshift(bi.get(json.nodes[i].name));
    let q = local(bi.get('root'), f).q, p = [0, 0, 0];
    for (const b of chain) { const l = local(b, f); const tp = qrot(q, l.t); p = [p[0] + tp[0], p[1] + tp[1], p[2] + tp[2]]; q = qmul(q, l.q); }
    return p;
  };
  if (!bi.has('Toes_L') || !bi.has('root')) return {};
  const feet = ['Toes_L', 'Toes_R'].map((nm) => Array.from({ length: frames }, (_, f) => world(nm, f)));
  // planted-foot model: at each frame the slower foot is the support foot. With the body moving forward at V and the clip
  // played at timeScale V / c, the support foot's world velocity / V = (0,0,1) + vFoot / c. footSpeed = argmin_c of the
  // median over frames of the smaller of the two feet's |(0,0,1) + v/c|; slideRatio = that median (fraction of V).
  const vel = feet.map((F) => F.slice(0, -1).map((p, f) => [0, 1, 2].map((c) => (F[f + 1][c] - p[c]) * FPS)));
  const cost = (c) => {
    const m = vel[0].map((v0, f) => Math.min(...[v0, vel[1][f]].map((v) => Math.hypot(v[0] / c, v[1] / c, 1 + v[2] / c)))).sort((x, y) => x - y);
    return m[m.length >> 1];
  };
  const zr = feet.map((F) => Math.max(...F.map((p) => p[2])) - Math.min(...F.map((p) => p[2])));
  if (Math.max(...zr) < 5) return { footSpeed: 0, footRange: zr.map((v) => +v.toFixed(2)) }; // in-place clip (no stride)
  let best = 0, bc = Infinity;
  for (let c = 5; c <= 600; c += 0.25) { const k = cost(c); if (k < bc) { bc = k; best = c; } }
  return { footSpeed: +best.toFixed(2), slideRatio: +bc.toFixed(3), footRange: zr.map((v) => +v.toFixed(2)) };
}

export async function bakeClips(json, defs = LOGGER_CLIPS) { // defs: other rigs (penguin_clips.mjs) pass their own clip list
  await MeshoptEncoder.ready;
  // animated nodes = every joint of the two skins (body + axe 'accessory') and their parent 'root'
  const jointIdx = new Set();
  for (const sk of json.skins || []) for (const j of sk.joints) jointIdx.add(j);
  const rootIdx = json.nodes.findIndex((n) => n.name === 'root');
  if (rootIdx >= 0) jointIdx.add(rootIdx);
  const order = [...jointIdx].sort((a, b) => a - b);
  const bones = order.map((i) => json.nodes[i].name);
  if (new Set(bones).size !== bones.length) throw new Error('duplicate bone names');
  const chunks = [];
  let offset = 0;
  const push = (u8) => { const o = offset; chunks.push(Buffer.from(u8)); offset += u8.length; return [o, u8.length]; };
  const clips = [];
  for (const def of defs) {
    const A = parseAnim(fs.readFileSync(path.join(UNITY, def.anim), 'utf8'));
    if (A.euler.length) throw new Error(`${def.anim}: Euler curves are not supported`);
    if (A.hasRootMotion) throw new Error(`${def.anim}: root motion curves are not supported`);
    if (A.rotation.some((c) => c.keys.some((k) => k.w))) throw new Error(`${def.anim}: weighted tangents are not supported`);
    const dur = A.stopTime - A.startTime;
    const frames = Math.max(2, Math.round(dur * FPS) + 1);
    const tAt = (i) => A.startTime + (i === frames - 1 ? dur : i / FPS);
    const leaf = (list) => new Map(list.map((c) => [c.path.split('/').pop(), c]));
    const R = leaf(A.rotation), P = leaf(A.position);
    const rot = [], pos = [], rq = [], pv = [], unbound = [];
    bones.forEach((nm, b) => {
      const rc = R.get(nm), pc = P.get(nm);
      if (!rc && !pc) { unbound.push(nm); return; }
      if (rc) {
        rot.push(b);
        let prev = null;
        for (let i = 0; i < frames; i++) {
          const q = toGlbQuat(evalCurve(rc.keys, tAt(i)));
          if (prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0) for (let c = 0; c < 4; c++) q[c] = -q[c];
          rq.push(...q); prev = q;
        }
      }
      if (pc) {
        const restT = json.nodes[order[b]].translation || [0, 0, 0];
        const vals = [];
        let off = 0;
        for (let i = 0; i < frames; i++) {
          const p = toGlbPos(evalCurve(pc.keys, tAt(i)));
          vals.push(...p);
          off = Math.max(off, ...p.map((v, c) => Math.abs(v - restT[c])));
        }
        if (off > POS_EPS) { pos.push(b); pv.push(...vals); }
      }
    });
    const nr = rq.length / 4, np = pv.length / 3;
    const gait = footGait(json, order, bones, frames, rot, rq, pos, pv);
    const rEnc = MeshoptEncoder.encodeVertexBuffer(MeshoptEncoder.encodeFilterQuat(Float32Array.from(rq), nr, 8, 16), nr, 8);
    const pEnc = np ? MeshoptEncoder.encodeVertexBuffer(MeshoptEncoder.encodeFilterExp(Float32Array.from(pv), np, 12, 16), np, 12) : new Uint8Array(0);
    clips.push({ name: def.name, source: def.anim, state: def.state, duration: +dur.toFixed(5), frames, rot, pos,
      r: push(rEnc), p: push(pEnc), unbound, ...gait });
  }
  const data = Buffer.concat(chunks).toString('base64');
  return { v: 1, fps: FPS, codec: 'meshopt-vertex/quat16+exp16', bones, clips, data };
}

async function main() {
  const buf = fs.readFileSync(GLB);
  const before = buf.length;
  const { json, rest } = readGlb(buf);
  const scene = json.scenes[json.scene || 0];
  const prev = scene.extras && scene.extras.lcClips ? Buffer.byteLength(JSON.stringify(scene.extras.lcClips)) + 12 : 0;
  scene.extras = { ...(scene.extras || {}) };
  delete scene.extras.lcClips;
  const base = writeGlb(json, rest).length; // size without clips
  scene.extras.lcClips = await bakeClips(json);
  const out = writeGlb(json, rest);
  fs.writeFileSync(GLB, out);
  const lc = scene.extras.lcClips;
  const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  const m = idx.models.find((x) => x.id === 'logger');
  if (m) {
    m.bytes = out.length;
    m.clips = lc.clips.map((c) => ({ name: c.name, duration: c.duration, frames: c.frames, tracks: c.rot.length + c.pos.length, source: c.source, unityState: c.state }));
    m.clipsNote = 'scene extras lcClips, baked from the Unity .anim clips by pipeline/assets/logger_clips.mjs (docs/LOGGER.md)';
    fs.writeFileSync(INDEX, JSON.stringify(idx, null, 1));
  }
  console.log(JSON.stringify({ before, withoutClips: base, after: out.length, clipBytes: out.length - base, previousClipJson: prev,
    dataBytes: Buffer.from(lc.data, 'base64').length,
    clips: lc.clips.map((c) => `${c.name} ${c.duration}s ${c.frames}f rot${c.rot.length} pos${c.pos.length} ${c.r[1] + c.p[1]}B foot ${c.footSpeed}cm/s slide ${c.slideRatio} range ${c.footRange}${c.unbound.length ? ' unbound ' + c.unbound : ''}`) }, null, 1));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
