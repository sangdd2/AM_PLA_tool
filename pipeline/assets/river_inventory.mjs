// Node-only inventory of Unity mesh FBXs (no browser): model hierarchy, mesh geometry counts, material names, textures.
// Usage: node river_inventory.mjs <file.fbx> [...]  -> JSON on stdout. Uses fbx_parse.mjs (binary FBX only).
import fs from 'node:fs';
import { readFbxTree, readFbx } from './fbx_parse.mjs';

const f = process.argv[2];
const { models, roots, settings } = readFbx(f);
const { top } = readFbxTree(f);
const objs = top.find((n) => n.name === 'Objects');
const geo = new Map(); // geometry uid -> {verts, tris, name}
for (const o of objs.children) {
  if (o.name !== 'Geometry') continue;
  const vtx = o.children.find((c) => c.name === 'Vertices');
  const pvi = o.children.find((c) => c.name === 'PolygonVertexIndex');
  const nVerts = vtx ? vtx.props[0].length / 3 : 0;
  let tris = 0, poly = 0;
  if (pvi) for (const v of pvi.props[0]) { poly++; if (v < 0) { tris += poly - 2; poly = 0; } }
  geo.set(o.props[0], { verts: nVerts, tris, name: String(o.props[1]).split('\x00')[0] });
}
const r = (a) => a.map((v) => +(+v).toFixed(4));
const nodes = [];
const walk = (uid, depth) => {
  const m = models.get(uid);
  const mesh = m.mesh ? geo.get(m.mesh.uid) : null;
  nodes.push({ depth, name: m.name, type: m.type, t: r(m.t), r: r(m.r), s: r(m.s), pre: r(m.pre), geoT: r(m.geoT), geoR: r(m.geoR), geoS: r(m.geoS), verts: mesh?.verts ?? 0, tris: mesh?.tris ?? 0, mats: m.materials });
  for (const c of m.children) walk(c, depth + 1);
};
for (const u of roots) walk(u, 0);
const meshNodes = nodes.filter((n) => n.tris > 0);
const out = {
  file: f, settings, nodeCount: nodes.length, meshNodes: meshNodes.length,
  tris: meshNodes.reduce((a, n) => a + n.tris, 0), verts: meshNodes.reduce((a, n) => a + n.verts, 0),
  materials: [...new Set(nodes.flatMap((n) => n.mats))],
  nodes,
};
process.stdout.write(JSON.stringify(out, null, 1));
