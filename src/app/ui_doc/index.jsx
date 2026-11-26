// UI document editor (owner EDITOR, docs/EDITOR.md; ported from the studio-ui-editor skill reference/preact/UiStudio.jsx):
// edits level.ui.doc (studio-ui/1, default = data/ui/map4.studio-ui.json = Map4's Canvas) that the sequence layer renders in the
// Preview and the exported ad (src/playable/ui/runtime.js, the same runtime in editable mode here).
//   stage: click / drag = move (one undo step on release), 8 handles = resize, top knob = rotate (Shift 15°)
//   layers: drag a row onto another = reorder / reparent, eye, up / down
//   inspector: name, visible, lock, opacity, action, when; anchor 3x3 + pivot, x/y, w/h, scale, rotation, layer order; image
//   (asset / colour / upload WebP); text (template, font, size, colour, stroke); animation (in, idle)
//   portrait only (fixed 1080x1920 UI canvas like a Unity Canvas): no orientation toggle, no landscape layout
//   keys: Delete, Ctrl+D, arrows (Shift x10), Esc; undo / redo = the studio store (Ctrl+Z / Ctrl+Shift+Z)
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore, t } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { createUi } from '../../playable/ui/runtime.js';
import { findElement, validateDoc, SCALE_MODES, IDLE_ANIMS, IN_ANIMS, ACTIONS, isColor } from '../../playable/ui/doc.mjs';
import * as U from '../../playable/ui/ops.mjs';
import { moveDrag, rotateDrag, resizeDrag, HANDLES } from '../../playable/ui/stage.mjs';
import { docOf, docBank } from '../../playable/ui/airport_doc.js';
import { builtinUIAssets, registerUIAssets } from '../../ui/assets.js';
import { ensureFont } from '../../ui/fonts.js';
import { stateOfElement } from '../../ui/world_doc.js';
import { createPlayable } from '../../runtime/index.js';
import { installSequence } from '../../runtime/sequence_play.js';
import { getGameplay } from '../../shared/gameplay.js';
import { assets, loadAssetsOnce } from '../assets.js';
import { previewBank } from '../optimize/preview_bank.js';
import { defaultAirportDoc } from '../../playable/ui/airport_doc.js';
import allImages from '../../../data/ui/embedded.json';
import './ui_doc.css';

let registered = false;
const ensureImages = () => { if (!registered) { registered = true; registerUIAssets(allImages); } };
const S_PLAY = { current: true };
const ANCH = [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]];
const ANCH_NAME = { '0,0': 'tl', '0.5,0': 'tc', '1,0': 'tr', '0,0.5': 'ml', '0.5,0.5': 'mc', '1,0.5': 'mr', '0,1': 'bl', '0.5,1': 'bc', '1,1': 'br' };
const ANCH_XY = Object.fromEntries(Object.entries(ANCH_NAME).map(([k, v]) => [v, k.split(',').map(Number)]));
const anchorXY = (a) => (Array.isArray(a) ? a : ANCH_XY[a] || [0.5, 0.5]);
const anchorVal = (x, y) => ANCH_NAME[x + ',' + y] || [x, y];
const scaleOf = (v) => [v.scaleX ?? v.scale ?? 1, v.scaleY ?? v.scale ?? 1];
const isTypingIn = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
const labelOf = (e) => { const k = 'ud.el.' + e.id, v = t(k); return v !== k ? v : e.name || e.id; };
const SNAP_PX = 7; // snap distance (screen px) of the stage guides
// screen tabs: [stage screen, label key]; the element chips jump to a screen AND select that element
const SCREEN_TABS = [['hud', 'ud.t.hud'], ['win', 'ud.t.win'], ['world:plane', 'ud.t.plane'], ['world:slot', 'ud.t.slot']];
// devices (portrait w x h in CSS px). The stage keeps this ratio, the doc re-lays out by the real size.
export const DEVICES = { std: ['9:16 (1080×1920)', 9, 16], iphone14: ['iPhone 14 (390×844)', 390, 844], iphonese: ['iPhone SE (375×667)', 375, 667], android: ['Android (360×800)', 360, 800], tall: ['Android 20:9 (412×915)', 412, 915], ipad: ['iPad (768×1024)', 768, 1024] };
// safe area as a fraction of the stage: [top, right, bottom, left] (notch / home bar)
const SAFE = [0.055, 0, 0.035, 0];
// tree sections: a header shows whenever the section changes from one row to the next (children inherit the parent's)
const SECTION_OF = { moneyBar: 'money', gemBar: 'money', coinTarget: 'money', tutHand: 'tut', tutText: 'tut', endCard: 'card', ecLogo: 'logo', ecIcon: 'logo', ecName: 'title', ecTitle: 'title', ctaButton: 'cta', ctaText: 'cta', ecHand: 'cta', ecBand: 'deco', ecPlane: 'deco' };
const sectionOf = (e, screen, inherit) => {
  if (screen.startsWith(WORLD)) { const st = e.state && stateOfElement(e); return st || inherit || 'other'; }
  return SECTION_OF[String(e.id).replace(/_lose$/, '')] || inherit || 'other';
};
const SCREEN_NAME = { hud: 'ud.s.hud', intro: 'ud.s.intro', start: 'ud.s.start', win: 'ud.s.win', lose: 'ud.s.lose' };

// world templates (plane bubbles, slot / gate pin + price tag; drawn in 3D space by VIEW's src/ui/world_doc.js) are edited
// as pseudo screens 'world:<name>' on the stage and written back to doc.world[name].elements
const WORLD = 'world:';
function toStage(doc) {
  const d = { ...doc, screens: { ...doc.screens } };
  for (const [k, w] of Object.entries(doc.world || {})) if (w && Array.isArray(w.elements)) d.screens[WORLD + k] = w.elements;
  return d;
}
function fromStage(d) {
  const doc = { ...d, screens: {}, world: { ...(d.world || {}) } };
  for (const [k, list] of Object.entries(d.screens)) {
    if (k.startsWith(WORLD)) doc.world[k.slice(WORLD.length)] = { ...(doc.world[k.slice(WORLD.length)] || {}), elements: list };
    else doc.screens[k] = list;
  }
  return doc;
}
export const currentDoc = () => toStage(docOf(M.level));
// one undo step per call; `co` keys merge edits within 900 ms (number typing / scrubbing)
export function saveDoc(doc, label = 'ud.edit', co) { const d = fromStage(doc); M.commit(label, (l) => { l.ui = { ...(l.ui || {}), doc: d }; }, co ? { key: co } : undefined); }
const sampleScope = (doc) => {
  const s = doc.sample || {};
  const st = (M.level.ui && M.level.ui.strings) || {};
  return { ...s, hudVisible: true, tutorial: { show: true, text: 'Tap the plane to send it to the gate', target: null }, texts: { cta: st.cta || 'Chơi ngay', title: st['endcard.title'] || '' } };
};

// editor warnings from the laid-out stage: text / button leaves that overlap, leave the safe area, or have no text
function measureWarnings(u, doc, screen, box) {
  if (!box) return [];
  const b = box.getBoundingClientRect(), sf = SAFE, out = [], leaves = [];
  const world = screen.startsWith(WORLD);
  const safe = { l: b.left + sf[3] * b.width, r: b.right - sf[1] * b.width, t: b.top + sf[0] * b.height, b: b.bottom - sf[2] * b.height };
  const walk = (list, hidden) => {
    for (const e of list || []) {
      const off = hidden || e.visible === false;
      if (!off && !(e.children && e.children.length) && ['text', 'button', 'image'].includes(e.type)) {
        const r = u.element(e.id); const q = r && r.node.getBoundingClientRect();
        if (q && q.width > 1 && q.height > 1 && r.node.style.display !== 'none' && q.width * q.height < b.width * b.height * 0.6) leaves.push({ e, q });
      }
      walk(e.children, off);
    }
  };
  walk(doc.screens[screen], false);
  for (const { e, q } of leaves) {
    if (!world && e.type !== 'image' && (q.left < safe.l - 2 || q.right > safe.r + 2 || q.top < safe.t - 2 || q.bottom > safe.b + 2)) out.push({ id: e.id, kind: 'safe' });
    if (e.type === 'text' && !String(e.text || '').trim()) out.push({ id: e.id, kind: 'empty' });
  }
  const tb = leaves.filter((x) => x.e.type !== 'image');
  for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) {
    const a = tb[i].q, c = tb[j].q, w = Math.min(a.right, c.right) - Math.max(a.left, c.left), h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
    if (w > 0 && h > 0 && w * h > 0.25 * Math.min(a.width * a.height, c.width * c.height) && !(world)) out.push({ id: tb[i].e.id, other: tb[j].e.id, kind: 'overlap' });
  }
  return out;
}

function Stage({ doc, screen, dims, sel, onSelect, onEdit, onEnd, game, playing, snap, safe, onWarn }) {
  const box = useRef(null), ui = useRef(null), drag = useRef(null), gbox = useRef(null), gref = useRef(null), [tick, setTick] = useState(0), [guides, setGuides] = useState([]), [gerr, setGerr] = useState('');
  // the real game (same code as Preview) is mounted paused behind the UI so the layout is judged on the actual scene
  useEffect(() => {
    if (!game) return;
    let alive = true, timer = 0;
    loadAssetsOnce().then(() => previewBank(M.level)).then((bank) => {
      if (!alive) return;
      try {
        installSequence(getGameplay(M.level));
        const level = { ...M.level, introOutro: null /* UI-EDITOR: gameplay camera, no intro camera */, ui: { ...(M.level.ui || {}), docOff: true, worldBubbles: false } };
        const g = createPlayable({ container: gbox.current, level, bank: bank || assets.bank, env: assets.env, options: { orientation: 'portrait', autoplayBot: true, seed: 1, project: M.project, variantId: M.activeVariant, onCta: () => true } });
        gref.current = g; window.__uiDocGame = g; g.start();
        if (!S_PLAY.current) g.pause();
        setGerr('');
      } catch (e) { setGerr(String((e && e.message) || e)); }
    });
    return () => { alive = false; clearTimeout(timer); const g = gref.current; gref.current = null; if (window.__uiDocGame === g) window.__uiDocGame = null; if (g) g.destroy(); };
  }, [game]);
  useEffect(() => { S_PLAY.current = playing; const g = gref.current; if (g) { if (playing) g.resume(); else g.pause(); } }, [playing]);
  useEffect(() => {
    ensureImages();
    ensureFont(document, builtinUIAssets().fonts()); // Lilita One + Liberation Sans (Vietnamese glyphs, as in the ad): without the extra face the stage drew Arial
    ui.current = createUi({ container: box.current, doc, bank: docBank(builtinUIAssets()), editable: true });
    window.__uiDocStage = ui.current;
    const ro = new ResizeObserver(() => { if (ui.current) { ui.current.layout(); setTick((n) => n + 1); } }); ro.observe(box.current);
    return () => { ro.disconnect(); ui.current.destroy(); ui.current = null; };
  }, []);
  useEffect(() => {
    const u = ui.current; if (!u) return;
    u.ready.then(() => u.setDoc(doc)).then(() => {
      if (ui.current !== u) return;
      for (const s of u.screens()) if (s !== screen && s !== 'hud') u.hide(s);
      if (screen === 'win' || screen === 'lose' || screen.startsWith(WORLD)) u.hide('hud'); else u.show('hud');
      u.show(screen); u.layout();
      u.update(1, sampleScope(doc));
      setTick((n) => n + 1);
      if (onWarn) onWarn(measureWarnings(u, doc, screen, box.current));
    });
  }, [doc, screen, dims && dims.join()]);
  const unitOf = (id) => { const r = ui.current && ui.current.element(id); if (r && r.u) return r.u; const w = box.current.getBoundingClientRect(); return Math.min(w.width / 1080, w.height / 1920); };
  const begin = (ev, id, mode, hs) => {
    const hit = findElement(doc, id); if (!hit || !ui.current.element(id)) return;
    ev.preventDefault(); ev.stopPropagation();
    const v = hit.el, u = unitOf(id), r = ui.current.element(id).node.getBoundingClientRect();
    drag.current = { id, mode, hs, v, u, w0: r.width, h0: r.height, x0: ev.clientX, y0: ev.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, moved: false };
    const mv = (e) => {
      const d = drag.current, dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 2) return;
      d.moved = true;
      if (d.mode === 'move') {
        const p = moveDrag(d.v, dx, dy, d.u, e.shiftKey), gs = [];
        if (snap && !e.altKey && box.current) { // snap the element's edges / centre to the stage's edges / centre (Alt = off)
          const b = box.current.getBoundingClientRect(), w = d.w0 * 1, h = d.h0 * 1;
          const cx = d.cx - b.left + (p.x - (d.v.x || 0)) * d.u, cy = d.cy - b.top + (p.y - (d.v.y || 0)) * d.u;
          const fit = (c, half, len, key) => {
            for (const [off, at] of [[0, len / 2], [-half, 0], [half, len]]) { const diff = at - (c + off); if (Math.abs(diff) < SNAP_PX) { p[key] = (p[key] || 0) + diff / d.u; return at; } }
            return null;
          };
          const gx = fit(cx, w / 2, b.width, 'x'), gy = fit(cy, h / 2, b.height, 'y');
          if (gx !== null) gs.push(['v', gx]); if (gy !== null) gs.push(['h', gy]);
        }
        setGuides(gs); onEdit(id, p, 'ud.move');
      }
      else if (d.mode === 'rotate') onEdit(id, rotateDrag(e.clientX, e.clientY, d.cx, d.cy, e.shiftKey), 'ud.rotate');
      else onEdit(id, resizeDrag(d.v, d.hs, dx, dy, d.u, e.shiftKey), 'ud.resize');
    };
    const up = () => { const d = drag.current; drag.current = null; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setGuides([]); if (d && d.moved) onEnd(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const down = (ev) => {
    if (ev.target.closest('.ud-frame')) return;
    const n = ev.target.closest('.su-el'); if (!n) { onSelect(null); return; }
    // click again inside a selected element picks the deepest one under the pointer (the target), else the top-level one
    const hit = findElement(doc, n.dataset.id);
    onSelect(n.dataset.id);
    if (hit && !hit.el.locked) begin(ev, n.dataset.id, 'move');
  };
  let frame = null;
  const hit = sel && ui.current && ui.current.element(sel) && findElement(doc, sel);
  if (hit && box.current) {
    void tick;
    const v = hit.el, u = unitOf(sel), r = ui.current.element(sel).node.getBoundingClientRect(), b = box.current.getBoundingClientRect(), [ssx, ssy] = scaleOf(v);
    if (r.width || r.height) frame = { cx: r.left + r.width / 2 - b.left, cy: r.top + r.height / 2 - b.top, w: v.w * ssx * u, h: v.h * ssy * u, rot: v.rot || 0, locked: !!hit.el.locked };
  }
  const [aw, ah] = dims;
  return (
    <div class="ud-stagewrap">
      <div class="ud-stage portrait" ref={box} onPointerDown={down} style={`aspect-ratio:${aw}/${ah};width:min(100cqw - 32px, (100cqh - 32px) * ${aw / ah})`} data-ud="stage">
        <div class="ud-game" ref={gbox} data-ud="game" />
        {guides.map(([k, at]) => <i key={k} class={'ud-guide ' + k} data-guide={k} style={k === 'v' ? `left:${at}px` : `top:${at}px`} />)}
        {safe && <div class="ud-safe" data-ud="safe" style={`inset:${SAFE.map((v) => v * 100 + '%').join(' ')}`} />}
        {gerr && <div class="ud-gerr small">{gerr}</div>}
        {frame && (
          <div class={'ud-frame' + (frame.locked ? ' locked' : '')} data-ud="frame" style={`left:${frame.cx - frame.w / 2}px;top:${frame.cy - frame.h / 2}px;width:${frame.w}px;height:${frame.h}px;transform:rotate(${frame.rot}deg)`}>
            {!frame.locked && HANDLES.map(([k, sx, sy]) => <i key={k} class="ud-h" data-h={k} style={`left:${(sx + 1) * 50}%;top:${(sy + 1) * 50}%;cursor:${k.length === 2 ? (k === 'nw' || k === 'se' ? 'nwse' : 'nesw') : sx ? 'ew' : 'ns'}-resize`} onPointerDown={(ev) => begin(ev, sel, 'resize', [sx, sy])} />)}
            {!frame.locked && <i class="ud-h ud-rot" data-h="rot" onPointerDown={(ev) => begin(ev, sel, 'rotate')} />}
          </div>
        )}
      </div>
    </div>
  );
}

const F = ({ label, tip, children }) => <label class="fx ud-f" title={tip || label}><span class="fx-l">{label}</span><span class="ud-fv">{children}</span></label>;
function N({ value, onChange, step = 1, min, max, unit, data }) {
  return <><input type="number" class="ud-n" step={step} min={min} max={max} value={Number.isFinite(+value) ? +(+value).toFixed(3) : ''} data-ud={data} onChange={(e) => { const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n)) onChange(n); }} />{unit && <em class="fx-u">{unit}</em>}</>;
}
const SPRITES = Object.keys(allImages.meta || {});
const spriteOf = (doc, key) => { const v = key && doc.assets && doc.assets[key]; return typeof v === 'string' && !/^data:/.test(v) ? v.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '') : null; };
function Sec({ title, id, extra, children }) {
  const k = 'tms.udSec.' + id, [o, setO] = useState(() => { try { return localStorage.getItem(k) !== '0'; } catch { return true; } });
  const tog = () => { setO(!o); try { localStorage.setItem(k, o ? '0' : '1'); } catch { /* storage blocked */ } };
  return <section class="card tight ud-sec" data-sec={id}><h3 class="ud-sec-h" onClick={tog}><span class="ud-caret">{o ? '▾' : '▸'}</span>{title}<span class="grow" /><span onClick={(ev) => ev.stopPropagation()}>{extra}</span></h3>{o && children}</section>;
}
function pickImage() {
  return new Promise((res) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return res(null);
      const img = new Image(); const url = URL.createObjectURL(f);
      img.onload = () => {
        const k = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const dataUrl = c.toDataURL('image/webp', 0.86);
        if (dataUrl.length * 0.75 > 3e6) { M.toast('err', 'ud.tooBig'); return res(null); }
        if (dataUrl.length * 0.75 > 3e5) M.toast('info', 'ud.big');
        res({ name: f.name.replace(/\.[^.]+$/, ''), dataUrl, w: c.width, h: c.height });
      };
      img.onerror = () => res(null);
      img.src = url;
    };
    inp.click();
  });
}

function Props({ doc, id, set, setSel, onResetAll }) {
  ensureImages();
  const hit = findElement(doc, id); if (!hit) return null;
  const el = hit.el, e = el, co = (k) => (v) => set({ [k]: v }, 'ud:' + id + ':' + k);
  const assets = Object.keys(doc.assets || {});
  const [ax, ay] = anchorXY(e.anchor), [px, py] = e.pivot || [0.5, 0.5], [sx, sy] = scaleOf(e);
  const isText = e.text !== undefined;
  const isGrad = typeof e.fill === 'string' && e.fill.startsWith('linear-gradient');
  const bgMode = e.img ? 'image' : isGrad ? 'gradient' : isColor(e.fill) ? 'color' : e.type === 'button' || e.type === 'image' ? (e.fill ? 'image' : 'none') : 'none';
  const grad = (isGrad && String(e.fill).match(/#[0-9a-f]{6}/gi)) || ['#ffd34d', '#ff8a00'];
  const gradCss = (a, b) => `linear-gradient(180deg, ${a}, ${b})`;
  const setBg = (k) => {
    if (k === 'none') set({ img: undefined, fill: undefined });
    else if (k === 'color') set({ img: undefined, fill: isColor(e.fill) && !isGrad ? e.fill : '#ffffff' });
    else if (k === 'gradient') set({ img: undefined, fill: gradCss(grad[0], grad[1]) });
    else set({ fill: undefined, img: e.img || assets[0] });
  };
  const pickSprite = (sid) => { // reuse the doc asset key that already points at this sprite (keeps its 9-slice), else add one
    const key = Object.keys(doc.assets || {}).find((k) => spriteOf(doc, k) === sid) || sid;
    const d = doc.assets && doc.assets[key] ? doc : U.addAsset(doc, key, 'data/ui/' + sid + '.webp');
    saveDoc(U.patchElement(d, id, { img: key, fill: undefined }), 'ud.edit');
  };
  const upload = async (field) => { const r = await pickImage(); if (!r) return; const key = U.assetKey(doc, r.name); saveDoc(U.patchElement(U.addAsset(doc, key, r.dataUrl), id, { [field]: key }), 'ud.upload'); };
  const order = (dir) => saveDoc(U.reorderElement(doc, id, dir), 'ud.reorder');
  const paint = (label, field) => {
    const v = e[field] || '', col = isColor(v);
    return (
      <F label={label}>
        <select value={col ? '#color' : v} data-ud={'paint-' + field} onChange={(ev) => { const x = ev.currentTarget.value; set({ [field]: x === '#color' ? '#ffffff' : x || undefined }); }}>
          <option value="">{t('ud.none')}</option>{assets.map((k) => <option key={k} value={k}>{k}</option>)}<option value="#color">{t('ud.colorFill')}</option>
        </select>
        {col && <input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'} onInput={(ev) => set({ [field]: ev.currentTarget.value }, 'ud:' + id + ':' + field)} />}
        <button class="icb sm" title={t('ud.upload')} onClick={() => upload(field)}><Icon name="upload" size={13} /></button>
      </F>
    );
  };
  return (
    <div class="ud-props" data-ud="inspector" data-el={id}>
      <div class="ud-head"><b>{labelOf(el)}</b><span class="ud-chip">{e.type}</span></div>
      <div class="ud-row ud-undo" data-ud="undobar">
        <button class="btn sm" data-ud="undo" disabled={!M.canUndo} onClick={() => M.undo()}><Icon name="undo" size={13} />{t('ud.undo')}</button>
        <button class="btn sm" data-ud="redo" disabled={!M.canRedo} onClick={() => M.redo()}><Icon name="redo" size={13} />{t('ud.redo')}</button>
        <span class="grow" /><button class="lnk small" data-ud="reset-all-top" onClick={onResetAll}>{t('ud.resetAllShort')}</button>
      </div>
      {(el.children || []).length > 0 && <div class="ud-subs" data-ud="subs"><span class="muted small">{t('ud.subs')}</span>{el.children.map((c) => <button key={c.id} class="chip" data-ud-sub={c.id} onClick={() => setSel(c.id)}>{labelOf(c)}</button>)}</div>}
      <Sec title={t('ud.sec.general')} id="ud.sec.general">
        <F label={t('ud.name')}><input type="text" value={e.name || ''} onChange={(ev) => set({ name: ev.currentTarget.value })} /></F>
        <F label="id"><input type="text" class="mono" value={id} onChange={(ev) => { const v = ev.currentTarget.value; const d = U.renameId(doc, id, v); if (d === doc || !findElement(d, String(v).trim())) { M.toast('err', 'ud.idTaken', { id: v }); return; } saveDoc(d, 'ud.rename'); setSel(String(v).trim()); }} /></F>
        <F label={t('ud.visible')}><input type="checkbox" data-ud="visible" checked={e.visible !== false} onChange={(ev) => set({ visible: ev.currentTarget.checked })} /> <span class="muted small">{t('ud.locked')}</span> <input type="checkbox" checked={!!el.locked} onChange={(ev) => set({ locked: ev.currentTarget.checked || undefined })} /></F>
        <F label={t('ud.opacity')}><N value={e.opacity ?? 1} step={0.05} min={0} max={1} onChange={co('opacity')} /></F>
        {e.type !== 'group' && <F label={t('ud.action')}><select value={e.action || 'none'} onChange={(ev) => set({ action: ev.currentTarget.value })}>{[...new Set([...ACTIONS, ...(e.action ? [e.action] : [])])].map((a) => <option key={a} value={a}>{t('ud.act.' + a) === 'ud.act.' + a ? a : t('ud.act.' + a)}</option>)}</select></F>}
        <F label={t('ud.when')} tip={t('ud.whenTip')}><input type="text" class="mono" value={e.when || ''} placeholder="—" onChange={(ev) => set({ when: ev.currentTarget.value.trim() || undefined })} /></F>
      </Sec>
      <Sec title={t('ud.sec.transform')} id="ud.sec.transform">
        <p class="muted small">{t('ud.hintPortrait')}</p>
        <F label={t('ud.anchor')}>
          <span class="ud-anch" data-ud="anchor">{ANCH.map(([x, y]) => <button type="button" key={x + ',' + y} title={ANCH_NAME[x + ',' + y]} data-a={ANCH_NAME[x + ',' + y]} class={ax === x && ay === y ? 'on' : ''} onClick={(ev) => { ev.preventDefault(); set({ anchor: anchorVal(x, y) }); }} />)}</span>
        </F>
        <F label={t('ud.pivot')}><N value={px} step={0.05} onChange={(v) => set({ pivot: [v, py] }, 'ud:' + id + ':px')} /><N value={py} step={0.05} onChange={(v) => set({ pivot: [px, v] }, 'ud:' + id + ':py')} /></F>
        <F label={t('ud.pos')}><N value={e.x || 0} data="x" onChange={co('x')} /><N value={e.y || 0} data="y" onChange={co('y')} /></F>
        <F label={t('ud.size')}><N value={e.w} min={1} data="w" onChange={co('w')} /><N value={e.h} min={1} data="h" onChange={co('h')} /></F>
        <F label={t('ud.scale')}><N value={sx} step={0.05} data="sx" onChange={(v) => set({ scaleX: v, scaleY: sy, scale: undefined }, 'ud:' + id + ':sx')} /><N value={sy} step={0.05} onChange={(v) => set({ scaleX: sx, scaleY: v, scale: undefined }, 'ud:' + id + ':sy')} /></F>
        <F label={t('ud.rot')}><N value={e.rot || 0} unit="°" data="rot" onChange={co('rot')} /></F>
        <F label={t('ud.scaleMode')} tip={t('ud.scaleModeTip')}><select value={e.scaleMode || ''} onChange={(ev) => set({ scaleMode: ev.currentTarget.value || undefined })}><option value="">{t('ud.inherit')}</option>{SCALE_MODES.map((m) => <option key={m} value={m}>{t('ud.sm.' + m)}</option>)}</select></F>
        <F label={t('ud.layer')}>{[['back', -Infinity, '⤓'], ['backward', -1, '↓'], ['forward', 1, '↑'], ['front', Infinity, '⤒']].map(([k, dir, g]) => <button key={k} class="icb sm" title={t('ud.order.' + k)} data-ud={'order-' + k} onClick={(ev) => { ev.preventDefault(); order(dir); }}>{g}</button>)}</F>
      </Sec>
      {(e.type === 'image' || e.type === 'button') && (
        <Sec title={t('ud.sec.frame')} id="ud.sec.frame">
          <div class="seg full" data-ud="bgmode" role="group">{[['none', 'ud.bg.none'], ['color', 'ud.bg.color'], ['gradient', 'ud.bg.gradient'], ['image', 'ud.bg.image']].map(([k, lab]) => <button key={k} class={bgMode === k ? 'on' : ''} data-ud-bg={k} onClick={() => setBg(k)}>{t(lab)}</button>)}</div>
          {bgMode === 'color' && <F label={t('ud.color')}><input type="color" data-ud="fillcolor" value={/^#[0-9a-f]{6}$/i.test(e.fill) ? e.fill : '#ffffff'} onInput={(ev) => set({ fill: ev.currentTarget.value }, 'ud:' + id + ':fill')} /></F>}
          {bgMode === 'gradient' && <F label={t('ud.gradient')}><input type="color" value={grad[0]} onInput={(ev) => set({ fill: gradCss(ev.currentTarget.value, grad[1]) }, 'ud:' + id + ':fill')} /><input type="color" value={grad[1]} onInput={(ev) => set({ fill: gradCss(grad[0], ev.currentTarget.value) }, 'ud:' + id + ':fill')} /></F>}
          {bgMode === 'image' && (
            <div class="ud-sprites" data-ud="sprites">
              {SPRITES.map((sid) => <button key={sid} type="button" class={'ud-sprite' + (spriteOf(doc, e.img) === sid ? ' on' : '')} data-sprite={sid} title={sid} onClick={() => pickSprite(sid)}><img src={builtinUIAssets().image(sid)} alt={sid} /></button>)}
              <button class="ud-sprite up" type="button" title={t('ud.upload')} data-ud="upload-img" onClick={() => upload('img')}><Icon name="upload" size={16} /></button>
            </div>
          )}
          <F label={t('ud.radius')}><N value={e.radius || 0} min={0} onChange={co('radius')} /></F>
          {Array.isArray(e.frames) && <p class="muted small">{t('ud.frames', { n: e.frames.length, s: e.frameInterval || 0.3 })}</p>}
        </Sec>
      )}
      {(e.type === 'image' || e.type === 'button') && (
        <Sec title={t('ud.sec.border')} id="ud.sec.border">
          <F label={t('ud.borderW')}><N value={e.border || 0} min={0} max={40} data="border" onChange={co('border')} /><input type="color" value={e.borderColor || '#000000'} onInput={(ev) => set({ borderColor: ev.currentTarget.value }, 'ud:' + id + ':bc')} /></F>
        </Sec>
      )}
      {e.type !== 'group' && (
        <Sec title={t('ud.sec.shadow')} id="ud.sec.shadow">
          <F label={t('ud.shadow')}><input type="checkbox" data-ud="shadow" checked={!!e.shadow} onChange={(ev) => set({ shadow: ev.currentTarget.checked || undefined })} /></F>
        </Sec>
      )}
      {isText && (
        <Sec title={t('ud.sec.text')} id="ud.sec.text">
          <F label={t('ud.text')} tip={t('ud.textTip')}><input type="text" data-ud="text" value={e.text} onChange={(ev) => set({ text: ev.currentTarget.value })} /></F>
          <F label={t('ud.font')}><select value={e.font || Object.keys(doc.fonts || {})[0] || ''} onChange={(ev) => set({ font: ev.currentTarget.value })}>{Object.keys(doc.fonts || {}).map((f) => <option key={f} value={f}>{doc.fonts[f].family || f}</option>)}</select></F>
          <F label={t('ud.fontSize')}><N value={e.size || 40} min={6} max={400} data="size" onChange={co('size')} /></F>
          <F label={t('ud.color')}><input type="color" data-ud="color" value={e.color || '#ffffff'} onInput={(ev) => set({ color: ev.currentTarget.value }, 'ud:' + id + ':color')} /></F>
          <F label={t('ud.stroke')}><N value={e.stroke || 0} min={0} max={20} onChange={co('stroke')} /><input type="color" value={e.strokeColor || '#000000'} onInput={(ev) => set({ strokeColor: ev.currentTarget.value }, 'ud:' + id + ':strokeColor')} /></F>
          <F label={t('ud.wrap')}><input type="checkbox" checked={!!e.wrap} onChange={(ev) => set({ wrap: ev.currentTarget.checked || undefined })} /></F>
        </Sec>
      )}
      <Sec title={t('ud.sec.anim')} id="ud.sec.anim">
        <F label={t('ud.animIn')}><select value={(e.anim && e.anim.in) || 'none'} onChange={(ev) => set({ anim: { ...(el.anim || {}), in: ev.currentTarget.value } })}>{IN_ANIMS.map((a) => <option key={a} value={a}>{a}</option>)}</select></F>
        <F label={t('ud.animDelay')}><N value={(e.anim && e.anim.delay) || 0} step={0.05} min={0} unit="s" onChange={(v) => set({ anim: { ...(el.anim || {}), delay: v } }, 'ud:' + id + ':delay')} /></F>
        <F label={t('ud.animIdle')}><select data-ud="idle" value={(e.anim && e.anim.idle) || 'none'} onChange={(ev) => set({ anim: { ...(el.anim || {}), idle: ev.currentTarget.value } })}>{IDLE_ANIMS.map((a) => <option key={a} value={a}>{a}</option>)}</select></F>
      </Sec>
      <div class="ud-row">
        <button class="btn sm" data-ud="dup" onClick={() => { const r = U.duplicateElement(doc, id); saveDoc(r.doc, 'ud.dup'); setSel(r.id); }}><Icon name="copy" size={13} />{t('ud.dup')}</button>
        <button class="btn sm" data-ud="del" onClick={() => { saveDoc(U.removeElement(doc, id), 'ud.del'); setSel(null); }}><Icon name="trash" size={13} />{t('ud.del')}</button>
      </div>
    </div>
  );
}

function Layers({ doc, def, screen, sel, setSel }) {
  const dragId = useRef(null), [over, setOver] = useState(null);
  const rows = [];
  let lastSec = null;
  const rec = (list, depth, inherit) => {
    for (const e of [...list].reverse()) {
      const sec = sectionOf(e, screen, inherit), d = findElement(def, e.id);
      rows.push({ e, depth, sec, head: sec !== lastSec, edited: !d || JSON.stringify(d.el) !== JSON.stringify(e), top: e === list[list.length - 1], bottom: e === list[0] });
      lastSec = sec;
      if (e.children) rec(e.children, depth + 1, sec);
    }
  };
  rec(doc.screens[screen] || [], 0, null);
  const drop = (id, target) => saveDoc(target.type === 'group' && !(target.children || []).length ? U.moveIntoGroup(doc, id, target.id) : U.moveElementTo(doc, id, target.id), 'ud.reorder');
  return (
    <div class="ud-layers" data-ud="layers">
      {rows.map(({ e, depth, top, bottom, sec, head, edited }) => [
        head && <div key={'h:' + e.id} class="ud-lsec" data-sec={sec}>{t('ud.g.' + sec)}</div>,
        <div key={e.id} class={'ud-layer' + (e.id === sel ? ' on' : '') + (over === e.id ? ' over' : '') + (e.visible === false ? ' off' : '')} data-id={e.id} style={`padding-left:${6 + depth * 14}px`} draggable
          onClick={() => setSel(e.id)} onDragStart={(ev) => { dragId.current = e.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.id); }}
          onDragOver={(ev) => { ev.preventDefault(); setOver(e.id); }} onDragLeave={() => setOver(null)}
          onDrop={(ev) => { ev.preventDefault(); setOver(null); const id = dragId.current || ev.dataTransfer.getData('text/plain'); dragId.current = null; if (id && id !== e.id) drop(id, e); }}>
          <span class="ud-grip">⋮⋮</span><i class={'ud-dot' + (edited ? ' ed' : '')} data-edited={edited ? '1' : '0'} title={t(edited ? 'ud.edited' : 'ud.default')} /><span class="grow ud-ln" title={(e.name || '') + ' · ' + e.id}>{labelOf(e)}</span><span class="muted small">{e.type}</span>
          <button class="icb xs" title={t('ud.eyeTip')} data-ud-eye={e.id} onClick={(ev) => { ev.stopPropagation(); saveDoc(U.patchElement(doc, e.id, { visible: e.visible === false }), 'ud.visible'); }}>{e.visible === false ? '◌' : '●'}</button>
          <button class={'icb xs' + (e.locked ? ' on' : '')} title={t('ud.lockTip')} data-ud-lock={e.id} onClick={(ev) => { ev.stopPropagation(); saveDoc(U.patchElement(doc, e.id, { locked: e.locked ? undefined : true }), 'ud.lock'); }}>{e.locked ? '⚿' : '○'}</button>
          <button class="icb xs" title={t('ud.order.forward')} disabled={top} onClick={(ev) => { ev.stopPropagation(); saveDoc(U.reorderElement(doc, e.id, 1), 'ud.reorder'); }}>↑</button>
          <button class="icb xs" title={t('ud.order.backward')} disabled={bottom} onClick={(ev) => { ev.stopPropagation(); saveDoc(U.reorderElement(doc, e.id, -1), 'ud.reorder'); }}>↓</button>
        </div>,
      ])}
    </div>
  );
}

export function UiDocEditor() {
  useStore();
  const base = currentDoc(), [live, setLive] = useState(null), [sel, setSel] = useState(null);
  const doc = live || base, screens = Object.keys(doc.screens);
  const [screen, setScreen] = useState('hud');
  const [dev, setDev] = useState(() => { try { const d = localStorage.getItem('tms.udDev'); return DEVICES[d] ? d : 'std'; } catch { return 'std'; } }), [safe, setSafe] = useState(false), [playing, setPlaying] = useState(true), [warns, setWarns] = useState([]), [stateSel, setStateSel] = useState({});
  const [game, setGame] = useState(() => { try { return localStorage.getItem('tms.udGame') !== '0'; } catch { return true; } }), [snap, setSnap] = useState(true);
  const set = (patch, co) => sel && saveDoc(U.patchElement(doc, sel, patch), 'ud.edit', co);
  const S = useRef(null); S.current = { doc, sel };
  const dragRef = useRef(null);
  if (typeof window !== 'undefined') window.__uiDoc = { select: setSel, setScreen, get doc() { return S.current.doc; } };
  useEffect(() => {
    const key = (e) => {
      if (isTypingIn(e.target) || !e.target.closest || !document.querySelector('[data-ud="editor"]')) return;
      const { sel: id } = S.current, d = currentDoc(); if (!id || !findElement(d, id)) return;
      const step = e.shiftKey ? 10 : 1, v = findElement(d, id).el, nudge = (dx, dy) => saveDoc(U.patchElement(d, id, { x: (v.x || 0) + dx, y: (v.y || 0) + dy }), 'ud.move', 'nudge:' + id);
      if (e.key === 'Delete' || e.key === 'Backspace') { saveDoc(U.removeElement(d, id), 'ud.del'); setSel(null); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { const r = U.duplicateElement(d, id); saveDoc(r.doc, 'ud.dup'); setSel(r.id); }
      else if (e.key === 'ArrowLeft') nudge(-step, 0); else if (e.key === 'ArrowRight') nudge(step, 0); else if (e.key === 'ArrowUp') nudge(0, -step); else if (e.key === 'ArrowDown') nudge(0, step);
      else if (e.key === 'Escape') setSel(null);
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const onEdit = (id, patch, label) => {
    const g = dragRef.current || (dragRef.current = { start: S.current.doc });
    g.cur = U.patchElement(g.start, id, patch); g.label = label; setLive(g.cur);
  };
  const onEnd = () => { const g = dragRef.current; dragRef.current = null; if (g && g.cur) saveDoc(g.cur, g.label); setLive(null); };
  const importImg = async () => {
    const r = await pickImage(); if (!r) return;
    const key = U.assetKey(doc, r.name), add = U.addElement(U.addAsset(doc, key, r.dataUrl), screen, 'image');
    const k = Math.min(1, 600 / Math.max(r.w, r.h));
    saveDoc(U.patchElement(add.doc, add.id, { img: key, fill: undefined, name: r.name, w: Math.round(r.w * k), h: Math.round(r.h * k) }), 'ud.importImg'); setSel(add.id);
  };
  const v = validateDoc(doc);
  const selOk = !!(sel && findElement(doc, sel));
  const def = toStage(docOf(null));
  const defHas = (id) => !!findElement(def, id);
  const resetEl = (d, id) => U.resetElement(d, def, id);
  const resetScr = (d, sc) => U.resetScreen(d, def, sc);
  const own = !!(M.level.ui && M.level.ui.doc);
  const on = !(M.level.ui && M.level.ui.docOff);
  const [dn, dw, dh] = DEVICES[dev], dims = [dw, dh];
  // state chips of the world templates: the root elements' states (Unity indicator names); a chip hides the other states on the stage only
  const isWorld = screen.startsWith(WORLD);
  const states = isWorld ? [...new Set((doc.screens[screen] || []).map((e) => stateOfElement(e)).filter(Boolean))] : [];
  const stSel = isWorld ? stateSel[screen] || null : null;
  const view = stSel ? { ...doc, screens: { ...doc.screens, [screen]: doc.screens[screen].map((e) => (stateOfElement(e) && stateOfElement(e) !== stSel ? { ...e, visible: false } : e)) } } : doc;
  const onWarn = (list) => setWarns((o) => (JSON.stringify(o) === JSON.stringify(list) ? o : list));
  const resetAll = () => { M.commit('ud.resetAll', (l) => { l.ui = { ...(l.ui || {}) }; delete l.ui.doc; }); setSel(null); };
  const wlabel = (w) => { const e = findElement(doc, w.id); const a = e ? labelOf(e.el) : w.id; return w.kind === 'overlap' ? t('ud.warn.overlap', { a, b: (findElement(doc, w.other) ? labelOf(findElement(doc, w.other).el) : w.other) }) : t('ud.warn.' + w.kind, { a }); };
  const allWarns = [...warns.map((w) => ({ text: wlabel(w), id: w.id })), ...[...v.errors, ...v.warnings].map((x) => ({ text: x.message }))];
  return (
    <div class="ud" data-ud="editor">
      <div class="ud-side">
        <label class="fx fx-c"><input type="checkbox" checked={on} data-ud="on" onChange={(e) => M.commit('ud.toggle', (l) => { l.ui = { ...(l.ui || {}) }; if (e.currentTarget.checked) delete l.ui.docOff; else l.ui.docOff = true; })} /><span class="fx-l">{t('ud.on')}</span></label>
        <label class="fx fx-c"><input type="checkbox" data-ud="worldBubbles" checked={!(M.level.ui && M.level.ui.worldBubbles === false)} onChange={(e) => { const on = e.currentTarget.checked; M.commit('ud.worldBubbles', (l) => { l.ui = { ...(l.ui || {}) }; if (on) delete l.ui.worldBubbles; else l.ui.worldBubbles = false; }); }} /><span class="fx-l">{t('ud.worldBubbles')}</span></label>
        <label class="fx" title={t('ud.worldScaleTip')}><span class="fx-l">{t('ud.worldScale')}</span><input type="number" min="0.3" max="5" step="0.1" data-ud="worldScale" value={(M.level.ui && M.level.ui.worldScale) ?? 1.5} onChange={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n) && n > 0) M.commit('ud.worldScale', (l) => { l.ui = { ...(l.ui || {}), worldScale: n }; }, { key: 'ud.worldScale' }); }} /></label>
        <div class="ud-row ud-tool" data-ud="tools">
          <button class="icb sm" data-ud="tool-dup" disabled={!selOk} title={t('ud.dup') + ' (Ctrl+D)'} onClick={() => { const r = U.duplicateElement(doc, sel); saveDoc(r.doc, 'ud.dup'); setSel(r.id); }}><Icon name="copy" size={13} /></button>
          <button class="icb sm" data-ud="tool-del" disabled={!selOk} title={t('ud.del') + ' (Delete)'} onClick={() => { saveDoc(U.removeElement(doc, sel), 'ud.del'); setSel(null); }}><Icon name="trash" size={13} /></button>
          <button class="icb sm" data-ud="tool-reset" disabled={!selOk || !defHas(sel)} title={t('ud.resetEl')} onClick={() => saveDoc(resetEl(doc, sel), 'ud.resetEl')}><Icon name="reset" size={13} /></button>
          <span class="grow" />
          <button class="lnk small" data-ud="reset-screen" title={t('ud.resetScreen')} onClick={() => saveDoc(resetScr(doc, screen), 'ud.resetScreen')}>{t('ud.resetScreenShort')}</button>
        </div>
        <Layers doc={doc} def={def} screen={screen} sel={sel} setSel={setSel} />
        <div class="ud-row wrap">
          {['text', 'button', 'image', 'group'].map((ty) => <button key={ty} class="btn sm" data-ud={'add-' + ty} onClick={() => { const r = U.addElement(doc, screen, ty); saveDoc(r.doc, 'ud.add'); setSel(r.id); }}><Icon name="plus" size={12} />{t('ud.add.' + ty)}</button>)}
          <button class="btn sm" data-ud="import" onClick={importImg}><Icon name="upload" size={12} />{t('ud.importImg')}</button>
        </div>
        <p class="muted small">{t('ud.keys')}</p>
        {own && <button class="lnk small" data-ud="reset-all" onClick={resetAll}>{t('ud.resetAll')}</button>}
      </div>
      <div class="ud-mid">
        <div class="ud-bar" data-ud="bar">
          <select data-ud="device" title={t('ud.deviceTip')} value={dev} onChange={(e) => { setDev(e.currentTarget.value); try { localStorage.setItem('tms.udDev', e.currentTarget.value); } catch { /* storage blocked */ } }}>{Object.entries(DEVICES).map(([k, d]) => <option key={k} value={k}>{d[0]}</option>)}</select>
          <button class={'btn sm' + (safe ? ' primary' : '')} data-ud="safe-toggle" title={t('ud.safeTip')} onClick={() => setSafe(!safe)}>{t('ud.safe')}</button>
          <label class="fx fx-c" title={t('ud.gameTip')}><input type="checkbox" data-ud="game-on" checked={game} onChange={(e) => { setGame(e.currentTarget.checked); try { localStorage.setItem('tms.udGame', e.currentTarget.checked ? '1' : '0'); } catch { /* storage blocked */ } }} /><span class="fx-l">{t('ud.game')}</span></label>
          <button class="icb sm" data-ud="game-play" disabled={!game} title={t(playing ? 'ud.pause' : 'ud.play')} onClick={() => setPlaying(!playing)}><Icon name={playing ? 'pause' : 'play'} size={13} /></button>
          <label class="fx fx-c" title={t('ud.snapTip')}><input type="checkbox" data-ud="snap-on" checked={snap} onChange={(e) => setSnap(e.currentTarget.checked)} /><span class="fx-l">{t('ud.snap')}</span></label>
        </div>
        <div class="ud-bar ud-chips" data-ud="screens" role="tablist" aria-label={t('ud.screen')}>
          {SCREEN_TABS.filter(([k]) => screens.includes(k)).map(([k, lab]) => <button key={k} role="tab" class={'chip' + (screen === k ? ' on' : '')} data-ud-screen={k} title={t('ud.tip.' + k.replace(':', '_'))} onClick={() => { setScreen(k); setSel(null); }}>{t(lab)}</button>)}
          <select value={screen} data-ud="screen" title={t('ud.moreScreens')} onChange={(e) => { setScreen(e.currentTarget.value); setSel(null); }}>{screens.map((s) => <option key={s} value={s}>{SCREEN_NAME[s] ? t(SCREEN_NAME[s]) : s.startsWith(WORLD) ? t('ud.s.world', { name: t('ud.w.' + s.slice(WORLD.length)) }) : s}</option>)}</select>
          {states.length > 0 && <><span class="ud-sep" /><span class="muted small">{t('ud.state')}</span>
            <button class={'chip' + (!stSel ? ' on' : '')} data-ud-state="all" onClick={() => setStateSel({ ...stateSel, [screen]: null })}>{t('ud.st.all')}</button>
            {states.map((k) => <button key={k} class={'chip' + (stSel === k ? ' on' : '')} data-ud-state={k} onClick={() => { setStateSel({ ...stateSel, [screen]: k }); setSel(null); }}>{t('ud.st.' + k)}</button>)}</>}
          <span class="grow" /><span class="muted small">{t('ud.stageHint')}</span>
        </div>
        <Stage doc={view} screen={screen} dims={dims} sel={sel} onSelect={setSel} onEdit={onEdit} onEnd={onEnd} game={game} playing={playing} snap={snap} safe={safe} onWarn={onWarn} />
        <div class="ud-warns" data-ud="warns">{allWarns.length ? allWarns.slice(0, 5).map((w, i) => <button key={i} class="ud-warn" data-warn={i} onClick={() => w.id && setSel(w.id)}>⚠ {w.text}</button>) : <span class="muted small">✓ {t('ud.noWarn')}</span>}</div>
      </div>
      <div class="ud-right scroll">{sel && findElement(doc, sel) ? <Props doc={doc} id={sel} set={set} setSel={setSel} onResetAll={resetAll} /> : <div class="empty small"><Icon name="ui" size={22} /><p>{t('ud.pick')}</p></div>}</div>
    </div>
  );
}
