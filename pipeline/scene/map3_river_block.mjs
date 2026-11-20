// Map_3 river block (docs/MAP3.md, docs/MAP3_RIVER.md): PARiver / PARiverNet / PARiverConveyor / PARiverWoodWaypoint / PAWoodStorage of the scene
// -> level.river in the shape src/shared/river_flow.js reads (Unity metres). Read-only on the scene.
import fs from 'node:fs';
import { transformWorld } from './road_network.mjs';

const G = { river: 'fa075b79cb8c24c439326758118c773e', conv: '95e987e774398fb4f9779543056a9f6a', net: 'b5bc5b638b2188d4ebb2bc6d3ec8538b', wp: '35416bcf32a35474da27244c4dad5d1a', storage: null };
const r3 = (v) => Math.round(v * 1e3) / 1e3;
export function buildRiverBlock(sceneFile, graphFile) {
  const txt = fs.readFileSync(sceneFile, 'utf8'), blocks = new Map();
  for (const x of txt.split(/^--- !u!/m)) { const m = /^\d+ &(\d+)/.exec(x); if (m) blocks.set(m[1], x); }
  const comp = (guid) => [...blocks.values()].filter((b) => b.startsWith('114 &') && b.includes('guid: ' + guid));
  const ref = (b, k) => (new RegExp(String.raw`^  ${k}: \{fileID: (\d+)`, 'm').exec(b) || [])[1];
  const refs = (b, k) => { const i = b.indexOf(`\n  ${k}:\n`); if (i < 0) return []; const out = []; for (const ln of b.slice(i + 1).split('\n').slice(1)) { const m = /^  - \{fileID: (\d+)\}/.exec(ln); if (!m) break; out.push(m[1]); } return out; };
  const num = (b, k) => { const m = new RegExp(String.raw`^  ${k}: (-?[0-9.e-]+)`, 'm').exec(b); return m ? Number(m[1]) : undefined; };
  const vec = (b, k) => { const m = new RegExp(String.raw`^  ${k}: \{x: ([-\d.e]+), y: ([-\d.e]+), z: ([-\d.e]+)`, 'm').exec(b); return m ? m.slice(1).map(Number) : undefined; };
  const goTr = (go) => [...blocks].find(([, b]) => b.startsWith('4 &') && ref(b, 'm_GameObject') === go)?.[0];
  const pt = (id) => { const w = transformWorld(sceneFile, id); return w.pos.map(r3); };
  const [rv] = comp(G.river), [cv] = comp(G.conv), [nt] = comp(G.net);
  if (!rv || !cv || !nt) throw new Error('scene has no PARiver / PARiverConveyor / PARiverNet');
  const wpOf = (id) => refs(blocks.get(id), 'points').map(pt);
  const netTr = goTr(ref(nt, 'm_GameObject')), nw = transformWorld(sceneFile, netTr);
  return {
    enabled: true,
    riverPoint: pt(ref(rv, 'riverPoint')), woodPoint: pt(ref(rv, 'riverWoodPoint')),
    speed: num(rv, 'riverSpeed'), maxLogs: num(rv, 'maxLogsOnRiver'),
    paths: refs(rv, 'waypoints').map(wpOf),
    pathRoutes: refs(rv, 'waypoints').map((id) => '#' + ref(blocks.get(id), 'm_GameObject') + '.PARiverWoodWaypoint.points'), // level.routes ids the Scene edits (river_flow prefers them)
    net: { pos: nw.pos.map(r3), yaw: nw.yaw, zoneCenter: vec(nt, 'zoneCenter'), zoneSize: vec(nt, 'zoneSize'), capacity: num(nt, 'capacity'), randomYaw: num(nt, 'randomYaw') !== 0 },
    conveyor: { points: refs(cv, 'points').map(pt), speed: num(cv, 'speed'), pickInterval: num(cv, 'pickInterval'), minLogSpacing: num(cv, 'minLogSpacing'), jumpDuration: num(cv, 'jumpDuration'), jumpPower: num(cv, 'jumpPower') },
    storagePos: (JSON.parse(fs.readFileSync(graphFile, 'utf8')).nodes.find((n) => /Destination Storage/.test(n.name)) || { world: {} }).world.pos || null, // informational (the sim uses the level's source storage)
  };
}
