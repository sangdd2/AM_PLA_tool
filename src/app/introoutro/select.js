// Timeline multi-select helpers (pure, no store/DOM): selection toggling and group-move clamping.
export const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
// delta (s) for a group drag: the dragged clip's start `p0` is snapped (`snap`), then the delta is clamped so no clip starts
// below 0 and none passes `maxAt` (when given). `starts` = start times of every selected clip.
export function groupDelta(starts, p0, dt, snap, maxAt) {
  let d = snap(p0 + dt) - p0;
  d = Math.max(d, -Math.min(...starts));
  if (Number.isFinite(maxAt)) d = Math.min(d, maxAt - Math.max(...starts));
  return d;
}
export const rectsHit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
