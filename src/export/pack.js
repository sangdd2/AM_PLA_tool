// Asset pack selection and encoding (CONTRACTS §4). Pure: no fs, no DOM; runs in node and in the browser.
//
// Source pack (what build/pack.mjs reads, or the full pack embedded in the studio):
//   { index:{models:[{id,file,...}],...}, materials:{materials:[{name,texture:{file}|null,...}]},
//     models:{id: Uint8Array | base64 string}, textures:{file: Uint8Array | dataURL | base64} }
// Output pack (JSON-safe, deterministic key order):
//   { format:'lumbercity.pack/1', index:{...models pruned}, materials:{...materials pruned},
//     models:{id: base64 GLB}, textures:{'data/textures/x.webp': 'data:image/webp;base64,...'} }
// Pruning: models = level `model` ids + env ids; materials = names used inside those GLBs (+ env
// material names, + the Unity names reached through materials.json glbMaterialMap except glbFlatNodes nodes,
// + ALWAYS_KEEP_MATERIALS); textures = files of those materials (+ extraTextures). `full` keeps everything.

export const PACK_FORMAT = 'lumbercity.pack/1';

/** Collect entity model ids: any `model` / `modelId` key holding a string or {id}. */
export function collectModelIds(node, out = new Set()) {
  if (Array.isArray(node)) {
    for (const v of node) collectModelIds(v, out);
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'model' || k === 'modelId') {
        if (typeof v === 'string' && v && !v.startsWith('kind:')) out.add(v); // R7: river product 'kind:<k>' = procedural look, no GLB
        else if (v && typeof v === 'object' && typeof v.id === 'string' && v.id) out.add(v.id);
      }
      collectModelIds(v, out);
    }
  }
  return out;
}

/** Explicit material names in env.json (`materials: [names]` or `material: name`). */
export function collectMaterialNames(node, out = new Set()) {
  if (Array.isArray(node)) {
    for (const v of node) collectMaterialNames(v, out);
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'materials' && Array.isArray(v)) for (const n of v) if (typeof n === 'string') out.add(n);
      if (k === 'material' && typeof v === 'string' && v) out.add(v);
      collectMaterialNames(v, out);
    }
  }
  return out;
}

export function fromBase64(b64) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

export function toBase64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}

/** Accept Uint8Array, base64 string, or data URL; return bytes. */
export function asBytes(v) {
  if (v instanceof Uint8Array) return v;
  if (typeof v === 'string') return fromBase64(v.startsWith('data:') ? v.slice(v.indexOf(',') + 1) : v);
  throw new Error('asset is neither bytes nor base64');
}

export function mimeFor(file) {
  const ext = String(file).split('.').pop().toLowerCase();
  return { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext] || 'application/octet-stream';
}

/** Parse the JSON chunk of a GLB. */
export function glbJson(bytes) {
  const u8 = asBytes(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('GLB first chunk is not JSON');
  const len = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + len)));
}

/** GLB material names (non-empty). */
export function glbMaterialNames(bytes) {
  return (glbJson(bytes).materials || []).map((m) => m.name || '').filter(Boolean);
}

// Materials kept whenever they exist in the source (ASSETS R3: belt, layout ground, slot pad ground).
export const ALWAYS_KEEP_MATERIALS = []; // (sawmill conveyor/terrain materials removed with the sawmill)

/**
 * Unity material names a model needs, following materials.json glbMaterialMap (model -> GLB material -> Unity name,
 * '*' default, null = flat) and skipping nodes listed in glbFlatNodes ('model|node'). Same lookup as
 * src/runtime/assets.js material(): map[model][glbMat] ?? map[model]['*'] ?? glbMat.
 */
export function mappedMaterialNames(modelId, bytes, materialsJson = {}) {
  const map = (materialsJson.glbMaterialMap || {})[modelId];
  const flat = new Set(materialsJson.glbFlatNodes || []);
  const json = glbJson(bytes);
  const mats = json.materials || [];
  const meshes = json.meshes || [];
  const out = new Set();
  const resolve = (glbName) => {
    let n;
    if (map) n = glbName && Object.prototype.hasOwnProperty.call(map, glbName) ? map[glbName] : map['*'];
    else n = glbName;
    if (n === undefined && map) n = glbName;
    if (n) out.add(n);
  };
  for (const node of json.nodes || []) {
    if (node.mesh === undefined) continue;
    if (flat.has(`${modelId}|${node.name || ''}`)) continue;
    for (const p of (meshes[node.mesh] && meshes[node.mesh].primitives) || []) {
      resolve(p.material === undefined ? '' : (mats[p.material] && mats[p.material].name) || '');
    }
  }
  return out;
}

/**
 * Select and encode a pack.
 * opts: { full=false, modelIds:Set|[], materialNames:Set|[], extraTextures:[files] }
 * Returns { pack, report:{models, missingModels, materials, textures, bytes:{models, textures, index, materials}} }.
 */
export function selectPack(src, opts = {}) {
  const { full = false, extraTextures = [] } = opts;
  const modelIds = new Set(opts.modelIds || []);
  const materialNames = new Set(opts.materialNames || []);
  const allModels = (src.index && src.index.models) || [];

  const wanted = full ? new Set(allModels.map((m) => m.id)) : modelIds;
  const keepModels = allModels.filter((m) => wanted.has(m.id) && src.models[m.id] !== undefined);
  const missingModels = [...wanted].filter((id) => !keepModels.some((m) => m.id === id)).sort();

  const names = new Set(materialNames);
  if (!full) {
    for (const n of ALWAYS_KEEP_MATERIALS) names.add(n);
    for (const m of keepModels) {
      for (const n of glbMaterialNames(src.models[m.id])) names.add(n);
      for (const n of mappedMaterialNames(m.id, src.models[m.id], src.materials)) names.add(n);
    }
  }
  // FINAL-R6: riverOnly materials (materials.json) ship only with a river level; sawmill packs keep their round-5 content
  const mats = ((src.materials && src.materials.materials) || []).filter((m) => (full || names.has(m.name)) && (full || opts.riverLevel || !m.riverOnly));

  const texWanted = new Set(full ? Object.keys(src.textures) : extraTextures);
  if (!full) for (const m of mats) if (m.texture && m.texture.file) texWanted.add(m.texture.file);
  const textures = Object.keys(src.textures).filter((f) => texWanted.has(f)).sort();

  const pack = {
    format: PACK_FORMAT,
    index: { ...src.index, models: keepModels },
    // FINAL-R6: the glbMaterialMap entries of the models in this pack only (the map of every river model used to ship in every export)
    materials: { ...src.materials, materials: mats, glbMaterialMap: full ? src.materials.glbMaterialMap : Object.fromEntries(Object.entries((src.materials && src.materials.glbMaterialMap) || {}).filter(([id]) => keepModels.some((m) => m.id === id))) },
    models: {},
    textures: {},
  };
  const bytes = { models: 0, textures: 0 };
  for (const m of keepModels) {
    const v = src.models[m.id];
    pack.models[m.id] = typeof v === 'string' ? v : toBase64(v);
    bytes.models += pack.models[m.id].length;
  }
  for (const f of textures) {
    const v = src.textures[f];
    pack.textures[f] = typeof v === 'string' && v.startsWith('data:') ? v : `data:${mimeFor(f)};base64,${typeof v === 'string' ? v : toBase64(v)}`;
    bytes.textures += pack.textures[f].length;
  }
  bytes.index = JSON.stringify(pack.index).length;
  bytes.materials = JSON.stringify(pack.materials).length;

  return {
    pack,
    report: {
      models: keepModels.map((m) => m.id),
      missingModels,
      materials: mats.map((m) => m.name),
      textures,
      bytes,
    },
  };
}
