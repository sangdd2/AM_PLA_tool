// In-game UI (CONTRACTS_V2 §4): pure DOM, used by the runtime (src/runtime/playable.js) and the UI editor preview.
//
//   createUI({root, theme, layout, strings, lang, assets, orientation, project, worldAnchor, safeArea, editMode})
//     -> { update(snapshot, events, ctx), setTheme, setLayout, setOrientation, setStrings, setSafeArea,
//          setVisible, measure(), sizeOf(id), element(id), destroy }
//
// theme: UITheme object or id (src/ui/theme.js). layout: level.view.layouts ({portrait, landscape}) or one layout
// ({hud:{id:{anchor,offset,scale,visible}}}). strings: level.ui.strings overrides. assets: {image(id), meta(id)}
// (src/ui/assets.js). project(worldPos) -> {x, y, behind} in root pixels and worldAnchor(id) -> worldPos|null are
// given by the caller (the runtime: three world positions of entities/trucks); without them world-anchored
// buttons sit at their layout anchor. Interactive elements carry data-btn (the runtime's gesture rule decides
// what is a tap: a drag never taps). ctx (optional): {t, instant, ended, endCard:{show,t,reason,cash},
// ctaVisible, hudVisible}.
import { resolveTheme, componentSpec, specCss, textCss, strokeShadow, tokenValue, partsOf, BUILTIN_THEMES } from './theme.js';
import { resolveStrings, fmt, DEFAULT_STRINGS } from './strings.js';
import { ensureFont, familyFor } from './fonts.js';
import { builtinUIAssets } from './assets.js';
import { uiScale } from './scaler.js';
import { taskBarView } from './taskbar.js';
import { truckButtonsOf, truckButtonId, tutorialElementId } from './truck_buttons.js';
import { createTruckPinElement, styleTruckPin, updateTruckPinElement } from './truck_pin.js'; // WSBTN: truck pin factory

export { resolveTheme, validateTheme, mergeTheme, overridesFor, splitOverrides, componentSpec, BUILTIN_THEMES, THEME_SCHEMA, COMPONENT_IDS, UNLOCK_STATES, COMPONENT_PARTS, TRUCK_STATES } from './theme.js';
export { truckButtonsOf, autoTruckButton, truckButtonId, truckIdOf, tutorialElementId, isV4Snapshot, TRUCK_MODES } from './truck_buttons.js';
export { screenProjector, truckAnchorUnity, TRUCK_BUTTON_LIFT, TRUCK_PIN_HALF } from './project.js';
export { resolveStrings, DEFAULT_STRINGS, STRING_KEYS } from './strings.js';
export { builtinUIAssets, uiAssetsFrom, uiAssetsFromBank, chainAssets, registerUIAssets } from './assets.js';
export { checksFromMeasure } from './checks.js';
export { ensureFont, fontCovers, UI_FONT, FONT_LIST, fontsIn } from './fonts.js';

// Default anchors for elements that level/1 layouts do not have.
const EXTRA_HUD = {
  portrait: { wait: [0.5, 0.115], toast: [0.5, 0.155], taskBar: [0.5, 0.19], upgrade: [0.5, 0.8] },
  landscape: { wait: [0.5, 0.17], toast: [0.5, 0.28], taskBar: [0.5, 0.3], upgrade: [0.5, 0.8] },
};
const UNLOCK_IDS = ['unlock.0', 'unlock.1', 'unlock.2', 'unlock.3', 'unlock.4'];
const MIN_TOUCH = 44;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const CSS = `
.lcui-root{position:absolute;inset:0;pointer-events:none;overflow:hidden;isolation:isolate;line-height:1;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.lcui-el{position:absolute;left:0;top:0;width:max-content;transform:translate(-50%,-50%);transform-origin:50% 50%;white-space:nowrap;box-sizing:border-box}
.lcui-el[data-btn]{pointer-events:auto;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
/* F1 z-order (docs/PINFIX.md "Stacking"): HUD 0 < truck pins 10 (world layer, one level) < unlock launcher + confirm 20 < tutorial hand 30 */
.lcui-el[data-ui^="unlock."]{z-index:20}
.lcui-el[data-ui="taskBar"]{z-index:300}
.lcui-el[data-ui="hand"]{z-index:30}
button.lcui-el{background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;outline:none}
.lcui-in,.lcui-anim{display:flex;align-items:center;justify-content:center;flex-direction:column;transform-origin:50% 60%}
.lcui-body{position:relative;display:flex;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden}
.lcui-body.lcui-col{flex-direction:column}
.lcui-tx{display:block;white-space:nowrap;position:relative}
.lcui-ic{display:block;flex:none;object-fit:contain;pointer-events:none;-webkit-user-drag:none}
.lcui-ov{margin-left:calc(var(--ov,0px) * -1)}
.lcui-pin{display:block;object-fit:contain;margin-bottom:-6px;position:relative;z-index:1;filter:drop-shadow(0 3px 2px rgba(0,0,0,.3))}
.lcui-tip{white-space:normal;text-align:center;line-height:1.15}
.lcui-tail{position:absolute;left:50%;bottom:-9px;width:18px;height:18px;transform:translateX(-50%) rotate(45deg);z-index:-1}
.lcui-prog{display:block;border-radius:99px;overflow:hidden;margin-top:4px}
.lcui-prog>i{display:block;height:100%;border-radius:99px;transition:width .25s}
.lcui-col2{display:flex;flex-direction:column;align-items:flex-start}
.lcui-hand{width:76px;height:86px}
.lcui-hand img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
.lcui-tbtop{position:relative}
.lcui-tbtop>*{position:absolute}
.lcui-tbtop .lcui-prog{margin:0;left:0;top:0;width:100%;min-width:0;background-size:100% 100%;background-repeat:no-repeat;overflow:visible}
.lcui-tbclip{position:absolute;overflow:hidden;border-radius:99px}
.lcui-tbclip>i{position:absolute;left:0;top:0;height:100%;border-radius:99px;transition:width .25s}
.lcui-tbms{inset:0;pointer-events:none}
.lcui-tbms>div{position:absolute;display:flex;align-items:center;justify-content:center}
.lcui-tbms img{position:absolute;display:block;object-fit:contain;pointer-events:none}
.lcui-tbms span{position:absolute;white-space:nowrap}
.lcui-tbtop .lcui-tx{transform:translate(-50%,-50%)}
.lcui-tbrow{position:relative;display:flex;justify-content:center;gap:6px}
.lcui-tbhand{position:absolute;z-index:5;pointer-events:none}
.lcui-tbhand img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
.lcui-tbhand .lcui-hc{opacity:0}
.lcui-tbcard{position:relative;flex:none;box-sizing:border-box;background-size:100% 100%;background-repeat:no-repeat}
.lcui-tbcard>*{position:absolute}
.lcui-tbcard .lcui-tx{white-space:normal;text-align:center;line-height:1.05;transform:translate(-50%,-50%)}
.lcui-tbtrk{background-size:100% 100%;background-repeat:no-repeat}
.lcui-tbtrk>i{position:absolute;left:0;top:50%;transform:translateY(-50%);border-radius:99px;transition:width .25s}
.lcui-tbclaim{inset:0;display:none;background-size:100% 100%;background-repeat:no-repeat}
.lcui-tbclaim>*{position:absolute;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;white-space:nowrap}
.lcui-tbclaim>.lcui-tbglow{transform:none;display:block;pointer-events:none;animation:lcuiGlow 1s ease-in-out infinite}
.lcui-tbclaim>.lcui-tbbtn{inset:0;left:0;transform:none;display:block;background-size:100% 100%;background-repeat:no-repeat}
.lcui-tbclaim .lcui-tx{transform:none;white-space:nowrap}
.lcui-tbcard[data-btn]{pointer-events:auto;cursor:pointer}
.lcui-end{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:auto}
.lcui-endp{display:flex;flex-direction:column;align-items:center;transform-origin:50% 50%}
.lcui-endp>*{flex:none}
.lcui-endp .lcui-el{position:relative;left:auto;top:auto;transform:none}
.lcui-endp button.lcui-el{min-height:50px;box-sizing:border-box} /* VIEW: end-card buttons stay >= 44 px after the fit scale */
.lcui-end{overflow:hidden}
.lcui-end.lcui-rays::before{content:"";position:absolute;left:50%;top:42%;width:var(--lcui-rs,240vmax);height:var(--lcui-rs,240vmax);margin:calc(var(--lcui-rs,240vmax)/-2) 0 0 calc(var(--lcui-rs,240vmax)/-2);background:repeating-conic-gradient(rgba(255,240,180,.16) 0 10deg,transparent 10deg 20deg);animation:lcuiSpin 24s linear infinite;pointer-events:none}
.lcui-pop{position:absolute;left:0;top:0;display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;animation:lcuiFloat 1.25s ease-out forwards}
.lcui-coin{position:absolute;left:0;top:0;pointer-events:none;transition:transform .7s cubic-bezier(.5,-0.3,.7,1),opacity .2s .55s;will-change:transform}
.lcui-a-pulse{animation:lcuiPulse 1s ease-in-out infinite}
.lcui-a-bob{animation:lcuiBob 1.5s ease-in-out infinite}
.lcui-a-glow{animation:lcuiGlow 1.2s ease-in-out infinite}
.lcui-a-wiggle{animation:lcuiWiggle 1.6s ease-in-out infinite}
.lcui-a-shine .lcui-body::after{content:"";position:absolute;top:-20%;bottom:-20%;left:-60%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-18deg);animation:lcuiShine 2.4s ease-in-out infinite;pointer-events:none}
.lcui-a-tap{animation:lcuiTap 1s ease-in-out infinite}
.lcui-a-tap .lcui-hc{animation:lcuiHandC 1s steps(1) infinite}
.lcui-a-tap .lcui-hn{animation:lcuiHandN 1s steps(1) infinite}
.lcui-e-pop{animation:lcuiPop .38s cubic-bezier(.2,1.7,.4,1) both}
.lcui-e-slide{animation:lcuiSlide .35s ease-out both}
.lcui-e-fade{animation:lcuiFade .3s ease-out both}
.lcui-p-squash:active .lcui-in{transform:scale(.92,.86);transition:transform .06s}
.lcui-p-glow:active .lcui-in{filter:brightness(1.25) drop-shadow(0 0 10px rgba(255,230,120,.95));transition:filter .06s}
.lcui-p-bounce:active .lcui-in{transform:scale(1.1);transition:transform .08s cubic-bezier(.3,1.8,.5,1)}
.lcui-bump{animation:lcuiBump .38s ease-out}
.lcui-noanim *{animation:none!important;transition:none!important}
/* UNLOCK (docs/UNLOCK.md): a launcher whose turn has come but cash is short is the theme's 'poor' look (dimmed); the
   dim -> affordable change is a 250 ms opacity/saturation transition, plus a one-shot pop and shine (.lcui-arrive). The
   tap target switches on the same frame; these are visual only. A tap on a dim launcher shakes it (.lcui-nope). */
.lcui-unlock .lcui-body{transition:opacity .25s ease,filter .25s ease}
.lcui-unlock.lcui-arrive .lcui-body{animation:lcuiArrive .25s cubic-bezier(.3,1.5,.5,1)}
.lcui-unlock.lcui-arrive .lcui-body::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.75) 50%,transparent 70%);background-size:250% 100%;background-position:120% 0;animation:lcuiArriveShine .25s ease-out forwards}
.lcui-unlock.lcui-nope .lcui-body{animation:lcuiNope .3s linear}
@keyframes lcuiArrive{0%{transform:scale(.9)}60%{transform:scale(1.07)}100%{transform:scale(1)}}
@keyframes lcuiArriveShine{0%{background-position:120% 0}100%{background-position:-30% 0}}
@keyframes lcuiNope{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
.lcui-tb .lcui-anim{gap:var(--tbgap,2px);transform-origin:50% 100%}
.lcui-tb .lcui-in{transform-origin:50% 100%}
.lcui-tpin{position:relative;flex:none;display:block;box-sizing:border-box}
.lcui-fillclip{display:none;position:absolute;inset:0;align-items:center;justify-content:center;pointer-events:none;-webkit-mask-image:conic-gradient(#000 var(--progress,0%),transparent 0);mask-image:conic-gradient(#000 var(--progress,0%),transparent 0)}
.lcui-tb[data-state=processFill] .lcui-fillclip{display:flex}
.lcui-fillclip img{width:100%;height:100%;object-fit:contain}
.lcui-tb:not(.lcui-temoji) .lcui-temo{display:none}
.lcui-tpin>.lcui-ic{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%)}
.lcui-tlbl{display:block;flex:none;box-sizing:border-box;white-space:nowrap;line-height:1.05;position:relative;z-index:2}
.lcui-tamt{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);white-space:nowrap;line-height:1;z-index:2}
.lcui-temo{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:3;pointer-events:none;animation:lcuiEmo .5s ease-in-out infinite alternate}
@keyframes lcuiEmo{from{transform:translate(-50%,-50%) rotate(-8deg)}to{transform:translate(-50%,-50%) rotate(8deg) scale(1.08)}}
.lcui-temoji .lcui-tlbl,.lcui-temoji .lcui-tpin>:not(.lcui-temo){display:none!important}
.lcui-temoji .lcui-tpin{background:none!important;border:0!important;box-shadow:none!important;-webkit-mask:none!important;mask:none!important}
.lcui-tbadge{position:absolute;right:-5px;top:-3px;display:block;z-index:2;filter:drop-shadow(0 1px 1px rgba(0,0,0,.35))}
.lcui-tbadge svg{display:block;width:100%;height:100%}
.lcui-tring{position:absolute;left:-7px;top:-7px;right:-7px;bottom:-7px;pointer-events:none;overflow:visible}
.lcui-tb.lcui-tguided .lcui-tpin::before{content:"";position:absolute;left:50%;top:44%;width:120%;padding-top:120%;transform:translate(-50%,-50%);border-radius:50%;border:4px solid var(--tgring,#ffe14d);box-sizing:border-box;animation:lcuiRing 1.1s ease-out infinite;pointer-events:none}
.lcui-tb[data-state=busy]{cursor:default}
.lcui-lead{position:absolute;left:0;top:0;height:3px;margin-top:-1.5px;transform-origin:0 50%;border-radius:2px;pointer-events:none;background:rgba(255,255,255,.9);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.lcui-leaddot{position:absolute;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px rgba(0,0,0,.45);pointer-events:none}
.lcui-a-beat{animation:lcuiBeat .9s ease-in-out infinite}
.lcui-tlbl{overflow:hidden}
.lcui-a-beat .lcui-tlbl::after,.lcui-a-beat>.lcui-body::after{content:"";position:absolute;top:-20%;bottom:-20%;left:-60%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.75),transparent);transform:skewX(-18deg);animation:lcuiShine 1.8s ease-in-out infinite;pointer-events:none}
.lcui-a-wobble{animation:lcuiWobble 2.4s ease-in-out infinite}
.lcui-a-build .lcui-body{background-image:repeating-linear-gradient(-45deg,rgba(255,255,255,.18) 0 8px,transparent 8px 16px)!important;background-size:22.6px 22.6px!important;animation:lcuiBuild .6s linear infinite}
.lcui-e-flip{animation:lcuiFlip .36s cubic-bezier(.2,1.5,.4,1) both}
.lcui-ctitle{display:block;white-space:nowrap}
@keyframes lcuiBeat{0%,100%{transform:scale(1)}40%{transform:scale(1.14)}60%{transform:scale(1.06)}}
@keyframes lcuiWobble{0%,100%{transform:rotate(0)}25%{transform:rotate(-3deg)}75%{transform:rotate(3deg)}}
@keyframes lcuiBuild{to{background-position:22.6px 0}}
@keyframes lcuiFlip{0%{transform:perspective(300px) rotateY(90deg) scale(.7)}100%{transform:perspective(300px) rotateY(0) scale(1)}}
@keyframes lcuiRing{0%{transform:translate(-50%,-50%) scale(.85);opacity:1}100%{transform:translate(-50%,-50%) scale(1.35);opacity:0}}
@keyframes lcuiGlow{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes lcuiPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.09)}}
@keyframes lcuiBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes lcuiGlow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.25) drop-shadow(0 0 8px rgba(255,230,120,.9))}}
@keyframes lcuiWiggle{0%,80%,100%{transform:rotate(0)}85%{transform:rotate(-7deg)}90%{transform:rotate(6deg)}95%{transform:rotate(-3deg)}}
@keyframes lcuiShine{0%,55%{left:-60%}100%{left:130%}}
@keyframes lcuiTap{0%,100%{transform:translate(0,0) scale(1)}45%,60%{transform:translate(-7px,-8px) scale(.92)}}
@keyframes lcuiHandN{0%{opacity:1}45%{opacity:0}65%{opacity:1}}
@keyframes lcuiHandC{0%{opacity:0}45%{opacity:1}65%{opacity:0}}
@keyframes lcuiPop{0%{transform:scale(.3);opacity:0}60%{opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes lcuiSlide{0%{transform:translateY(-18px);opacity:0}100%{transform:none;opacity:1}}
@keyframes lcuiFade{0%{opacity:0}100%{opacity:1}}
@keyframes lcuiBump{0%{transform:scale(1)}35%{transform:scale(1.22)}100%{transform:scale(1)}}
@keyframes lcuiFloat{0%{opacity:0;margin-top:12px;scale:.5}14%{opacity:1;scale:1.18}28%{scale:1}75%{opacity:1}100%{opacity:0;margin-top:-72px}}
@keyframes lcuiSpin{to{transform:rotate(360deg)}}
@keyframes lcuiDrop{0%{transform:translateY(-130%) scale(.7);opacity:0}45%{transform:translateY(8%) scale(1.08,.9);opacity:1}62%{transform:translateY(-6%) scale(.96,1.05)}80%{transform:translateY(2%) scale(1.02,.98)}100%{transform:none;opacity:1}}
@keyframes lcuiWob{0%,100%{transform:rotate(-6deg) scale(1)}50%{transform:rotate(6deg) scale(1.06)}}
@keyframes lcuiPopIn{0%{transform:scale(0);opacity:0}60%{transform:scale(1.18);opacity:1}100%{transform:scale(1);opacity:1}}
.lcui-fun [data-ui="endcard.logo"]{animation:lcuiDrop .85s both}
.lcui-fun [data-ui="endcard.icon"]{animation:lcuiDrop .85s .15s both}
.lcui-fun [data-ui="endcard.name"],.lcui-fun [data-ui="endcard.title"],.lcui-fun [data-ui="endcard.cash"]{animation:lcuiPopIn .55s .4s both}
.lcui-fun [data-ui="endcard.cta"]{animation:lcuiPopIn .6s .7s both}

`;

function injectCss(doc) {
  if (doc.getElementById('lcui-css')) return;
  const st = doc.createElement('style');
  st.id = 'lcui-css';
  st.textContent = CSS;
  doc.head.appendChild(st);
}

export function createUI(opts = {}) {
  const host = opts.root;
  const doc = host.ownerDocument || document;
  injectCss(doc);
  let theme = resolveTheme(opts.theme || 'lumber_classic');
  // END CARD only has its own landscape design: themeLandscape (theme + ui.overridesBy.landscape) and layouts.landscape, used when the stage is wide
  let themeL = opts.themeLandscape ? resolveTheme(opts.themeLandscape) : null;
  let layouts = opts.layout || null;
  let orientation = opts.orientation === 'landscape' ? 'landscape' : 'portrait';
  let lang = opts.lang || 'en';
  let S = resolveStrings(opts.strings, lang);
  let assets = opts.assets || builtinUIAssets();
  ensureFont(doc, assets.fonts ? assets.fonts() : null);
  // sizes are cached per signature, but a web font that finishes loading later changes the label width (a 77 px studio
  // launcher vs 79 px in the export: a 1 px clamp shift): on fonts loaded, drop the cache and place again
  if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', () => {
    for (const e of els.values()) e.size = null;
    if (lastSnap) update(lastSnap, [], { ...lastCtx, instant: true }); // re-place now: no later frame may come (a paused page)
  });
  const bleedPx = () => (opts.bleed ? Math.max(0, +opts.bleed() || 0) : 0); // landscape: px the window extends past each side of this (portrait-sized) root
  let project = opts.project || null;
  let worldAnchor = opts.worldAnchor || null;
  // UIBTN: truckPoint(btn, truck) -> {x, y, behind} screen px of a truck button's tip (the runtime projects
  // button.anchor / the truck), pxPerMetre() -> current camera scale (world-size compensation of the truck buttons)
  let truckPoint = opts.truckPoint || null;
  let pxPerMetre = opts.pxPerMetre || null;
  let safeOverride = opts.safeArea || null;
  const editMode = !!opts.editMode;
  // WSBTN: worldPins = the truck pins are placed by the world layer (src/runtime/ws_layer.js): no DOM transform here,
  // the desired offset from the tip is published as el.wsOff (px) / el.wsScale instead
  const worldPins = !!opts.worldPins;
  // PINFIX: pinSettings(button, truck) -> {offset [x,y,z] m, scale, zIndex, zIndexByState} (level trucks.pin, truck_pin.js in shared/)
  const pinSettings = opts.pinSettings || null;
  // level.ui.unlockBelowTruck: () => bool; a 'poor' (cash short) unlock launcher sits under the truck pins (z -1) until affordable
  const unlockBelowTruck = opts.unlockBelowTruck || null;
  // VIEW (docs/VIEW.md §3): worldDoc = the plane bubbles and unlock pins are drawn by a world-space layer (src/ui/world_doc.js);
  // createUI then shows no truck pins / unlock launchers. extraMeasure() -> measure items of that layer (merged in measure()).
  const worldDoc = !!opts.worldDoc;
  const extraMeasure = opts.extraMeasure || null;
  // scaler: the canvas scaler (src/ui/scaler.js). root becomes a (host / ks) px stage drawn at scale ks, so every authored px
  // (fonts, pins, toasts, end card) scales together; project / truckPoint / coinTarget stay in host px and are divided by ks.
  const scaler = !!opts.scaler;
  let ks = 1, sizeKey = '';

  const root =doc.createElement('div');
  root.className = 'lcui-root';
  host.appendChild(root);
  const probe = mk('div', '', root);
  probe.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  if (editMode) root.classList.add('lcui-edit');

  function mk(tag, cls, parent, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const img = (cls, parent) => { const i = mk('img', cls, parent); i.alt = ''; i.draggable = false; return i; };

  // ---- element registry ------------------------------------------------------------------------------
  // el = {id, comp, w (wrapper), inn, anim, body, tx, ic, sub, state, shown, sig, size:[w,h], placed:{x,y,w,h}}
  const els = new Map();
  function base(id, comp, { tag = 'div', btn = null, hud = null } = {}) {
    const w = mk(tag, 'lcui-el', root);
    if (tag === 'button') w.type = 'button';
    w.dataset.ui = id;
    if (btn) w.dataset.btn = btn;
    if (hud) w.dataset.hud = hud;
    w.style.display = 'none';
    const inn = mk('div', 'lcui-in', w);
    const anim = mk('div', 'lcui-anim', inn);
    const e = { id, comp, w, inn, anim, body: null, tx: null, ic: null, sub: null, state: null, shown: false, sig: '', size: null, placed: null, styleKey: '' };
    els.set(id, e);
    return e;
  }
  function pill(e, { icon = true, sub = false } = {}) {
    e.body = mk('div', 'lcui-body', e.anim);
    if (icon) { e.ic = img('lcui-ic', e.body); e.ic.style.display = 'none'; }
    if (sub) { e.sub = img('lcui-ic lcui-sub', e.body); e.sub.style.display = 'none'; }
    e.tx = mk('span', 'lcui-tx', e.body);
    return e;
  }

  // children (theme parts, src/ui/theme.js COMPONENT_PARTS): node per part id, tagged data-part for measure()/the editor
  const tagParts = (e, map) => { e.parts = map; for (const [k, n] of Object.entries(map)) if (n) n.dataset.part = k; return e; };
  const money = pill(base('money', 'hud.money', { hud: 'money' }));
  tagParts(money, { coin: money.ic, amount: money.tx });
  const timer = pill(base('timer', 'hud.timer', { hud: 'timer' }), { icon: false });
  const wait = base('wait', 'hud.wait', { hud: 'wait' });
  wait.body = mk('div', 'lcui-body', wait.anim);
  wait.ic = img('lcui-ic', wait.body);
  const waitCol = mk('div', 'lcui-col2', wait.body);
  wait.tx = mk('span', 'lcui-tx', waitCol);
  wait.prog = mk('span', 'lcui-prog', waitCol);
  wait.bar = mk('i', '', wait.prog);
  tagParts(wait, { icon: wait.ic, label: wait.tx, bar: wait.prog });

  function unlockEl(id) {
    if (els.has(id)) return els.get(id);
    const e = base(id, 'button.unlock', { tag: 'button', btn: id });
    e.w.classList.add('lcui-unlock');
    e.w.addEventListener('pointerdown', () => { if (e.w.dataset.state === 'poor') flash(e.w, 'lcui-nope', 320); }); // dim: soft shake, no command beyond the sim's refusal
    e.pin = img('lcui-pin', e.anim);
    pill(e, { icon: false, sub: true });
    e.lock = img('lcui-ic', null);
    e.body.insertBefore(e.lock, e.body.firstChild);
    e.lock.style.display = 'none';
    tagParts(e, { pin: e.pin, lock: e.lock, coin: e.sub, label: e.tx });
    // edge chip (off-screen target): tap pans the camera (runtime handles 'pan:<id>')
    const c = base('ind:' + id, 'button.edge', { btn: 'pan:' + id });
    c.w.dataset.ind = id;
    c.body = mk('div', 'lcui-body', c.anim);
    c.arrow = mk('span', '', c.body);
    c.arrow.style.cssText = 'display:block;width:14px;height:14px;flex:none';
    c.tx = mk('span', 'lcui-tx', c.body);
    e.chip = c;
    return e;
  }
  for (const id of UNLOCK_IDS) unlockEl(id);
  // UIBTN: the confirm button of an unlock (Unity "Unlock" bubble next to the "ShowButton" launcher): title + coin + cost
  function confirmEl(id) {
    const cid = id + '.confirm';
    if (els.has(cid)) return els.get(cid);
    const e = base(cid, 'button.unlock', { tag: 'button', btn: cid });
    root.insertBefore(e.w, tip.w);
    e.w.dataset.confirm = id;
    e.body = mk('div', 'lcui-body', e.anim);
    e.ctitle = mk('span', 'lcui-tx lcui-ctitle', e.body);
    e.sub = img('lcui-ic lcui-sub', e.body);
    e.tx = mk('span', 'lcui-tx', e.body);
    e.tail = mk('i', 'lcui-tail', e.body);
    tagParts(e, { coin: e.sub, label: e.tx });
    return e;
  }
  // UIBTN: per-truck world button (Unity PATruckController.truckActionButton): label pill over a pin with icon, badge,
  // amount and progress ring. The <button> carries data-btn only while it is enabled (ready / collect).
  const leadLayer = mk('div', '', root);
  // WSBTN: worldPins (ws layer on): the button stays detached; the world layer mounts it in a CSS3D sprite
  function truckEl(truckId) {
    const id = truckButtonId(truckId);
    if (els.has(id)) return els.get(id);
    const e = createTruckPinElement({ doc, id, truckId });
    els.set(id, e);
    if (!worldPins) root.insertBefore(e.w, tip.w); // under the tutorial text, hand, toasts, popups and end card
    e.lead = mk('i', 'lcui-lead', leadLayer);
    e.leadDot = mk('i', 'lcui-leaddot', leadLayer);
    e.lead.style.display = e.leadDot.style.display = 'none';
    return e;
  }
  function dropEl(e) {
    e.w.remove();
    if (e.lead) { e.lead.remove(); e.leadDot.remove(); }
    els.delete(e.id);
  }
  const tip = base('tutorialText', 'tooltip');
  tip.body = mk('div', 'lcui-body', tip.anim);
  tip.tx = mk('span', 'lcui-tx lcui-tip', tip.body);
  tip.tail = mk('i', 'lcui-tail', tip.body);
  const hand = base('hand', 'hand');
  hand.body = mk('div', 'lcui-body lcui-hand', hand.anim);
  hand.body.style.overflow = 'visible';
  hand.hn = img('lcui-hn', hand.body);
  hand.hc = img('lcui-hc', hand.body);
  hand.hc.style.opacity = '0';
  // task bar (level.taskBar), look of Unity TaskLayer.prefab / TaskItem.prefab: top bar (track + fill + milestone slots, task icon + %,
  // "Phase n") and the active task card below (description, n/target slider, claim state). Hidden without snapshot.taskBar.
  const taskBar = base('taskBar', 'hud.taskbar', { hud: 'taskBar' });
  taskBar.isTaskBar = true;
  taskBar.body = mk('div', 'lcui-body lcui-col', taskBar.anim);
  const tbTop = taskBar.top = mk('div', 'lcui-tbtop', taskBar.body);
  taskBar.prog = mk('span', 'lcui-prog', tbTop);
  taskBar.clip = mk('div', 'lcui-tbclip', taskBar.prog); // fill clip: follows the track's rounding
  taskBar.bar = mk('i', '', taskBar.clip);
  taskBar.msBox = mk('div', 'lcui-tbms', tbTop);
  taskBar.icon = img('lcui-ic', tbTop);
  taskBar.ph = mk('span', 'lcui-tx', tbTop);
  taskBar.pc = mk('span', 'lcui-tx', tbTop);
  // two cards side by side: card 0 = the active task (snapshot.taskBar.visible[0]), card 1 = static text (snapshot.taskBar.secondText, part card2)
  const tbRow = taskBar.row = mk('div', 'lcui-tbrow', taskBar.body);
  taskBar.cards = [0, 1].map((i) => {
    const o = {};
    o.card = mk('div', 'lcui-tbcard', tbRow);
    o.tx = mk('span', 'lcui-tx', o.card);
    o.trk = mk('div', 'lcui-tbtrk', o.card);
    o.trkFill = mk('i', '', o.trk);
    o.cnt = mk('span', 'lcui-tx', o.card);
    o.claim = mk('div', 'lcui-tbclaim', o.card);
    o.glow = mk('div', 'lcui-tbglow', o.claim); // CompleteBtn/Outline: sliced glow behind the button, pulsing
    o.btn = mk('div', 'lcui-tbbtn', o.claim); // CompleteBtn: the claim face
    if (!i) o.claim.dataset.part = 'cardDone';
    o.rwRow = mk('span', '', o.claim);
    o.rwIc = img('lcui-ic', o.rwRow);
    o.rw = mk('span', 'lcui-tx', o.rwRow);
    o.clm = mk('span', 'lcui-tx', o.claim);
    return o;
  });
  // first-time hand over a card (same sprites and tap animation as the tutorial hand); part `hand`
  const hw = taskBar.hand = mk('div', 'lcui-tbhand lcui-a-tap', tbRow);
  hw.dataset.part = 'hand';
  taskBar.hn = img('lcui-hn', hw);
  taskBar.hc = img('lcui-hc', hw);
  hw.style.display = 'none';
  Object.assign(taskBar, taskBar.cards[0]); // card, tx (setText / measure), rw (reward part) = the active card
  tagParts(taskBar, { fill: taskBar.prog, card: taskBar.card, card2: taskBar.cards[1].card, reward: taskBar.rw, icon: taskBar.icon, phase: taskBar.ph, percent: taskBar.pc });
  const cta = pill(base('cta', 'cta', { tag: 'button', btn: 'cta' }), { icon: false }); const upgrade = unlockEl('upgrade'); // looks like every other unlock button (theme button.unlock, state 'affordable') // OUTRO_UPGRADE: the one button the Outro waits for (ctx.upgradeVisible)
  const toastLayer = mk('div', '', root);
  const popLayer = mk('div', '', root);
  // end card: full-screen layer, panel with logo, title, cash, CTA, retry
  const end = { id: 'endcard', w: mk('div', 'lcui-end', root), shown: false };
  end.w.dataset.endcard = '1';
  end.w.dataset.ui = 'endcard';
  end.w.style.display = 'none';
  end.panel = mk('div', 'lcui-endp', end.w);
  end.logoWrap = mk('div', '', end.panel);
  end.logoWrap.style.position = 'relative';
  end.logoWrap.dataset.ui = 'endcard.logo';
  end.logo = img('lcui-ic', end.logoWrap);
  end.logo.dataset.logo = '1';
  end.logoTxt = mk('div', 'lcui-tx', end.logoWrap, 'LUMBER CITY');
  end.iconWrap = mk('div', '', end.panel); // game icon: between the logo and the text (order: logo, icon, text, CTA)
  end.iconWrap.dataset.ui = 'endcard.icon';
  end.icon = img('lcui-ic', end.iconWrap);
  end.info = mk('div', 'lcui-endp', end.panel); // title, cash, CTA, retry (beside the logo in landscape)
  end.name = mk('div', 'lcui-tx', end.info); // game name (Publish tab: config.ad.endCard.name via ctx.endCard.name); hidden when empty
  end.name.dataset.ui = 'endcard.name';
  end.title = mk('div', 'lcui-tx', end.info);
  end.title.dataset.ui = 'endcard.title';
  end.cashRow = mk('div', '', end.info);
  end.cashRow.style.cssText = 'display:flex;align-items:center;gap:6px';
  end.cashRow.dataset.ui = 'endcard.cash';
  end.cashIc = img('lcui-ic', end.cashRow);
  end.cashIc.dataset.part = 'icon';
  end.cash = mk('span', 'lcui-tx', end.cashRow);
  end.cash.dataset.part = 'label';
  end.cta = pill(base('endcard.cta', 'endcard.cta', { tag: 'button', btn: 'cta' }), { icon: false });
  end.info.appendChild(end.cta.w);
  end.retry = pill(base('endcard.retry', 'endcard.retry', { tag: 'button', btn: 'retry' }), { icon: false });
  end.info.appendChild(end.retry.w);
  for (const p of [end.cta, end.retry]) { p.w.style.display = ''; p.inEnd = true; }

  // ---- theme application -------------------------------------------------------------------------------
  const tokens = () => theme.tokens || {};
  const imageUrl = (id) => (id ? assets.image(id) : null);
  const imageMeta = (id) => (assets.meta ? assets.meta(id) : null);
  const animCls = (a = {}) => ({ idle: a.idle && a.idle !== 'none' ? 'lcui-a-' + a.idle : '', enter: a.enter && a.enter !== 'none' ? 'lcui-e-' + a.enter : '', press: a.press && a.press !== 'none' ? 'lcui-p-' + a.press : '' });

  function setImg(node, id, size) {
    const url = imageUrl(id);
    if (!url) { node.style.display = 'none'; return false; }
    if (node.getAttribute('src') !== url) node.src = url;
    node.style.display = 'block';
    if (size) {
      const m = imageMeta(id);
      const ar = m && m.w && m.h ? m.w / m.h : 1;
      node.style.width = (ar >= 1 ? size : size * ar).toFixed(1) + 'px';
      node.style.height = (ar >= 1 ? size / ar : size).toFixed(1) + 'px';
    }
    return true;
  }
  // image child effects: offset [x,y] px, opacity, tint (multiply colour, masked by the image alpha)
  function imgFx(node, ps, ok) {
    const st = node.style;
    const tint = ok && ps.tint ? tokenValue(ps.tint, tokens()) : '';
    const url = tint ? node.getAttribute('src') : '';
    st.translate = ps.offset && (ps.offset[0] || ps.offset[1]) ? `${+ps.offset[0] || 0}px ${+ps.offset[1] || 0}px` : '';
    st.opacity = ps.opacity !== undefined && ps.opacity !== 1 ? String(ps.opacity) : '';
    st.background = tint ? `url("${url}") center/contain no-repeat,${tint}` : '';
    st.backgroundBlendMode = tint ? 'multiply' : '';
    const mask = tint ? `url("${url}") center/contain no-repeat` : '';
    st.webkitMask = mask;
    st.mask = mask;
    st.objectPosition = tint ? '-99999px 0' : '';
  }
  function imgPart(node, ps) {
    if (!node) return false;
    const ok = !!ps && ps.visible !== false && ps.pos !== 'none' && setImg(node, ps.image, ps.size);
    if (!ok) node.style.display = 'none';
    imgFx(node, ps || {}, ok);
    return ok;
  }
  const famOf = (font) => tokenValue((font && font.family) || tokens().fontFamily, tokens());
  function textFont(node, text, font) {
    node.style.fontFamily = familyFor(text, famOf(font));
  }
  const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' };

  // UIBTN truck button: theme of the pin (label pill box, badge, ring) lives in truck_pin.js (WSBTN factory)
  const styleTruck = (e, spec, P) => styleTruckPin(e, spec, P, { tokens, imageUrl, imageMeta });

  // Layout from Unity TaskLayer.prefab (1080x1920 ref; read-only parse, see docs/UI_ASSETS.md). The bar lives in Slider (scale 0.8) so q = author px per
  // Root unit = spec.size[0] / 864.3 (default 304 = 864.3 * 0.8 * 844/1920); the task cards sit outside Slider: u = q / 0.8 (TaskItem 258.5 x 152.4).
  // Positions are Unity centre offsets (x right, y up) turned into left/top. Text outline = TMP "Baloo Outline - Black (Thin)" materials (black, ~0.06-0.08 em).
  const outl = (fs, k = 0.07) => 'text-shadow:' + strokeShadow({ width: Math.max(0.8, fs * k), color: '#000' }, tokens());
  function styleTaskBar(e, P, spec) {
    const tk = tokens(), col = (v, d) => tokenValue(v, tk) || d;
    const f = P.fill || {}, c = P.card || {}, r = P.reward || {}, ic = P.icon || {}, ph = P.phase || {}, pc = P.percent || {};
    const bw = Math.round((spec.size && spec.size[0]) || 304), q = bw / 864.3, u = q / 0.8, barH = Math.round(55 * q * (f.height ? f.height / 19 : 1) * 10) / 10;
    const iz = Math.round(162.9 * q * ((ic.size || 57) / 57)), cw = Math.round(258.5 * u * 10) / 10, ch = Math.round(152.4 * u * 10) / 10;
    e.k = { bw, barH, cw, ch, iz, q, u };
    const font = (ps, size, color, k) => `font-size:${+size.toFixed(2)}px;font-weight:900;color:${color};` + textCss(ps && ps.font, tk) + (ps && ps.visible === false ? ';display:none' : '') + (k === 0 ? '' : ';' + outl(size, k));
    const at = (x, y) => `left:${+x.toFixed(2)}px;top:${+y.toFixed(2)}px`;
    const cx0 = bw / 2, cy0 = barH / 2; // Root centre; InfoInSlide children are offsets from it
    e.body.style.width = bw + 'px';
    e.body.style.overflow = 'visible'; // the task icon hangs over the bar's left edge
    // Slider/Root centre -> TaskParent centre: 167.3 ref px = 209.1 q; the card row starts 86.4 q below the bar's lower edge
    e.top.style.cssText = `width:${bw}px;height:${barH}px;margin:0 0 ${+(86.4 * q).toFixed(2)}px`;
    const bu = imageUrl(f.image);
    // Root (SharedRoundedRect tinted black, sliced 60 / ppu x2 = 30 px corners) under FillBackground (Task bar_1 stretched over the whole Root)
    e.prog.style.cssText = `display:${f.visible === false ? 'none' : 'block'};height:${barH}px;border-radius:${+Math.min(30 * q, barH / 2).toFixed(2)}px;background-color:#000;` + (bu ? `background-image:url("${bu}")` : `background-color:${col(f.track, '#b0552b')}`);
    // Fill: Fill Area delta -7.2 x -16.2 and +4.5 up on the 864.3 x 55 Root = inset [3.6, 3.6, 3.6, 12.6] q (the theme's `fill.inset` is in author px and keeps working)
    const ins = Array.isArray(f.inset) ? f.inset.map((v) => +v || 0) : [3.6 * q, 3.6 * q, 3.6 * q, 12.6 * q];
    const il = ins[0] || 0, it = ins[1] || 0, ir = ins[2] || 0, ib = ins[3] || 0, fw = Math.max(1, bw - il - ir), fh = Math.max(1, barH - it - ib);
    e.clip.style.cssText = `left:${+il.toFixed(2)}px;top:${+it.toFixed(2)}px;width:${+fw.toFixed(2)}px;height:${+fh.toFixed(2)}px;border-radius:0`;
    const fu = imageUrl(f.fillImage === undefined ? 'task_fill' : f.fillImage), fb = +(4.92 * q).toFixed(2); // Rectangle 88: sliced 30 / ppu x6.1
    e.bar.style.cssText = fu ? `box-sizing:border-box;border:${fb}px solid transparent;border-image:url("${fu}") ${(imageMeta(f.fillImage === undefined ? 'task_fill' : f.fillImage) || { slice: [15] }).slice[0]} fill / ${fb}px stretch;border-radius:0` : `background:${col(f.color, '#88dc38')};border-radius:${+(4.9 * q).toFixed(2)}px`;
    e.k.il = il; e.k.ir = ir; e.k.fw = fw;
    e.msSig = '';
    imgPart(e.icon, { ...ic, size: undefined });
    e.icon.style.cssText += `;position:absolute;width:${iz}px;height:${+(iz * 163.6 / 162.9).toFixed(2)}px;${at(cx0 - 430.2 * q - iz / 2, cy0 - 20.8 * q - iz * 163.6 / 162.9 / 2)}`;
    const phs = 37 * q, pcs = 43.1 * q; // TMP size, auto-size max = base
    e.ph.style.cssText = at(cx0 - 360.1 * q, cy0 - 71.5 * q) + ';transform:translate(0,-50%);' + font(ph, phs, '#fff');
    e.pc.style.cssText = at(cx0 - 415.1 * q, cy0 + 51.7 * q) + ';' + font(pc, pcs, '#fff') + ';letter-spacing:0.0364em';
    e.fonts = { cnt: c.countFont, rw: r.font, clm: P.cardDone && P.cardDone.font, ph: ph.font, pc: pc.font }; // each text gets the same family lookup as the description (familyFor)
    const d = P.cardDone || {}; // completed form (data-btn taskclaim); `card` = normal form
    const X = (x) => cw / 2 + x * u, Y = (y) => ch / 2 - y * u; // TaskItem-local Unity offsets
    e.cards.forEach((o, i) => {
      const cc = i ? { ...c, ...(P.card2 || {}) } : c; // 2nd card = same layout (text, progress, count) with its own card2 look; falls back to card
      if (i) e.f2 = cc.font || spec.font;
      const cu = imageUrl(cc.image);
      o.card.style.cssText = `width:${cw}px;height:${ch}px;display:${cc.visible === false ? 'none' : 'block'}` + (cu ? `;background-image:url("${cu}")` : `;border-radius:${+(10 * u).toFixed(1)}px;background:${col(cc.color, '#fffae1')}`);
      const df = cc.font || spec.font;
      // TaskDescriptionTMP: stretch, delta -33.7 x -79.1, (-3.2, +28.6); 27.05 (auto-size 20..36), colour #793B1D, no outline
      o.tx.style.cssText = `${at(X(-3.2), Y(28.6))};width:${+(224.8 * u).toFixed(2)}px;max-height:${+(73.3 * u).toFixed(2)}px;overflow:hidden;` + textCss(df, tk) + (df && df.size ? '' : `;font-size:${+(27.05 * u).toFixed(2)}px`) + (df && df.color ? '' : ';color:#793b1d') + ';font-weight:900;line-height:1.05;text-shadow:none';
      // Slider 209.8 x 53 at (-2.4, -32.4): Background = TaskFill (anchors .25-.75 -> 26.5 tall), Fill = Box_Task_3 inset 3
      const tu = imageUrl(cc.trackImage === undefined ? 'task_track' : cc.trackImage), tw = 209.8 * u, th = 26.5 * u;
      o.trk.style.cssText = `${at(X(-2.4) - tw / 2, Y(-32.4) - th / 2)};width:${+tw.toFixed(2)}px;height:${+th.toFixed(2)}px` + (tu ? `;background-image:url("${tu}")` : `;background:${col(cc.track, '#b0552b')};border-radius:99px`);
      const fiu = imageUrl(cc.fillImage === undefined ? 'task_fill_card' : cc.fillImage);
      o.trkFill.style.cssText = `left:${+(3 * u).toFixed(2)}px;height:${+(20.5 * u).toFixed(2)}px;border-radius:99px;` + (fiu ? `background:url("${fiu}") 0 0/100% 100% no-repeat` : `background:${col(cc.fill, '#62d41b')}`);
      o.trkW = tw; o.trkSub = 6 * u;
      o.cnt.style.cssText = `${at(X(-2.4), Y(-32.6))};` + font({ font: cc.countFont }, 31.65 * u, '#fff', 0.075);
      o.claim.style.cssText = '';
      const ku = imageUrl(d.image !== undefined ? d.image : cc.claimImage || 'task_claim');
      o.btn.style.cssText = ku ? `background-image:url("${ku}")` : `background:${col(d.color, '#ffa900')};border-radius:${+(10 * u).toFixed(1)}px`;
      // CompleteBtn/Outline: stretch +15 x +16, (-2.5, +2), Rectangle 97 sliced 60 / ppu x1.8
      const gu = imageUrl(d.glowImage === undefined ? 'task_claim_glow' : d.glowImage), gb = +(33.3 * u).toFixed(2);
      o.glow.style.cssText = gu ? `left:${+(-10 * u).toFixed(2)}px;top:${+(-10 * u).toFixed(2)}px;width:${+(cw + 15 * u).toFixed(2)}px;height:${+(ch + 16 * u).toFixed(2)}px;box-sizing:border-box;border:${gb}px solid transparent;border-image:url("${gu}") ${(imageMeta(d.glowImage === undefined ? 'task_claim_glow' : d.glowImage) || { slice: [30] }).slice[0]} fill / ${gb}px stretch` : 'display:none';
      // CountTMP (reward): 44 (auto 0..53), #9DFD25, spacing 4.5, thin outline, cash sprite at 160 % of the size; ClaimTMP: 24.75 UPPERCASE, spacing 6.04, outline 0.381
      o.rwRow.style.cssText = `${at(X(-0.7), Y(28.9))};gap:${+(4 * u).toFixed(2)}px`;
      imgPart(o.rwIc, { image: d.cashImage || 'icon_cash', size: 44 * u * 1.6 });
      o.rw.style.cssText = font(r, 44 * u, '#9dfd25', 0.07) + ';letter-spacing:0.045em';
      o.clm.style.cssText = `${at(X(-3.8), Y(-33.2))};transform:translate(-50%,-50%);text-transform:uppercase;letter-spacing:0.0604em;` + font(d, 24.75 * u, '#fff', 0.08);
    });
    // hand: image/pressed from the theme's tutorial hand unless the part sets its own; size = width px (height keeps the hand's 76:86), offset moves the fingertip
    const hs = componentSpec(theme, 'hand'), hi = hs.icon || {}, hp = P.hand || {};
    e.hs = { w: hp.size || 48, tip: hi.tip || [0.14, 0.1], off: hp.offset || [0, 10], visible: hp.visible !== false };
    const hh = e.hs.w * 86 / 76;
    e.hand.style.width = e.hs.w + 'px'; e.hand.style.height = hh + 'px';
    setImg(e.hn, hp.image || hi.image); setImg(e.hc, hp.pressed || hi.pressed || hp.image || hi.image);
    e.hn.style.width = e.hc.style.width = '100%'; e.hn.style.height = e.hc.style.height = '100%';
  }
  // milestone reward boxes on the bar (Unity Milestone.prefab x3 in TaskLayer: Brown 82.4x91 + Icon 62.7x71.5 (+2.1) + CountTMP 46 at icon-28; the LAST one is the big prize:
  // Brown 113.7x122, Icon 81.1x95 x1.1, count at icon-33, Green 117.2x120, tick 81.7x69.7; reached = Green + tick (claimed hides icon + count)).
  // Parts: `milestone` = locked form (+ scale of the WHOLE box; old `size` = scale*27 still works), `milestoneDone` = reached / claimed form.
  // x: the prefab places them at -121.7 / 158.4 / 455.7 on the 864.3 bar = about frac * 866.1 - 410.4 for 3, 6, 9 of 9 (frac 1/3, 2/3, 1)
  function setMilestones(e, list) {
    const mp = (e.spec.parts || {}).milestone || {}, md = (e.spec.parts || {}).milestoneDone || {}, tk = tokens();
    const sig = list.map((m) => m.at + m.state + m.count).join() + '|' + e.styleKey;
    if (e.msSig === sig) return;
    e.msSig = sig;
    const sc = mp.scale > 0 ? mp.scale : mp.size > 0 ? mp.size / 27 : 1;
    const q = e.k.q * sc, barH = e.k.barH, last = list.length - 1;
    while (e.msBox.children.length > list.length) e.msBox.lastChild.remove();
    while (e.msBox.children.length < list.length) { const d = mk('div', '', e.msBox); d.__o = { box: img('', d), ic: img('', d), tick: img('', d), tx: mk('span', '', d) }; }
    // centre-anchored child: (dx, dy) = Unity offset from the box centre (y up)
    const put = (n, w, h, dx = 0, dy = 0) => { n.style.width = w + 'px'; n.style.height = h + 'px'; n.style.left = `calc(50% + ${dx - w / 2}px)`; n.style.top = `calc(50% + ${-dy - h / 2}px)`; };
    let firstL = true, firstD = true;
    list.forEach((m, i) => {
      const d = e.msBox.children[i], o = d.__o, done = m.state !== 'locked', claimed = m.state === 'claimed', big = i === last;
      const ps = done ? { ...mp, ...md } : mp; // reached form falls back to the locked form's values, then to the old doneImage
      const boxImg = done ? (md.boxImage !== undefined ? md.boxImage : mp.doneImage) : mp.boxImage;
      const icon = done ? (md.image !== undefined ? md.image : mp.image) : mp.image;
      const fnt = done ? (md.font || mp.font) : mp.font;
      const isc = ps.iconScale > 0 ? ps.iconScale : 1;
      const bwid = (done ? (big ? 117.2 : 82.4) : big ? 113.7 : 82.4) * q, bh = (done ? (big ? 120 : 91) : big ? 122 : 91) * q;
      const cxp = e.k.bw / 2 + (-410.4 + m.frac * 866.1) * e.k.q, cyp = barH / 2 - (i === 0 ? 3.1 : 4.7) * e.k.q;
      d.style.cssText = `width:${+bwid.toFixed(2)}px;height:${+bh.toFixed(2)}px;left:${+(cxp - bwid / 2).toFixed(2)}px;top:${+(cyp - bh / 2).toFixed(2)}px` + (mp.visible === false ? ';display:none' : '');
      const bu = imageUrl(boxImg);
      if (bu) { setImg(o.box, boxImg); put(o.box, bwid, bh, done && big ? 0.3 * q : 0); o.box.style.borderRadius = ''; o.box.style.background = ''; }
      else { o.box.style.display = 'none'; }
      d.style.background = bu ? '' : tokenValue(done ? md.boxColor : mp.boxColor, tk) || (done ? '#62d41b' : '#e8dfd8');
      d.style.borderRadius = bu ? '' : `${12 * q}px`;
      imgPart(o.ic, { image: icon, visible: !claimed && ps.visible !== false });
      const iw = (big ? 81.1 * 1.1 : 62.7) * q * isc, ih = (big ? 95 * 1.1 : 71.5) * q * isc;
      put(o.ic, iw, ih, 0, 2.1 * q);
      imgPart(o.tick, { image: md.tickImage || mp.tickImage, visible: claimed });
      put(o.tick, (big ? 81.7 : 57.1) * q, (big ? 69.7 : 44.4) * q, 0.3 * q, 4 * q);
      o.tx.textContent = m.count;
      const fs = fnt && fnt.size ? fnt.size * sc : 46 * q;
      o.tx.style.cssText = `left:50%;top:calc(50% + ${+((big ? 30.9 : 25.9) * q).toFixed(2)}px);transform:translate(-50%,-50%);font-weight:900;color:#fff;` + textCss(fnt, tk) + `;font-size:${+fs.toFixed(2)}px;` + outl(fs, 0.068) + (claimed ? ';display:none' : '');
      o.tx.style.fontFamily = familyFor(m.count, famOf(fnt));
      delete d.dataset.part;
      if (done ? firstD : firstL) { d.dataset.part = done ? 'milestoneDone' : 'milestone'; if (done) firstD = false; else firstL = false; }
    });
  }
  // apply theme spec of e.comp in a state (cached by key)
  function styleEl(e, state) {
    const key = theme.id + '|' + (theme.__rev || 0) + '|' + e.comp + '|' + (state || '') + '|' + W + 'x' + H;
    if (e.styleKey === key) return e.spec;
    e.styleKey = key;
    const spec = componentSpec(theme, e.comp, state);
    e.spec = spec;
    e.hiddenBySpec = spec.visible === false;
    e.hideText = spec.hideText === true;
    const button = e.comp === 'button.unlock' || e.comp === 'button.truck';
    const bounds = button ? (W >= H ? { W: 844, H: 390 } : { W: 390, H: 844 }) : { W, H };
    const css = specCss(spec, tokens(), imageUrl, imageMeta, bounds);
    const P = spec.parts || {};
    const defs = e.parts ? partsOf(e.comp) : [];
    const textPart = defs.find((d) => d.kind === 'text');
    e.tf = e.isTaskBar ? spec.font : textPart ? (P[textPart.id] && P[textPart.id].font) || spec.font : spec.font;
    if (e.body) {
      const al = e.tf && e.tf.align;
      e.body.style.cssText = css.box + ';' + css.text + (al ? `;justify-content:${JUSTIFY[al] || 'center'}` : '');
      if (e.body.classList.contains('lcui-hand')) e.body.style.overflow = 'visible';
    }
    const a = animCls(spec.anim);
    e.anim.className = 'lcui-anim ' + a.idle;
    e.enterCls = a.enter;
    for (const p of ['squash', 'glow', 'bounce']) e.w.classList.toggle('lcui-p-' + p, a.press === 'lcui-p-' + p);
    e.w.style.zIndex = Number.isInteger(spec.z) ? String(spec.z) : '';
    e.scale = spec.scale || 1;
    const ic = spec.icon || {};
    const partNode = new Set(defs.map((d) => e.parts[d.id]).filter(Boolean));
    for (const d of defs) {
      const node = e.parts[d.id];
      if (!node) continue;
      const ps = P[d.id] || {};
      if (e.isTaskBar) continue; // styleTaskBar
      if (e.isTruck && (d.id === 'badge' || d.id === 'label' || d.id === 'ring' || d.id === 'emojiAngry')) continue; // styleTruck
      if (d.kind === 'image') imgPart(node, ps);
      else if (d.kind === 'text') {
        const off = ps.offset && (ps.offset[0] || ps.offset[1]) ? `;translate:${+ps.offset[0] || 0}px ${+ps.offset[1] || 0}px` : '';
        node.style.cssText = textCss(ps.font, tokens()) + off + (ps.visible === false ? ';display:none' : '');
      } else if (d.kind === 'bar') {
        node.style.cssText = `width:100%;min-width:90px;height:${ps.height || 4}px;background:${tokenValue(ps.track, tokens()) || 'rgba(255,255,255,.2)'}` + (ps.visible === false ? ';display:none' : '');
        if (e.bar) e.bar.style.background = tokenValue(ps.color, tokens()) || '#6f6';
      }
    }
    if (e.ic && !partNode.has(e.ic)) imgPart(e.ic, ic);
    if (e.ic && e.ic.style.display !== 'none') {
      e.ic.classList.toggle('lcui-ov', !!ic.overhang);
      e.ic.style.setProperty('--ov', (ic.overhang || 0) + 'px');
      e.ic.style.order = ic.pos === 'right' ? '2' : '0';
      e.ic.style.margin = ic.overhang ? `-${ic.overhang}px 0 -${ic.overhang}px -${ic.overhang}px` : '';
    }
    if (e.pin && !e.isTruck && !partNode.has(e.pin)) imgPart(e.pin, ic);
    if (e.isTruck) styleTruck(e, spec, P);
    if (e.isTaskBar) styleTaskBar(e, P, spec);
    if (e.ctitle) { e.ctitle.style.cssText = textCss(e.tf, tokens()); e.ctitle.style.fontFamily = familyFor(e.ctitle.textContent, famOf(e.tf)); }
    if (e.sub && !partNode.has(e.sub)) imgPart(e.sub, spec.subIcon);
    if (e.tx) textFont(e.tx, e.tx.textContent, e.tf);
    if (e.tail) {
      const bg = spec.bg || {};
      e.tail.style.background = tokenValue(bg.type === 'gradient' ? bg.to : bg.color, tokens()) || '#fff';
      e.tail.style.display = spec.tail ? 'block' : 'none';
      e.tail.style.border = spec.border && spec.border.width ? `${spec.border.width}px solid ${tokenValue(spec.border.color, tokens())}` : '';
      e.tail.style.borderLeft = e.tail.style.borderTop = spec.border && spec.border.width ? '0' : '';
      e.body.style.overflow = 'visible';
    }
    if (e.prog && !partNode.has(e.prog)) {
      const p = spec.progress || {};
      e.prog.style.cssText = `width:100%;min-width:90px;height:${p.height || 4}px;background:${tokenValue(p.track, tokens()) || 'rgba(255,255,255,.2)'}`;
      e.bar.style.background = tokenValue(p.color, tokens()) || '#6f6';
    }
    if (e.arrow) {
      const c = tokenValue(spec.arrowColor, tokens()) || '#ffb41f';
      e.arrow.innerHTML = `<svg width="14" height="14" viewBox="0 0 12 12" style="display:block"><path d="M6 0L11.5 6.5H8V12H4V6.5H.5z" fill="${c}"/></svg>`;
    }
    if (e.comp === 'hand') {
      const sz = spec.size || [76, 86];
      e.body.style.width = sz[0] + 'px';
      e.body.style.height = sz[1] + 'px';
      setImg(e.hn, ic.image);
      setImg(e.hc, ic.pressed || ic.image);
      e.hn.style.width = e.hc.style.width = '100%';
      e.hn.style.height = e.hc.style.height = '100%';
      e.hn.style.position = e.hc.style.position = 'absolute';
      imgFx(e.hn, ic, true);
      imgFx(e.hc, ic, true);
    }
    e.size = null;
    return spec;
  }

  const endWide = () => W > H * 1.15;
  function applyEndTheme() {
    const themeP = theme;
    end.wide = endWide();
    if (end.wide && themeL) theme = themeL;
    try { applyEndTheme1(); } finally { theme = themeP; }
  }
  function applyEndTheme1() {
    const bgSpec = componentSpec(theme, 'endcard.background');
    end.w.style.cssText = specCss(bgSpec, tokens(), imageUrl, imageMeta, { W, H }).box + ';display:' + (end.shown ? 'flex' : 'none');
    end.w.classList.toggle('lcui-rays', !!bgSpec.rays);
    const panel = componentSpec(theme, 'endcard.panel');
    end.panel.style.cssText = specCss(panel, tokens(), imageUrl, imageMeta, { W, H }).box;
    end.panelMaxW = panel.maxWidth ? panel.maxWidth + 'px' : '';
    end.info.style.cssText = `gap:${panel.gap ?? 14}px`;
    end.fit = null;
    const logo = componentSpec(theme, 'endcard.logo');
    const lsz = logo.size || [230, 224];
    const lic = logo.icon || {};
    const hasLogo = setImg(end.logo, lic.image);
    end.logo.style.width = lsz[0] + 'px';
    end.logo.style.height = lsz[1] + 'px';
    end.logo.style.filter = 'drop-shadow(0 6px 6px rgba(0,0,0,.35))';
    imgFx(end.logo, lic, hasLogo);
    end.logoTxt.style.cssText = `display:${hasLogo ? 'none' : 'block'};font:900 40px ${tokens().fontFamily};color:#ffb41f;text-shadow:0 3px 0 #7a4300,0 4px 8px rgba(0,0,0,.6)`;
    end.logoWrap.className = animCls(logo.anim).idle;
    end.logoWrap.style.display = logo.visible === false ? 'none' : '';
    const icon = componentSpec(theme, 'endcard.icon');
    const isz = icon.size || [110, 110];
    const iic = icon.icon || {};
    const hasIcon = setImg(end.icon, iic.image);
    end.icon.style.width = isz[0] + 'px';
    end.icon.style.height = isz[1] + 'px';
    end.icon.style.filter = 'drop-shadow(0 6px 6px rgba(0,0,0,.35))';
    imgFx(end.icon, iic, hasIcon);
    end.iconWrap.className = animCls(icon.anim).idle;
    end.iconWrap.style.display = icon.visible === false || iic.visible === false || !hasIcon ? 'none' : '';
    const title = componentSpec(theme, 'endcard.title');
    end.titleFont = title.font;
    end.title.style.cssText = 'text-align:center;white-space:normal;line-height:1.1;' + textCss(title.font, tokens()) + ';font-family:' + familyFor(end.title.textContent, famOf(title.font)) + (title.visible === false ? ';display:none' : '');
    end.name.style.cssText = 'text-align:center;white-space:normal;line-height:1.1;' + textCss(title.font, tokens()) + ';font-family:' + familyFor(end.name.textContent, famOf(title.font)) + (title.visible === false ? ';display:none' : '');
    const cash = componentSpec(theme, 'endcard.cash');
    const cp = cash.parts || {};
    end.cashFont = (cp.label && cp.label.font) || cash.font;
    end.cash.style.cssText = textCss(end.cashFont, tokens()) + ';font-family:' + familyFor(end.cash.textContent, famOf(end.cashFont));
    imgPart(end.cashIc, cp.icon || cash.icon);
    end.cashHidden = cash.visible === false;
    styleEl(end.cta);
    styleEl(end.retry);
    end.cta.w.style.display = end.cta.hiddenBySpec ? 'none' : '';
    end.retry.w.style.display = end.retry.hiddenBySpec ? 'none' : '';
    // per-piece offset [x,y] px (the editor drags a piece inside the panel)
    for (const [n, id] of [[end.logoWrap, 'logo'], [end.iconWrap, 'icon'], [end.title, 'title'], [end.cashRow, 'cash'], [end.cta.w, 'cta'], [end.retry.w, 'retry']]) {
      const o = componentSpec(theme, 'endcard.' + id).offset;
      n.style.translate = o && (o[0] || o[1]) ? `${+o[0] || 0}px ${+o[1] || 0}px` : '';
    }
  }

  // ---- layout ----------------------------------------------------------------------------------------------
  let W = 0, H = 0, safe = { top: 0, right: 0, bottom: 0, left: 0 };
  function readSize() {
    if (scaler) { // layout px (offsetWidth ignores the preview's CSS fit transform, getBoundingClientRect would not)
      const hw = host.offsetWidth || host.clientWidth || 390, hh = host.offsetHeight || host.clientHeight || 844;
      ks = uiScale(hw, hh);
      W = hw / ks; H = hh / ks;
      if (sizeKey !== hw + 'x' + hh) {
        sizeKey = hw + 'x' + hh;
        Object.assign(root.style, { inset: '0 auto auto 0', width: W + 'px', height: H + 'px', transformOrigin: '0 0', transform: `scale(${ks})` });
      }
    } else {
      W = root.clientWidth || host.clientWidth || 390;
      H = root.clientHeight || host.clientHeight || 844;
    }
    if (safeOverride) safe = { top: 0, right: 0, bottom: 0, left: 0, ...safeOverride };
    else {
      const cs = doc.defaultView.getComputedStyle(probe); // env() insets are host px; the probe sits in the scaled stage
      safe = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
      if (scaler) for (const k in safe) safe[k] /= ks;
    }
  }
  const toStage = (p) => (p && scaler ? { ...p, x: p.x / ks, y: p.y / ks } : p); // host px -> stage px
  function layoutFor(id) {
    const o = id === 'endcard' && endWide() ? 'landscape' : orientation;
    const L = layouts ? (layouts.portrait || layouts.landscape ? layouts[o] || layouts.portrait : layouts) : null;
    return L || { hud: {} };
  }
  function hudOf(id) {
    const L = layoutFor(id);
    const h = L.hud && L.hud[id];
    if (h) return h;
    const ex = EXTRA_HUD[orientation][id];
    return ex ? { anchor: ex, offset: [0, 0], scale: 1, visible: true } : null;
  }
  function anchorPx(id) {
    const h = hudOf(id);
    const bx = h ? (h.anchor[0] <= 0.2 ? -bleedPx() : h.anchor[0] >= 0.8 ? bleedPx() : 0) : 0; // side-anchored pieces stick to the window corners
    return h ? { x: h.anchor[0] * W + bx + (h.offset?.[0] || 0), y: h.anchor[1] * H + (h.offset?.[1] || 0), h, pv: h.pivot || null } : null;
  }
  function sizeOfEl(e) {
    if (!e.size || e.sizeSig !== e.sig) {
      e.size = [e.w.offsetWidth, e.w.offsetHeight];
      e.sizeSig = e.sig;
    }
    return e.size;
  }
  // size of a possibly hidden element (display toggled with visibility hidden, no enter animation restart)
  function sizeHidden(e) {
    if (e.shown) return sizeOfEl(e);
    if (e.size && e.sizeSig === e.sig) return e.size;
    const v = e.w.style.visibility;
    e.w.style.visibility = 'hidden'; e.w.style.display = 'block';
    e.size = [e.w.offsetWidth, e.w.offsetHeight]; e.sizeSig = e.sig;
    e.w.style.display = 'none'; e.w.style.visibility = v;
    return e.size;
  }
  // centre at (x,y), scaled, clamped inside the safe rect (+margin m)
  // pivot [px,py] (layout hud entry, default [.5,.5]): which point of the element sits at (x,y)
  // Button size = its own portrait / landscape Scale x the canvas transform (ks), like every other UI element:
  // iPhone 14 = ks 1, so the same Scale looks the same relative to the screen on every device.
  const buttonK = (element) => {
    const spec = theme.components[element.comp];
    return spec[W >= H ? 'scaleLandscape' : 'scalePortrait'] ?? 1;
  };
  const orientK = (spec) => (((lastCtx && lastCtx.wide) ?? orientation === 'landscape') ? spec && spec.scaleLandscape : spec && spec.scalePortrait) ?? 1;
  function place(e, x, y, sc = 1, m = 6, pivot = null) {
    const [w0, h0] = sizeOfEl(e);
    const s = sc * (e.scale || 1);
    const w = w0 * s, h = h0 * s;
    if (pivot) { x += (0.5 - (pivot[0] ?? 0.5)) * w; y += (0.5 - (pivot[1] ?? 0.5)) * h; }
    // PINFIX: a truck pin is never clamped to the screen (it sits on its anchor; off-screen = hidden by the caller)
    const bl = bleedPx(), L = safe.left + m - bl, R = W - safe.right - m + bl, T = safe.top + m, B = H - safe.bottom - m;
    if (w0 && !e.isTruck && !e.free) {
      x = Math.min(Math.max(x, L + w / 2), Math.max(L + w / 2, R - w / 2));
      y = Math.min(Math.max(y, T + h / 2), Math.max(T + h / 2, B - h / 2));
    }
    // WSBTN: truck pins are one composited translate3d from exact floats (box at 0,0; centre offset = w0/2, h0/2), so the
    // browser never snaps the pin to whole pixels (translate(-50%) on a fractional box did, up to 0.5 px per frame)
    if (e.isTruck && worldPins) { /* WSBTN: the world layer owns the pin transform (wsOff, wsScale below) */ }
    else if (e.isTruck) {
      const tr3 =`translate3d(${(x - w0 / 2).toFixed(3)}px,${(y - h0 / 2).toFixed(3)}px,0) scale(${+s.toFixed(4)})`;
      if (e.w.style.left !== '0px') e.w.style.left = '0px';
      if (e.w.style.top !== '0px') e.w.style.top = '0px';
      if (e.w.style.willChange !== 'transform') e.w.style.willChange = 'transform';
      if (e.w.style.transform !== tr3) e.w.style.transform = tr3;
    } else {
      const tr = `translate(-50%,-50%) scale(${+s.toFixed(4)})`;
      const lx = +x.toFixed(1) + 'px', ty = +y.toFixed(1) + 'px';
      if (e.w.style.left !== lx) e.w.style.left = lx;
      if (e.w.style.top !== ty) e.w.style.top = ty;
      if (e.w.style.transform !== tr) e.w.style.transform = tr;
    }
    e.placed = { x, y, w, h };
    return e.placed;
  }
  function show(e, on) {
    if (e.hiddenBySpec) on = false; // spec.visible === false (theme / per-state override)
    if (on === e.shown) return;
    e.shown = on;
    e.w.style.display = on ? (e.w.dataset.ind ? 'flex' : 'block') : 'none';
    if (on && e.enterCls && !editMode) {
      e.inn.classList.remove(e.enterCls);
      void e.inn.offsetWidth;
      e.inn.classList.add(e.enterCls);
    }
  }
  function setText(e, text) {
    if (e.hideText) text = ''; // Ẩn chữ (theme hideText, CTA): no label text node; the frame and the tap stay
    if (e.tx.textContent !== text) { e.tx.textContent = text; textFont(e.tx, text, e.tf); }
    e.sig = e.styleKey + '|' + text;
  }

  // ---- state ----------------------------------------------------------------------------------------------
  let shownCash = null, lastT = null, prevCash = null, visible = true;
  const prevVisible = {};
  const ghosts = new Map(); // unlock id -> {until, pos}
  const prevTarget = {}; // unlock id -> targetId of the last frame
  const toasts = [];
  const lastPos = {};
  const clock = (ctx) => (ctx && typeof ctx.t === 'number' ? ctx.t : (doc.defaultView.performance.now() / 1000));

  // Unlock states (docs/UI.md §8). The sim's 'locked' is an OPEN unlock (prerequisite met) the player cannot afford yet:
  // shown as 'poor' (chưa đủ tiền). 'locked' (khóa) = prerequisite not met, only when the snapshot says so
  // (b.prereq === false): Unity CanShow and the sim hide those buttons, so it is a preview/override state.
  // UNLOCK: one-shot pop + shine when a dimmed launcher becomes affordable (visual only; never delays the tap target)
  function flash(w, cls, ms) {
    w.classList.remove(cls); void w.offsetWidth; w.classList.add(cls);
    setTimeout(() => w.classList.remove(cls), ms);
  }
  function buttonState(b) {
    let s = b.state;
    if (!s) {
      if (!b.visible) return 'hidden';
      if (b.hint) return 'guided';
      s = b.enabled ? 'affordable' : 'locked';
    }
    if (s === 'locked' && b.prereq !== false) return 'poor';
    if (s === 'affordable' && b.hint && b.enabled !== false) return 'guided'; // V4 sim: guided = affordable + hint
    return s;
  }
  function deriveWait(snap) {
    if (snap.wait && snap.wait.kind && snap.wait.kind !== 'none') return snap.wait; // 'none' may be a placeholder: fall back
    const tr = (snap.trucks || []).find((t) => t.state === 'servicing' || t.state === 'loading');
    if (tr && !worldDoc) return { kind: 'truck_loading', targetId: tr.id, n: tr.cargo, m: tr.required };
    return { kind: 'none' };
  }
  const money$ = (v) => S.currency + v;

  function popup(text, x, y, spec) {
    const n = mk('div', 'lcui-pop', popLayer);
    const P = spec.parts || {};
    const lf = (P.label && P.label.font) || spec.font;
    n.style.cssText += ';' + textCss(lf, tokens()) + `;font-family:${familyFor(text, famOf(lf))}`;
    const ip = P.icon || spec.icon || {};
    if (imageUrl(ip.image) && ip.visible !== false) { const i = img('lcui-ic', n); imgPart(i, { ...ip, size: ip.size || 28 }); }
    const t = mk('span', 'lcui-tx', n, text);
    if (P.label && P.label.visible === false) t.style.display = 'none';
    const hw = 70;
    n.style.left = Math.min(Math.max(x, hw), Math.max(hw, W - hw)) + 'px';
    n.style.top = Math.min(Math.max(y, 90 + safe.top), H - 40) + 'px';
    n.addEventListener('animationend', () => n.remove());
    while (popLayer.childElementCount > 10) popLayer.firstChild.remove();
    return n;
  }
  function coinBurst(x, y, count, to = null) { // to: ctx.coinTarget {x, y} = the visible wallet coin (e.g. the UI doc's data-fx="coin")
    const url = imageUrl((componentSpec(theme, 'popup.reward').icon || {}).image);
    const tgt = money.placed;
    if (!url || (!tgt && !to) || editMode) return;
    if (to) to = toStage(to);
    const tx = to ? to.x + 9 : tgt.x - tgt.w / 2 + 22, ty = to ? to.y : tgt.y;
    for (let i = 0; i < count; i++) {
      const c = img('lcui-coin', popLayer);
      c.src = url;
      c.style.width = c.style.height = '26px';
      const a = (i / count) * Math.PI * 2;
      const sx = x + Math.cos(a) * 26 - 13, sy = y + Math.sin(a) * 18 - 13;
      c.style.transform = `translate(${sx}px,${sy}px)`;
      c.style.transitionDelay = `${i * 45}ms, ${550 + i * 45}ms`;
      doc.defaultView.requestAnimationFrame(() => doc.defaultView.requestAnimationFrame(() => {
        c.style.transform = `translate(${tx - 13}px,${ty - 13}px) scale(.8)`;
        c.style.opacity = '0';
      }));
      doc.defaultView.setTimeout(() => c.remove(), 1100 + i * 45);
    }
    doc.defaultView.setTimeout(() => bumpMoney(), 650);
  }
  function bumpMoney() {
    money.anim.classList.remove('lcui-bump');
    void money.anim.offsetWidth;
    money.anim.classList.add('lcui-bump');
  }
  function toast(text, now) {
    const spec = componentSpec(theme, 'toast');
    // FINAL: the same text while its toast is still up (two unlocks close together) refreshes it instead of stacking a copy
    const same = toasts.find((o) => o.text === text && o.until > now);
    if (same) { same.until = now + (spec.duration || 1.4); return; }
    const t = { text, el: mk('div', 'lcui-el', toastLayer), until: now + (spec.duration || 1.4) };
    const inn = mk('div', 'lcui-in ' + (animCls(spec.anim).enter || ''), t.el);
    const body = mk('div', 'lcui-body', inn);
    const css = specCss(spec, tokens(), imageUrl, imageMeta);
    body.style.cssText = css.box + ';' + css.text;
    const tx = mk('span', 'lcui-tx', body, text);
    textFont(tx, text, spec.font);
    t.el.dataset.ui = 'toast';
    toasts.push(t);
    while (toasts.length > 2) toasts.shift().el.remove();
  }
  function worldScreen(id) {
    if (!project || !worldAnchor || id == null) return null;
    const wp = worldAnchor(id);
    if (!wp) return null;
    return toStage(project(wp)) || null;
  }

  // ---- update ----------------------------------------------------------------------------------------------
  let lastSnap = null, lastCtx = {};
  function update(snap, events = [], ctx = {}) {
    if (!snap) return;
    lastSnap = snap; lastCtx = ctx;
    readSize();
    const now = clock(ctx);
    const dt = lastT === null ? 0 : Math.max(0, now - lastT);
    lastT = now;
    const endInfo = ctx.endCard || null;
    const ended = !!(ctx.ended || snap.phase === 'ended' || (endInfo && endInfo.show));
    root.style.visibility = visible && ctx.hudVisible !== false ? '' : 'hidden';

    // feedback from events (fallback: snapshot diffs)
    const evs = Array.isArray(events) ? events : [];
    const cashEv = evs.filter((e) => e && e.type === 'cash');
    const gained = prevCash !== null && snap.cash > prevCash + 0.5;
    if (!ctx.instant && !ended) {
      const rspec = componentSpec(theme, 'popup.reward');
      const list = cashEv.length ? cashEv : gained ? [{ amount: Math.round(snap.cash - prevCash) }] : [];
      for (const ev of list) {
        let p = worldScreen(ev.truckId);
        if (p && (p.behind || p.x < -bleedPx() || p.x > W + bleedPx() || p.y < 0 || p.y > H)) p = null;
        // no plane on screen: no "+$" next to the money HUD (the runtime FX already floats it over the plane)
        if (p) popup(fmt(S.reward, { amount: money$(Math.round(ev.amount ?? 0)) }), p.x, p.y - 20, rspec);
        if (!p && money.placed) p = { x: money.placed.x, y: money.placed.y + 44 };
        if (!p) p = { x: W / 2, y: H / 3 };
        if (!ctx.fxCoins) coinBurst(p.x, p.y, rspec.coins || 5, ctx.coinTarget); // ctx.fxCoins: the runtime FX draws the coins
      }
    }
    const unlockEv = evs.filter((e) => e && e.type === 'unlock').map((e) => e.buttonId || (e.kind != null && e.index != null ? `#${e.kind}${e.index}` : null));
    for (const b of snap.buttons || []) {
      if (b.kind !== 'unlock') continue;
      // airport: one launcher per kind moves on to the next locked target after a purchase ({kind, index} event)
      const retarget = prevTarget[b.id] != null && prevTarget[b.id] !== b.targetId;
      const justBought = unlockEv.includes(b.id) || (prevTarget[b.id] != null && unlockEv.includes('#' + prevTarget[b.id])) || (!evs.length && ((prevVisible[b.id] && !b.visible) || retarget));
      prevTarget[b.id] = b.targetId;
      if (justBought && !ctx.instant && lastPos[b.id]) {
        ghosts.set(b.id, { until: now + 0.9, pos: lastPos[b.id] });
        toast(S['toast.unlock'], now);
      }
      prevVisible[b.id] = !!b.visible;
    }
    prevCash = snap.cash;

    // money (count-up)
    // snapshot.cashDisplay (sim): the wallet value as coins land -> shown as is (bump on each rise); else count up to cash
    if (typeof snap.cashDisplay === 'number') {
      if (shownCash !== null && snap.cashDisplay > shownCash + 0.5 && !ctx.instant && ctx.fxCoins) bumpMoney();
      shownCash = snap.cashDisplay;
    } else {
      if (shownCash === null || ctx.instant) shownCash = snap.cash;
      else shownCash += (snap.cash - shownCash) * (1 - Math.exp(-dt * 9));
      if (Math.abs(snap.cash - shownCash) < 0.5) shownCash = snap.cash;
    }
    shownCash = Math.max(0, shownCash);
    const hm = hudOf('money');
    const moneyOn = !ended && (!hm || hm.visible !== false);
    styleEl(money);
    setText(money, money$(Math.round(shownCash)));
    show(money, moneyOn);
    if (moneyOn) { const a = anchorPx('money') || { x: 60, y: 30 }; place(money, a.x, a.y, (a.h ? a.h.scale ?? 1 : 1) * orientK(money.spec), 12, a.pv); }

    // timer: only in the last timer.showBelow seconds
    const tl = Math.max(0, Math.ceil(snap.timeLeft ?? 0));
    const tspec = styleEl(timer);
    const ht = hudOf('timer');
    const timerOn = !ended && tl <= (tspec.showBelow ?? 300) && (!ht || ht.visible !== false);
    setText(timer, `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`);
    timer.tx.style.color = tl <= (tspec.warnBelow ?? 10) ? (tspec.warnColor || '#ff8a8a') : '';
    show(timer, timerOn);
    if (timerOn) { const a = anchorPx('timer') || { x: W - 60, y: 30 }; place(timer, a.x, a.y, a.h ? a.h.scale ?? 1 : 1, 12, a.pv); }

    // task bar: only while snapshot.taskBar is enabled (levels without level.taskBar never show it)
    const tbv = taskBarView(snap.taskBar, S);
    const hb = hudOf('taskBar');
    // hidden (bar, cards, hand, milestone boxes) during the intro and the outro / end card; the editor preview passes no ctx so it stays visible
    const tbOn = !ended && snap.phase !== 'intro' && !ctx.introPlaying && !!tbv && (!hb || hb.visible !== false);
    styleEl(taskBar);
    if (tbOn) {
      const K = taskBar.k;
      taskBar.bar.style.width = Math.max(0, K.bw * tbv.pct - K.il - K.ir).toFixed(1) + 'px'; // Slider: width = value * 864.3 - 7.2 (Fill delta)
      setMilestones(taskBar, tbv.milestones);
      taskBar.pc.textContent = Math.round(tbv.pct * 100) + '%';
      taskBar.ph.textContent = fmt(S['taskbar.phase'], { n: tbv.phase });
      textFont(taskBar.ph, taskBar.ph.textContent, taskBar.fonts.ph); textFont(taskBar.pc, taskBar.pc.textContent, taskBar.fonts.pc);
      const cs = tbv.cards;
      taskBar.cards.forEach((o, i) => {
        if (i) { // static text card (not clickable)
          const p2 = (taskBar.spec.parts || {}).card2 || {};
          o.card.style.display = p2.visible !== false ? 'block' : 'none';
          o.tx.textContent = tbv.second.text; textFont(o.tx, tbv.second.text, taskBar.f2);
          o.trkFill.style.width = Math.max(0, o.trkW * tbv.second.frac - o.trkSub).toFixed(1) + 'px'; o.cnt.textContent = tbv.second.count;
          textFont(o.cnt, tbv.second.count, taskBar.fonts.cnt);
          return;
        }
        const cd = cs[i], shown = !!cd && ((taskBar.spec.parts || {}).card || {}).visible !== false;
        o.card.style.display = shown ? 'block' : 'none';
        if (!cd) { if (!i) setText(taskBar, ''); return; }
        if (i) o.tx.textContent = cd.text; else setText(taskBar, cd.text);
        o.trkFill.style.width = Math.max(0, o.trkW * cd.frac - o.trkSub).toFixed(1) + 'px';
        o.cnt.textContent = cd.count;
        o.claim.style.display = cd.complete ? 'block' : 'none';
        o.rw.textContent = cd.reward;
        o.clm.textContent = S['taskbar.claim'];
        const F = taskBar.fonts, df = (taskBar.spec.parts || {}).card && taskBar.spec.parts.card.font || taskBar.spec.font;
        textFont(o.tx, cd.text, df); textFont(o.cnt, cd.count, F.cnt); textFont(o.rw, cd.reward, F.rw); textFont(o.clm, S['taskbar.claim'], F.clm);
        o.card.dataset.taskIndex = cd.index; // every card, both forms
        if (cd.complete) o.card.dataset.btn = 'taskclaim'; else delete o.card.dataset.btn; // claimable = completed, not claimed
        o.card.dataset.form = cd.complete ? 'done' : 'normal';
      });
      // first-time hand: over card slot tbv.hand while that card is shown (null = hidden)
      const hs = taskBar.hs, hc = tbv.hand != null ? taskBar.cards[tbv.hand] : null, hon = !!hc && hc.card.style.display !== 'none' && hs.visible;
      taskBar.hand.style.display = hon ? 'block' : 'none';
      if (hon) {
        const cl = hc.card.offsetLeft + K.cw * 0.5, ct = hc.card.offsetTop + K.ch * 0.6;
        taskBar.hand.style.left = (cl - hs.tip[0] * hs.w + (hs.off[0] || 0)) + 'px';
        taskBar.hand.style.top = (ct - hs.tip[1] * hs.w * 86 / 76 + (hs.off[1] || 0)) + 'px';
      }
      taskBar.sig += '|' + cs.length + '|' + K.bw;
    }
    show(taskBar, tbOn);
    if (tbOn) { const a = anchorPx('taskBar') || { x: W / 2, y: H * 0.2, h: null }; place(taskBar, a.x, a.y, (a.h ? a.h.scale ?? 1 : 1) * orientK(taskBar.spec) * Math.min(1, (W - 20) / ((taskBar.k.bw + taskBar.k.iz) * (taskBar.spec.scale || 1))), 10, a.pv); } // shrinks to fit a narrow stage (icon + last milestone hang over the bar)

    // tutorial
    const tut = snap.tutorial || {};
    const tutTarget = !ended && !tut.done ? tut.target : null;

    // wait hint
    const wv = deriveWait(snap);
    const waitKey = 'wait.' + wv.kind;
    const hw = hudOf('wait');
    // need_tap is only worded for a ready truck (collect); other taps are shown by the pulsing button itself
    // V4: need_tap targets 'truck.<id>': worded only when that truck's button is 'collect'
    const needTruck = wv.kind === 'need_tap' && String(wv.targetId).startsWith('truck.') ? truckButtonsOf(snap).find((b) => 'truck.' + b.id === String(wv.targetId)) : null;
    const needTapOk = wv.kind !== 'need_tap' || (((wv.targetId === 'dispatch' && wv.n != null) || (needTruck && needTruck.mode === 'collect') || wv.action === 'collect') && !tutTarget);
    const waitOn = !ended && snap.phase !== 'intro' && wv.kind !== 'none' && !!S[waitKey] && needTapOk && (!hw || hw.visible !== false);
    styleEl(wait);
    if (waitOn) {
      let n = wv.n, total = wv.m ?? wv.total;
      if (n == null && wv.targetId != null) { const tr = (snap.trucks || []).find((t) => t.id === wv.targetId); if (tr) { n = tr.cargo; total = tr.required; } }
      // V4 need_tap: the sim's localized text for its key (wait.need_collect ...) unless level.ui.strings sets that key
      const tpl = wv.kind === 'need_tap' && wv.key ? ((S.__explicit || {})[wv.key] || wv.text || S[waitKey]) : S[waitKey];
      setText(wait, fmt(tpl, { n: n ?? 0, m: total ?? 0, total: total ?? 0, eta: wv.eta != null ? Math.ceil(wv.eta) : '' }));
      const showProg = (wv.kind === 'truck_loading' || wv.kind === 'machine_input') && total > 0;
      wait.prog.style.display = showProg ? 'block' : 'none';
      if (showProg) wait.bar.style.width = (100 * clamp01(n / total)).toFixed(1) + '%';
      wait.sig += '|' + showProg;
    }
    show(wait, waitOn);
    if (waitOn) { const a = anchorPx('wait'); place(wait, a.x, a.y, a.h.scale ?? 1, 8, a.pv); }

    // tutorial text (placed before the buttons: they are nudged around it)
    // tutorial text: a custom step text (level.tutorial) wins; else the localized string for the step kind
    const kind = tut.kind || ['unlock', 'dispatch', 'collect'][tut.step] || 'wait';
    const stepKey = 'tutorial.' + (!tut.target && tut.step > 0 ? 'wait' : kind);
    const custom = tut.text && !Object.values(DEFAULT_STRINGS.en).includes(tut.text);
    let tutText = !ended && !tut.done && tut.text ? (custom ? tut.text : S[stepKey] || tut.text) : '';
    if (tutText && !tut.target && waitOn) tutText = '';
    const tipSpec = styleEl(tip);
    const tipMax = Math.round(W - safe.left - safe.right - 32) + 'px'; // one line whenever it fits the screen (a fixed 300 max width wrapped one word onto a 2nd line)
    if (tip.body.style.maxWidth !== tipMax) { tip.body.style.maxWidth = tipMax; tip.size = null; }
    const htt = hudOf('tutorialText');
    const tipOn = !!tutText && (!htt || htt.visible !== false);
    if (tipOn) setText(tip, tutText);
    show(tip, tipOn);
    if (tipOn) { const a = anchorPx('tutorialText') || { x: W / 2, y: H * 0.62, h: null }; place(tip, a.x, a.y, a.h ? a.h.scale ?? 1 : 1, 10, a.pv); }
    // buttons
    const reserved = [money, timer, taskBar, wait, tip].filter((e) => e.shown).map((e) => e.placed).filter(Boolean);
    const queue = [];
    const edgeTop = 56 + safe.top, edgeM = 28;
    const btnPos = {};
    const byId = new Map((snap.buttons || []).map((b) => [b.id, b]));
    const tutEl = tutTarget ? tutorialElementId(snap, tutTarget) : null;
    const placed = [...reserved];
    const overlapOf = (a, b, g = 4) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + g && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + g;

    // ---- truck buttons (UIBTN, CONTRACTS_V4): one per truck, tip on the truck's anchor, follows it every frame --------
    const tbs = ended ? [] : truckButtonsOf(snap);
    const tbSeen = new Set();
    const tbItems = [];
    const ppm = pxPerMetre ? (+pxPerMetre() || 0) / ks : 0; // stage px per metre (offsets in metres follow the camera)
    const htb = hudOf('truck');
    let guidedTruck = null;
    for (const b of tbs) {
      tbSeen.add(b.id);
      const e = truckEl(b.id);
      const off = () => { show(e, false); e.w.dataset.state = ''; e.lead.style.display = e.leadDot.style.display = 'none'; };
      if (worldDoc || b.mode === 'hidden' || snap.phase === 'intro' || ctx.introPlaying || (htb && htb.visible === false)) { off(); continue; }
      const spec = styleEl(e, b.mode);
      if (e.hiddenBySpec) { off(); continue; }
      const prev = e.w.dataset.state;
      e.w.dataset.state = b.mode;
      if (prev && prev !== b.mode && e.shown && !ctx.instant && !editMode) {
        e.inn.classList.remove('lcui-e-flip');
        if (e.enterCls) e.inn.classList.remove(e.enterCls);
        void e.inn.offsetWidth;
        e.inn.classList.add('lcui-e-flip');
      }
      const tapId = truckButtonId(b.id);
      const guided = !!b.guided || tutEl === tapId;
      if (guided && !guidedTruck) guidedTruck = tapId;
      // WSBTN: state attributes, label, amount and progress ring of the pin (truck_pin.js)
      const truck = (snap.trucks || []).find((t) => t.id === b.id);
      // PINFIX: designer settings of this truck's pin (level trucks.pin, per model): offset (m), size, layer
      const pin = pinSettings ? pinSettings(b, truck) : null;
      updateTruckPinElement(e, b, { S, fmt, money$, textFont, guided, tapId, spec, pin, truck });
      const sc = buttonK(e) * (pin ? pin.scale : 1);
      let pt = truckPoint ? toStage(truckPoint(b, truck)) : null;
      if (!pt && project && worldAnchor) { const wp = worldAnchor(tapId); pt = wp ? toStage(project(wp)) : null; }
      // PINFIX: no anchor (truck behind the camera / not projected) = the pin is hidden by the world layer; the DOM path
      // uses a fixed spot (never an index of the other trucks: a pin never moves because another truck left)
      const fallback = !pt || pt.behind || !Number.isFinite(pt.x) || !Number.isFinite(pt.y);
      if (fallback) pt = { x: W / 2, y: H * 0.8 };
      show(e, true);
      const [w0, h0] = sizeOfEl(e);
      const k = sc * (e.scale || 1);
      tbItems.push({ e, b, ax: pt.x, ay: pt.y, sc, guided, fallback, pin, offM: pin ? pin.offset : [0, 0, 0], w: w0 * k, h: h0 * k });
    }
    for (const e of [...els.values()]) if (e.isTruck && !tbSeen.has(e.truck)) dropEl(e);
    // PINFIX: a truck pin sits exactly on its anchor (truck.tip + designer offset trucks.pin). Nothing here moves it:
    // no side-by-side separation, no candidate search, no hysteresis, no leader line, no clamp to the screen. Overlap with
    // HUD, popups, launchers or other pins is only reported (UI editor checks: ui.pin_overlap, warning).
    tbItems.sort((a, b) => (b.guided - a.guided) || (a.x - b.x));
    const placeTrucks = (list) => { for (const it of list) {
      const dxPx = ppm > 0 ? it.offM[0] * ppm : 0, dyPx = ppm > 0 ? -it.offM[1] * ppm : 0; // DOM path; the world layer uses offM (metres)
      const p = place(it.e, it.ax + dxPx, it.ay + dyPx - it.h / 2, it.sc, 6);
      p.ax = +it.ax.toFixed(1); p.ay = +it.ay.toFixed(1);
      btnPos[it.e.id] = p;
      // WSBTN (worldPins): offM in metres (the layer converts them with the truck tip's rotation); null = no anchor, hidden
      if (worldPins) { it.e.wsOff = it.fallback ? null : [0, 0]; it.e.wsOffM = it.fallback ? null : it.offM; it.e.wsScale = it.sc * (it.e.scale || 1); }
      it.e.lead.style.display = it.e.leadDot.style.display = 'none'; // PINFIX: no leader line
      it.e.w.dataset.lead = '';
    } };
    placeTrucks(tbItems);

    // ---- unlock buttons: launcher (pin + price), confirm (Unity two-step), unlocking, unlocked badge -----------------
    const confirms = [];
    for (const id of [...new Set([...UNLOCK_IDS, ...byId.keys()])]) {
      const b = byId.get(id);
      if (id === 'dispatch' || (b && b.kind && b.kind !== 'unlock')) continue;
      const ghost = ghosts.get(id);
      if (ghost && ghost.until <= now) ghosts.delete(id);
      const e = unlockEl(id);
      let state = b ? buttonState(b) : 'hidden';
      if (state === 'unlocked' && !(b && b.visible) && !ghosts.has(id)) state = 'hidden'; // shown briefly after purchase only
      if (ghosts.has(id)) state = 'unlocked'; // the 'unlocked' badge first (0.9 s), then the launcher of the next target
      const hl = hudOf(id);
      const on = !worldDoc && state !== 'hidden' && !ended && !ctx.introPlaying && (!hl || hl.visible !== false);
      show(e.chip, false);
      const cf = els.get(id + '.confirm');
      if (!on) { show(e, false); if (cf) show(cf, false); e.prevState = state; continue; }
      const confirmOpen = state === 'confirm';
      const look = confirmOpen ? (b && b.hint ? 'guided' : 'affordable') : state; // the launcher keeps its look while confirming
      if (e.prevState !== state && (state === 'unlocking' || state === 'unlocked' || state === 'confirm')) {
        // FX2 hook: 'lcui:unlock' {id, state, targetId, x, y} on the UI root (build animation / unlock moment)
        const lp = lastPos[id] || null;
        try { root.dispatchEvent(new (doc.defaultView.CustomEvent)('lcui:unlock', { detail: { id, state, targetId: b ? b.targetId : null, x: lp ? lp.x : null, y: lp ? lp.y : null } })); } catch { /* never breaks the HUD */ }
      }
      e.prevState = state;
      if (e.w.dataset.state === 'poor' && look === 'affordable') flash(e.w, 'lcui-arrive', 300); // dim -> prominent
      e.w.dataset.state = look;
      if (confirmOpen) e.w.dataset.confirmOpen = '1'; else delete e.w.dataset.confirmOpen;
      e.chip.w.dataset.state = look;
      if (state === 'unlocking' || state === 'unlocked') { delete e.w.dataset.btn; e.w.setAttribute('aria-disabled', 'true'); }
      else { e.w.dataset.btn = id; e.w.removeAttribute('aria-disabled'); }
      const spec = styleEl(e, look);
      // styleEl is cached per state: restore its own z (spec.z / CSS 20) whenever the rule no longer applies
      e.w.style.zIndex = '200'; // unlock buttons always above the plane pins (slotStackZ tops out near 140)
      const cost = b ? b.cost : 0;
      const label = state === 'unlocked' ? S['unlock.done'] : state === 'unlocking' ? S['unlock.unlocking'] : cost === 0 ? S['unlock.free'] : money$(cost);
      setText(e, label);
      if (confirmOpen) confirms.push({ id, b, cost });
      else if (cf) show(cf, false);
      if (state === 'unlocked' && ghosts.has(id)) { show(e, true); queue.push({ e, x: ghost.pos.x, y: ghost.pos.y, sc: buttonK(e), ghost: true }); continue; }
      let s = b && b.kind === 'unlock' ? worldScreen(b.id) || worldScreen(b.targetId) : null; // b.id: own anchor (unlockButtons[i].anchor) when set
      if (s) {
        const [w0, h0] = sizeHidden(e);
        const ok = buttonK(e), bx = s.x, by = s.y - (h0 * (e.scale || 1) * ok) / 2 - 8; // bottom edge 8px above the target, whatever the Scale
        // like a truck pin: exactly on its target, never clamped to the screen nor pushed away from the HUD; it goes with the camera
        // and disappears only once the whole button is outside the screen
        const hw = (w0 * (e.scale || 1) * ok) / 2, hh = (h0 * (e.scale || 1) * ok) / 2;
        if (!s.behind && bx + hw >= -bleedPx() && bx - hw <= W + bleedPx() && by + hh >= 0 && by - hh <= H) {
          show(e, true);
          queue.push({ e, x: bx, y: by, sc: ok, hint: look === 'guided', free: true });
        } else {
          show(e, false); // off-screen unlock target: no edge indicator (removed on request)
          show(e.chip, false);
        }
      } else {
        show(e, true);
        const a = anchorPx(id) || { x: W / 2, y: H * 0.3, h: null };
        queue.push({ e, x: a.x, y: a.y, sc: buttonK(e), hint: look === 'guided', pv: a.pv });
      }
    }

    // nudge: place top to bottom, push down until clear of placed ones (HUD pills, truck buttons)
    queue.sort((a, b) => a.y - b.y);
    for (const q of queue) {
      if (!q.e.shown) continue; // hidden by its spec (visible: false)
      const hitOf = (p) => placed.find((o) => overlapOf(o, p));
      q.e.free = !!q.free; // place(): no clamp to the screen
      let p = place(q.e, q.x, q.y, q.sc, 6, q.pv);
      if (q.free && q.ghost) { btnPos[q.e.id] = p; lastPos[q.e.id] = { x: p.x, y: p.y }; continue; }
      // world-anchored launchers (q.free) are pinned to their anchor: never nudged (they may overlap pins / HUD)
      for (let i = 0; !q.free && i < 8; i++) {
        const hit = hitOf(p);
        if (!hit) break;
        // candidates: below, above, left, right of the obstacle (clamped by place); first free one wins
        const c = [[p.x, hit.y + (hit.h + p.h) / 2 + 6], [p.x, hit.y - (hit.h + p.h) / 2 - 6], [hit.x - (hit.w + p.w) / 2 - 6, p.y], [hit.x + (hit.w + p.w) / 2 + 6, p.y]];
        let moved = null;
        for (const [x, y] of c) { const t = place(q.e, x, y, q.sc); if (!hitOf(t)) { moved = t; break; } }
        p = moved || place(q.e, c[0][0], c[0][1], q.sc);
        if (moved) break;
      }
      placed.push(p);
      btnPos[q.e.id] = p;
      if (!q.free) lastPos[q.e.id] = { x: p.x, y: p.y }; else lastPos[q.e.id] = { x: q.x, y: q.y };
    }
    // confirm buttons: opened right above their launcher (tail pointing at it), else beside / below it
    for (const c of confirms) {
      const lp = btnPos[c.id];
      const cf = confirmEl(c.id);
      if (!lp || !els.get(c.id).shown) { show(cf, false); continue; }
      cf.w.dataset.state = 'confirm';
      const spec = styleEl(cf, 'confirm');
      const title = S['unlock.confirm'] || '';
      if (cf.ctitle.textContent !== title) { cf.ctitle.textContent = title; cf.ctitle.style.fontFamily = familyFor(title, famOf(cf.tf)); }
      cf.ctitle.style.display = title ? '' : 'none';
      setText(cf, c.cost === 0 ? S['unlock.free'] : money$(c.cost));
      cf.sig += '|' + title;
      if (c.b && c.b.hint) cf.w.dataset.guided = '1'; else delete cf.w.dataset.guided;
      show(cf, true);
      const [w0, h0] = sizeOfEl(cf);
      const sc = buttonK(cf), k = sc * (cf.scale || 1);
      const cands = [[lp.x, lp.y - lp.h / 2 - (h0 * k) / 2 - 12], [lp.x + lp.w / 2 + (w0 * k) / 2 + 8, lp.y], [lp.x - lp.w / 2 - (w0 * k) / 2 - 8, lp.y], [lp.x, lp.y + lp.h / 2 + (h0 * k) / 2 + 8]];
      let p = null;
      const tipR = tip.shown ? tip.placed : null; // the tutorial text moves out of the way afterwards
      for (const [x, y] of cands) { const t = place(cf, x, y, sc, 6); if (!placed.some((o) => o !== tipR && overlapOf(o, t, 2))) { p = t; break; } }
      if (!p) p = place(cf, cands[0][0], cands[0][1], sc, 6);
      if (cf.tail) cf.tail.style.visibility = Math.abs(p.x - lp.x) < 4 && p.y < lp.y ? 'visible' : 'hidden';
      placed.push(p);
      btnPos[cf.id] = p;
    }
    for (const e of els.values()) if (e.w.dataset.confirm && !confirms.some((c) => c.id === e.w.dataset.confirm)) show(e, false);

    // the tutorial text never covers a button: moved below (else above) the buttons it would hit
    if (tip.shown && tip.placed) {
      const tr = tip.placed;
      const obst = Object.values(btnPos).filter(Boolean);
      // ... and the hand that will sit on the lower right of its target
      const ht = tutEl && btnPos[tutEl] ? btnPos[tutEl] : guidedTruck ? btnPos[guidedTruck] : null;
      if (ht) obst.push({ x: ht.x + ht.w * 0.4 + 30, y: ht.y + ht.h * 0.28 + 40, w: 76, h: 86 });
      const hits = (y) => obst.filter((o) => overlapOf(o, { x: tr.x, y, w: tr.w, h: tr.h }, 4));
      let hs = hits(tr.y);
      if (hs.length) {
        let y = tr.y, ok = null;
        for (let k = 0; k < 6 && hs.length; k++) { y = Math.max(...hs.map((o) => o.y + o.h / 2)) + tr.h / 2 + 8; hs = hits(y); }
        if (!hs.length && y + tr.h / 2 <= H - safe.bottom - 6) ok = y;
        else {
          y = tr.y; hs = hits(y);
          for (let k = 0; k < 6 && hs.length; k++) { y = Math.min(...hs.map((o) => o.y - o.h / 2)) - tr.h / 2 - 8; hs = hits(y); }
          if (!hs.length && y - tr.h / 2 >= safe.top + 6) ok = y;
        }
        if (ok !== null) place(tip, tr.x, ok, tr.w / Math.max(1, sizeOfEl(tip)[0] * (tip.scale || 1)), 10);
      }
    }

    // hand: on the tutorial target (truck button of the guided truck / unlock launcher or its open confirm)
    const hspec = styleEl(hand); { const hu = hudOf('upgrade'), on = !!ctx.upgradeVisible && (!hu || hu.visible !== false); if (on) { upgrade.w.dataset.state = 'affordable'; upgrade.w.dataset.btn = 'upgrade'; styleEl(upgrade, 'affordable'); setText(upgrade, S['outro.upgrade']); } show(upgrade, on); if (on) { const up = ctx.upgradePoint, [, uh] = sizeOfEl(upgrade), a = up ? { x: up.x, y: up.y - (uh * (upgrade.scale || 1)) / 2 - 8 } : anchorPx('upgrade'); upgrade.free = !!up; btnPos.upgrade = place(upgrade, a.x, a.y, up ? orientK(upgrade.spec) : (a.h ? a.h.scale ?? 1 : 1), 10, up ? null : a.pv); } } // OUTRO_UPGRADE: the Outro's upgrade button (anchor `upgrade`, string outro.upgrade); the hand points at it while shown
    const handId = upgrade.shown ? 'upgrade' : tutEl && btnPos[tutEl] ? tutEl : guidedTruck; // OUTRO_UPGRADE: upgrade.shown
    const at = handId ? btnPos[handId] : null;
    const hh = hudOf('hand');
    const handOn = !!at && !ctx.introPlaying && (!hh || hh.visible !== false);
    show(hand, handOn);
    if (handOn) {
      const [hw0, hh0] = sizeOfEl(hand);
      const tipF = (hspec.icon && hspec.icon.tip) || [0.14, 0.1];
      const off = hspec.offset || [10, 6];
      // fingertip on the lower-right part of the target so its label stays readable
      const hx = at.x + at.w * 0.4 + off[0] + hw0 * (0.5 - tipF[0]);
      const hy = at.y + at.h * 0.28 + off[1] + hh0 * (0.5 - tipF[1]);
      // UIBTN: mirrored to the lower-left when the right-hand pose would cover another button (or leave the screen)
      const others = Object.entries(btnPos).filter(([k, o]) => k !== handId && o).map(([, o]) => o);
      const cover = (x) => others.reduce((a, o) => a + Math.max(0, Math.min(x + hw0 / 2, o.x + o.w / 2) - Math.max(x - hw0 / 2, o.x - o.w / 2)) * Math.max(0, Math.min(hy + hh0 / 2, o.y + o.h / 2) - Math.max(hy - hh0 / 2, o.y - o.h / 2)), 0)
        + Math.max(0, x + hw0 / 2 - W) * hh0;
      const lx = at.x - at.w * 0.4 - off[0] - hw0 * (0.5 - tipF[0]);
      const flip = cover(hx) > 0.15 * hw0 * hh0 && cover(lx) < cover(hx);
      hand.body.style.transform = flip ? 'scaleX(-1)' : '';
      place(hand, flip ? lx : hx, hy, 1, 0);
    }

    // in-game CTA (optional, goal.ctaAfter)
    const hc = hudOf('cta');
    const ctaOn = !ended && !!ctx.ctaVisible && (!hc || hc.visible !== false);
    styleEl(cta);
    setText(cta, S.cta);
    show(cta, ctaOn);
    if (ctaOn) { const a = anchorPx('cta') || { x: W / 2, y: H * 0.78, h: null }; place(cta, a.x, a.y, a.h ? a.h.scale ?? 1 : 1, 10, a.pv); }

    // toasts
    for (let i = toasts.length - 1; i >= 0; i--) if (toasts[i].until <= now) { toasts[i].el.remove(); toasts.splice(i, 1); }
    // FINAL: a toast never covers a button / pill placed this frame: it moves below (else above) what it hits
    const toastAvoid = [...reserved, ...Object.values(btnPos)].filter(Boolean);
    toasts.forEach((t, i) => {
      t.el.style.display = ended ? 'none' : 'block';
      const a = anchorPx('toast');
      let y = a.y + i * 48;
      if (!ended && toastAvoid.length) {
        if (!t.sz || !t.sz[0]) t.sz = [t.el.offsetWidth || 0, t.el.offsetHeight || 0];
        const [tw, th] = t.sz;
        const hitAt = (cy) => toastAvoid.filter((o) => Math.abs(o.x - a.x) < (o.w + tw) / 2 + 4 && Math.abs(o.y - cy) < (o.h + th) / 2 + 4);
        let hs = tw ? hitAt(y) : [];
        if (hs.length) {
          let yd = y;
          for (let k = 0; k < 6 && hs.length; k++) { yd = Math.max(...hs.map((o) => o.y + o.h / 2)) + th / 2 + 6; hs = hitAt(yd); }
          if (!hs.length && yd <= H - safe.bottom - th / 2 - 6) y = yd;
          else {
            let yu = y; hs = hitAt(y);
            for (let k = 0; k < 6 && hs.length; k++) { yu = Math.min(...hs.map((o) => o.y - o.h / 2)) - th / 2 - 6; hs = hitAt(yu); }
            if (!hs.length && yu >= safe.top + th / 2 + 6) y = yu;
          }
        }
      }
      t.el.style.left = a.x + 'px';
      t.el.style.top = y + 'px';
      t.y = y;
    });
    if (ended) popLayer.replaceChildren();

    // end card (Unity PAEndCardAnimation: startScale .65, overshoot 1.3 over 0.5 s; alpha 1-(1-t)^2)
    const endOn = !!(endInfo && endInfo.show);
    if (endOn !== end.shown) { end.shown = endOn; end.w.style.display = endOn ? 'flex' : 'none'; }
    { const bx = bleedPx() ? -bleedPx() + 'px' : ''; if (end.w.style.left !== bx && (bx || end.w._bx)) { end.w.style.left = bx; end.w.style.right = bx; } end.w._bx = bx; } // landscape: the end card background / rays fill the whole window
    { const bw = W + 2 * bleedPx(), rs = Math.ceil(2.1 * Math.hypot(Math.max(bw / 2, bw / 2), 0.58 * H)); if (end.w._rs !== rs) { end.w._rs = rs; end.w.style.setProperty('--lcui-rs', rs + 'px'); } } // rays: a square big enough to cover the (landscape-widened) box when it rotates, in stage px (240vmax fell short in the scaled stage: bare diamonds)
    end.w.classList.toggle('lcui-fun', !!(endOn && endInfo.fun));
    if (endOn && end.wide !== endWide()) applyEndTheme(); // the stage turned landscape / portrait: the end card swaps its own design
    if (endOn) {
      const reason = endInfo.reason === 'completed' ? 'completed' : 'timer';
      const ex = S.__explicit || {};
      // the UI tab's text decides (level.ui.strings); the outro never sets it. Per-reason UI keys still win when set.
      const title = ex['endcard.title.' + reason] || ex['endcard.title'] || S['endcard.title'] || S['endcard.title.' + reason];
      if (end.title.textContent !== title) { end.title.textContent = title; textFont(end.title, title, end.titleFont); }
      const gname = String(endInfo.name || '');
      if (end.name.textContent !== gname) { end.name.textContent = gname; textFont(end.name, gname, end.titleFont); }
      end.name.style.display = gname && end.title.style.display !== 'none' ? '' : 'none';
      const ct = fmt(S['endcard.cash'], { cash: money$(Math.round(endInfo.cash ?? snap.cash)) });
      if (end.cash.textContent !== ct) { end.cash.textContent = ct; textFont(end.cash, ct, end.cashFont); }
      end.cashRow.style.display = ct && !end.cashHidden ? 'flex' : 'none';
      setText(end.cta, S.cta);
      setText(end.retry, S['endcard.retry']);
      const u = clamp01((endInfo.t ?? 1) / 0.5), x = u - 1, o = 1.3;
      const k = 1 + (o + 1) * x * x * x + o * x * x;
      // landscape: logo beside the text column; the whole panel is scaled down to fit the safe rect
      const row = W > H * 1.15;
      end.panel.style.flexDirection = row ? 'row' : 'column';
      // landscape: the row (logo, icon, text) sizes the box; maxWidth (column) would clip it and the fit would not see the overflow
      end.panel.style.maxWidth = row ? 'none' : end.panelMaxW;
      const fitKey = W + 'x' + H + row + end.name.textContent + end.title.textContent + end.cta.tx.textContent + JSON.stringify(safe) + theme.id + (theme.__rev || 0);
      if (!end.fit || end.fit.key !== fitKey) {
        const pt = end.panel.style.transform;
        end.panel.style.transform = 'none';
        let pw = end.panel.offsetWidth, ph = end.panel.offsetHeight, cx = 0, cy = 0;
        // pieces carry hand-tuned offsets (landscape composition): fit and centre the box around the pieces, not the flex panel
        const rr = root.getBoundingClientRect(), kk = root.offsetWidth ? rr.width / root.offsetWidth || 1 : 1;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        const anims = end.panel.getAnimations ? end.panel.getAnimations({ subtree: true }) : []; // entry animations move the pieces: measure them settled
        const at = anims.map((a) => a.currentTime);
        for (const a of anims) { try { a.finish(); } catch { /* infinite animation */ } }
        for (const n of [end.logoWrap, end.iconWrap, end.title, end.cta.w, end.retry.w, end.cashRow]) {
          if (n.style.display === 'none') continue;
          const r = n.getBoundingClientRect();
          if (!(r.width > 0 && r.height > 0)) continue;
          x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
        }
        const pr2 = end.panel.getBoundingClientRect();
        anims.forEach((a, i) => { try { a.currentTime = at[i]; } catch { /* gone */ } });
        if (x1 > x0 && pr2.width > 0) {
          pw = Math.max(1, (x1 - x0) / kk); ph = Math.max(1, (y1 - y0) / kk);
          cx = ((x0 + x1) / 2 - (pr2.left + pr2.right) / 2) / kk; cy = ((y0 + y1) / 2 - (pr2.top + pr2.bottom) / 2) / kk;
        }
        end.panel.style.transform = pt;
        end.fit = { key: fitKey, cx, cy, s: pw && ph ? Math.min(1, (W - safe.left - safe.right - 24) / pw, (H - safe.top - safe.bottom - 24) / ph) : 1 };
      }
      const sc = (0.65 + 0.35 * k) * end.fit.s;
      end.panel.style.transform = `scale(${sc.toFixed(4)})`;
      end.w.style.opacity = (1 - (1 - u) * (1 - u)).toFixed(3);
      const a = anchorPx('endcard');
      if (a) {
        const dx = a.x - W / 2 - end.fit.cx * sc, dy = a.y - H / 2 - end.fit.cy * sc;
        end.panel.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
      }
    }
  }

  // ---- measure (editor checks, preflight) -----------------------------------------------------------------
  const IGNORE_OCCLUDER = new Set(['hand', 'toast']);
  function measure() {
    readSize();
    const r0 = root.getBoundingClientRect();
    const k = root.offsetWidth ? r0.width / root.offsetWidth || 1 : 1; // CSS-transform scale of the host (UI editor zoom)
    const rel = (r) => ({ x: (r.left - r0.left) / k, y: (r.top - r0.top) / k, w: r.width / k, h: r.height / k });
    const list = [];
    const visibleEls = [];
    for (const e of els.values()) {
      if (e.inEnd) continue;
      if (!e.shown || e.w.style.display === 'none') continue;
      visibleEls.push(e);
    }
    // child rects (data-part nodes) for the editor's element tree / child selection
    const partRects = (node) => {
      const o = {};
      for (const n of node.querySelectorAll('[data-part]')) {
        if (n.style.display === 'none') continue;
        const r = n.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) o[n.dataset.part] = rel(r);
      }
      return o;
    };
    const items = visibleEls.map((e) => {
      const r = e.w.getBoundingClientRect();
      const rect = rel(r);
      const interactive = !!e.w.dataset.btn;
      const t = e.tx;
      const overflow = !!(t && (t.scrollWidth > t.clientWidth + 1 || (!e.isTruck && e.body && e.body.scrollWidth > e.body.clientWidth + 1))) || rect.w > W - 8;
      return { elementId: e.id, component: e.comp, state: e.w.dataset.state || null, rect, interactive, minTouchPx: Math.round(Math.min(rect.w, rect.h)), overflow, text: t ? t.textContent : '', parts: partRects(e.w) };
    });
    if (end.shown) {
      for (const [id, node, btn] of [['endcard.title', end.title, false], ['endcard.cash', end.cashRow, false], ['endcard.cta', end.cta.w, true], ['endcard.retry', end.retry.w, true], ['endcard.logo', end.logoWrap, false], ['endcard.icon', end.iconWrap, false]]) {
        if (node.style.display === 'none') continue;
        const r = node.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0)) continue;
        const rect = rel(r);
        const tx = node.querySelector ? (node.classList.contains('lcui-tx') ? node : node.querySelector('.lcui-tx')) : null;
        items.push({ elementId: id, component: id, state: null, rect, interactive: btn, minTouchPx: Math.round(Math.min(rect.w, rect.h)), overflow: !!(tx && tx.scrollWidth > tx.clientWidth + 1) || rect.w > W - 8, text: tx ? tx.textContent : '', parts: partRects(node) });
      }
    }
    const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    for (const it of items) {
      const occludedBy = [];
      for (const o of items) {
        if (o === it || IGNORE_OCCLUDER.has(o.elementId) || IGNORE_OCCLUDER.has(it.elementId)) continue;
        if (o.elementId.startsWith('endcard') !== it.elementId.startsWith('endcard')) continue;
        if (inter(it.rect, o.rect) > 16) occludedBy.push(o.elementId);
      }
      const r = it.rect;
      const outsideSafe = r.x < safe.left - 0.5 || r.y < safe.top - 0.5 || r.x + r.w > W - safe.right + 0.5 || r.y + r.h > H - safe.bottom + 0.5;
      list.push({ ...it, occludedBy, outsideSafe, tooSmall: it.interactive && it.minTouchPx < MIN_TOUCH });
    }
    if (extraMeasure) for (const it of extraMeasure()) list.push(it);
    return list;
  }

  function rerender() {
    for (const e of els.values()) { e.styleKey = ''; e.size = null; }
    applyEndTheme();
    if (lastSnap) update(lastSnap, [], { ...lastCtx, instant: true });
  }
  applyEndTheme();

  return {
    root,
    update,
    measure,
    setTheme(t, tl) { theme = resolveTheme(t); theme.__rev = (theme.__rev || 0) + 1 + Math.random(); themeL = tl ? resolveTheme(tl) : null; if (themeL) themeL.__rev = Math.random() + 7; rerender(); },
    setLayout(l) { layouts = l; rerender(); },
    setOrientation(o) { orientation = o === 'landscape' ? 'landscape' : 'portrait'; rerender(); },
    setStrings(s, l) { if (l) lang = l; S = resolveStrings(s, lang); rerender(); },
    setAssets(a) { assets = a || builtinUIAssets(); ensureFont(doc, assets.fonts ? assets.fonts() : null); rerender(); },
    setSafeArea(s) { safeOverride = s || null; rerender(); },
    setProjector(p, wa) { project = p || null; worldAnchor = wa || null; },
    // UIBTN: truck button tip in screen px (btn, truck) -> {x, y, behind}, and the camera's px per metre
    setTruckProjector(fn, ppm) { truckPoint = fn || null; pxPerMetre = ppm || null; },
    setVisible(v) { visible = !!v; root.style.visibility = visible ? '' : 'hidden'; },
    get theme() { return theme; },
    get orientation() { return orientation; },
    // [w,h] of an element (measured even when hidden); 'endcard' measures the end card panel
    sizeOf(id) {
      if (id === 'endcard') {
        const prev = end.w.style.display, pv = end.w.style.visibility, pt = end.panel.style.transform;
        end.w.style.display = 'flex'; end.w.style.visibility = 'hidden'; end.panel.style.transform = 'none';
        const s = [end.panel.offsetWidth, end.panel.offsetHeight];
        end.w.style.display = prev; end.w.style.visibility = pv; end.panel.style.transform = pt;
        return s;
      }
      const e = els.get(id);
      return e ? [e.w.offsetWidth, e.w.offsetHeight] : null;
    },
    element(id) { if (id === 'endcard') return end.w; const e = els.get(id); return e ? e.w : null; },
    // WSBTN: the truck pin record ({w, wsOff, wsScale, shown, ...}) of a truck id, or null (created on demand with create)
    truckPin(truckId, create = false) { const id = truckButtonId(truckId); if (!create && !els.has(id)) return null; return truckEl(truckId); },
    get worldPins() { return worldPins; },
    get scale() { return ks; }, // host px per stage px (1 without opts.scaler)
    positions() { const o = {}; for (const e of els.values()) if (e.shown && e.placed) o[e.id] = { ...e.placed }; return o; },
    destroy() { root.remove(); els.clear(); },
  };
}
