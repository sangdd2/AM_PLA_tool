// UI checks from createUI().measure() (UI editor live list, preflight). Pure.
// -> [{severity, code, elementId, message_vi, message_en, ref}]
// PINFIX: truck pin element ids are 'truck.<id>' (truck_buttons.js TRUCK_TAP_PREFIX). Pure.
export const isPinId = (id) => typeof id === 'string' && id.startsWith('truck.');
// pair text for ui.pin_overlap: pin covered by X (when the pin is the one hidden) or pin covering X
export function pinOverlapText(a, b) {
  const pinA = isPinId(a), pin = pinA ? a : b, other = pinA ? b : a;
  const hidden = pinA; // a is the element that the overlap check listed as occluded
  return hidden
    ? { vi: `Nút xe ${pin} bị che bởi ${other}`, en: `Truck pin ${pin} is covered by ${other}` }
    : { vi: `Nút xe ${pin} che ${other}`, en: `Truck pin ${pin} covers ${other}` };
}

export function checksFromMeasure(list = []) {
  const out = [];
  const add = (severity, code, it, vi, en, extra = {}) => out.push({ severity, code, elementId: it.elementId, message_vi: vi, message_en: en, ref: { kind: 'ui', id: it.elementId }, ...extra });
  const seen = new Set();
  for (const it of list) {
    if (it.overflow) add('warning', 'ui.overflow', it, `Chữ bị tràn: ${it.elementId}`, `Text overflows: ${it.elementId}`);
    if (it.tooSmall) add('warning', 'ui.touch_small', it, `Vùng chạm nhỏ (${it.minTouchPx}px < 44px): ${it.elementId}`, `Touch target too small (${it.minTouchPx}px < 44px): ${it.elementId}`);
    if (it.outsideSafe) add('warning', 'ui.outside_safe', it, `Ngoài vùng an toàn: ${it.elementId}`, `Outside the safe area: ${it.elementId}`);
    for (const o of it.occludedBy || []) {
      const k = [it.elementId, o].sort().join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      // PINFIX: a truck pin never moves to avoid anything; an overlap that involves one is an informational warning
      if (isPinId(it.elementId) || isPinId(o)) {
        const m = pinOverlapText(it.elementId, o);
        add('warning', 'ui.pin_overlap', it, m.vi, m.en, { other: o });
        continue;
      }
      add('warning', 'ui.overlap', it, `Chồng lên nhau: ${it.elementId} và ${o}`, `Overlap: ${it.elementId} and ${o}`, { other: o });
    }
  }
  return out;
}
