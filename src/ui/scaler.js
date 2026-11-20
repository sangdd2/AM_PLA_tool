// ONE canvas scaler for the built-in theme UI (HUD, pins, toasts, tutorial hand / caption, end card). Pure.
// Unity CanvasScaler (ScaleWithScreenSize): u = 2^lerp(log2(w/refW), log2(h/refH), match), the Map4 doc uses match 1 (height).
// The theme is authored in CSS px on a 390x844 stage = 844 px for the 1920 reference height, so uiScale = u / (844/1920):
// multiply EVERY authored px by it and the layout is identical on every device with the same aspect (iPhone 14 = 1).
export const REF = { portrait: [1080, 1920], landscape: [1920, 1080] }; // landscape = the reference turned (w >= h)
export const MATCH = 1;
export const AUTHOR_PX_PER_REF = 844 / 1920;
export function canvasUnit(w, h, match = MATCH) {
  const [rw, rh] = w >= h ? REF.landscape : REF.portrait;
  return 2 ** ((1 - match) * Math.log2(w / rw) + match * Math.log2(h / rh));
}
export const uiScale = (w, h, match = MATCH) => (w > 0 && h > 0 ? canvasUnit(w, h, match) / AUTHOR_PX_PER_REF : 1);
