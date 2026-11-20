// Read the node tree of a shipped GLB (data/models/*.glb) without three's loader. Returns the NAMED nodes (FBX original
// name, extras.originalName) that carry geometry, with
//   G      world matrix of the named node in GLB model space (unit-scale wrapper + FBX hierarchy + dequantisation)
//   parts  geometry under it: the node's own mesh and meshes of unnamed child nodes (three's FBXLoader puts the mesh
//          of a node that also has children on an unnamed child), each with its matrix relative to the named node
//   box    POSITION bounds of all parts in the named node's space (quantised accessors normalised)
// Runtime rule (src/runtime/assets.js meshParts) is the same, so pipeline and runtime agree on the frame.
import fs from 'node:fs';
import * as THREE from 'three';

const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
export function glbNodes(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.toString('utf8', 20, 20 + n));
  const local = (nd) => (nd.matrix ? new THREE.Matrix4().fromArray(nd.matrix)
    : new THREE.Matrix4().compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1]))));
  const meshBox = (mi) => {
    const box = new THREE.Box3();
    for (const p of j.meshes[mi].primitives) {
      const a = j.accessors[p.attributes.POSITION];
      if (!a?.min) continue;
      const k = a.normalized ? NORM[a.componentType] || 1 : 1;
      box.expandByPoint(new THREE.Vector3(...a.min.map((v) => Math.max(v / k, -1))));
      box.expandByPoint(new THREE.Vector3(...a.max.map((v) => v / k)));
    }
    return box;
  };
  const named = [];
  const visit = (i, parentM, owner, ownerM) => {
    const nd = j.nodes[i];
    const m = new THREE.Matrix4().multiplyMatrices(parentM, local(nd));
    const nm = nd.extras?.originalName ?? nd.name ?? '';
    let cur = owner, curM = ownerM;
    if (nm) { cur = { name: nm, G: m, parts: [], box: new THREE.Box3(), skinned: false }; named.push(cur); curM = m; }
    if (nd.mesh !== undefined && cur) {
      const rel = new THREE.Matrix4().copy(curM).invert().multiply(m);
      cur.parts.push({ rel });
      cur.box.union(meshBox(nd.mesh).applyMatrix4(rel));
      if (nd.skin !== undefined) cur.skinned = true;
    }
    for (const c of nd.children || []) visit(c, m, cur, curM);
  };
  for (const r of j.scenes[j.scene ?? 0].nodes) visit(r, new THREE.Matrix4(), null, null);
  return named.filter((x) => x.parts.length);
}
