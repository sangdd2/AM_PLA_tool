// PAPlaneManager advances the prefab index when allocating a pool slot. Reuse
// keeps the model of that slot even when the random spawn order changes.
export const PLANE_MODELS = ['plane_01', 'plane_02', 'plane_05'];

export function planeModel(poolId) {
  return PLANE_MODELS[(poolId - 1) % PLANE_MODELS.length];
}
