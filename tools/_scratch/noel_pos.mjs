import fs from 'fs';
import * as THREE from 'three';
import { decodeGraph, unityTRS } from '/home/sangdd/Game/Tho Moc/Tools/ThoMocStudio/src/runtime/world.js';
const b = JSON.parse(fs.readFileSync('/home/sangdd/Game/Tho Moc/Tools/ThoMocStudio/data/maps/map2/map2.json'));
const g = decodeGraph({ graph: b.sceneGraph });
const byId = new Map(), W = new Map();
for (const n of g.nodes) { byId.set(n.id, n); const m = unityTRS(n.local.pos, n.local.rot, n.local.scale); const p = n.parentId && W.get(n.parentId); W.set(n.id, p ? new THREE.Matrix4().multiplyMatrices(p, m) : m); }
const pos = (n) => { const v = new THREE.Vector3().setFromMatrixPosition(W.get(n.id)); return [v.x, v.y, -v.z].map((x) => +x.toFixed(0)); };
const sel = (re) => g.nodes.filter((n) => re.test(n.name) && n.model);
const trees = sel(/^M5_Tree_\d/); const xs = trees.map(pos);
console.log('trees', trees.length, 'x', Math.min(...xs.map(p=>p[0])), Math.max(...xs.map(p=>p[0])), 'z', Math.min(...xs.map(p=>p[2])), Math.max(...xs.map(p=>p[2])));
console.log('treeModels', [...new Set(trees.map((n) => n.model + '|' + n.node))]);
for (const n of sel(/^Building_|^M5_House/)) console.log(n.name, n.model, n.active, pos(n));
const planes = g.nodes.filter((n) => /^plane_?01$/i.test(n.name)); for (const n of planes) console.log('PLANE', n.name, n.model, pos(n));
console.log(JSON.stringify(b.layout.camera), b.layout.slots?.length);
console.log(b.layout.slots.map(s=>JSON.stringify(s.pos||s.park||Object.keys(s))).join(' '));
