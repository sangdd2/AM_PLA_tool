// Map_02_Noel = Map_02 + Christmas decoration (docs/MAP2_NOEL.md). No data is copied: the bundle is derived from the Map_02 bundle,
// so a change to Map_02 flows into Noel. Gameplay is identical; the decoration is view only (src/runtime/noel.js reads level.noel).
// Pure: no DOM, no THREE.
export const NOEL_ID = 'map2noel';

// Props the author can select / move / scale / delete in the Scene tab (level.addedNodes, fake models `noel:*`). Unity coordinates.
// Positions are estimates read from a top view: move them in the Scene tab.
export const NOEL_NODES = [
  { id: 'noel_bigtree_1', name: 'Noel_BigTree', model: 'noel:bigtree', parentId: null, pos: [92, 0, -30], rot: [0, 0, 0], scale: [1, 1, 1], height: 26 },
  { id: 'noel_gifts_1', name: 'Noel_Gifts_1', model: 'noel:gifts', parentId: null, pos: [80, 0, -52], rot: [0, 0, 0], scale: [1, 1, 1], count: 6 },
  { id: 'noel_gifts_2', name: 'Noel_Gifts_2', model: 'noel:gifts', parentId: null, pos: [98, 0, -12], rot: [0, 0, 0], scale: [1, 1, 1], count: 6 },
  { id: 'noel_snowman_1', name: 'Noel_Snowman_1', model: 'noel:snowman', parentId: null, pos: [92, 0, -18], rot: [0, 0, 0], scale: [1, 1, 1], height: 7 },
  { id: 'noel_snowman_2', name: 'Noel_Snowman_2', model: 'noel:snowman', parentId: null, pos: [74, 0, -60], rot: [0, 0, 0], scale: [1, 1, 1], height: 7 },
];

export const NOEL_CONFIG = {
  enabled: true,
  snow: { enabled: true, count: 900, size: 2, speed: 16, wind: [3, 1], radius: 230, height: 150, alpha: 0.95 },
  trees: { enabled: true, star: true },
  buildings: { enabled: true },
  planes: { enabled: true },
};

/** Map_02 bundle -> Map_02_Noel bundle (shares sceneGraph/layout/models by reference; only the label, id and level patch differ). */
export function makeMap2Noel(b) {
  if (!b) return null;
  return {
    ...b,
    id: NOEL_ID,
    label: 'Map_02_Noel',
    // merge-patch over the Map_02 base level (arrays replace wholesale)
    levelPatch: { ...(b.levelPatch || {}), name: 'Map_02_Noel', noel: structuredClone(NOEL_CONFIG), addedNodes: structuredClone(NOEL_NODES) },
  };
}
