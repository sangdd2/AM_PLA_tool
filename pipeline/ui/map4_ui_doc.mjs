#!/usr/bin/env node
// Map4.unity UI -> studio-ui/1 document (owner UI/AUDIO/FX, docs/UI_ASSETS.md). Reads the scene and two prefabs (READ-ONLY), writes
//   data/ui/map4.studio-ui.json   {format:'studio-ui/1', design 1080x1920, assets, fonts, nineSlice, screens:{hud, intro, start, win, lose}, world, unity}
// Run after convert_ui.mjs (sprite ids come from data/ui/index.json).
//
// Unity -> studio-ui (exact for portrait 1080x1920; the root Canvas is ScaleWithScreenSize 1080x1920, match = height):
//   child of a converted element: anchor [ax, 1-ay] of the parent box, x = anchoredPosition.x, y = -anchoredPosition.y, pivot [px, 1-py],
//   rot = -localEulerZ, scale = localScale; root element of a screen: absolute portrait position re-anchored to the anchor named in PICK.
//   Stretched full-screen rects (EndCard) become 4000x6000 (covers every aspect). Image colour tints that the runtime cannot apply are
//   baked into the sprite (bar_dark) or kept as `tint` (R-request in docs/UI_ASSETS.md).
// World-space canvases (planes, gates, parking slots) are 10 px per Unity unit templates under `world` (positioned by the game).
//   node pipeline/ui/map4_ui_doc.mjs [--unity "/home/sangdd/Game/Tho Moc"]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ai = process.argv.indexOf('--unity');
const UNITY = ai > 0 ? process.argv[ai + 1] : path.resolve(ROOT, '..', '..');
const A = path.join(UNITY, 'Assets');
const OUT = path.join(ROOT, 'data/ui/map4.studio-ui.json');

// ---- guid index (Assets/**/*.meta) ------------------------------------------------------------------------------------------
const GUID = new Map();
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.meta')) { const m = fs.readFileSync(p, 'utf8').match(/^guid: (\w+)/m); if (m) GUID.set(m[1], path.relative(A, p.slice(0, -5)).split(path.sep).join('/')); }
  }
})(A);
const BUILTIN = { fe87c0e1cc204ed48ad3b37840f39efc: 'Image', '4e29b1a8efbd4b44bb3f3716e73f07ff': 'Button', f4688fdb7df04437aeb418b961361dc5: 'TMP', '0cd44c1031e13a943bb63640046fad76': 'CanvasScaler', dc42784cf147c0c48a680349fa168899: 'GraphicRaycaster' };
const scriptOf = (g) => BUILTIN[g] || (GUID.get(g) || '').split('/').pop().replace(/\.cs$/, '');

// ---- minimal Unity YAML reader ----------------------------------------------------------------------------------------------
function parse(file) {
  const txt = fs.readFileSync(file, 'utf8'), objs = new Map();
  const parts = txt.split(/^--- !u!(\d+) &(-?\d+)(?: stripped)?\n/m);
  for (let i = 1; i < parts.length; i += 3) objs.set(parts[i + 1], { cls: +parts[i], body: parts[i + 2] });
  const f = (b, k) => { const m = b.match(new RegExp('^\\s*' + k + ': (.*)$', 'm')); return m ? m[1] : null; };
  const v = (s) => Object.fromEntries([...String(s || '').matchAll(/(\w+): (-?[\d.e-]+)/g)].map((m) => [m[1], +m[2]]));
  const go = new Map(), rt = new Map();
  for (const [id, o] of objs) {
    if (o.cls === 1) go.set(id, { name: f(o.body, 'm_Name'), active: f(o.body, 'm_IsActive') === '1', comps: [...o.body.matchAll(/component: \{fileID: (-?\d+)\}/g)].map((m) => m[1]) });
    if (o.cls === 224) {
      const g = (o.body.match(/m_GameObject: \{fileID: (-?\d+)/) || [])[1];
      if (!g) continue;
      const ch = o.body.includes('m_Children:') ? [...o.body.split('m_Children:')[1].split('m_Father')[0].matchAll(/fileID: (-?\d+)/g)].map((m) => m[1]) : [];
      const q = v(f(o.body, 'm_LocalRotation'));
      rt.set(id, { id, go: g, children: ch, aMin: v(f(o.body, 'm_AnchorMin')), aMax: v(f(o.body, 'm_AnchorMax')), pos: v(f(o.body, 'm_AnchoredPosition')),
        size: v(f(o.body, 'm_SizeDelta')), pivot: v(f(o.body, 'm_Pivot')), scale: v(f(o.body, 'm_LocalScale')), rotZ: (2 * Math.atan2(q.z || 0, q.w ?? 1) * 180) / Math.PI });
    }
  }
  for (const r of rt.values()) for (const c of r.children) if (rt.has(c)) rt.get(c).parent = r.id;
  const comps = (r) => (go.get(r.go)?.comps || []).map((c) => objs.get(c)).filter(Boolean).map((o) => {
    const g = (o.body.match(/m_Script: \{fileID: \d+, guid: (\w+)/) || [])[1];
    return { cls: o.cls, script: g ? scriptOf(g) : null, body: o.body, f: (k) => f(o.body, k), v: (k) => v(f(o.body, k)) };
  });
  return { objs, go, rt, comps, name: (r) => go.get(r.go)?.name, active: (r) => !!go.get(r.go)?.active };
}

// ---- conversion ---------------------------------------------------------------------------------------------------------------
const SPR = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ui/index.json'), 'utf8'));
const spriteIds = new Map(SPR.map((s) => [s.unity.replace(/^Assets\//, ''), s.id]));
const baked = new Set(SPR.filter((s) => s.tintBaked).map((s) => s.id));
const r2 = (x) => Math.round(x * 100) / 100;
const hex = (c) => '#' + [c.r, c.g, c.b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
const rgba = (c) => (c.a >= 0.999 ? hex(c) : `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${r2(c.a)})`);
const isWhite = (c) => c.r > 0.995 && c.g > 0.995 && c.b > 0.995;
const ANCH = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mc: [0.5, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
const named = (a) => Object.keys(ANCH).find((k) => ANCH[k][0] === a[0] && ANCH[k][1] === a[1]) || a;
const usedIds = new Set();
const uid = (base) => { let id = base.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'el'; let n = id, i = 2; while (usedIds.has(n)) n = id + '_' + i++; usedIds.add(n); return n; };

/** one RectTransform (+ its subtree) -> studio-ui element; `k` = px per Unity unit (1 on screen canvases, 10 on world canvases) */
function convert(S, r, k = 1, idBase) {
  const comps = S.comps(r), img = comps.find((c) => c.script === 'Image'), tmp = comps.find((c) => c.script === 'TMP'), btn = comps.find((c) => c.script === 'Button');
  const scripts = comps.map((c) => c.script).filter((s) => s && !['Image', 'TMP', 'Button'].includes(s));
  const stretch = r.aMin.x !== r.aMax.x || r.aMin.y !== r.aMax.y;
  const e = { id: uid(idBase || S.name(r)), type: 'group', name: S.name(r), anchor: named([r2((r.aMin.x + r.aMax.x) / 2), r2(1 - (r.aMin.y + r.aMax.y) / 2)]),
    x: r2(r.pos.x * k), y: r2(-r.pos.y * k), w: r2(r.size.x * k), h: r2(r.size.y * k), rot: r2(-r.rotZ) || 0, scale: 1, opacity: 1, visible: S.active(r) };
  if (stretch) Object.assign(e, { w: 4000, h: 6000, stretch: true });
  if (r.pivot.x !== 0.5 || r.pivot.y !== 0.5) e.pivot = [r.pivot.x, 1 - r.pivot.y];
  if (r.scale.x !== r.scale.y) Object.assign(e, { scaleX: r.scale.x, scaleY: r.scale.y }); else e.scale = r.scale.x;
  if (img) {
    const c = img.v('m_Color'), sg = (img.body.match(/m_Sprite: \{fileID: \d+, guid: (\w+)/) || [])[1], sp = sg && GUID.get(sg), id = sp && spriteIds.get(sp);
    if (id) { e.type = 'image'; e.img = id; if (!isWhite(c) && !baked.has(id)) e.tint = rgba(c); else if (c.a < 0.999) e.opacity = r2(c.a); }
    else if (sp) { e.type = 'image'; e.img = null; e.unitySprite = sp; e.visible = false; e.note = 'sprite not exported'; }
    else if (c.a > 0) { e.type = 'image'; e.fill = rgba(c); }
    if (+img.f('m_Type') === 3) e.fillMethod = 'radial360';                     // Image.Type Filled (radial 360, top origin)
    if (!sg && !btn && c.a > 0 && !stretch && S.name(r).startsWith('Image (3)')) { e.visible = false; e.note = 'Unity Image without sprite (white quad), hidden'; }
  }
  if (btn) e.type = 'button', e.action = 'none';
  if (tmp) {
    const c = tmp.v('m_fontColor'), mat = (tmp.body.match(/m_sharedMaterial: \{fileID: -?\d+, guid: (\w+)/) || [])[1];
    const size = +tmp.f('m_fontSize');
    Object.assign(e, { type: e.type === 'group' ? 'text' : e.type, text: String(tmp.f('m_text') || '').replace(/^"|"$/g, ''), font: 'main', size: r2(size * k), color: hex(c) });
    if (mat && (GUID.get(mat) || '').endsWith('LilitaOne-Regular SDF.asset')) Object.assign(e, { stroke: r2(Math.max(2, size * k * 0.06)), strokeColor: '#000000' });
    if (tmp.f('m_enableWordWrapping') === '1') e.wrap = true;
  }
  if (scripts.includes('UIPulse')) e.anim = { idle: 'pulse', unity: 'UIPulse scale 1.15, PingPong 0.6 s' };
  if (scripts.includes('ButtonTween')) e.anim = { idle: 'pulse', unity: 'ButtonTween DOScale 1.15 0.4 s yoyo' };
  if (scripts.includes('ImageTut1')) Object.assign(e, { frames: ['hand_normal', 'hand_clicked'], frameInterval: 0.3, anim: { idle: 'tap' } });
  if (scripts.includes('BillboardUI')) e.billboard = true;
  if (scripts.length) e.unityScripts = scripts;
  const kids = r.children.map((c) => S.rt.get(c)).filter(Boolean).map((c) => convert(S, c, k, (idBase || S.name(r)) + '_' + S.name(c)));
  if (kids.length) e.children = kids;
  return e;
}

/** portrait absolute pivot position (design px, y down) of a rect under the 1080x1920 canvas */
function absolute(S, r) {
  const chain = []; for (let x = r; x; x = x.parent && S.rt.get(x.parent)) chain.unshift(x);
  let px = 0, py = 0, rot = 0, sc = 1;                                          // canvas centre, Unity y up
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], c = chain[i];
    const pw = i === 1 ? 1080 : p.size.x, ph = i === 1 ? 1920 : p.size.y;
    const ppx = i === 1 ? 0.5 : p.pivot.x, ppy = i === 1 ? 0.5 : p.pivot.y;   // the root Canvas rect is serialized as 0-size / pivot 0 (filled at runtime)
    const ax = c.aMin.x + (c.aMax.x - c.aMin.x) * c.pivot.x, ay = c.aMin.y + (c.aMax.y - c.aMin.y) * c.pivot.y;   // stretched: pivot point of the anchor rect
    const lx = -ppx * pw + ax * pw + c.pos.x, ly = -ppy * ph + ay * ph + c.pos.y;
    const a = (rot * Math.PI) / 180;
    px += sc * (lx * Math.cos(a) - ly * Math.sin(a)); py += sc * (lx * Math.sin(a) + ly * Math.cos(a));
    rot += c.rotZ; sc *= c.scale.x;
  }
  return { x: 540 + px, y: 960 - py, rot: -rot, scale: sc };
}
function reanchor(S, r, e, anchor) {
  const p = absolute(S, r), [ax, ay] = ANCH[anchor];
  return Object.assign(e, { anchor, x: r2(p.x - ax * 1080), y: r2(p.y - ay * 1920), rot: r2(p.rot) || 0, scale: r2(p.scale) });
}
const find = (S, root, pth) => pth.split('/').reduce((r, n) => r && r.children.map((c) => S.rt.get(c)).find((c) => c && S.name(c) === n), root);
const walk = (list, fn) => { for (const e of list) { fn(e); if (e.children) walk(e.children, fn); } };

// ---- scene ------------------------------------------------------------------------------------------------------------------------
const S = parse(path.join(A, 'Scenes/Map4.unity'));
const canvasRt = [...S.rt.values()].find((r) => S.comps(r).some((c) => c.script === 'CanvasScaler' && /x: 1080, y: 1920/.test(c.f('m_ReferenceResolution') || '')));
if (!canvasRt) throw new Error('Map4: 1080x1920 Canvas not found');
const scaler = S.comps(canvasRt).find((c) => c.script === 'CanvasScaler');

function pick(pathName, id, anchor, patch = {}) {
  const r = find(S, canvasRt, pathName);
  if (!r) { console.warn('missing', pathName); return null; }
  return Object.assign(reanchor(S, r, convert(S, r, 1, id), anchor), { id }, patch);
}

// HUD
const moneyBar = pick('UI/MoneyBar', 'moneyBar', 'tr', { visible: true, when: 'hudVisible' });
walk([moneyBar], (e) => {
  if (e.type === 'text') Object.assign(e, { id: 'cashText', text: '{cashShown|int}', name: 'Cash' });
  if (e.img === 'icon_cash') Object.assign(e, { id: 'cashIcon', name: 'Coin icon (bumps 1.8x when coins land)', bump: { scale: 1.8, dur: 0.05, loops: 8 } });
});
const gemBar = pick('UI/DiamondBar', 'gemBar', 'tl', { visible: false, note: 'shown in Unity with a static 0; hidden by default (toggle in the editor)' });
walk([gemBar], (e) => { if (e.type === 'text') Object.assign(e, { id: 'gemText', text: '{gems|int}' }); });
const coinTarget = pick('PosEnd', 'coinTarget', 'tr', { name: 'Coin fly target (PAMoneyWalletUI.coinEnd)' });
const tut = pick('Tut1', 'tutHand', 'mc', { visible: true, when: 'tutorial.show', name: 'Tutorial hand (positioned by the game on its target)', follow: 'tutorial.target' });
walk([tut], (e) => { if (e.frames) e.id = 'tutHandImg'; });
const tutText = { id: 'tutText', type: 'text', name: 'Tutorial text (studio addition, Unity has none)', anchor: 'mc', x: 0, y: 420, w: 900, h: 120, rot: 0, scale: 1, opacity: 1,
  visible: true, when: 'tutorial.text', text: '{tutorial.text}', font: 'main', size: 72, color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse', in: 'pop' } };

// cloud intro (Unity: Canvas/Intro, inactive in Map4; PAIntroCamera's camera move is the live intro)
const intro = find(S, canvasRt, 'Intro');
const introEls = [];
for (const c of intro.children.map((x) => S.rt.get(x))) {
  const cl = S.comps(c).find((x) => x.script === 'CloudIntro');
  if (!cl) continue;
  const tgt = S.rt.get((cl.body.match(/target: \{fileID: (\d+)/) || [])[1]);
  const e = reanchor(S, c, convert(S, c, 1, 'cloud_' + S.name(c)), 'mc');
  const t = tgt ? absolute(S, tgt) : null;
  Object.assign(e, { visible: true, introMove: { to: t ? [r2(t.x - 540), r2(t.y - 960)] : null, delay: 0.5, dur: +(cl.f('duration') || 1), ease: 'outCubic', fade: true, unity: 'CloudIntro DOMove + DOFade' } });
  introEls.push(e);
}

// end card (PAPlayableController.endCardRoot = EndCard; the whole card is a Button -> CTA)
const endCard = pick('EndCard', 'endCard', 'mc', { visible: true, action: 'cta', type: 'button', name: 'End card (tap anywhere = install)', anim: { in: 'fade' } });
walk([endCard], (e) => {
  if (e.img === 'logo_airport') Object.assign(e, { id: 'ecLogo', anim: { ...e.anim, in: 'zoom' } });
  if (e.img === 'button_green') Object.assign(e, { id: 'ctaButton', action: 'cta', anim: { ...e.anim, in: 'pop', delay: 0.3 } });
  if (e.img === 'endcard_plane') Object.assign(e, { id: 'ecPlane', anim: { in: 'slideUp', delay: 0.15 } });
  if (e.img === 'endcard_panel') e.id = 'ecBand';
  if (e.text === 'PLAY NOW') e.id = 'ctaText';
  // Unity: TMP 100 px wrapped in a 200x50 rect at x 148 (one word per line); the DOM runtime does not wrap -> one centred line that fits 1080
  if (e.text && /airport/i.test(e.text)) Object.assign(e, { id: 'ecTitle', unityRect: { x: e.x, w: e.w, h: e.h, size: e.size }, x: 0, w: 1000, h: 110, size: 80, stroke: 5, anim: { in: 'pop', delay: 0.2 } });
  if (e.frames) e.id = 'ecHand';
});
const clone = (e, sfx) => { const c = JSON.parse(JSON.stringify(e)); walk([c], (x) => { x.id += sfx; }); return c; };

// ---- world-space templates (10 px per unit) -----------------------------------------------------------------------------------
function worldCanvas(file, label) {
  const P = parse(path.join(A, file));
  const cv = [...P.rt.values()].find((r) => P.comps(r).some((c) => c.cls === 223));
  return { label, unity: 'Assets/' + file, pxPerUnit: 10, canvasOffset: [r2(cv.pos.x), r2(cv.pos.y)],
    elements: cv.children.map((c) => P.rt.get(c)).filter(Boolean).map((c) => convert(P, c, 10, label + '_' + P.name(c))) };
}
const plane = worldCanvas('Prefab/Bot_1.prefab', 'plane');
const slot = worldCanvas('_Game/Prefabs/ParkingSlot.prefab', 'slot');
const STATES = { InWork: 'servicing (fill = gate.Progress)', 'Button (1)': 'tap area (alpha 0)', SlotP_mes: 'waiting, a gate is free (mode 2)', 'Done (1)': 'ready to leave: collect (mode 3)',
  SlotP_mes_Busy: 'waiting, all gates busy (mode 1)', Image: 'no free slot: angry emoji (ShowingEmoji)', SlotP_UP2: 'unlock launcher pin (PAUnlockButtonPresenter show button)', BuyP: 'price tag / buy button (unlock button)' };
for (const t of [plane, slot]) for (const e of t.elements) { e.state = STATES[e.name] || null; e.visible = true;
  walk([e], (x) => { if (x.type === 'text' && /^\d+\$?$/.test(x.text)) x.text = t === plane ? '{reward|int}' : '{price|int}'; if (x.img === 'bubble_white') x.tint = x.tint || '#fee4d5'; }); }
const gate = { label: 'gate', unity: 'Map4.unity Canvas (1..3) under each PABoardingGate (facingCanvas)', note: 'same SlotP_UP pin + BuyGas price tag as the parking slot (price 15$ in the scene, cost from Map4AirportConfig.gateUnlockCosts)', same: 'slot' };

// ---- document ---------------------------------------------------------------------------------------------------------------------
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ui/index.json'), 'utf8'));
const used = new Set();
const collect = (list) => walk(list, (e) => { for (const k of ['img', 'fill']) if (e[k] && !/^(#|rgb)/.test(e[k])) used.add(e[k]); for (const f of e.frames || []) used.add(f); });
const screens = { hud: [moneyBar, gemBar, coinTarget, tut, tutText].filter(Boolean), intro: introEls, start: [], win: [endCard], lose: [clone(endCard, '_lose')] };
Object.values(screens).forEach(collect); collect(plane.elements); collect(slot.elements);
const doc = {
  format: 'studio-ui/1',
  design: { w: 1080, h: 1920 },
  assets: Object.fromEntries(index.filter((s) => used.has(s.id)).map((s) => [s.id, s.file])),
  fonts: { main: { family: 'TM Lilita One', src: 'data/fonts/lilita_one.woff2', fallback: '"Arial Rounded MT Bold", Arial, sans-serif' } },
  nineSlice: Object.fromEntries(index.filter((s) => used.has(s.id) && s.slice).map((s) => [s.id, s.slice])),
  screens,
  world: { plane, slot, gate },
  // scope keys the host must provide (ui.update) + sample values for the editor stage
  sample: { cashShown: 1250, gems: 0, hudVisible: true, tutorial: { show: true, text: '' }, reward: 600, price: 150, texts: { cta: 'PLAY NOW' } },
  unity: {
    scene: 'Assets/Scenes/Map4.unity', canvas: { referenceResolution: [1080, 1920], match: +scaler.f('m_MatchWidthOrHeight'), mode: 'ScaleWithScreenSize' },
    note: 'portrait only: a fixed 1080x1920 UI canvas (anchor + offset, uniform CanvasScaler scale, match height), no landscape layout. World UI (plane bubbles, unlock buttons) is anchored in world space and never auto-repositioned. Text uses TMP word wrap inside small Unity rects (wrap:true).',
    economy: 'Map4AirportConfig: startingCash 0, rewardPerPlane 600, parkingSlotUnlockCosts [0,15,150,300], gateUnlockCosts [0,15,200,250]',
  },
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1) + '\n');
let n = 0; walk(Object.values(screens).flat(), () => n++);
console.log(`map4.studio-ui.json: ${n} screen elements, world templates plane ${plane.elements.length} / slot ${slot.elements.length}, ${Object.keys(doc.assets).length} assets, ${fs.statSync(OUT).size} B`);
