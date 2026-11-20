// UIBTN: pure ortho projector of the gameplay camera for hosts without a three.js scene (UI editor preview, preflight
// measure, node tests). Same maths as src/export/preflight.js layoutProjector: Unity world [x,y,z] (left-handed, metres)
// -> screen px for one orientation of level.view.layouts (focus, orthoSize) and view.camera.gameplay.rot.
const D2R = Math.PI / 180;
function cameraAxes(rot = [40, 0, 0]) {
  const [x, y, z] = rot.map((v) => (v || 0) * D2R);
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  return {
    right: [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz],
    up: [-cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz],
    fwd: [sy * cx, -sx, cy * cx],
  };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Truck button geometry (Unity Bot1-3 prefab Canvas/FullButton: 5 x 5.5 m world-space rect centred 5.4 m above the truck
// root; the pin sprite's tip is its bottom). snapshot button.anchor (TRUCKBTN) = that centre; the UI pins the button's
// TIP to anchor - TRUCK_PIN_HALF (2.75 m), i.e. 2.65 m above the truck root (fallback TRUCK_BUTTON_LIFT when the
// snapshot has no anchor).
export const TRUCK_PIN_HALF = 2.75;
export const TRUCK_BUTTON_LIFT = 5.4 - TRUCK_PIN_HALF;

export function screenProjector(level, orientation, { width, height, pan = 0 } = {}) {
  const g0 = (level && level.view && level.view.camera && level.view.camera.gameplay) || {};
  // ThoMoc: a perspective gameplay camera (fov, the airport view) projects like the runtime (vertical fov, Unity euler)
  if (g0.fov > 0 && g0.orthographic !== true && Array.isArray(g0.pos)) {
    const { right, up, fwd } = cameraAxes(g0.rot);
    const W = width || (orientation === 'landscape' ? 844 : 390), H = height || (orientation === 'landscape' ? 390 : 844);
    const tn = Math.tan((g0.fov * D2R) / 2), aspect = W / H;
    const px = (p) => {
      const v = [p[0] - g0.pos[0], (p[1] || 0) - g0.pos[1], p[2] - g0.pos[2]];
      const z = dot(v, fwd);
      if (z <= 0.01) return { x: 0, y: 0, behind: true };
      return { x: (dot(v, right) / (z * tn * aspect) + 1) / 2 * W, y: (1 - dot(v, up) / (z * tn)) / 2 * H, behind: false };
    };
    const z0 = fwd[1] < -1e-6 ? -g0.pos[1] / fwd[1] : 300; // distance to the ground point at the screen centre
    return { px, W, H, half: z0 * tn, pxPerMetre: H / (2 * z0 * tn) };
  }
  const lay = (level && level.view && level.view.layouts && level.view.layouts[orientation]) || { orthoSize: 60, focus: [0, 0] };
  const cam = (level && level.view && level.view.camera) || {};
  const g = cam.gameplay || {};
  const { right, up } = cameraAxes(g.rot);
  const W = width || (orientation === 'landscape' ? 844 : 390), H = height || (orientation === 'landscape' ? 390 : 844);
  const half = lay.orthoSize || g.orthographicSize || 60, aspect = W / H;
  const focus = lay.focus || [0, 0];
  const px = (p) => {
    const v = [p[0] - (focus[0] + pan), (p[1] || 0), p[2] - focus[1]];
    const nx = dot(v, right) / (half * aspect), ny = dot(v, up) / half;
    return { x: (nx + 1) / 2 * W, y: (1 - ny) / 2 * H, behind: false };
  };
  return { px, W, H, half, pxPerMetre: H / (2 * half) };
}

// Unity world point of a truck button's TIP: snapshot button.anchor lowered by half the pin, else the truck position
// (pos = [x, z]) lifted.
export function truckAnchorUnity(btn, truck) {
  if (btn && Array.isArray(btn.anchor) && btn.anchor.length >= 3) return [btn.anchor[0], btn.anchor[1] - TRUCK_PIN_HALF, btn.anchor[2]];
  const p = truck && truck.pos;
  return p ? [p[0], TRUCK_BUTTON_LIFT, p[1]] : null;
}
