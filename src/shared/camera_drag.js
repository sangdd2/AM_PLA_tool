// Per-axis camera drag speed (view.camera.drag.speedX / speedY). Multipliers on dragDistancePerScreen:
// missing or invalid = 1, so existing projects keep today's pan exactly. Pure (runtime, validator, tests).
export const DRAG_SPEED_MIN = 0.1, DRAG_SPEED_MAX = 10;

export function dragSpeed(drag, axis) {
  const v = drag?.[axis === 'x' ? 'speedX' : 'speedY'];
  return Number.isFinite(v) && v > 0 ? Math.min(DRAG_SPEED_MAX, Math.max(DRAG_SPEED_MIN, v)) : 1;
}

// World metres moved by a pointer delta (px) across a W-px-wide stage. dx is negated (drag right = camera left);
// dz is world Z (screen up = +Z). Same metres per px on both axes before the per-axis speed.
export function dragPanDelta(drag, dxPx, dyPx, W, fallbackPerScreen = 30) {
  const per = drag?.dragDistancePerScreen ?? fallbackPerScreen;
  return { dx: -(dxPx / W) * per * dragSpeed(drag, 'x'), dz: (dyPx / W) * per * dragSpeed(drag, 'y') };
}

// Optional oriented drag box (view.camera.drag.rotated = true; default off = old world-axis clamp, untouched).
// Frame = camera yaw (gameplay.rot[1]) on the ground: right = (cos y, -sin y), forward = (sin y, cos y) in (x, z).
// a (along right) is limited to minX..maxX and b (along forward) to minY..maxY, both absolute like the old limits
// (relative to gameplay.pos); an unset side is locked at 0, as in the unrotated mode.
export const dragRotated = (drag) => drag?.rotated === true;
// Box angle (deg, 'Góc quay'): drag.yaw when set, else the camera yaw. Only the box is turned; the pan still follows the screen axes.
export const dragYaw = (drag, camYawDeg) => (Number.isFinite(drag?.yaw) ? drag.yaw : camYawDeg);
export function clampRotatedPan(drag, yawDeg, gx, gz, px, pz) {
  const y = (yawDeg * Math.PI) / 180, c = Math.cos(y), s = Math.sin(y);
  // the start pose (pan 0) is always inside: a box drawn off the frame must not push the camera away at t=0
  const cl = (v, lo, hi) => Math.min(Math.max(hi, 0), Math.max(Math.min(lo, 0), v));
  const a = cl(px * c - pz * s, (drag.minX ?? gx) - gx, (drag.maxX ?? gx) - gx);
  const b = cl(px * s + pz * c, (drag.minY ?? gz) - gz, (drag.maxY ?? gz) - gz);
  return { x: a * c + b * s, z: -a * s + b * c };
}
// World-ground corners [x, z] of the box for the editor gizmo. (gx, gz) = the framed ground point the box is drawn around;
// (refX, refZ) = what the limits are measured from at runtime (gameplay.pos), default = (gx, gz). Using the focus instead of
// gameplay.pos here shifted the drawn box by (pos - focus) along the box axes, so Preview clamped somewhere else.
export function rotatedBoxCorners(drag, yawDeg, gx, gz, halfA = 0, halfB = 0, refX = gx, refZ = gz) {
  const y = (yawDeg * Math.PI) / 180, c = Math.cos(y), s = Math.sin(y);
  const a0 = (drag.minX ?? refX) - refX - halfA, a1 = (drag.maxX ?? refX) - refX + halfA;
  const b0 = (drag.minY ?? refZ) - refZ - halfB, b1 = (drag.maxY ?? refZ) - refZ + halfB;
  return [[a0, b0], [a1, b0], [a1, b1], [a0, b1], [a0, b0]].map(([a, b]) => [gx + a * c + b * s, gz - a * s + b * c]);
}
// Half extents of the view footprint (corners / centre in (x, unity z) ground coords, as frameRect returns them) along the camera right / forward axes.
export function yawHalfExtents(corners, center, yawDeg) {
  const y = (yawDeg * Math.PI) / 180, c = Math.cos(y), s = Math.sin(y);
  let a = 0, b = 0;
  for (const [x, nz] of corners) { const dx = x - center[0], dz = nz - center[1]; a = Math.max(a, Math.abs(dx * c - dz * s)); b = Math.max(b, Math.abs(dx * s + dz * c)); }
  return [a, b];
}
