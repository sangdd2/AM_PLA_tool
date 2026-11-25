// OUTROLOGIC (owner OUTROLOGIC, docs/OUTROLOGIC.md): the Outro camera anchor and the rules that keep trucks still in the
// Outro. Pure: no DOM, no THREE. Coordinates are Unity world (x, y, z) like every level position; the runtime maps them.
//
// view.camera.outro = { anchorKind?: 'parking'|'custom', point?, rot?, orthographicSize?, fovDeg?, moveDuration?, ease?, holdDuration? }
//   anchorKind 'parking' (default; a level without the key): point and orthographicSize are DERIVED at read time from the
//     bounds of the parking slots (level.truckSlots[].pos). Stored point/size are ignored, so the Unity point (which lands on
//     trees in our portrait view) never reaches the outro. Nothing is written back: a level without the key serialises as before.
//   anchorKind 'custom' (set by the Studio when the anchor is edited): point / orthographicSize / rot as stored; missing ones
//     fall back to the parking default.
// The anchor never depends on a truck: no truck position, no truck id, no truck count enters the result.

export const OUTRO_DEFAULTS = { moveDuration: 1.2, holdDuration: 1, ease: 'inOutCubic', fovDeg: 20, margin: 6 };
export const OUTRO_EASES = ['linear', 'inOutCubic', 'outCubic', 'inOutQuad', 'cos'];

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isVec3 = (p) => Array.isArray(p) && p.length >= 3 && p.every((x) => typeof x === 'number' && Number.isFinite(x));

// Parking area: the bounds of every truck slot (locked or not: they are all on the map). Returns null without slots.
export function parkingBounds(level) {
  const slots = (level && Array.isArray(level.truckSlots) ? level.truckSlots : []).filter((s) => isVec3(s.pos));
  if (!slots.length) return null;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const s of slots) { x0 = Math.min(x0, s.pos[0]); x1 = Math.max(x1, s.pos[0]); z0 = Math.min(z0, s.pos[2]); z1 = Math.max(z1, s.pos[2]); }
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, count: slots.length };
}

// Derived anchor from the parking bounds. The gameplay camera's pitch and height are kept (the outro looks at the lot the
// way the game does); the ortho size fits the lot's width in portrait (the narrow screen) and its depth in landscape, so
// one size frames both orientations. Aspects: portrait 390x844, landscape 844x390 (the ad's two layouts).
export function derivedOutroAnchor(level) {
  const cam = (level && level.view && level.view.camera) || {};
  const gp = cam.gameplay || { pos: [0, 150, -180], rot: [40, 0, 0], orthographicSize: 60 };
  const shot = level?.layout?.camera?.outro;
  if (level?.gameplay === 'airport' && isVec3(shot?.point?.pos)) {
    const half = gp.orthographicSize || 150;
    return { point: shot.point.pos.slice(), rot: gp.rot.slice(), source: 'gameplay',
      orthographicSize: round2(half * Math.tan((shot.fov || 15) * Math.PI / 360) / Math.tan((gp.fov || 40) * Math.PI / 360)) };
  }
  const pitch = (num(gp.rot && gp.rot[0], 40) * Math.PI) / 180;
  const b = parkingBounds(level);
  const focus = b ? [b.cx, b.cz] : [gp.pos[0], -gp.pos[2]];
  const m = OUTRO_DEFAULTS.margin;
  const halfX = b ? (b.x1 - b.x0) / 2 + m : 20;
  const halfZ = b ? (b.z1 - b.z0) / 2 + m : 20;
  const height = gp.pos[1];
  // camera position so that the ground centre of the view is the focus (Unity: ground z = pos.z + Y / tan(pitch))
  const point = [focus[0], height, focus[1] - height / Math.tan(pitch)];
  const upHalf = halfZ * Math.sin(pitch) + 0.0; // depth of the lot on the screen's vertical axis
  const portraitHalf = halfX / (390 / 844);
  const orthographicSize = Math.max(8, upHalf, portraitHalf);
  return { point, rot: gp.rot.slice(), orthographicSize: round2(orthographicSize), source: b ? 'parking' : 'gameplay' };
}

// The anchor the runtime and the Studio use: stored fields (custom) over the derived defaults. Pure and deterministic.
export function outroAnchor(level) {
  const o = (level && level.view && level.view.camera && level.view.camera.outro) || {};
  const d = derivedOutroAnchor(level);
  const custom = o.anchorKind === 'custom';
  const ease = OUTRO_EASES.includes(o.ease) ? o.ease : OUTRO_DEFAULTS.ease;
  return {
    anchorKind: custom ? 'custom' : 'parking',
    point: custom && isVec3(o.point) ? o.point.slice(0, 3) : d.point,
    rot: custom && isVec3(o.rot) ? o.rot.slice(0, 3) : d.rot,
    orthographicSize: custom && num(o.orthographicSize, 0) > 0 ? o.orthographicSize : d.orthographicSize,
    fovDeg: num(o.fovDeg, OUTRO_DEFAULTS.fovDeg),
    moveDuration: Math.max(0, num(o.moveDuration, OUTRO_DEFAULTS.moveDuration)),
    holdDuration: Math.max(0, num(o.holdDuration, OUTRO_DEFAULTS.holdDuration)),
    ease,
    source: d.source,
  };
}

// Camera-target words that depend on trucks. The outro camera must not use them (the sequencer maps them to the anchor).
export const TRUCK_TARGETS = ['truck', 'first-truck', 'yard+truck'];
export const isTruckTarget = (t) => !!t && (TRUCK_TARGETS.includes(t) || /(^|\+)truck(\+|$)/.test(t) || /^truck[:.]/.test(t));

// Outro blocks that would move or drive a truck (or make the camera follow one). Used by preflight `outro.truck_motion`
// and by the sequencer (which ignores them). Returns the offending blocks of one preset's outro scenes.
export function outroTruckMotion(preset) {
  const scenes = (preset && preset.outro && Array.isArray(preset.outro.scenes)) ? preset.outro.scenes : [];
  const bad = [];
  for (const b of scenes) {
    if (!b || typeof b !== 'object') continue;
    if (b.track === 'actor' && b.kind === 'truck') bad.push({ block: b, why: 'actor' });
    else if (b.track === 'camera' && (b.kind === 'shot' || b.kind === 'follow') && (isTruckTarget(b.target) || (b.kind === 'follow' && !b.target))) bad.push({ block: b, why: 'camera' });
  }
  return bad;
}
export const isOutroTruckBlock = (b) => !!b && ((b.track === 'actor' && b.kind === 'truck') || (b.track === 'camera' && (b.kind === 'shot' || b.kind === 'follow') && (isTruckTarget(b.target) || (b.kind === 'follow' && !b.target))));

function round2(v) { return Math.round(v * 100) / 100; }

// ---- Round B: CTA timing and camera options -------------------------------------------------------------------------
// level.introOutro.outro = { ctaDelay?: s }  (level-wide, optional; absent = the preset's own end card time, never before
// the camera arrives). ctaDelay = seconds AFTER the Outro camera arrives at the anchor when the end card / CTA appears.
export const CTA_MAX = 30;
export function ctaDelayOf(level) {
  const v = level && level.introOutro && level.introOutro.outro ? level.introOutro.outro.ctaDelay : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, CTA_MAX) : null;
}

// applyOutroOptions(preset, level) -> a copy of the preset with the Outro options applied (the preset itself is not changed):
//  - camera 'point' blocks at the outro anchor take the anchor's moveDuration / ease (view.camera.outro), so the Scene camera
//    editor's duration and easing are the ones played. Precedence: a block with `fixedMove: true` (set by expandOutroFx when the
//    OUTROFX cameraMove duration/ease is explicit) keeps its own dur/blend/ease; every other outro point block takes the anchor;
//  - end card blocks never start before the camera arrives (arrival = end of the anchor move for that ending);
//  - with introOutro.outro.ctaDelay set, the end card starts at arrival + ctaDelay.
// Pure: same inputs, same output (seek == play, restart == fresh start).
export function applyOutroOptions(preset, level) {
  if (!preset || !preset.outro || !Array.isArray(preset.outro.scenes)) return preset;
  const a = outroAnchor(level);
  const cta = ctaDelayOf(level);
  const applies = (b, r) => !b.when || b.when === 'any' || b.when === r;
  const scenes = preset.outro.scenes.map((b) => (b && b.track === 'camera' && b.kind === 'point' && b.point === 'outro' && !b.fixedMove
    ? { ...b, dur: a.moveDuration, blend: a.moveDuration, ease: a.ease } : b));
  const arrival = {};
  for (const r of ['completed', 'timeout']) {
    arrival[r] = 0;
    for (const b of scenes) if (b && b.track === 'camera' && b.kind === 'point' && b.point === 'outro' && applies(b, r)) arrival[r] = Math.max(arrival[r], (+b.at || 0) + (+b.dur || 0));
  }
  const out = scenes.map((b) => {
    if (!b || b.kind !== 'endcard') return b;
    const at = (+b.at || 0);
    const need = (r) => (cta !== null ? arrival[r] + cta : Math.max(at, arrival[r]));
    const t = b.when && b.when !== 'any' ? need(b.when) : Math.max(need('completed'), need('timeout'));
    return { ...b, at: Math.round(t * 1000) / 1000 };
  });
  return { ...preset, outro: { ...preset.outro, scenes: out } };
}
