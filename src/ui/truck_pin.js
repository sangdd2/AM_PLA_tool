// WSBTN: truck pin element factory (UIBTN truck button, docs/UI.md §11, docs/TRUCKBTN.md). Shared by the DOM placement
// in createUI (src/ui/index.js) and the world-space layer (src/runtime/ws_layer.js). No placement here: the caller owns
// position, visibility and the state flip animation. Same classes, parts and per-state overrides as before the split.
//
//   createTruckPinElement({doc, id, truckId}) -> e   (the element record; e.w is the button, detached)
//   styleTruckPin(e, spec, P, ctx)                   theme of the pin (label box, badge, ring) for one state
//   updateTruckPinElement(e, b, ctx)                 state attributes, label, amount and progress ring of one button model
//     ctx: {S, fmt, money$, textFont, guided, tapId, spec}
import { specCss, textCss, tokenValue } from './theme.js';

// PINFIX: layer order at which the truck-pin layer goes above the HUD (the HUD is one stacking level above the world layer)
export const PIN_ABOVE_HUD_Z = 10;
// z offset of a plane bubble from its parking slot index (target slot while moving); gate planes (no slot) by gate index, below all slots
export const slotStackZ = (t) => (t.slot != null ? 100 + t.slot * 10 : t.gate != null ? 50 + t.gate : 50);

export const BADGE_SVG = {
  go: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#1d4d08" stroke-width="2"/><path d="M6.8 12h8.4M11.6 7.6 16 12l-4.4 4.4" fill="none" stroke="#2b9a0b" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  hourglass: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#3a4150" stroke-width="2"/><path d="M8 6.2h8M8 17.8h8M9.2 6.2c0 3.6 5.6 4 5.6 5.8s-5.6 2.2-5.6 5.8M14.8 6.2c0 3.6-5.6 4-5.6 5.8s5.6 2.2 5.6 5.8" fill="none" stroke="#4a5263" stroke-width="1.7" stroke-linecap="round"/><path d="M10 17.3h4L12 14.4z" fill="#e8a317"/></svg>',
};

const mk = (doc, tag, cls, parent) => {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
};

export function createTruckPinElement({ doc, id, truckId }) {
  // a <button> (tap rule: data-btn is set only while the button is enabled, see updateTruckPinElement)
  const w = doc.createElement('button');
  w.type = 'button';
  w.className = 'lcui-el lcui-tb';
  w.dataset.ui = id;
  w.style.display = 'none';
  const inn = mk(doc, 'div', 'lcui-in', w);
  const anim = mk(doc, 'div', 'lcui-anim', inn);
  const e = { id, comp: 'button.truck', w, inn, anim, body: null, tx: null, ic: null, sub: null, state: null, shown: false, sig: '', size: null, placed: null, styleKey: '', isTruck: true, truck: truckId };
  w.dataset.truck = truckId;
  e.lbl = mk(doc, 'span', 'lcui-tlbl', anim);
  e.tx = mk(doc, 'span', 'lcui-tx', e.lbl);
  e.pin = mk(doc, 'div', 'lcui-tpin', anim);
  e.ic = mk(doc, 'img', 'lcui-ic', e.pin);
  e.ic.alt = ''; e.ic.draggable = false;
  e.fillClip = mk(doc, 'span', 'lcui-fillclip', e.pin);
  e.fillImg = mk(doc, 'img', '', e.fillClip);
  e.fillImg.alt = ''; e.fillImg.draggable = false;
  e.badge = mk(doc, 'span', 'lcui-tbadge', e.pin);
  e.amt = mk(doc, 'span', 'lcui-tamt lcui-tx', e.pin);
  e.ring = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.ring.setAttribute('class', 'lcui-tring');
  e.ring.setAttribute('viewBox', '0 0 100 100');
  e.ring.setAttribute('preserveAspectRatio', 'none');
  e.ring.innerHTML = '<circle cx="50" cy="44" r="40" fill="none" stroke-width="7"/><circle cx="50" cy="44" r="40" fill="none" stroke-width="7" stroke-linecap="round" transform="rotate(-90 50 44)" pathLength="100" stroke-dasharray="0 100"/>';
  e.pin.appendChild(e.ring);
  e.emo = mk(doc, 'img', 'lcui-temo', e.pin); // EmojiAngry: shown only in the 'emoji' mode (Unity noSlotEmojiSprite)
  e.emo.alt = ''; e.emo.draggable = false; e.emo.style.display = 'none';
  e.body = e.pin; // the pin is the element's box (bg image, size)
  e.parts = { icon: e.ic, badge: e.badge, label: e.lbl, amount: e.amt, ring: e.ring, processFill: e.fillImg, emojiAngry: e.emo };
  for (const [k, n] of Object.entries(e.parts)) if (n) n.dataset.part = k;
  return e;
}

// theme of the truck pin in one state: label pill box, badge (built-in SVG or image), ring colours, guided ring colour
export function styleTruckPin(e, spec, P, ctx) {
  const t = ctx.tokens();
  const lp = P.label || {}, lb = spec.labelBox || {};
  const box = specCss({ bg: lb.bg, border: lb.border, radius: lb.radius, shadow: lb.shadow, padding: lb.padding }, t, ctx.imageUrl, ctx.imageMeta).box;
  const off = lp.offset && (lp.offset[0] || lp.offset[1]) ? `;translate:${+lp.offset[0] || 0}px ${+lp.offset[1] || 0}px` : '';
  e.lbl.style.cssText = box + ';' + textCss(lp.font || spec.font, t) + off + (lp.visible === false ? ';display:none' : '');
  e.anim.style.setProperty('--tbgap', (spec.gap ?? 2) + 'px');
  const bp = P.badge || {};
  const bsz = bp.size || 22;
  const bimg = bp.image ? ctx.imageUrl(bp.image) : null;
  const bsvg = BADGE_SVG[bp.svg];
  if (bp.visible === false || (!bimg && !bsvg)) { e.badge.style.display = 'none'; e.badge.innerHTML = ''; }
  else {
    const bo = bp.offset && (bp.offset[0] || bp.offset[1]) ? `;translate:${+bp.offset[0] || 0}px ${+bp.offset[1] || 0}px` : '';
    e.badge.style.cssText = `width:${bsz}px;height:${bsz}px` + bo + (bp.opacity !== undefined && bp.opacity !== 1 ? `;opacity:${bp.opacity}` : '');
    const html = bimg ? `<img src="${bimg}" alt="" draggable="false" style="display:block;width:100%;height:100%;object-fit:contain">` : bsvg;
    if (e.badge.innerHTML !== html) e.badge.innerHTML = html;
  }
  // EmojiAngry: built-in default when the theme has no part (old themes): data/ui/emoji_angry above the truck
  const ep = { image: 'emoji_angry', size: 56, ...(P.emojiAngry || {}) };
  const eu = ep.visible === false ? null : ctx.imageUrl(ep.image);
  if (!eu) e.emo.style.display = 'none';
  else {
    const eo = ep.offset || [0, 0];
    e.emo.src = eu;
    e.emo.style.cssText = `width:${ep.size}px;height:${ep.size}px;object-fit:contain;translate:${+eo[0] || 0}px ${+eo[1] || 0}px` + (ep.opacity !== undefined && ep.opacity !== 1 ? `;opacity:${ep.opacity}` : '');
  }
  const rp = P.ring || {};
  e.ringOn = rp.visible === true;
  e.ring.style.display = e.ringOn ? 'block' : 'none';
  const [c0, c1] = e.ring.querySelectorAll('circle');
  c0.setAttribute('stroke', tokenValue(rp.track, t) || 'rgba(0,0,0,.3)');
  c1.setAttribute('stroke', tokenValue(rp.color, t) || '#fff');
  const sw = String(Math.max(2, Math.min(16, (rp.height || 4) * 1.75)));
  c0.setAttribute('stroke-width', sw); c1.setAttribute('stroke-width', sw);
  e.w.style.setProperty('--tgring', tokenValue(spec.guide && spec.guide.ring, t) || '#ffe14d');
}

// state attributes (guided ring, tappable data-btn, z-order), label, amount and ring progress of one button model
export function updateTruckPinElement(e, b, ctx) {
  const { S, fmt, money$, textFont, guided, tapId, spec } = ctx;
  e.w.classList.toggle('lcui-temoji', b.mode === 'emoji'); // CSS hides the pin look, only .lcui-temo shows
  e.w.classList.toggle('lcui-tguided', guided);
  if (guided) e.w.dataset.guided = '1'; else delete e.w.dataset.guided;
  if (b.enabled && (b.mode === 'ready' || b.mode === 'collect')) { e.w.dataset.btn = tapId; e.w.removeAttribute('aria-disabled'); }
  else { delete e.w.dataset.btn; e.w.setAttribute('aria-disabled', 'true'); }
  // PINFIX: layer order among the pins (the tap goes to the topmost one). No level zIndex = the classic rule below.
  // With trucks.pin.zIndex set: ready / busy = zIndex, collect = +1, guided = +2 (zIndexByState overrides a state).
  const pin = ctx.pin || null, byS = (pin && pin.zIndexByState) || {};
  let z;
  if (pin && pin.zIndex != null) z = guided ? (byS.guided ?? pin.zIndex + 2) : b.mode === 'collect' ? (byS.collect ?? pin.zIndex + 1) : pin.zIndex;
  else z = guided ? (byS.guided ?? 3) : b.mode === 'collect' ? (byS.collect ?? 2) : Number.isInteger(spec.z) ? spec.z : '';
  // plane stacking follows the parking slot (slot 0 lowest .. last slot on top), never arrival order; parked/moving planes sit above gate planes
  e.aboveHud = z !== '' && +z >= PIN_ABOVE_HUD_Z;
  if (ctx.truck) z = (+z || 0) + slotStackZ(ctx.truck);
  e.w.style.zIndex = String(z);
  // PINFIX: a pin layer of PIN_ABOVE_HUD_Z or more lifts the whole truck-pin layer above the HUD (world layer, ws_layer.js)
  const label = b.mode === 'ready' ? S['truck.ready'] : b.mode === 'busy' ? S['truck.busy'] : b.mode === 'collect' ? S['truck.collect'] : fmt(S['truck.loading'], { n: b.cargo ?? 0, m: b.required ?? 0 });
  if (e.tx.textContent !== label) { e.tx.textContent = label; textFont(e.tx, label, e.tf); }
  e.sig = e.styleKey + '|' + label;
  const amt = b.mode === 'collect' && b.reward > 0 ? fmt(S['truck.amount'], { amount: money$(Math.round(b.reward)) }) : '';
  const ap = (spec.parts && spec.parts.amount) || {};
  if (e.amt.textContent !== amt) { e.amt.textContent = amt; textFont(e.amt, amt, ap.font); }
  e.amt.style.display = amt && ap.visible !== false ? '' : 'none';
  e.sig += '|' + amt;
  if (b.mode === 'processFill') {
    const pct = 100 * Math.min(1, Math.max(0, b.progress ?? 0));
    e.fillClip.style.setProperty('--progress', pct.toFixed(2) + '%');
  }
  if (e.ringOn) {
    const pct = b.required > 0 ? 100 * Math.min(1, Math.max(0, (b.cargo ?? 0) / b.required)) : b.mode === 'collect' ? 100 : 0;
    e.ring.lastChild.setAttribute('stroke-dasharray', `${pct.toFixed(1)} 100`);
  }
}
