// Map registry (docs/MAP_TAB.md). A map = scene graph (+ model/material additions) + an airport layout (routes, worker points, camera).
// Map_01 = Map4.unity = the current data (data/env.json + data/airport_layout.json + the template level) and the default;
// Map_02 = Map5.unity = data/maps/map2/map2.json (contract: docs/MAP_TAB.md), registered by the studio build via registerMapBundle.
// Pure: no DOM, no THREE. load() is synchronous (data is embedded) so export and preflight can use it.
export const DEFAULT_MAP = 'map1';
const bundles = {};
export const registerMapBundle = (id, bundle) => { bundles[id] = bundle; };

export const MAPS = [
  { id: 'map1', label: 'Map_01', load: () => ({ id: 'map1', label: 'Map_01', sceneGraph: null, layout: null, models: [], materials: [] }) },
  { id: 'map2', label: 'Map_02', load: () => bundles.map2 || null },
  { id: 'map2noel', label: 'Map_02_Noel', load: () => bundles.map2noel || null }, // Map_02 + Christmas decoration (src/shared/map2_noel.js)
  { id: 'map3', label: 'Map_03', load: () => bundles.map3 || null }, // Map9.unity (was Map6.unity) = data/maps/map3/map3.json
  { id: 'map4', label: 'Map_04', load: () => bundles.map4 || null }, // Map8.unity = data/maps/map4/map4.json
];
export const getMap = (id) => MAPS.find((m) => m.id === id) || null;
export const availableMaps = () => MAPS.filter((m) => m.load());
/** Map id of a project; a missing field means Map_01 (old projects). */
export const mapIdOf = (p) => (p && typeof p.map === 'string' && getMap(p.map) ? p.map : DEFAULT_MAP);

/** env for a map: the Map_01 env with the map's scene graph and model/material additions. Map_01 returns baseEnv itself. */
export function mapEnv(baseEnv, id) {
  const b = getMap(id)?.load();
  if (!b) throw new Error(`map "${id}" is not available in this build`);
  if (!b.sceneGraph) return baseEnv;
  const models = [...(baseEnv.models || [])];
  for (const m of b.models || []) { const mid = typeof m === 'string' ? m : m.id; if (mid && !models.some((x) => x.model === mid)) models.push({ model: mid }); }
  const names = (b.materials || []).map((m) => (typeof m === 'string' ? m : m.name || m.id)).filter(Boolean);
  return { ...baseEnv, graph: b.sceneGraph, models, materials: [...new Set([...(baseEnv.materials || []), ...names])] };
}

/** The map's own airport layout (null for Map_01: callers fall back to AIRPORT_LAYOUT = data/airport_layout.json). */
export const mapLayout = (id) => getMap(id)?.load()?.layout || null;

// Unity euler (deg, ZXY order) of a quaternion [x,y,z,w]; same format as view.camera.gameplay.rot of Map_01.
function quatToEuler([x, y, z, w]) {
  const r = (a) => Math.round(a * 1e4) / 1e4;
  const sx = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
  const D = 180 / Math.PI;
  return [r(Math.asin(sx) * D), r(Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)) * D), r(Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)) * D)];
}

/**
 * Fresh base level of a map. Map_01: the template base itself. Other maps: the template base with the map's own layout
 * (routes/worker points), gameplay camera, drag box and focus points from layout.camera; node overrides (keyed by Map_01
 * graph ids) are dropped. Everything else (params, HUD, tutorial, intro/outro, UI) stays the same.
 */
export function mapBaseLevel(baseLevel, id, applyMerge) {
  const b = getMap(id)?.load();
  // levelDefault = the author's saved Map_02 setup (Map_5.lcproj): the default instead of the Map_01 template; the layout still comes from the scene
  const lv = structuredClone(b?.levelDefault || baseLevel);
  if (!b || !b.layout) return lv;
  lv.layout = structuredClone(b.layout);
  lv.name = b.label || lv.name;
  lv.sceneOverrides = {};
  lv.addedNodes = [];
  const g = b.layout.camera?.gameplay;
  if (g && Array.isArray(g.pos) && g.pos.length === 3) {
    const old = lv.view?.camera?.gameplay || {};
    const pos = g.pos.slice();
    const rot = Array.isArray(g.rot) && g.rot.length === 4 ? quatToEuler(g.rot) : (g.rot || old.rot);
    // ground point under the camera axis (Unity z; layouts[].focus = [x, z])
    const [px, py, pz] = [rot[0] * Math.PI / 180, rot[1] * Math.PI / 180, 0];
    const t = Math.tan(px) > 1e-3 ? pos[1] / Math.tan(px) : 0;
    const focus = [Math.round((pos[0] + Math.sin(py) * t) * 1e3) / 1e3, Math.round((pos[2] + Math.cos(py) * t + pz) * 1e3) / 1e3];
    lv.view = { ...lv.view, camera: { ...lv.view?.camera, gameplay: { ...old, pos, rot, fov: g.fov || old.fov || 40, orthographic: true },
      drag: { minX: pos[0] - 60, maxX: pos[0] + 60, minY: pos[2] - 60, maxY: pos[2] + 60 } },
      layouts: Object.fromEntries(Object.entries(lv.view?.layouts || {}).map(([k, v]) => [k, { ...v, focus }])) };
  }
  return b.levelPatch && applyMerge ? applyMerge(lv, b.levelPatch) : lv;
}
