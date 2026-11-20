// Fallback flat colours, hand-picked per model / node name from the Unity look. Since R3 the GLBs keep TEXCOORD_0 and
// assets.js samples the material texture instead; this table is used only when a mesh has no UVs, the material or its
// texture is missing from the pack, or the node is in FLAT_NODES (see docs/ASSETS.md "R3 resolution").
const FOLIAGE = new Set(['Assets_026', 'Assets_023', 'Assets_014', 'Assets_021', 'Assets_007', 'Assets_008', 'Assets_010',
  'Assets_025', 'Assets_009001', 'Assets_011', 'Assets_033']);
const TRUNK = new Set(['Assets_029', 'Assets_013', 'Assets_020', 'Assets_024', 'Assets_013001']);

export function fallbackColor(model, node = '', mat = '') {
  const n = node || '';
  if (mat === 'M_Wood' || /^(Log|Plank|Wood)/.test(n)) return '#b9773f';
  if (/Terrain|ground/i.test(mat)) return '#8fae5a';
  if (/road/i.test(mat)) return '#6d6d6d';
  if (/Roadline/i.test(mat)) return '#f2f2f2';
  switch (model) {
    case 'tree_props_a':
      if (/^LB_Rock/.test(n)) return '#9a9a92';
      if (FOLIAGE.has(n)) return '#4f9a3c';
      if (TRUNK.has(n)) return '#7a5232';
      return '#cdb48a';
    case 'tree_props_m2': return '#d8c79f';
    case 'sawmill_m1_machine':
    case 'cutting_machine':
      if (/^Dao/.test(n)) return '#dfe4ea';
      if (/^ConveyorRoll/.test(n)) return '#8a8f96';
      if (/^Conveyor/.test(n)) return '#3e4247';
      if (/^Can_gat/.test(n)) return '#e0b030';
      return '#4f7fb0';
    case 'sawmill_m1_building':
    case 'cutting_building':
      return '#d26a3c';
    case 'sawmill_m1_building_break':
    case 'cutting_building_break':
      return '#a58a6a';
    case 'truck_1': case 'truck_2': case 'truck_3':
      return /Truck_300[2-5]/.test(n) ? '#2b2b2b' : '#3f86c9';
    case 'sawmill_layout':
      if (/^Plane$/.test(n)) return '#8fae5a';
      if (/Bezier|Plane003/.test(n)) return '#7a7a76';
      return '#c7b58c';
    case 'logger': return '#3d7bd9';
    case 'forklift': return '#f2c230';
    case 'helicopter': return '#d8d8d8';
    default: return '#c9c2b0';
  }
}
