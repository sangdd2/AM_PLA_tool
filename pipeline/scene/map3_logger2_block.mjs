// Map_3 second logger data (docs/MAP3_LOGGERS_DATA.md): PALoggerController loggerId 2 + PALoggingSourceController.secondLogger* + PARiver lane 2
// -> level.logger2 (Unity metres) and the 3 lane-2 trees as full level.trees entries. Read-only on the scene.
import fs from 'node:fs';
import { transformWorld } from './road_network.mjs';

const G = { logger: '00f52a7537700e7489ce6121c20e16fc', source: '7e9b6ba3abdfe7d40929f86d65668394', river: 'fa075b79cb8c24c439326758118c773e' };
const r3 = (v) => Math.round(v * 1e3) / 1e3;
export function buildLogger2(sceneFile, rawLevelFile) {
  const txt = fs.readFileSync(sceneFile, 'utf8'), blocks = new Map();
  for (const x of txt.split(/^--- !u!/m)) { const m = /^\d+ &(\d+)/.exec(x); if (m) blocks.set(m[1], x); }
  const comp = (guid) => [...blocks.values()].filter((b) => b.startsWith('114 &') && b.includes('guid: ' + guid));
  const ref = (b, k) => (new RegExp(String.raw`^  ${k}: \{fileID: (\d+)`, 'm').exec(b) || [])[1];
  const refs = (b, k) => { const i = b.indexOf(`\n  ${k}:\n`); if (i < 0) return []; const out = []; for (const ln of b.slice(i + 1).split('\n').slice(1)) { const m = /^  - \{fileID: (\d+)\}/.exec(ln); if (!m) break; out.push(m[1]); } return out; };
  const num = (b, k) => { const m = new RegExp(String.raw`^  ${k}: (-?[0-9.e-]+)`, 'm').exec(b); return m ? Number(m[1]) : undefined; };
  const goTr = (go) => [...blocks].find(([, b]) => b.startsWith('4 &') && ref(b, 'm_GameObject') === go)?.[0];
  const pt = (id) => transformWorld(sceneFile, id).pos.map(r3);
  const lg = comp(G.logger).find((b) => num(b, 'loggerId') === 2), [src] = comp(G.source), [rv] = comp(G.river);
  if (!lg || !src || !rv || !ref(src, 'secondLoggerOriginPoint')) return null; // scene without the 2-logger setup
  const go = ref(lg, 'm_GameObject'), w = transformWorld(sceneFile, goTr(go));
  const treeGos = refs(src, 'secondLoggerTrees').map((id) => ref(blocks.get(id), 'm_GameObject'));
  const raw = JSON.parse(fs.readFileSync(rawLevelFile, 'utf8'));
  const trees = treeGos.map((g) => { const t = raw.trees.find((x) => x.id === '#' + g); if (!t) throw new Error('lane-2 tree missing in raw level: ' + g); return t; });
  const rp2 = ref(rv, 'riverPoint2'), wp2 = ref(rv, 'riverWoodPoint2');
  const logger2 = {
    id: '#' + go, name: 'Logger (1)', loggerId: 2, pos: w.pos.map(r3), rot: [0, w.yaw || 0, 0],
    originPoint: pt(ref(src, 'secondLoggerOriginPoint')), deliveryPoint: pt(ref(src, 'secondLoggerDeliveryPoint')),
    trees: trees.map((t) => t.id),
    riverPoint: pt(rp2), woodPoint: wp2 ? pt(wp2) : pt(rp2),
    paths: refs(rv, 'waypoints2').map((id) => refs(blocks.get(id), 'points').map(pt)),
    pathRoutes: refs(rv, 'waypoints2').map((id) => '#' + ref(blocks.get(id), 'm_GameObject') + '.PARiverWoodWaypoint.points'), // level.routes ids the Scene edits (river_flow prefers them)
  };
  return { logger2, trees };
}
