// Pack -> AssetBank: GLB mesh nodes and three materials built from the Unity material (data/materials.json).
// FIDELITY (docs/FIDELITY.md):
//  - UVs: the GLBs were written by three's GLTFExporter from FBXLoader geometry. The exporter keeps UVs as they are
//    (OpenGL convention, v up, like Unity) and would flip the IMAGE instead; our textures ship separately, so they
//    are uploaded with flipY = true (three's default). flipY = false sampled the palette upside down (wrong colours).
//  - Shading from materials.json `shading` (pipeline/assets/material_shading.mjs): Mobile/Diffuse and
//    Custom/Mobile/ColorDiffuse -> MeshLambertMaterial (map * _Color), Standard -> MeshStandardMaterial
//    (_Color, _Metallic, _Glossiness -> roughness 1 - smoothness), toon shaders -> Lambert (approximation),
//    the terrain shader -> Lambert with its baked colour map. `.mat` colours are sRGB; three's ColorManagement
//    converts them to linear, colour textures are SRGBColorSpace; output is sRGB (linear workflow like Unity Linear).
//  - Single-sided like Unity (Cull Back).
// API: node(), nodes(), cloneScene(), material(), appliedScale(), placeholderMaterial, image()  (unchanged) and
//      meshParts(model, fbxNodeName) -> [{geometry, matrix, hasUv, hasColor, fbxMat, slot}]  (scene graph rendering)
//      unityMaterial(name, {vertexColors, hasUv, model, node}) -> THREE.Material, mapFbxMaterial(model, fbxMat)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { fallbackColor } from './colors.js';

const toBytes = (v) => (typeof v === 'string'
  ? Uint8Array.from(atob(v), (c) => c.charCodeAt(0))
  : v);
const toDataUrl = (v) => (typeof v === 'string'
  ? (v.startsWith('data:') ? v : `data:image/webp;base64,${v}`)
  : URL.createObjectURL(new Blob([v], { type: 'image/webp' })));
const origName = (o) => (o.userData && (o.userData.originalName ?? o.userData.name)) || '';

export async function loadAssets(pack, onProgress) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const stats = { models: 0, nodes: 0, duplicateNodes: 0 };
  const models = {};
  const allNodes = {};
  const scenes = {};
  const named = {}; // model -> Map(FBX original name -> Object3D) (first in traversal order, like the pipeline)
  const meshInfo = new Map(); // 'model|node' -> {uv, fbxMat}
  const modelEntries = Object.entries(pack.models);
  const assetSteps = modelEntries.length + 1; // one step per model and one for the texture batch
  for (const [id, data] of modelEntries) {
    const bytes = toBytes(data);
    const gltf = await loader.parseAsync(bytes.slice().buffer, '');
    gltf.scene.updateMatrixWorld(true);
    const nodes = new Map();
    scenes[id] = gltf.scene;
    const byName = new Map();
    gltf.scene.traverse((o) => { const n = origName(o); if (n && !byName.has(n)) byName.set(n, o); });
    named[id] = byName;
    const list = [];
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        const info = { uv: !!o.geometry.attributes.uv, fbxMat: (Array.isArray(o.material) ? o.material[0] : o.material)?.name || '' };
        for (const k of [o.name, o.parent && o.parent.name]) if (k && !meshInfo.has(id + '|' + k)) meshInfo.set(id + '|' + k, info);
      }
      if (!o.isMesh || o.isSkinnedMesh) return;
      const path = [];
      for (let p = o.parent; p; p = p.parent) path.unshift(p.name || '');
      list.push({ name: o.name || '', path, geometry: o.geometry, offset: o.matrixWorld.clone(),
        hasUv: !!o.geometry.attributes.uv, hasColor: !!o.geometry.attributes.color });
    });
    allNodes[id] = list;
    gltf.scene.traverse((o) => {
      if (!o.isMesh || !o.name) return;
      if (nodes.has(o.name)) { stats.duplicateNodes++; return; }
      nodes.set(o.name, { geometry: o.geometry, offset: o.matrixWorld.clone() });
    });
    models[id] = nodes;
    stats.models++;
    stats.nodes += nodes.size;
    onProgress?.(stats.models / assetSteps);
  }

  // Geometry of one FBX node (same rule as pipeline/scene/glb_nodes.mjs): the named node's own mesh(es) and meshes of
  // unnamed descendants (FBXLoader puts the mesh of a node with children on an unnamed child; multi-material meshes
  // become one child mesh per primitive). matrix = mesh relative to the named node.
  const partsCache = new Map();
  function meshParts(model, name) {
    const key = model + '|' + name;
    if (partsCache.has(key)) return partsCache.get(key);
    const top = named[model]?.get(name);
    const out = [];
    if (top) {
      const inv = new THREE.Matrix4().copy(top.matrixWorld).invert();
      const visit = (o) => {
        if (o !== top && origName(o)) return; // another FBX node
        if (o.isMesh && !o.isSkinnedMesh) {
          out.push({ geometry: o.geometry, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), hasUv: !!o.geometry.attributes.uv,
            hasColor: !!o.geometry.attributes.color, fbxMat: (Array.isArray(o.material) ? o.material[0] : o.material)?.name || '', slot: out.length });
        }
        for (const c of o.children) visit(c);
      };
      visit(top);
    }
    if (top) out.nodeMatrix = top.matrixWorld.clone(); // named node in GLB model space (wrapper unit scale included)
    partsCache.set(key, out);
    return out;
  }

  const matDefs = new Map();
  const glbMap = (!Array.isArray(pack.materials) && pack.materials.glbMaterialMap) || {};
  const flatNodes = new Set((!Array.isArray(pack.materials) && pack.materials.glbFlatNodes) || []);
  for (const m of Array.isArray(pack.materials) ? pack.materials : pack.materials.materials) {
    if (!matDefs.has(m.name)) matDefs.set(m.name, m);
  }
  const texBase = new Map();
  const texKey = (file) => file.split('/').pop();
  const files = new Set([...matDefs.values()].map((d) => d.texture && d.texture.file).filter(Boolean));
  await Promise.all([...files].map(async (file) => {
    const src = pack.textures[texKey(file)] ?? pack.textures[file];
    if (!src) return;
    const t = await new THREE.TextureLoader().loadAsync(toDataUrl(src));
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = true; // see header: GLB UVs keep FBX/Unity orientation
    t.anisotropy = 4;
    texBase.set(texKey(file), t);
  }));
  onProgress?.(1);
  const texture = (file) => (file ? texBase.get(texKey(file)) || null : null);

  const matCache = new Map();
  const defaultMat = new THREE.MeshLambertMaterial({ color: 0xbcaf66 });
  function textureFor(d) {
    const base = texture(d.texture && d.texture.file);
    if (!base) return null;
    const map = base.clone();
    map.needsUpdate = true;
    map.wrapS = map.wrapT = THREE.RepeatWrapping; // Unity default wrap
    if (d.texture.tiling) map.repeat.set(...d.texture.tiling);
    if (d.texture.offset) map.offset.set(...d.texture.offset);
    return map;
  }
  // Material as Unity's shader draws it (within the shading approximations above).
  function unityMaterial(name, ctx = {}) {
    const d = name ? matDefs.get(name) : null;
    const vc = !!ctx.vertexColors;
    const uv = ctx.hasUv !== false;
    const key = d ? `${name}|${vc ? 'vc' : ''}|${uv ? 'uv' : 'nouv'}` : `?|${ctx.model}|${ctx.node}|${vc}`;
    if (matCache.has(key)) return matCache.get(key);
    let m;
    if (!d) {
      m = new THREE.MeshLambertMaterial({ color: fallbackColor(ctx.model, ctx.node, name || ''), vertexColors: vc });
    } else {
      const s = d.shading || { kind: 'lambert', color: d.color || '#ffffff', map: !!d.texture };
      const map = uv && s.map ? textureFor(d) : null;
      const color = new THREE.Color(s.color || '#ffffff');
      if (!map && s.map) color.set(fallbackColor(ctx.model, ctx.node, name)); // textured material but no UVs/texture
      const alpha = typeof d.alpha === 'number' ? d.alpha : 1;
      const common = { color, map, vertexColors: vc, transparent: alpha < 1, opacity: alpha };
      if (s.kind === 'standard') m = new THREE.MeshStandardMaterial({ ...common, metalness: s.metallic ?? 0, roughness: 1 - (s.smoothness ?? 0.5) });
      else if (s.kind === 'sprite') m = new THREE.MeshBasicMaterial({ ...common, transparent: true, side: THREE.DoubleSide, depthWrite: false });
      else if (s.kind === 'skip') m = new THREE.MeshBasicMaterial({ ...common, transparent: true, opacity: 0, depthWrite: false });
      else m = new THREE.MeshLambertMaterial(common);
      m.name = name;
      m.userData.shading = s.kind;
    }
    matCache.set(key, m);
    return m;
  }

  // Legacy lookup (materials.json glbMaterialMap): Unity name for a GLB node when the scene does not say.
  const material = (name, ctx) => {
    if (ctx) {
      const mi = meshInfo.get(ctx.model + '|' + ctx.node);
      const fbxMat = mi ? mi.fbxMat : '';
      const t = glbMap[ctx.model];
      const mapped = t ? (fbxMat in t ? t[fbxMat] : t['*']) : undefined;
      if (mapped) name = mapped;
      const flat = mapped === null || flatNodes.has(ctx.model + '|' + ctx.node);
      return unityMaterial(flat ? null : name, { vertexColors: ctx.vertexColors, hasUv: mi ? mi.uv : true, model: ctx.model, node: ctx.node });
    }
    return name ? unityMaterial(name) : defaultMat;
  };
  // FBX material name -> Unity material through materials.json glbMaterialMap (renderers without a scene material)
  const mapFbxMaterial = (model, fbxMat) => { const t = glbMap[model]; return t ? (fbxMat in t ? t[fbxMat] : t['*']) ?? null : null; };

  const imgCache = new Map();
  const unitScale = new Map((pack.index.models || []).map((m) => [m.id, m.appliedScale ?? 1]));
  return {
    stats,
    node: (model, name) => (models[model] && models[model].get(name)) || null,
    nodes: (model) => allNodes[model] || [],
    meshParts,
    hasModel: (model) => !!scenes[model],
    cloneScene: (model) => (scenes[model] ? skeletonClone(scenes[model]) : null),
    material,
    unityMaterial,
    mapFbxMaterial,
    appliedScale: (model) => unitScale.get(model) ?? 1,
    placeholderMaterial: new THREE.MeshLambertMaterial({ color: 0x9a9a9a }),
    image(base) {
      const k = Object.keys(pack.textures || {}).find((f) => texKey(f).replace(/\.\w+$/, '') === base);
      if (!k) return null;
      if (!imgCache.has(k)) imgCache.set(k, toDataUrl(pack.textures[k]));
      return imgCache.get(k);
    },
  };
}
