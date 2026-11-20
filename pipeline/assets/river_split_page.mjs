// Browser side of river_split.mjs (served by that driver). Splits one FBX into one GLB per mesh node.
// Each piece: world transform baked (FBX unit scale -> metres), pivot at base centre (x and z centred, min y = 0),
// materials as MeshStandardMaterial named after the FBX material with its FBX diffuse colour (no textures here).
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

window.splitFbx = async (url) => {
  const buf = await (await fetch(url)).arrayBuffer();
  const root = new FBXLoader().parse(buf, '');
  const unit = (root.userData?.unitScaleFactor ?? 100) / 100; // Unity import: FBX cm -> m
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.scale.setScalar(unit);
  wrap.updateMatrixWorld(true);
  const meshes = [];
  wrap.traverse((o) => { if (o.isMesh && o.geometry.attributes.position) meshes.push(o); });
  const out = [];
  for (const mesh of meshes) {
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const tris = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    if (tris < 1) continue;
    const offset = [(bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2].map((v) => +v.toFixed(4)); // base centre in composite space
    geo.translate(-offset[0], -offset[1], -offset[2]);
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new THREE.Vector3());
    const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mats = src.map((m) => new THREE.MeshStandardMaterial({ name: m?.name || 'mat', color: m?.color ? m.color.clone() : new THREE.Color(1, 1, 1), roughness: 1, metalness: 0 }));
    const piece = new THREE.Mesh(geo, Array.isArray(mesh.material) ? mats : mats[0]);
    piece.name = mesh.name || 'mesh';
    const scene = new THREE.Scene();
    scene.add(piece);
    const glb = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: false, animations: [] });
    out.push({
      node: piece.name,
      offset,
      glb: toB64(glb),
      bytes: glb.byteLength,
      tris: Math.round(tris),
      verts: geo.attributes.position.count,
      size: [size.x, size.y, size.z].map((v) => +v.toFixed(4)),
      hasUV: !!geo.attributes.uv,
      materials: mats.map((m) => ({ name: m.name, color: '#' + m.color.getHexString() })),
    });
  }
  return { unit, pieces: out, nodeCount: meshes.length };
};
window.splitReady = true;
