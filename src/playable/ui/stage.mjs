// Pure maths of the UI editor stage (no DOM): what a pointer drag does to an element. `v` = the element,
// u = container px per design px of that element (runtime element(id).u), dx / dy = pointer delta in container px. Results are rounded design values.

/** move: Shift locks the dominant axis */
export function moveDrag(v, dx, dy, u, shift = false) {
  const lockX = shift && Math.abs(dy) > Math.abs(dx), lockY = shift && Math.abs(dx) >= Math.abs(dy);
  return { x: Math.round((v.x || 0) + (lockX ? 0 : dx) / u), y: Math.round((v.y || 0) + (lockY ? 0 : dy) / u) };
}

/** rotate knob: angle of the pointer around the element centre (cx, cy), 0 = straight up; Shift snaps to 15 deg */
export function rotateDrag(px, py, cx, cy, shift = false) {
  const deg = Math.atan2(px - cx, -(py - cy)) * 180 / Math.PI;
  return { rot: shift ? Math.round(deg / 15) * 15 : Math.round(deg) };
}

/** resize handle hs = [sx, sy] in -1 / 0 / 1 (e.g. [1, 0] = east, [-1, -1] = north-west), in the element's rotated frame; the opposite edge stays put
 *  (the runtime places the pivot at x / y, so x / y move by the pivot's share of the growth); Shift on a corner keeps the ratio */
export function resizeDrag(v, hs, dx, dy, u, shift = false) {
  const a = (v.rot || 0) * Math.PI / 180, ssx = v.scaleX ?? v.scale ?? 1, ssy = v.scaleY ?? v.scale ?? 1;
  const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a), [sx, sy] = hs, kx = ssx * u, ky = ssy * u;
  let w = Math.max(4, v.w + sx * lx / kx), h = Math.max(4, v.h + sy * ly / ky);
  if (shift && sx && sy) { const k = Math.max(w / v.w, h / v.h); w = v.w * k; h = v.h * k; }
  const [px, py] = v.pivot || [0.5, 0.5], sh = (s, p) => (s > 0 ? p : s < 0 ? -(1 - p) : 0);
  const cl = [sh(sx, px) * (w - v.w) * kx, sh(sy, py) * (h - v.h) * ky];
  const cx = cl[0] * Math.cos(a) - cl[1] * Math.sin(a), cy = cl[0] * Math.sin(a) + cl[1] * Math.cos(a);
  return { w: Math.round(w), h: Math.round(h), x: Math.round((v.x || 0) + cx / u), y: Math.round((v.y || 0) + cy / u) };
}

/** the 8 resize handles: [name, sx, sy] */
export const HANDLES = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]];
