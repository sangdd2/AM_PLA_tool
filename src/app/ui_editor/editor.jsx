import { englishHudStrings } from '../../ui/strings.js';
// UI Editor (owner UI, CONTRACTS_V2 §4 / V3): phone frame with device presets, safe-area overlay, element tree with
// children (theme parts), click to select (click again inside a selected element picks its child), drag to move, corner
// handle to scale, property inspector (inspector.jsx: text, image, box, layout, animation, per-state unlock styles, reset
// per property / all, undo / redo), unlock state switcher with REAL sim snapshots rendered by the same createUI as the
// ad, live checks from measure(), save/apply theme.
// Props (index.jsx wires them to the SHELL store): {active, level, themes, commit(label, mutate, opts), saveTheme(theme),
// applyTheme(id), lang, undo, redo, canUndo, canRedo}. Edits: positions -> level.view.layouts[o].hud[id]; styles ->
// level.ui.overrides (merge patch on the theme, see docs/UI.md); texts -> level.ui.strings; theme -> level.ui.theme.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createUI, resolveTheme, mergeTheme, checksFromMeasure, uiAssetsFrom, resolveStrings, UNLOCK_STATES, BUILTIN_THEMES, registerUIAssets, screenProjector, truckAnchorUnity } from '../../ui/index.js';
import { diffPatch, overridesFor, splitOverrides } from '../../ui/theme.js';
import { EXTRA_FONTS } from '../../ui/fonts_extra.js';
import { defaultLayouts } from '../../shared/index.js';
import allImages from '../../../data/ui/embedded.json';
import { uiScale } from '../../ui/scaler.js';
import { taskBarOn, DEVICES, ELEMENTS, SCENARIOS, elementById, childrenOf, rootOf, previewFrames, canonicalId, TRUCK_PREVIEW_STATES, TASKBAR_CARD_STATES, TASKBAR_MS_STATES } from './preview.js';
import { Inspector, STATE_INFO, TRUCK_STATE_INFO, getIn, setIn, deleteIn } from './inspector.jsx';

const CSS = `
.ue{position:absolute;inset:0;display:grid;grid-template-columns:210px minmax(0,1fr) 340px;overflow:hidden;background:var(--bg-0,#070910);color:var(--tx,#e9eef8);font:13px/1.35 Inter,"Segoe UI",system-ui,sans-serif}
.ue *{box-sizing:border-box}
.ue-col{min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;background:var(--bg-1,#0d1119);border-right:1px solid var(--line,#1c2434);padding:10px}
.ue-col.r{border-right:0;border-left:1px solid var(--line,#1c2434);padding:0 0 16px}
.ue h4{margin:12px 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--tx-3,#7f8dab)}
.ue h4:first-child{margin-top:0}
.ue-item{display:flex;width:100%;align-items:center;gap:6px;padding:4px 8px;border-radius:var(--r-1,5px);background:transparent;border:1px solid transparent;color:var(--tx-2,#aab5cc);text-align:left;cursor:pointer;font:inherit}
.ue-item:hover{background:var(--bg-2,#131925);color:var(--tx,#e9eef8)}
.ue-item.on{border-color:var(--acc,#46e6ff);color:var(--acc,#46e6ff);background:var(--bg-3,#1a2232)}
.ue-item.kid{padding-left:24px;font-size:12px}
.ue-item.kid2{padding-left:38px;font-size:12px}
.ue-item .dot{width:7px;height:7px;border-radius:50%;background:var(--tx-4,#566380);flex:none}
.ue-item .dot.warn{background:var(--warm,#ffb41f)}
.ue-item .car{margin-left:auto;color:var(--tx-4,#566380);font-size:10px}
.ue-item .ed{width:6px;height:6px;border-radius:50%;background:var(--acc,#46e6ff);flex:none;margin-left:auto}
.ue-center{display:flex;flex-direction:column;min-width:0;min-height:0}
.ue-bar{display:flex;flex-wrap:wrap;min-width:0;align-items:center;gap:6px;padding:7px 10px;background:var(--bg-1,#0d1119);border-bottom:1px solid var(--line,#1c2434)}
.ue-btn{background:var(--bg-3,#1a2232);border:1px solid var(--line-2,#2a3550);border-radius:var(--r-1,5px);padding:4px 9px;color:var(--tx-2,#aab5cc);cursor:pointer;white-space:nowrap;font:inherit}
.ue-btn:hover:not(:disabled){color:var(--tx,#e9eef8);border-color:var(--line-3,#3a4868)}
.ue-btn:disabled{opacity:.45;cursor:default}
.ue-btn.on{border-color:var(--acc,#46e6ff);color:var(--acc,#46e6ff)}
.ue-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--line-2,#2a3550);border-radius:var(--r-1,5px);overflow:hidden;min-width:0}
.ue-seg button{background:var(--bg-2,#131925);border:0;border-right:1px solid var(--line,#1c2434);padding:4px 8px;color:var(--tx-3,#7f8dab);cursor:pointer;font:inherit;white-space:nowrap}
.ue-seg button:last-child{border-right:0}
.ue-seg button.on{background:var(--acc,#46e6ff);color:var(--bg-0,#070910)}
.ue-seg button:disabled{opacity:.5;cursor:default}
.ue select,.ue input[type=text],.ue input[type=number]{background:var(--bg-in,#090c13);border:1px solid var(--line-2,#2a3550);border-radius:var(--r-1,5px);color:var(--tx,#e9eef8);padding:3px 6px;font:inherit;min-width:0;height:26px}
.ue-stage{flex:1;min-height:0;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#151c2b,#070910 70%)}
.ue-dev{position:absolute;left:50%;top:50%;border-radius:30px;padding:12px;background:#04060b;border:1px solid var(--line-3,#3a4868);box-shadow:0 18px 50px rgba(0,0,0,.55);transform-origin:center center}
.ue-screen{position:relative;overflow:hidden;border-radius:18px;background:radial-gradient(ellipse at 50% 55%,#a9c97a 0,#7fa65a 55%,#5d8442 100%)}
.ue-screen.end{background:linear-gradient(#5f7d8f,#2c3e4c)}
.ue-ov{position:absolute;inset:0;z-index:5;cursor:default}
.ue-safe{position:absolute;background:repeating-linear-gradient(45deg,rgba(255,84,112,.22) 0 6px,rgba(255,84,112,.08) 6px 12px);pointer-events:none;z-index:4}
.ue-selbox{position:absolute;border:2px solid var(--acc,#46e6ff);border-radius:4px;box-shadow:0 0 0 1px rgba(0,0,0,.6);pointer-events:none;z-index:6}
.ue-selbox.kid{border-style:dashed}
.ue-selbox.warn{border-color:var(--warm,#ffb41f)}
.ue-hdl{position:absolute;width:14px;height:14px;right:-8px;bottom:-8px;background:var(--acc,#46e6ff);border:2px solid #04060b;border-radius:3px;pointer-events:auto;cursor:nwse-resize}
.ue-axes{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:7}
.ue-ax{position:absolute;display:block;pointer-events:auto;filter:drop-shadow(0 0 1px #04060b) drop-shadow(0 0 1px #04060b)}
.ue-ax::before,.ue-ax::after{content:"";position:absolute}
.ue-ax-x{left:0;top:-7px;width:56px;height:14px;cursor:ew-resize}
.ue-ax-x::before{left:0;top:4px;width:44px;height:6px;background:#ff4d4d}
.ue-ax-x::after{left:44px;top:0;border-left:12px solid #ff4d4d;border-top:7px solid transparent;border-bottom:7px solid transparent}
.ue-ax-y{left:-7px;top:-56px;width:14px;height:56px;cursor:ns-resize}
.ue-ax-y::before{left:4px;top:12px;width:6px;height:44px;background:#3ddc5a}
.ue-ax-y::after{left:0;top:0;border-bottom:12px solid #3ddc5a;border-left:7px solid transparent;border-right:7px solid transparent}
.ue-tag{position:absolute;left:-2px;top:-20px;font-size:11px;padding:1px 6px;border-radius:4px;background:var(--acc,#46e6ff);color:#04060b;white-space:nowrap}
.ue-checks{max-height:150px;overflow:auto;border-top:1px solid var(--line,#1c2434);background:var(--bg-1,#0d1119);padding:6px 10px}
.ue-check{display:flex;gap:6px;align-items:center;width:100%;padding:3px 4px;border:0;background:none;color:var(--tx-2,#aab5cc);text-align:left;cursor:pointer;font:inherit;border-radius:4px}
.ue-check:hover{background:var(--bg-2,#131925)}
.ue-check b{color:var(--warm,#ffb41f);font-weight:600}
.ue-ok{color:var(--ok,#38e58f)}
.ue-row{display:grid;grid-template-columns:92px minmax(0,1fr) 22px;align-items:center;gap:6px;margin:4px 0;min-height:26px}
.ue-row>span:first-child{color:var(--tx-3,#7f8dab);font-size:12px;line-height:1.2;overflow:hidden;text-overflow:ellipsis}
.ue-row.over>span:first-child{color:var(--tx,#e9eef8);font-weight:600}
.ue-row.over>span:first-child::before{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--acc,#46e6ff);margin:0 4px 1px 0;vertical-align:middle}
.ue-row.wide{grid-template-columns:minmax(0,1fr) 22px;row-gap:4px}
.ue-row.wide>.pair{grid-column:1/-1}
.ue-row>*{min-width:0}
.ue-row .pair{display:flex;gap:4px;align-items:center;min-width:0;flex-wrap:nowrap}
.ue-row .pair>*{min-width:0}
.ue-row .pair input[type=text]{flex:1 1 0;width:0}
.ue-row .pair input[type=range]{flex:1 1 0;width:0}
.ue-row .pair input[type=number]{flex:none;width:58px}
.ue-row .pair select{flex:1 1 0;width:0}
.ue-row .pair .ue-alpha{flex:0 0 46px;width:46px}
.ue-row .pair .ue-seg{flex:1 1 auto}
.ue-row .pair .ue-seg button{flex:1 1 auto;padding:4px 6px}
.ue-row input[type=color]{width:28px;height:26px;padding:0;border:1px solid var(--line-2,#2a3550);background:none;border-radius:4px;flex:none}
.ue-row input[type=checkbox]{width:16px;height:16px;margin:0}
.ue-unit{font-style:normal;color:var(--tx-4,#566380);font-size:11px;white-space:nowrap;flex:none}
.ue-rs{width:22px;height:22px;padding:0;border:1px solid var(--line-2,#2a3550);border-radius:4px;background:var(--bg-3,#1a2232);color:var(--acc,#46e6ff);cursor:pointer;font:14px/1 inherit}
.ue-rs:hover{border-color:var(--acc,#46e6ff)}
.ue-card{background:var(--bg-2,#131925);border:1px solid var(--line,#1c2434);border-radius:var(--r-2,8px);padding:8px 10px;margin:0 10px 10px}
.ue-imgs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;width:100%}
.ue-imgs button{aspect-ratio:1;background:var(--bg-in,#090c13) center/80% no-repeat;border:1px solid var(--line-2,#2a3550);border-radius:4px;cursor:pointer;color:var(--tx-3,#7f8dab);padding:0;min-width:0}
.ue-imgs button.on{border-color:var(--acc,#46e6ff);box-shadow:0 0 0 1px var(--acc,#46e6ff)}
.ue-note{font-size:12px;color:var(--tx-3,#7f8dab);margin:4px 0 8px;line-height:1.35}
.ue-warn{color:var(--warm,#ffb41f);margin:4px 10px}
.ue-grow{flex:1}
.ue-muted{color:var(--tx-3,#7f8dab)}
.ue-small{font-size:11px}
.ue-ihead{position:sticky;top:0;z-index:2;background:var(--bg-1,#0d1119);padding:10px 10px 8px;border-bottom:1px solid var(--line,#1c2434);margin-bottom:8px}
.ue-crumb{font-size:14px;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ue-link{background:none;border:0;padding:0;color:var(--acc,#46e6ff);cursor:pointer;font:inherit}
.ue-tools{display:flex;gap:4px;align-items:center}
.ue-kids{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:7px;font-size:12px}
.ue-chip{background:var(--bg-2,#131925);border:1px solid var(--line-2,#2a3550);border-radius:99px;color:var(--tx-2,#aab5cc);padding:2px 9px;cursor:pointer;font:inherit;font-size:12px}
.ue-chip:hover{border-color:var(--acc,#46e6ff);color:var(--acc,#46e6ff)}
.ue-states .ue-seg5{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%}
.ue-states .ue-seg5 button{padding:5px 4px;font-size:12px;border-bottom:1px solid var(--line,#1c2434)}
.ue-states .ue-scope{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ue-states .ue-scope .ue-seg{flex:1 1 auto}
.ue-states .ue-scope .ue-seg button{flex:1 1 auto}
.ue-sec{margin:0 10px 8px;border:1px solid var(--line,#1c2434);border-radius:var(--r-2,8px);background:var(--bg-2,#131925)}
.ue-sec>summary{cursor:pointer;padding:7px 10px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--tx-2,#aab5cc);list-style:none;user-select:none}
.ue-sec>summary::-webkit-details-marker{display:none}
.ue-sec>summary::before{content:"▸";display:inline-block;width:14px;color:var(--tx-4,#566380)}
.ue-sec[open]>summary::before{content:"▾"}
.ue-secb{padding:2px 10px 8px}
.ue-nine{display:grid;grid-template-columns:repeat(3,18px);grid-template-rows:repeat(3,18px);gap:3px;padding:3px;background:var(--bg-in,#090c13);border:1px solid var(--line-2,#2a3550);border-radius:5px;flex:none}
.ue-nine button{width:18px;height:18px;padding:0;border:1px solid var(--line-2,#2a3550);border-radius:3px;background:var(--bg-3,#1a2232);cursor:pointer}
.ue-nine button.on{background:var(--acc,#46e6ff);border-color:var(--acc,#46e6ff)}
.ue-shadow{display:flex;flex-direction:column;gap:5px;width:100%}
.ue-shadow select{width:100%}
.ue-sub{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ue-sub label{display:flex;align-items:center;gap:3px;font-size:11px;color:var(--tx-3,#7f8dab);min-width:0}
.ue-sub label input[type=number]{width:0;flex:1 1 0}
.ue-sub .pair{grid-column:1/-1;display:flex;gap:4px;align-items:center}
.ue-row .pair .ue-shadow select{width:100%;flex:none}
.ue-row .pair .ue-sub input[type=number]{width:0;flex:1 1 0;min-width:0}
.ue-sub label i{font-style:normal;color:var(--tx-4,#566380)}
.ue-sub .pair input[type=text]{flex:1 1 0;width:0}
.ue-rs0{width:22px}
.ue-savebox{display:flex;gap:4px;margin-top:6px}
.ue-savebox input{flex:1 1 0;width:0}
`;
function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('ue-css')) return;
  const st = document.createElement('style');
  st.id = 'ue-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

// All data/ui images + the optional bundled fonts: for the editor and, through registerUIAssets, for every createUI in
// the studio (Studio Preview renders whatever the inspector can pick). Exports ship only what is used (src/export).
const ASSETS = uiAssetsFrom({ ...allImages, fonts: EXTRA_FONTS });
registerUIAssets(ASSETS);
const L = (lang, vi, en) => (lang === 'en' ? en : vi);
const clone = (x) => JSON.parse(JSON.stringify(x));
const GROUPS = [['hud', 'HUD', 'HUD'], ['buttons', 'Nút', 'Buttons'], ['tutorial', 'Hướng dẫn', 'Tutorial'], ['cta', 'CTA', 'CTA'], ['feedback', 'Phản hồi', 'Feedback'], ['end', 'Màn kết', 'End card']];
const HAS_STATES = new Set(['button.unlock', 'button.truck']);

// override path (array) of an element's spec: components.<comp> | components.endcard.<piece> [+ states.<st>] [+ parts.<p>]
export function overridePath(meta, state) {
  if (!meta) return [];
  const c = meta.comp;
  const p = c.startsWith('endcard.') ? ['components', 'endcard', c.slice(8)] : ['components', c];
  if (state && HAS_STATES.has(c)) p.push('states', state);
  if (meta.part) p.push('parts', meta.part);
  return p;
}

export function UIEditorPanel({ active = true, lang = 'en', level, themes = {}, commit, saveTheme, applyTheme, undo, redo, canUndo = false, canRedo = false }) {
  injectCss();
  const [devId, setDevId] = useState('ip14');
  const [landscape, setLandscape] = useState(false);
  const [showSafe, setShowSafe] = useState(true);
  const [anim, setAnim] = useState(false);
  const [scen, setScen] = useState('play');
  const [ustate, setUstate] = useState(null);
  const [tbCard, setTbCard] = useState(null); // task bar preview: card form (null = by scenario) / milestone box state (null = mixed)
  const [tbMs, setTbMs] = useState(null);
  const [tstate, setTstate] = useState(null); // UIBTN: truck button mode previewed (null = live frame)
  const [sel, setSel] = useState('truck');
  const [stateScope, setStateScope] = useState('all'); // style edits: all states or only the previewed state
  const [checks, setChecks] = useState([]);
  const [rects, setRects] = useState({});
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState(null); // live layout draft while dragging
  const [saving, setSaving] = useState(null); // theme name being typed ('Lưu thành theme')
  const stageRef = useRef(null), screenRef = useRef(null), uiRef = useRef(null);

  const base = DEVICES.find((d) => d.id === devId) || DEVICES[1];
  const dev = landscape ? { ...base, w: base.h, h: base.w, safe: { top: base.safe.right, right: base.safe.top, bottom: base.safe.left, left: base.safe.bottom } } : base;
  // Only the END CARD has a landscape design: with the preview rotated its elements read/write overridesBy.landscape + layouts.landscape,
  // everything else (and every portrait preview) stays on the portrait side.
  const selMeta = elementById(sel);
  const isEndSel = !!selMeta && /^endcard/.test(selMeta.comp || selMeta.id || '');
  const orient = landscape && isEndSel ? 'landscape' : 'portrait';
  const themeId = level?.ui?.theme || 'lumber_classic';
  const allThemes = { ...BUILTIN_THEMES, ...themes };
  const baseTheme = resolveTheme(allThemes[themeId] || themeId);
  const ovOf = (o) => (drag && drag.ov && o === orient ? drag.ov : overridesFor(level?.ui, o)); // per orientation: edits in one never touch the other
  const ovP = ovOf('portrait'), ovL = ovOf('landscape');
  const overrides = orient === 'landscape' ? ovL : ovP;
  const tkey = JSON.stringify(allThemes[themeId] || null);
  const themeP = useMemo(() => (ovP ? mergeTheme(baseTheme, ovP) : baseTheme), [themeId, JSON.stringify(ovP), tkey]);
  const themeL = useMemo(() => (ovL ? mergeTheme(baseTheme, ovL) : baseTheme), [themeId, JSON.stringify(ovL), tkey]);
  const theme = orient === 'landscape' ? themeL : themeP;
  const layouts = drag ? drag.layouts : (level?.view?.layouts || defaultLayouts(level));
  const uiLang = 'en';
  const stageSafe = useMemo(() => { const k = uiScale(dev.w, dev.h); return Object.fromEntries(Object.entries(dev.safe).map(([a, v]) => [a, v / k])); }, [dev.w, dev.h, JSON.stringify(dev.safe)]); // device px -> stage px (createUI's scaler)
  const strings = englishHudStrings(level?.ui?.strings);

  // createUI instance (same code as the ad)
  useEffect(() => {
    if (!screenRef.current) return undefined;
    const ui = createUI({ root: screenRef.current, theme: themeP, themeLandscape: themeL, layout: layouts, strings, lang: uiLang, assets: ASSETS, orientation: orient, safeArea: stageSafe, editMode: true, scaler: true }); // scaler = the real HUD's canvas scaler (WYSIWYG on every device)
    uiRef.current = ui;
    window.__ueUI = ui;
    return () => { ui.destroy(); uiRef.current = null; };
  }, []);
  useEffect(() => {
    const ui = uiRef.current;
    if (!ui || !active || !level) return;
    ui.setSafeArea(stageSafe);
    ui.setTheme(themeP, themeL);
    ui.setStrings(strings, uiLang);
    ui.setLayout(layouts);
    // UIBTN: truck buttons sit above their trucks: the gameplay camera of this orientation projected into the frame
    const P = screenProjector(level, landscape ? 'landscape' : orient, { width: dev.w, height: dev.h });
    ui.setTruckProjector((b, t) => { const a = truckAnchorUnity(b, t); return a ? P.px(a) : null; }, () => P.pxPerMetre);
    const frames = previewFrames(level, scen, scen === 'end' ? null : ustate, scen === 'end' ? null : tstate, { card: tbCard, ms: tbMs });
    for (const [s, ev, ctx] of frames) ui.update(s, scen === 'reward' ? ev : [], { ...ctx, instant: scen !== 'reward' });
    const m = ui.measure(), ks = ui.scale || 1; // measure() is in stage px; the frame overlay (selection boxes) is in device px
    const px = (q) => (q && q.w != null ? { x: q.x * ks, y: q.y * ks, w: q.w * ks, h: q.h * ks } : q);
    const r = {};
    for (const it of m) r[it.elementId] = { ...it, rect: px(it.rect), parts: it.parts ? Object.fromEntries(Object.entries(it.parts).map(([k, v]) => [k, px(v)])) : it.parts };
    setRects(r);
    setChecks(checksFromMeasure(m));
  }, [active, level, themeP, themeL, layouts, devId, landscape, scen, ustate, tstate, tbCard, tbMs, JSON.stringify(strings), uiLang]);

  // fit the device into the stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const fit = () => setZoom(Math.min(1.25, (el.clientWidth - 40) / (dev.w + 26), (el.clientHeight - 40) / (dev.h + 26)) || 1);
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el);
    return () => ro && ro.disconnect();
  }, [dev.w, dev.h]);

  if (!level) return <div class="ue"><p class="ue-note">{L(lang, 'Chưa có level.', 'No level.')}</p></div>;
  const meta = selMeta;
  const rootId = rootOf(sel);
  const isTruckSel = !!meta && meta.comp === 'button.truck';
  const curState = isTruckSel ? tstate : ustate;
  const stateEdit = meta && HAS_STATES.has(meta.comp) && stateScope === 'state' && curState ? curState : null;

  // ---- commits ------------------------------------------------------------------------------------------
  const doCommit = (label, fn, key) => commit && commit(label, (l) => { fn(l); return l; }, key ? { key } : undefined);
  const layoutId = meta && meta.layout;
  const defHud = (id) => (defaultLayouts(level)[orient].hud[id]) || { anchor: [0.5, 0.5], offset: [0, 0], scale: 1, visible: true };
  const hudEntry = (lay, id) => lay?.[orient]?.hud?.[id] || defHud(id);
  function setHud(id, patch, label = 'ui.layout') {
    doCommit(label, (l) => {
      l.view = l.view || {};
      l.view.layouts = l.view.layouts || defaultLayouts(l);
      const lay = l.view.layouts[orient];
      lay.hud[id] = { ...hudEntry(l.view.layouts, id), ...(lay.hud[id] || {}), ...patch };
    }, label === 'ui.layout' ? 'ui.layout:' + id + ':' + Object.keys(patch).join(',') : undefined);
  }
  function resetHud(id, keys) {
    doCommit('ui.layout.reset', (l) => {
      const lay = l.view?.layouts?.[orient];
      if (!lay || !lay.hud[id]) return;
      const d = defHud(id);
      for (const k of keys) { if (d[k] !== undefined) lay.hud[id][k] = clone(d[k]); else delete lay.hud[id][k]; }
    });
  }
  const editOverrides = (label, fn, key) => doCommit(label, (l) => {
    l.ui = { ...(l.ui || {}) };
    const by = splitOverrides(l.ui);
    const ov = by[orient];
    fn(ov);
  }, key);
  const ops = {
    set: (path, v) => editOverrides('ui.style', (ov) => setIn(ov, path, v), 'ui.style:' + path.join('/')),
    reset: (path) => editOverrides('ui.style.reset', (ov) => deleteIn(ov, path)),
    resetAll: () => resetElement(),
    setHud: (patch) => layoutId && setHud(layoutId, patch),
    resetHud: (keys) => layoutId && resetHud(layoutId, keys),
    setString: (key, value) => doCommit('ui.text', (l) => { l.ui = { ...(l.ui || {}), strings: { ...(l.ui?.strings || {}) } }; if (value) l.ui.strings[key] = value; else delete l.ui.strings[key]; }, 'ui.text:' + key),
  };
  // reset all: every override of the element in every state (+ its children for a container) and its layout entry
  function resetElement() {
    if (!meta) return;
    doCommit('ui.reset', (l) => {
      l.ui = { ...(l.ui || {}) };
      {
        const ov = splitOverrides(l.ui)[orient];
        if (meta.part) {
          const comp = overridePath({ comp: meta.comp });
          deleteIn(ov, [...comp, 'parts', meta.part]);
          const states = getIn(ov, [...comp, 'states']) || {};
          for (const st of Object.keys(states)) deleteIn(ov, [...comp, 'states', st, 'parts', meta.part]);
        } else if (meta.id === 'endcard') deleteIn(ov, ['components', 'endcard']);
        else deleteIn(ov, overridePath({ comp: meta.comp }));
      }
      if (!meta.part && layoutId && l.view?.layouts?.[orient] && (meta.id === 'endcard' || !meta.parent)) l.view.layouts[orient].hud[layoutId] = clone(defHud(layoutId));
    });
  }
  function onSaveTheme(name) {
    setSaving(null);
    if (!name) return;
    const id = (name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'theme') + '_' + Date.now().toString(36).slice(-4);
    const t = { ...clone(themeP), id, name };
    delete t.__rev;
    if (saveTheme) saveTheme(t);
    if (applyTheme) applyTheme(id);
  }
  const selectEl = (id) => {
    setSel(id);
    const r = elementById(rootOf(id));
    if (r && r.group === 'end') setScen('end');
    else if (scen === 'end') setScen('play');
  };
  const pickState = (s) => { setUstate(s); setStateScope(s ? 'state' : 'all'); };
  const pickTState = (s) => { setTstate(s); setStateScope(s ? 'state' : 'all'); };

  // ---- stage interaction ----------------------------------------------------------------------------------
  const stagePt = (e) => {
    const r = screenRef.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };
  const inR = (p, r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  const hitTest = (p) => {
    let best = null;
    for (const it of Object.values(rects)) if (inR(p, it.rect) && (!best || it.rect.w * it.rect.h < best.rect.w * best.rect.h)) best = it;
    return best;
  };
  // rect of an element or child in the frame
  // 'truck' = every truck button of the frame: the guided one, else the first
  const instanceOf = (id) => {
    if (id !== 'truck') return rects[id] || rects['ind:' + id];
    const list = Object.values(rects).filter((it) => it.component === 'button.truck');
    return list.find((it) => it.state === curState) || list[0] || null;
  };
  const rectOf = (id) => {
    const m = elementById(id);
    if (!m) return null;
    if (m.part) { const pr = instanceOf(m.parent); return pr && pr.parts ? pr.parts[m.part] || null : null; }
    if (id === 'endcard') {
      const rs = Object.values(rects).filter((it) => it.elementId.startsWith('endcard.')).map((it) => it.rect);
      if (!rs.length) return null;
      const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
      return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
    }
    const it = instanceOf(id);
    return it ? it.rect : null;
  };
  function onDown(e) {
    const p = stagePt(e);
    const resize = e.target.classList && e.target.classList.contains('ue-hdl');
    const axis = e.target.dataset ? e.target.dataset.axis : undefined; // 'x' | 'y' on an axis arrow of the selected element
    const hit = axis ? { elementId: sel, rect: sr } : resize ? instanceOf(rootId) : hitTest(p);
    if (!hit) return;
    const id = canonicalId(hit.elementId);
    // a click inside the selected element (or one of its children) picks the child under the pointer
    let pick = id;
    if (!resize && (sel === id || (meta && meta.parent === id)) && hit.parts) {
      let bestPart = null;
      for (const [k, r] of Object.entries(hit.parts)) if (inR(p, r) && (!bestPart || r.w * r.h < bestPart[1].w * bestPart[1].h)) bestPart = [k, r];
      if (bestPart && elementById(id + '/' + bestPart[0])) pick = id + '/' + bestPart[0];
    }
    if (!resize && !axis) selectEl(pick);
    const m = elementById(id);
    if (!m || !m.layout) return;
    // a piece of the end card moves on its own (offset inside the panel) unless the whole frame is the selection
    if (m.parent === 'endcard' && sel !== 'endcard') {
      if (resize) return;
      const pn = uiRef.current.element('endcard').firstChild;
      const path = [...overridePath(m), 'offset'];
      const o0 = getIn(theme.components?.endcard?.[m.comp.slice(8)] || {}, ['offset']) || [0, 0];
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ piece: true, path, o0, p0: p, axis, s: parseFloat(/scale\(([\d.]+)/.exec(pn.style.transform)?.[1]) || 1, base: clone(overrides || {}), ov: clone(overrides || {}), layouts, moved: false });
      return;
    }
    const lays = clone(layouts);
    const h0 = { ...hudEntry(lays, m.layout), ...(lays[orient].hud[m.layout] || {}) };
    lays[orient].hud[m.layout] = h0;
    const r = hit.rect, c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: m.layout, p0: p, axis, h0: clone(h0), layouts: lays, resize, c, d0: Math.hypot(p.x - c.x, p.y - c.y) || 1, moved: false });
  }
  function onMove(e) {
    if (!drag) return;
    const p = stagePt(e);
    const dx = drag.axis === 'y' ? 0 : p.x - drag.p0.x, dy = drag.axis === 'x' ? 0 : p.y - drag.p0.y; // axis arrow: one axis only
    if (drag.piece) {
      const value = [drag.axis === 'y' ? drag.o0[0] : Math.round(drag.o0[0] + dx / drag.s), drag.axis === 'x' ? drag.o0[1] : Math.round(drag.o0[1] + dy / drag.s)];
      const ov = clone(drag.base);
      setIn(ov, drag.path, value);
      setDrag({ ...drag, ov, value, moved: drag.moved || Math.hypot(dx, dy) > 3 });
      return;
    }
    const lays = clone(drag.layouts);
    const h = lays[orient].hud[drag.id];
    if (drag.resize) h.scale = +Math.max(0.4, Math.min(3, drag.h0.scale * (Math.hypot(p.x - drag.c.x, p.y - drag.c.y) / drag.d0))).toFixed(2);
    else h.anchor = [drag.axis === 'y' ? drag.h0.anchor[0] : +(drag.h0.anchor[0] + dx / dev.w).toFixed(4), drag.axis === 'x' ? drag.h0.anchor[1] : +(drag.h0.anchor[1] + dy / dev.h).toFixed(4)];
    setDrag({ ...drag, layouts: lays, moved: drag.moved || Math.hypot(dx, dy) > 3 });
  }
  function onUp() {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.piece) { if (d.moved) ops.set(d.path, d.value); return; }
    if (d.moved) { const h = d.layouts[orient].hud[d.id]; setHud(d.id, d.resize ? { scale: h.scale } : { anchor: h.anchor }, d.resize ? 'ui.scale' : 'ui.move'); }
  }

  // ---- inspector inputs -------------------------------------------------------------------------------------
  const hud = layoutId && (!meta.part && (!meta.parent || meta.id === 'endcard')) ? hudEntry(layouts, layoutId) : null;
  const S = resolveStrings(strings, uiLang);
  const issuesOf = (id) => checks.filter((c) => canonicalId(c.elementId) === id);
  const selIssues = meta && !meta.part ? issuesOf(sel) : [];
  const pickTheme = (id) => { if (applyTheme) applyTheme(id); };
  const sr = sel ? rectOf(sel) : null;
  // axis arrows: same movability as the scale handle, plus endcard pieces (they move inside the panel)
  const axesOn = !!layoutId && (meta.parent === 'endcard' ? sel !== 'endcard' : !meta.part && !rootId.startsWith('endcard'));
  const kids = meta ? childrenOf(meta.id).map((id) => elementById(id)).filter(Boolean) : [];
  const treeOpen = new Set([rootId, meta && meta.parent, sel].filter(Boolean));

  const treeItem = (x, depth) => (
    <button key={x.id} class={'ue-item' + (depth === 1 ? ' kid' : depth === 2 ? ' kid2' : '') + (sel === x.id ? ' on' : '')} onClick={() => selectEl(x.id)} data-ue-el={x.id}>
      <span class={'dot' + (!x.part && issuesOf(x.id).length ? ' warn' : '')} /><span>{L(lang, x.vi, x.en)}</span>
      {!x.part && childrenOf(x.id).length && !treeOpen.has(x.id) ? <span class="car">▸</span> : null}
    </button>
  );
  const tree = (x, depth = 0) => {
    const out = [treeItem(x, depth)];
    if (treeOpen.has(x.id)) for (const k of childrenOf(x.id)) { const km = elementById(k); if (km) out.push(...tree(km, depth + 1)); }
    return out;
  };

  return (
    <div class="ue" data-ue="1" style={active ? '' : 'display:none'}>
      <div class="ue-col">
        <h4>{L(lang, 'Theme', 'Theme')}</h4>
        <select style="width:100%" value={themeId} onChange={(e) => pickTheme(e.currentTarget.value)} data-ue-theme="1">
          {Object.values(allThemes).map((t) => <option key={t.id} value={t.id}>{t.name || t.id}</option>)}
        </select>
        <div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap">
          <button class="ue-btn" onClick={() => setSaving(saving === null ? (theme.name || 'Theme') + ' 2' : null)} data-ue-save="1">{L(lang, 'Lưu thành theme', 'Save as theme')}</button>
          {overrides ? <button class="ue-btn" onClick={() => doCommit('ui.clearOverrides', (l) => { l.ui = { ...l.ui }; splitOverrides(l.ui)[orient] = {}; })} data-ue-discard="1">{L(lang, 'Bỏ chỉnh sửa', 'Discard edits')}</button> : null}
        </div>
        {saving !== null ? (
          <div class="ue-savebox">
            <input type="text" value={saving} onInput={(e) => setSaving(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') onSaveTheme(saving.trim()); if (e.key === 'Escape') setSaving(null); }} data-ue-savename="1" aria-label={L(lang, 'Tên theme mới', 'New theme name')} />
            <button class="ue-btn on" onClick={() => onSaveTheme(saving.trim())} data-ue-saveok="1">{L(lang, 'Lưu & áp dụng', 'Save & apply')}</button>
          </div>
        ) : null}
        {overrides ? <p class="ue-note">{L(lang, 'Có chỉnh sửa chưa lưu thành theme (lưu trong level / biến thể).', 'Unsaved style edits (kept in the level / variant).')}</p> : null}
        {GROUPS.map(([g, vi, en]) => (
          <div key={g}>
            <h4>{L(lang, vi, en)}</h4>
            {ELEMENTS.filter((x) => x.group === g && !x.parent && (!x.taskBar || taskBarOn(level))).flatMap((x) => tree(x))}
          </div>
        ))}
      </div>

      <div class="ue-center">
        <div class="ue-bar">
          <select value={devId} onChange={(e) => setDevId(e.currentTarget.value)} title={L(lang, 'Thiết bị', 'Device')} data-ue-device="1">
            {DEVICES.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.w}×{d.h})</option>)}
          </select>
          <button class="ue-btn" data-ue-rotate="1" title={L(lang, 'Xoay màn hình xem trước', 'Rotate preview')} onClick={() => setLandscape(!landscape)}>{landscape ? L(lang, 'Màn hình ngang', 'Landscape') : L(lang, 'Màn hình dọc', 'Portrait')}</button>
          {isEndSel ? (
            <span class="ue-seg" data-ue-side={orient} title={L(lang, 'Bản đang sửa của EndCard', 'End card version being edited')}>
              <button class={orient === 'portrait' ? 'on' : ''} onClick={() => setLandscape(false)} data-ue-side-btn="portrait">{L(lang, 'Dọc', 'Portrait')}</button>
              <button class={orient === 'landscape' ? 'on' : ''} onClick={() => setLandscape(true)} data-ue-side-btn="landscape">{L(lang, 'Ngang', 'Landscape')}</button>
            </span>
          ) : landscape ? <span class="ue-muted" data-ue-landhint="1">{L(lang, 'Chỉ EndCard có bản ngang', 'Only the end card has a landscape version')}</span> : null}
          <button class={'ue-btn' + (showSafe ? ' on' : '')} onClick={() => setShowSafe(!showSafe)}>{L(lang, 'Vùng an toàn', 'Safe area')}</button>
          <button class={'ue-btn' + (anim ? ' on' : '')} onClick={() => setAnim(!anim)}>{L(lang, 'Hiệu ứng', 'Animate')}</button>
          <span class="ue-grow" />
          <div class="ue-seg">
            {SCENARIOS.map((s) => <button key={s.id} class={scen === s.id ? 'on' : ''} onClick={() => setScen(s.id)} data-ue-scen={s.id}>{L(lang, s.vi, s.en)}</button>)}
          </div>
        </div>
        {taskBarOn(level) ? (
          <div class="ue-bar" data-ue-tbbar="1">
            <span class="ue-muted">{L(lang, 'Thẻ nhiệm vụ', 'Task card')}:</span>
            <div class="ue-seg">
              <button class={!tbCard ? 'on' : ''} onClick={() => setTbCard(null)} data-ue-tbcard="auto">{L(lang, 'Theo cảnh', 'By scene')}</button>
              {TASKBAR_CARD_STATES.map((x) => <button key={x} class={tbCard === x ? 'on' : ''} onClick={() => setTbCard(x)} data-ue-tbcard={x}>{L(lang, x === 'done' ? 'Hoàn thành (+ bàn tay)' : 'Thường', x === 'done' ? 'Completed (+ hand)' : 'Normal')}</button>)}
            </div>
            <span class="ue-muted">{L(lang, 'Hộp mốc', 'Milestone box')}:</span>
            <div class="ue-seg">
              <button class={!tbMs ? 'on' : ''} onClick={() => setTbMs(null)} data-ue-tbms="mixed">{L(lang, 'Hỗn hợp', 'Mixed')}</button>
              {TASKBAR_MS_STATES.map((x) => <button key={x} class={tbMs === x ? 'on' : ''} onClick={() => setTbMs(x)} data-ue-tbms={x}>{L(lang, x === 'locked' ? 'Chưa đạt' : x === 'reached' ? 'Đã đạt' : 'Đã nhận', x === 'locked' ? 'Locked' : x === 'reached' ? 'Reached' : 'Claimed')}</button>)}
            </div>
          </div>
        ) : null}
        <div class="ue-bar">
          <span class="ue-muted">{L(lang, 'PlaneButton', 'PlaneButton')}:</span>
          <div class="ue-seg" data-ue-tstates="1">
            <button class={!tstate ? 'on' : ''} onClick={() => pickTState(null)} data-ue-tstate="live">{L(lang, 'Thật', 'Live')}</button>
            {TRUCK_PREVIEW_STATES.map((s) => <button key={s} class={tstate === s ? 'on' : ''} onClick={() => pickTState(s)} data-ue-tstate={s} title={L(lang, TRUCK_STATE_INFO[s].dvi, TRUCK_STATE_INFO[s].den)}>{L(lang, TRUCK_STATE_INFO[s].vi, TRUCK_STATE_INFO[s].en)}</button>)}
          </div>
        </div>
        <div class="ue-bar">
          <span class="ue-muted">{L(lang, 'Nút mở khóa', 'Unlock button')}:</span>
          <div class="ue-seg">
            <button class={!ustate ? 'on' : ''} onClick={() => pickState(null)} data-ue-state="live">{L(lang, 'Thật', 'Live')}</button>
            {UNLOCK_STATES.map((s) => <button key={s} class={ustate === s ? 'on' : ''} onClick={() => pickState(s)} data-ue-state={s} title={L(lang, STATE_INFO[s].dvi, STATE_INFO[s].den)}>{L(lang, STATE_INFO[s].vi, STATE_INFO[s].en)}</button>)}
          </div>
          <label class="ue-muted" data-ue-unlock-below title={L(lang, 'Nút Mở khóa chưa đủ tiền nằm dưới nút máy bay; đủ tiền thì nổi lên trên', 'A poor Unlock button is drawn under the PlaneButton; it moves above once affordable')}>
            <input type="checkbox" checked={level?.ui?.unlockBelowTruck !== false} onChange={(e) => { const v = e.currentTarget.checked; doCommit('ui.unlockBelowTruck', (l) => { l.ui = { ...(l.ui || {}), unlockBelowTruck: v }; }); }} /> {L(lang, 'Mở khóa nằm dưới nút máy bay khi chưa đủ tiền', 'Unlock under the PlaneButton until affordable')}
          </label>
          <span class="ue-grow" />

        </div>
        <div class="ue-stage" ref={stageRef}>
          <div class="ue-dev" style={`width:${dev.w + 26}px;height:${dev.h + 26}px;transform:translate(-50%,-50%) scale(${zoom.toFixed(4)})`}>
            <div class={'ue-screen' + (anim ? '' : ' lcui-noanim') + (scen === 'end' ? ' end' : '')} ref={screenRef} style={`width:${dev.w}px;height:${dev.h}px`} data-ue-screen="1">
              {showSafe ? [
                dev.safe.top ? <div key="t" class="ue-safe" style={`left:0;right:0;top:0;height:${dev.safe.top}px`} /> : null,
                dev.safe.bottom ? <div key="b" class="ue-safe" style={`left:0;right:0;bottom:0;height:${dev.safe.bottom}px`} /> : null,
                dev.safe.left ? <div key="l" class="ue-safe" style={`left:0;top:0;bottom:0;width:${dev.safe.left}px`} /> : null,
                dev.safe.right ? <div key="r" class="ue-safe" style={`right:0;top:0;bottom:0;width:${dev.safe.right}px`} /> : null,
              ] : null}
              <div class="ue-ov" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                {sr ? (
                  <div class={'ue-selbox' + (meta && meta.part ? ' kid' : '') + (selIssues.length ? ' warn' : '')} style={`left:${sr.x - 3}px;top:${sr.y - 3}px;width:${sr.w + 6}px;height:${sr.h + 6}px`} data-ue-selbox={sel}>
                    <span class="ue-tag">{meta ? L(lang, meta.vi, meta.en) : sel}</span>
                    {layoutId && meta.comp !== 'button.unlock' && !meta.part && !rootId.startsWith('endcard') ? <i class="ue-hdl" title={L(lang, 'Kéo để đổi cỡ', 'Drag to scale')} /> : null}
                  </div>
                ) : null}
                {sr && axesOn ? (
                  <div class="ue-axes" style={`left:${sr.x + sr.w / 2}px;top:${sr.y + sr.h / 2}px`}>
                    <i class="ue-ax ue-ax-x" data-axis="x" title={L(lang, 'Kéo để dời theo trục X', 'Drag to move along X')} />
                    <i class="ue-ax ue-ax-y" data-axis="y" title={L(lang, 'Kéo để dời theo trục Y', 'Drag to move along Y')} />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <div class="ue-checks" data-ue-checks="1">
          {checks.length === 0
            ? <span class="ue-ok">✓ {L(lang, 'Không có lỗi giao diện (tràn chữ, vùng chạm, chồng lấn, vùng an toàn).', 'No UI issues (overflow, touch size, overlap, safe area).')}</span>
            : checks.map((c, i) => (
              <button key={i} class="ue-check" onClick={() => selectEl(canonicalId(c.elementId))} data-ue-check={c.code}>
                <b>⚠</b><span>{lang === 'en' ? c.message_en : c.message_vi}</span>
              </button>
            ))}
        </div>
      </div>

      <div class="ue-col r" data-ue-inspector="1">
        <Inspector lang={lang} meta={meta} theme={theme} overrides={overrides || {}} base={overridePath(meta, stateEdit)} stateEdit={stateEdit}
          previewState={HAS_STATES.has(meta?.comp) ? curState : null} setPreviewState={isTruckSel ? pickTState : pickState} scope={stateScope} setScope={setStateScope}
          hud={hud} hudDefault={layoutId ? defHud(layoutId) : null} orient={orient} uiLang={uiLang} strings={strings} S={S}
          issues={selIssues} assets={ASSETS} ops={ops} undo={undo} redo={redo} canUndo={!!canUndo} canRedo={!!canRedo}
          select={selectEl} childList={kids.map((k) => ({ id: k.id, label: L(lang, k.vi, k.en) }))} parentMeta={meta && meta.parent ? elementById(meta.parent) : null} />
      </div>
    </div>
  );
}

export { diffPatch };
