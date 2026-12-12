import fs from 'fs';
import * as THREE from 'three';
import { decodeGraph, unityTRS } from '../../src/runtime/world.js';
const b = JSON.parse(fs.readFileSync('data/maps/map2/map2.json'));
const g = decodeGraph({ graph: b.sceneGraph });
const W = new Map(); for (const n of g.nodes) { const m = unityTRS(n.local.pos, n.local.rot, n.local.scale); const p = n.parentId && W.get(n.parentId); W.set(n.id, p ? new THREE.Matrix4().multiplyMatrices(p, m) : m); }
for (const n of g.nodes) if (/tower/i.test(n.name)) { const v = new THREE.Vector3().setFromMatrixPosition(W.get(n.id)); const s = new THREE.Vector3().setFromMatrixScale(W.get(n.id)); console.log(n.id, n.name, n.model, n.node, n.active, [v.x, v.y, -v.z].map((x) => +x.toFixed(1)), s.toArray().map((x) => +x.toFixed(2)), 'kids', g.nodes.filter((k) => k.parentId === n.id).length); }
console.log([...new Set(g.nodes.filter((n) => /worker/i.test(n.name)).map((n) => `${n.name}|${n.model}|${n.skinned}`))]);
