// PAPlaneManager advances the prefab index when allocating a pool slot. Reuse
// keeps the model of that slot even when the random spawn order changes.
export const PLANE_MODELS = ['plane_01', 'plane_02', 'plane_05b'];

export function planeModel(poolId) {
  return PLANE_MODELS[(poolId - 1) % PLANE_MODELS.length];
}

// Shared GLB plane materials: lift the unlit sides with a texture-tinted emissive share, so the hue stays (the blue trilight
// ambient otherwise greys the white body and mutes the accents). Actors only; the world gains in lighting.js are untouched.
export const PLANE_LIFT = 0.4;
export function liftPlane(rig) {
  rig.traverse((o) => {
    for (const m of [].concat(o.material || [])) if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = PLANE_LIFT; m.needsUpdate = true; }
  });
}
