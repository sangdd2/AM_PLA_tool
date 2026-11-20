// Map_4 river block (docs/MAP4.md): Map_3's block (PARiver / PARiverNet / waypoints, Unity metres) with the conveyor replaced by
// `collect` = the scene's CarryLogMachine (PARiver.collectMode 1). Read-only on the scene.
import fs from 'node:fs';
import { buildRiverBlock as map3Block } from './map3_river_block.mjs';

const G_CARRY = 'ca7f079bececc5c4a9617bf0073ea0fb';
const r3 = (v) => Math.round(v * 1e3) / 1e3;
const POSES = ['idle', 'fetch', 'grip', 'drop', 'release'], JOINTS = ['tru', 'joint1', 'joint2', 'joint3', 'joint4', 'joint5', 'kep1', 'kep2'];
const PART = { tru: 'tru', joint1: '1', joint2: '2', joint3: '3', joint4: '4', joint5: '5', kep1: 'kep_1', kep2: 'kep_2' }; // C# PartNames order

export function buildRiverBlock(sceneFile, graphFile) {
  const river = map3Block(sceneFile, graphFile);
  river.paths = river.paths.map((p) => p.filter((q) => q.some((v) => v !== 0))); // Map4_Long path 1 has two null (fileID 0) points: Unity skips/null-refs them, they read back as [0,0,0]
  const txt = fs.readFileSync(sceneFile, 'utf8'), blocks = new Map();
  for (const x of txt.split(/^--- !u!/m)) { const m = /^\d+ &(\d+)/.exec(x); if (m) blocks.set(m[1], x); }
  const cm = [...blocks.values()].filter((b) => b.startsWith('114 &') && b.includes('guid: ' + G_CARRY));
  if (cm.length !== 1) throw new Error('expected exactly one CarryLogMachine, found ' + cm.length);
  const b = cm[0];
  const num = (k) => { const m = new RegExp(String.raw`^  ${k}: (-?[0-9.e-]+)`, 'm').exec(b); if (!m) throw new Error('CarryLogMachine field missing: ' + k); return Number(m[1]); };
  const vec = (s, k) => { const m = new RegExp(String.raw`^${s}${k}: \{x: (-?[\d.e-]+), y: (-?[\d.e-]+), z: (-?[\d.e-]+)`, 'm').exec(b); if (!m) throw new Error('CarryLogMachine vec missing: ' + k); return m.slice(1).map(Number); };
  const ref = (k) => (new RegExp(String.raw`^  ${k}: \{fileID: (\d+)`, 'm').exec(b) || [])[1];
  const poses = {};
  for (const p of POSES) { const i = b.indexOf(`\n  ${p}:\n`); if (i < 0) throw new Error('pose missing: ' + p); const seg = b.slice(i + 1).split('\n').slice(1, 9).join('\n'); poses[p] = {}; for (const j of JOINTS) { const m = new RegExp(String.raw`^    ${j}: \{x: (-?[\d.e-]+), y: (-?[\d.e-]+), z: (-?[\d.e-]+)`, 'm').exec(seg); if (!m) throw new Error(`pose ${p}.${j} missing`); poses[p][j] = m.slice(1).map(Number); } }
  // machine model = the prefab instance that owns modelRoot (stripped transform); its root node in the graph carries the world pose
  const inst = (/m_PrefabInstance: \{fileID: (\d+)/.exec(blocks.get(ref('modelRoot'))) || [])[1];
  const g = JSON.parse(fs.readFileSync(graphFile, 'utf8')), key = `/${inst}#fbx:`;
  const root = g.nodes.find((n) => n.unityKey === key + '919132149155446097');
  if (!root) throw new Error('machine root node not in graph (instance ' + inst + ')');
  const parts = Object.fromEntries(JOINTS.map((j) => [j, (g.nodes.find((n) => (n.unityKey || '').startsWith(key) && n.name === PART[j] && n.model) || {}).id || null]));
  const yawOf = (q) => { const [x, y, z, w] = q; return r3((Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)) * 180) / Math.PI); };
  delete river.conveyor; river.storagePos = null; // the Net feeds the machine now; the placeholder storage node belonged to the old belt exit
  river.logFx = true; // floating logs bob + foam (map4-runtime view option; absent = off, Map_1-3 unchanged)
  river.collect = {
    mode: 'carryMachine',
    machine: {
      modelId: 'm4_carry_machine', nodeKey: root.id, partNodeKeys: parts, scale: root.world.scale[0],
      position: root.world.pos.map(r3), yaw: yawOf(root.world.rot),
      carryPoint: { parent: 'joint5', localPos: [0, 1.19, 0], note: 'WoodStack "CarryContainer" prefab child of an FBX node of the machine (assumed joint 5, the default when empty)' },
      logsPerGrab: num('logsPerGrab'), partialBatchWait: num('partialBatchWait'), speed: num('speed'),
      fetchDuration: num('fetchDuration'), gripDuration: num('gripDuration'), dropDuration: num('dropDuration'), releaseDuration: num('releaseDuration'), returnDuration: num('returnDuration'),
      grabMoment: num('grabMoment'), releaseMoment: num('releaseMoment'),
      logSpacing: vec('  ', 'logSpacing'), carryRotation: vec('  ', 'carryRotation'),
      carryOffset: [0, 0.09, 0], // local to joint 5: midpoint of kep_1 / kep_2 (measured in the GLB: clamps at (0, 0.09, +-0.56)); carryPoint.localPos 1.19 hangs the logs 1.5 m below the clamps
      releaseInterval: 0.15, // s between logs leaving the arm (map4-runtime: logs drop one by one; not a CarryLogMachine.cs field)
      jumpPower: num('jumpPower'), jumpDuration: num('jumpDuration'), jumpRotateSpeed: num('jumpRotateSpeed'),
      poses,
    },
  };
  return river;
}
