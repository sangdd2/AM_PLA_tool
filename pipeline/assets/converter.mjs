// Browser side of the FBX -> GLB converter. Loaded by converter.html inside headless Edge.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Strip FBX texture maps (textures are shipped separately via data/textures + materials.json)
// and replace materials with plain standard materials that keep the FBX name and diffuse color.
function normalizeMaterials(root) {
  const seen = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const hasColor = !!o.geometry.attributes.color;
    const mats = src.map((m) => {
      const key = (m?.name || 'mat') + '|' + (hasColor ? 'vc' : '');
      if (seen.has(key)) return seen.get(key);
      const c = m?.color ? m.color.clone() : new THREE.Color(1, 1, 1);
      const nm = new THREE.MeshStandardMaterial({
        name: m?.name || 'mat',
        color: c,
        roughness: 1,
        metalness: 0,
        vertexColors: hasColor,
      });
      seen.set(key, nm);
      return nm;
    });
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
}

function meshStats(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const idx = g.index ? g.index.count : g.attributes.position.count;
    out.push({
      name: o.name,
      skinned: !!o.isSkinnedMesh,
      verts: g.attributes.position.count,
      tris: Math.round(idx / 3),
      hasColor: !!g.attributes.color,
      hasUV: !!g.attributes.uv,
      materials: (Array.isArray(o.material) ? o.material : [o.material]).map((m) => m?.name),
      groups: g.groups.length,
    });
  });
  return out;
}

// Converts one FBX (URL) to GLB. Returns { glb(base64), info }.
// unitMode: 'none' leaves FBX units; 'unity' applies Unity's import scale (UnitScaleFactor / 100 => meters).
window.convertFbx = async (url, opts = {}) => {
  const buf = await (await fetch(url)).arrayBuffer();
  // OBJ has no unit metadata: treated as meters (scale 1).
  const isObj = url.toLowerCase().endsWith('.obj');
  const root = isObj ? new OBJLoader().parse(new TextDecoder().decode(buf)) : new FBXLoader().parse(buf, '');
  const ud = root.userData || {};
  const unitScaleFactor = ud.unitScaleFactor ?? null;
  const clips = (root.animations || []).map((c) => ({ name: c.name, duration: +c.duration.toFixed(4), tracks: c.tracks.length }));

  normalizeMaterials(root);

  const unity = opts.unitMode === 'unity' ? ((unitScaleFactor ?? 100) / 100) * (opts.globalScale ?? 1) : 1;
  const wrap = new THREE.Group();
  wrap.name = opts.rootName || 'root';
  wrap.add(root);
  wrap.scale.setScalar(unity);
  wrap.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrap);
  const size = box.getSize(new THREE.Vector3());
  const nodeNames = [];
  wrap.traverse((o) => nodeNames.push(o.name || '(unnamed)'));

  let glbBuf = null;
  if (!opts.skipGlb) {
    const exporter = new GLTFExporter();
    glbBuf = await exporter.parseAsync(wrap, { binary: true, onlyVisible: false, animations: [] });
  }

  const info = {
    url,
    unitScaleFactor,
    appliedScale: unity,
    bounds: { min: box.min.toArray().map((v) => +v.toFixed(4)), max: box.max.toArray().map((v) => +v.toFixed(4)), size: size.toArray().map((v) => +v.toFixed(4)) },
    meshes: meshStats(wrap),
    nodeCount: nodeNames.length,
    nodeNames: nodeNames.slice(0, 400),
    animations: clips,
    glbBytes: glbBuf ? glbBuf.byteLength : 0,
  };
  return { glb: glbBuf ? toB64(glbBuf) : null, info };
};

window.ready = true;
