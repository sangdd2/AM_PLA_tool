// Map_02_Noel = Map_02 + Christmas decoration (docs/MAP2_NOEL.md). No data is copied: the bundle is derived from the Map_02 bundle,
// so a change to Map_02 flows into Noel. Gameplay is identical; the decoration is view only (src/runtime/noel.js reads level.noel).
// Pure: no DOM, no THREE.
export const NOEL_ID = 'map2noel';

// Props the author can select / move / scale / delete in the Scene tab (level.addedNodes, fake models `noel:*`). Unity coordinates.
// Positions are estimates read from a top view: move them in the Scene tab.
export const NOEL_NODES = [
  // main tree: replaces the tower `M5_tower (1)` (hidden by TOWER_HIDE) at its position
  { id: 'noel_maintree', name: 'Noel_MainTree', model: 'noel:bigtree', parentId: null, pos: [-25.4, 2.2, -26.1], rot: [0, 0, 0], scale: [1, 1, 1], height: 46, count: 40 },
  // secondary tree
  { id: 'noel_bigtree_1', name: 'Noel_SubTree', model: 'noel:bigtree', parentId: null, pos: [92, 0, -30], rot: [0, 0, 0], scale: [1, 1, 1], height: 24, count: 18 },
  { id: 'noel_gifts_1', name: 'Noel_Gifts_1', model: 'noel:gifts', parentId: null, pos: [80, 0, -52], rot: [0, 0, 0], scale: [1, 1, 1], count: 12 },
  { id: 'noel_gifts_2', name: 'Noel_Gifts_2', model: 'noel:gifts', parentId: null, pos: [98, 0, -12], rot: [0, 0, 0], scale: [1, 1, 1], count: 12 },
  { id: 'noel_gifts_3', name: 'Noel_Gifts_3', model: 'noel:gifts', parentId: null, pos: [68, 0, -66], rot: [0, 0, 0], scale: [1, 1, 1], count: 10 },
  { id: 'noel_gifts_4', name: 'Noel_Gifts_4', model: 'noel:gifts', parentId: null, pos: [104, 0, -24], rot: [0, 0, 0], scale: [1, 1, 1], count: 10 },
  { id: 'noel_gifts_5', name: 'Noel_Gifts_5', model: 'noel:gifts', parentId: null, pos: [86, 0, 30], rot: [0, 0, 0], scale: [1, 1, 1], count: 10 },
  { id: 'noel_gifts_6', name: 'Noel_Gifts_6', model: 'noel:gifts', parentId: null, pos: [-45, 0, -12], rot: [0, 0, 0], scale: [1, 1, 1], count: 10 },
  { id: 'noel_snowman_1', name: 'Noel_Snowman_1', model: 'noel:snowman', parentId: null, pos: [92, 0, -18], rot: [0, 0, 0], scale: [1, 1, 1], height: 7 },
  { id: 'noel_snowman_2', name: 'Noel_Snowman_2', model: 'noel:snowman', parentId: null, pos: [74, 0, -60], rot: [0, 0, 0], scale: [1, 1, 1], height: 7 },
  { id: 'noel_sign_1', name: 'Noel_MerryChristmasSign', model: 'noel:sign', parentId: null, pos: [60, 0, -40], rot: [0, 0, 0], scale: [1, 1, 1], height: 9 },
];
// the tower node the main tree replaces
export const TOWER_HIDE = { '#h9d7ee6d22d': { hidden: true } }; // M5_tower (1)

export const NOEL_CONFIG = {
  enabled: true,
  snow: { enabled: true, count: 900, size: 2, speed: 16, wind: [3, 1], radius: 230, height: 150, alpha: 0.95 },
  trees: { enabled: true, star: true },
  buildings: { enabled: true },
  planes: { enabled: true },
  workers: { enabled: true },
  warm: { enabled: true },
};

/** Map_02 bundle -> Map_02_Noel bundle (shares sceneGraph/layout/models by reference; only the label, id and level patch differ). */
export function makeMap2Noel(b) {
  if (!b) return null;
  return {
    ...b,
    id: NOEL_ID,
    label: 'Map_02_Noel',
    // merge-patch over the Map_02 base level (arrays replace wholesale)
    levelPatch: { ...(b.levelPatch || {}), name: 'Map_02_Noel', noel: structuredClone(NOEL_CONFIG), addedNodes: structuredClone(NOEL_NODES), sceneOverrides: structuredClone(TOWER_HIDE),
      // real intro: Fun preset intro (swoop-in camera, clouds, sun rays, sparkles) + the title banner (the template removes it: fx.removed) with a Noel title
      introOutro: { active: 'fun3', presets: { fun3: { fx: { removed: [], params: { texts: { title: { vi: 'Merry Christmas!', en: 'Merry Christmas!' } } } } } } } },
  };
}
