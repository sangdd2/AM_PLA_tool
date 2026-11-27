// "Mở đầu & Kết" workspace (owner INTROOUTRO, docs/INTROOUTRO.md §5). SHELL mounts <IntroOutroWorkspace active /> through
// lc-optional:introoutro. Vietnamese first (tx(vi, en)). Every edit goes through the store (undo/redo, variants), the
// preview is the real playable (createPlayable = the exported ad's code path) and re-runs on every change.
import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { getLang } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { assets, loadAssetsOnce } from '../assets.js';
import { createPlayable } from '../../runtime/index.js';
import { EASE_IDS } from '../../runtime/sequence_core.js';
import { ctaDelayOf, CTA_MAX } from '../../shared/outro.js'; // OUTROLOGIC: introOutro.outro.ctaDelay
import { paramsOf } from '../../shared/outrofx.js'; // OUTROFX: parametric outro presets
import { BUILTIN_PRESETS } from '../../runtime/sequence_presets.js';
import { CAPTION_BGS, CAPTION_ANIMS } from '../../runtime/sequence_text.js';
import { checkIntroOutro } from '../../runtime/sequence_check.js';
import { AUDIO_EVENTS } from '../../shared/audio.js';
import catalog from '../../../data/audio/catalog.json';
import { presetList, presetOf, editPreset, dragPreset, setActive, duplicatePreset, renamePreset, deletePreset, blocksOf, listOf, removeBlocks, newBlock,
  TRACKS, KIND_TRACK, textOf, clone } from './model.js';
import { toggleId, groupDelta, rectsHit } from './select.js';
import { toUnityTRS } from '../../runtime/world.js'; // EDITOR: airport camera poses are Unity {pos, rot quat, fov}
import { STEP, FRAME, isInstant, startOf, endOf, totalDuration, snapPoints, moveClips, resizeClip, splitClip, clipsAt, validate, rulerTicks, clampZoom,
  easePath, FILM_PRESETS } from './timeline.js'; // film studio timeline maths (docs/STUDIO_FILM.md)
import './introoutro.css';

const tx = (vi, en) => (getLang() === 'en' ? en : vi);
const lang = () => (getLang() === 'en' ? 'en' : 'vi');
const TRACK_COLOR = { camera: '#46e6ff', text: '#ffd23a', actor: '#38e58f', vfx: '#ff8ad8', sfx: '#a99bff', control: '#ffffff', endcard: '#ff5470' };
const TRACK_NAME = { camera: ['Camera', 'Camera'], text: ['Chữ', 'Text'], actor: ['Nhân vật / xe', 'Actors'], vfx: ['Hiệu ứng', 'Effects'], sfx: ['Âm thanh', 'Sound'], control: ['Điều khiển', 'Control'], endcard: ['End card', 'End card'] };
const KIND_NAME = {
  shot: ['Khung hình', 'Shot'], pose: ['Tư thế camera', 'Camera pose'], point: ['Điểm Unity', 'Unity point'], follow: ['Bám theo', 'Follow'], gameplay: ['Về camera chơi', 'Back to gameplay'],
  shake: ['Rung', 'Shake'], punch: ['Giật', 'Punch'], caption: ['Chữ', 'Caption'], countdown: ['Đếm ngược', 'Countdown'],
  logger: ['Thợ đốn', 'Logger'], truck: ['Xe tải', 'Truck'], forklift: ['Xe nâng', 'Forklift'], machine: ['Máy cưa', 'Sawmill'],
  confetti: ['Pháo giấy', 'Confetti'], coinRain: ['Mưa tiền', 'Money rain'], sawdust: ['Mùn cưa', 'Sawdust'], spotlight: ['Đèn rọi', 'Spotlight'],
  vignette: ['Viền tối', 'Vignette'], tint: ['Phủ màu', 'Tint'], pointer: ['Tay chỉ', 'Pointer'], zzz: ['Zzz ngủ', 'Zzz'], stars: ['Sao xếp hạng', 'Stars'],
  flash: ['Lóe sáng', 'Flash'], speedlines: ['Vệt tốc độ', 'Speed lines'], sfx: ['Âm thanh', 'Sound'], handover: ['Trao quyền chơi', 'Control handover'], endcard: ['End card + CTA', 'End card + CTA'], funfx: ['Hiệu ứng vui (mây, pháo hoa…)', 'Fun effect (clouds, fireworks…)'],
};
const kn = (k) => { const n = KIND_NAME[k]; return n ? tx(n[0], n[1]) : k; };
const TARGETS = ['yard', 'all', 'first', 'sawmill', 'logger', 'forklift', 'truck', 'slot', 'chain', 'sawmill+logger'];
const TARGET_NAME = { yard: ['Cả bãi', 'Yard'], all: ['Toàn cảnh', 'Everything'], first: ['Hành động đầu', 'First action'], sawmill: ['Máy cưa', 'Sawmill'], logger: ['Thợ đốn', 'Logger'],
  forklift: ['Xe nâng', 'Forklift'], truck: ['Xe tải', 'Truck'], slot: ['Bãi đỗ', 'Parking'], chain: ['Chuỗi sản xuất', 'Production chain'], 'sawmill+logger': ['Máy cưa + thợ đốn', 'Sawmill + logger'] };
const PHASES = [['intro', 'Mở đầu', 'Intro'], ['completed', 'Kết: hoàn thành', 'Outro: completed'], ['timeout', 'Kết: hết giờ', 'Outro: timeout']];
const ACTIONS = { logger: ['hop', 'spin', 'cheer', 'clip'], truck: ['honk', 'hop', 'driveBy'], forklift: ['hop', 'spin', 'cheer'], machine: ['pulse', 'wake', 'hop'] };
const ACTION_NAME = { hop: ['Nhảy', 'Hop'], spin: ['Xoay', 'Spin'], cheer: ['Ăn mừng', 'Cheer'], clip: ['Hoạt ảnh Unity', 'Unity clip'], honk: ['Bóp còi', 'Honk'], driveBy: ['Chạy qua', 'Drive by'], pulse: ['Nhịp đập', 'Pulse'], wake: ['Thức dậy', 'Wake up'] };
const SNAP = 0.05;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const fmt = (s) => (+s).toFixed(2);

// ---- preview (the real playable) -------------------------------------------------------------------------------------
// OUTROFX: PV.trucks = trucks on the map for the preview (0 | 1 | 3); the completed ending waits until they are out, then ends.
const PV = { p: null, pid: null, mode: 'intro', doneT: null, reason: null, note: '', both: false, trucks: 1, loop: false, speed: 1, end: 0, listeners: new Set() };
const pvEmit = () => { for (const f of PV.listeners) f(); };
function levelFor(mode) {
  const L0 = M.level;
  let L = PV.pid ? { ...L0, introOutro: { ...(L0.introOutro || {}), active: PV.pid } } : L0; // preview the preset being edited
  if (mode === 'timeout') L = { ...L, config: { ...L.config, playableDuration: Math.min(L.config?.playableDuration || 60, 16) }, goal: { ...(L.goal || {}), kind: 'timer', value: null } };
  if (mode === 'completed' || mode === 'timeout') L = { ...L, config: { ...L.config, maxActiveTrucks: PV.trucks }, pacing: { ...(L.pacing || {}), firstTruckDelay: PV.trucks === 0 ? 999 : 0 } };
  // OUTRO_UPGRADE: the editor timeline is scrubbable, so the preview never holds at outro.gate (the upgrade button + hold are play-only: Playtest / Studio play);
  // the timeout preview ignores the preset's required goal (it forces goal.kind 'timer' above)
  const pr = L.introOutro && L.introOutro.presets && L.introOutro.presets[L.introOutro.active];
  if (pr && (pr.goal || (pr.outro && pr.outro.gate))) {
    const q = { ...pr };
    if (mode === 'timeout') delete q.goal;
    if (q.outro && q.outro.gate) q.outro = { ...q.outro, gate: { ...q.outro.gate, autoAfter: 0.001 } };
    L = { ...L, introOutro: { ...L.introOutro, presets: { ...L.introOutro.presets, [L.introOutro.active]: q } } };
  }
  // EDITOR (airport): the outro preview needs the goal fast (cash for every unlock) / a short time limit for the timeout ending
  if (L.gameplay === 'airport' && (mode === 'completed' || mode === 'timeout')) L = { ...L, params: { ...(L.params || {}), ...(mode === 'completed' ? { startingCash: 100000 } : { timeLimit: 8 }) } };
  return L;
}
// EDITOR (airport): the gameplay host has no presentation clock; these read the sequence layer (src/runtime/sequence_play.js)
const seqOf = (p) => (p && p.view && p.view.sequence) || null;
const presT = (p) => (p.controls.presT !== undefined ? p.controls.presT : p.controls.t);
const outroT = (p) => { if (p.controls.outroT !== undefined) return p.controls.outroT; const s = seqOf(p); return s && s.goalAt != null ? p.controls.t - s.goalAt : null; };
function runEnd(p, maxS) {
  if (p.controls.runToEnd) return p.controls.runToEnd(maxS);
  for (let i = 0; i < maxS * 2 && !p.controls.done; i++) p.controls.step(0.5);
  const r = p.controls.result;
  return { done: !!p.controls.done, reason: r && r.reason === 'Timeout' ? 'timeout' : r ? 'completed' : null };
}
// host seek() replays no events, so the sequence layer would lose the goal (no outro): re-sim to just before the goal, then step across it
function seekOutro(p, t) {
  const from = Math.max(0, PV.doneT - 0.1);
  p.controls.seek(from);
  const dt = PV.doneT + Math.max(0, t) - from;
  if (dt > 0.02) p.controls.step(dt);
}
const trucksOn = (p) => { try { return p.game.sim.snapshot().trucks.length; } catch { return 0; } };
export const previewApi = {
  get playable() { return PV.p; },
  playIntro() { const p = PV.p; if (!p) return; PV.mode = 'intro'; PV.both = false; PV.note = ''; p.setLevel(levelFor('intro')); pvEmit(); },
  playOutro(reason) {
    const p = PV.p; if (!p) return null;
    PV.mode = reason; PV.both = false;
    p.setLevel(levelFor(reason));
    p.pause();
    // OUTROFX: completed = the goal reached with PV.trucks on the map (0 trucks cannot earn a cash goal: forceEnd)
    if (reason === 'completed') {
      if (p.controls.forceEnd) { for (let i = 0; i < 1200 && trucksOn(p) < PV.trucks; i++) p.controls.step(0.5); p.controls.forceEnd('completed'); }
    }
    const r = runEnd(p, 600);
    PV.doneT = p.controls.outroT === undefined && seqOf(p) && seqOf(p).goalAt != null ? seqOf(p).goalAt : presT(p) - (outroT(p) || 0); // read before resume(): the first frame after it re-creates the sequence layer
    if (p.controls.outroT === undefined) seekOutro(p, 0);
    PV.reason = r.reason;
    PV.note = r.done ? (reason === 'completed' && r.reason !== 'completed' ? tx('Bot không hoàn thành mục tiêu trong phiên: đây là kết hết giờ.', 'The bot did not reach the goal: this is the timeout ending.') : '') : tx('Phiên chưa kết thúc sau 600 s mô phỏng.', 'The session did not end within 600 s of simulation.');
    p.resume();
    pvEmit();
    return r;
  },
  playBoth() { const p = PV.p; if (!p) return; PV.mode = 'intro'; PV.both = true; PV.note = ''; p.setLevel(levelFor('intro')); pvEmit(); },
  phaseTime() { const p = PV.p; if (!p) return 0; return PV.mode === 'intro' ? presT(p) : (outroT(p) ?? 0); },
  scrub(t) {
    const p = PV.p; if (!p) return;
    if (PV.mode === 'intro') p.controls.seek(Math.max(0, t));
    else if (PV.doneT !== null) { if (p.controls.outroT === undefined) seekOutro(p, t); else p.controls.seek(PV.doneT + Math.max(0, t)); }
    pvEmit();
  },
};
if (typeof window !== 'undefined') window.__ioPreview = previewApi;

function Preview({ orient, maxH = 520 }) {
  const host = useRef(null);
  const [, bump] = useState(0);
  const W = orient === 'landscape' ? 844 : 390, H = orient === 'landscape' ? 390 : 844;
  const k = Math.max(0.3, Math.min(1, (maxH - 8) / H));
  useEffect(() => {
    let alive = true, raf = 0, lastLevel = null, lastPid = PV.pid, timer = 0;
    const off = () => bump((n) => n + 1);
    PV.listeners.add(off);
    loadAssetsOnce().then(() => {
      if (!alive || !host.current) return;
      const p = createPlayable({ container: host.current, level: levelFor(PV.mode === 'intro' ? 'intro' : PV.mode), bank: assets.bank, env: assets.env,
        options: { orientation: orient, autoplayBot: true, seed: 1, width: W, height: H, audio: false } });
      PV.p = p; if (PV.speed !== 1) p.controls.setSpeed(PV.speed); lastLevel = M.level;
      if (PV.mode === 'intro') p.start(); else previewApi.playOutro(PV.mode);
      pvEmit();
      const tick = () => {
        raf = requestAnimationFrame(tick);
        if (!PV.p) return;
        // instant apply: a store change re-runs the current preview (debounced), keeping a paused playhead
        if (M.level !== lastLevel || PV.pid !== lastPid) {
          lastLevel = M.level; lastPid = PV.pid;
          clearTimeout(timer);
          timer = setTimeout(() => {
            const pl = PV.p; if (!pl) return;
            const wasRunning = pl.controls.running, t = previewApi.phaseTime();
            if (PV.mode === 'intro') { pl.setLevel(levelFor('intro')); if (!wasRunning) { pl.pause(); pl.controls.seek(t); } }
            else { previewApi.playOutro(PV.mode); if (!wasRunning) { pl.pause(); previewApi.scrub(t); } }
            pvEmit();
          }, 250);
        }
        // "both": intro, then fast-forward the game to its end and play the outro
        if (PV.both && PV.mode === 'intro' && presT(PV.p) > 3.2) { PV.both = false; previewApi.playOutro('completed'); }
        // intro-only preview: it is just a viewing, stop when the clips end (no bot play-on)
        if (!PV.loop && PV.end > 0 && PV.mode === 'intro' && !PV.both && PV.p.controls.running && previewApi.phaseTime() > PV.end) { PV.p.pause(); pvEmit(); }
        // film studio loop: back to 0 when the playhead passes the end of the last clip
        if (PV.loop && PV.end > 0 && PV.p.controls.running && !PV.both && previewApi.phaseTime() > PV.end) previewApi.scrub(0);
        bump((n) => (n + 1) % 1e6);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => { alive = false; cancelAnimationFrame(raf); clearTimeout(timer); PV.listeners.delete(off); if (PV.p) { PV.p.destroy(); PV.p = null; } };
  }, [orient]);
  return (
    <div class="io-phone" style={{ width: W * k + 'px', height: H * k + 'px' }}>
      <div ref={host} class="io-phone-in" data-io-preview style={{ width: W + 'px', height: H + 'px', transform: `scale(${k})` }} />
    </div>
  );
}

// ---- presets -----------------------------------------------------------------------------------------------------------
function Thumb({ preset }) {
  const look = preset.look || {};
  const blocks = (preset.intro && preset.intro.scenes) || [];
  const end = Math.max(2, ...blocks.map((b) => (+b.at || 0) + (+b.dur || 0)));
  return (
    <div class="io-thumb" style={{ background: look.bg || 'linear-gradient(160deg,#233,#456)' }}>
      <span class="io-thumb-ic">{look.icon === 'sun' ? '☀' : look.icon === 'timer' ? '⏱' : look.icon === 'unity' ? '◆' : '★'}</span>
      <div class="io-thumb-tl">
        {blocks.filter((b) => b.dur > 0).slice(0, 14).map((b) => (
          <i style={{ left: (100 * b.at) / end + '%', width: Math.max(3, (100 * b.dur) / end) + '%', background: TRACK_COLOR[b.track] || '#fff', top: Object.keys(TRACKS).indexOf(b.track) * 4 + 'px' }} />
        ))}
      </div>
    </div>
  );
}
function PresetPanel({ sel, setSel }) {
  const list = presetList(M.level);
  const [ren, setRen] = useState(null);
  return (
    <aside class="io-presets scroll" data-io-presets>
      <h3>{tx('Kịch bản', 'Presets')}</h3>
      {list.map((x) => (
        <div key={x.id} class={'io-card' + (x.id === sel ? ' sel' : '') + (x.active ? ' active' : '')} data-preset={x.id} onClick={() => setSel(x.id)}>
          <Thumb preset={x.preset} />
          <div class="io-card-b">
            {ren === x.id
              ? <input class="io-ren" autoFocus value={textOf(x.preset.name, lang())} onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => { if (e.key === 'Enter') { renamePreset(x.id, e.currentTarget.value); setRen(null); } if (e.key === 'Escape') setRen(null); }}
                onBlur={(e) => { renamePreset(x.id, e.currentTarget.value); setRen(null); }} />
              : <b>{textOf(x.preset.name, lang())}</b>}
            <small>{x.active ? <em class="io-on">{tx('Đang dùng', 'Active')}</em> : null}{x.modified ? <em class="io-mod">{tx('đã chỉnh', 'edited')}</em> : null}{!x.builtin ? <em class="io-mod">{tx('của bạn', 'yours')}</em> : null}</small>
            <p>{textOf(x.preset.desc, lang())}</p>
            <div class="io-card-a" onClick={(e) => e.stopPropagation()}>
              {!x.active && <button class="btn sm pri" data-act="use" onClick={() => setActive(x.id)}>{tx('Dùng', 'Use')}</button>}
              <button class="btn sm" data-act="dup" title={tx('Nhân bản', 'Duplicate')} onClick={() => { const n = duplicatePreset(x.id); if (n) setSel(n); }}><Icon name="copy" size={13} /></button>
              <button class="btn sm" data-act="ren" title={tx('Đổi tên', 'Rename')} onClick={() => setRen(x.id)}>Aa</button>
              {(x.own) && <button class="btn sm" data-act={x.builtin ? 'reset' : 'del'} title={x.builtin ? tx('Đặt lại về mẫu', 'Reset to preset') : tx('Xóa', 'Delete')}
                onClick={() => { deletePreset(x.id); if (!x.builtin) setSel(M.level.introOutro?.active || 'wake'); }}><Icon name={x.builtin ? 'restart' : 'trash'} size={13} /></button>}
            </div>
          </div>
        </div>
      ))}
    </aside>
  );
}

// greedy lanes: overlapping clips of a track go to separate rows
function pack(items, end) {
  const ends = [];
  return items.slice().sort((x, y) => (+x.b.at || 0) - (+y.b.at || 0)).map((it) => {
    const a = +it.b.at || 0, e = a + Math.max(0.12, Math.min(+it.b.dur || 0, end));
    let lane = ends.findIndex((x) => x <= a + 1e-6);
    if (lane < 0) { lane = ends.length; ends.push(e); } else ends[lane] = e;
    return { ...it, lane };
  });
}

// ---- timeline (film studio: docs/STUDIO_FILM.md; pure maths in ./timeline.js) ----------------------------------------------------
const rid = (k) => k.slice(0, 3) + Math.random().toString(36).slice(2, 7);
// camera pose {focus:[x,z], size} of a three camera (ground hit of its view axis + ortho half height)
function poseFromCamera(cam, orient, prev) {
  cam.updateMatrixWorld(true);
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const t = dir.y < -1e-4 ? -cam.position.y / dir.y : 300;
  const g = cam.position.clone().addScaledVector(dir, t);
  const size = cam.isOrthographicCamera ? (cam.top - cam.bottom) / 2 / (cam.zoom || 1) : t * Math.tan(((cam.fov || 40) * Math.PI) / 360);
  return { ...(prev || {}), [orient]: { focus: [+g.x.toFixed(2), +(-g.z).toFixed(2)], size: +size.toFixed(2) } };
}
const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
function Timeline({ pid, phase, setPhase, selB, setSelB, multi = selB ? [selB] : [], pick = (ids) => setSelB(ids.length === 1 ? ids[0] : null), orient = 'portrait' }) {
  const preset = presetOf(M.level, pid);
  const items = blocksOf(preset, phase);
  const blocks = items.map(({ b }) => b);
  const tracks = Object.keys(TRACKS).filter((t) => (phase === 'intro' ? t !== 'endcard' : t !== 'control'));
  const [S, setS0] = useState(150); // px per second
  const setS = (f) => setS0((z) => clampZoom(typeof f === 'function' ? f(z) : f));
  const [snapOn, setSnapOn] = useState(true);
  const [pmenu, setPmenu] = useState(false);
  const total = totalDuration(blocks);
  const end = Math.max(3, total + 0.6);
  PV.end = total + 0.4;
  const ph = previewApi.phaseTime();
  const [menu, setMenu] = useState(null);
  const [mq, setMq] = useState(null); // marquee rect (client px)
  const root = useRef(null);
  const body = useRef(null);
  const ids = multi.filter((id) => blocks.some((b) => b.id === id));
  const idsRef = useRef(ids); idsRef.current = ids;
  const live = useRef({}); live.current = { S, snapOn, ph, pid, phase, blocks, end };
  const snapOpts = (ev, moving) => ({ on: live.current.snapOn && !(ev && ev.altKey), points: snapPoints(live.current.blocks, moving, live.current.ph) });
  const syncHandover = (p, blk) => { if (blk.kind === 'handover' && p.intro) p.intro.handover = blk.at; };
  const startDrag = (e, b, mode) => {
    e.preventDefault(); e.stopPropagation();
    if (mode === 'move' && (e.shiftKey || e.ctrlKey || e.metaKey)) { pick(toggleId(ids, b.id)); return; }
    const group = mode === 'move' && ids.length > 1 && ids.includes(b.id);
    if (!group) pick([b.id]);
    const moving = group ? ids : [b.id], x0 = e.clientX, b0 = { ...b }, all0 = blocks.map((x) => ({ ...x }));
    const d = dragPreset(pid, mode === 'move' ? 'Dời khối' : 'Đổi thời lượng khối');
    let moved = false;
    const mv = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      const dt = (ev.clientX - x0) / live.current.S;
      if (mode === 'move') {
        const to = moveClips(all0, moving, dt, { snap: snapOpts(ev, moving), anchor: b.id });
        d.update((p) => { for (const blk of listOf(p, phase)) if (blk.id in to) { blk.at = to[blk.id]; syncHandover(p, blk); } });
      } else {
        const edge = mode === 'resize-l' ? 'start' : 'end';
        const r = resizeClip(b0, edge, (edge === 'end' ? startOf(b0) + (+b0.dur || 0) : startOf(b0)) + dt, { snap: snapOpts(ev, [b.id]) });
        d.update((p) => { const blk = listOf(p, phase).find((x) => x.id === b.id); if (blk) { blk.dur = r.dur; if (edge === 'start') blk.at = r.at; } });
      }
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (moved) d.end(); else { d.cancel(); if (group) pick([b.id]); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // rubber band on empty timeline area: plain = replace selection, Shift/Ctrl/Cmd = add; a click without drag clears
  const startMarquee = (e) => {
    if (e.button !== 0 || e.target.closest('.io-clip, .io-th, .io-ruler, button')) return;
    const x0 = e.clientX, y0 = e.clientY, add0 = e.shiftKey || e.ctrlKey || e.metaKey, base = add0 ? idsRef.current : [];
    let moved = false;
    const rect = (ev) => ({ left: Math.min(x0, ev.clientX), right: Math.max(x0, ev.clientX), top: Math.min(y0, ev.clientY), bottom: Math.max(y0, ev.clientY) });
    const hit = (r) => [...root.current.querySelectorAll('[data-block]')].filter((el) => rectsHit(r, el.getBoundingClientRect())).map((el) => el.dataset.block);
    const mv = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
      moved = true; const r = rect(ev); setMq(r); pick([...new Set([...base, ...hit(r)])]);
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setMq(null); if (!moved && !add0) pick([]); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // ---- edit actions (each = one store commit = one undo step) ----
  const at0 = () => Math.round(Math.min(live.current.ph, live.current.end) * 100) / 100;
  const add = (kind) => {
    const b = newBlock(kind, at0(), phase);
    editPreset(pid, 'Thêm khối', (p) => { listOf(p, phase).push(b); if (kind === 'handover' && p.intro) p.intro.handover = b.at; });
    setSelB(b.id); setMenu(null);
  };
  const addFilm = (key) => {
    const fp = FILM_PRESETS[key], t0 = at0(), nb = fp.blocks.map((x) => ({ id: rid(x.kind), track: KIND_TRACK[x.kind], ...clone(x), at: +(t0 + x.at).toFixed(2), ...(phase !== 'intro' ? { when: phase } : {}) }));
    editPreset(pid, 'Thêm khối mẫu: ' + fp.en, (p) => { listOf(p, phase).push(...nb); });
    pick(nb.map((x) => x.id)); setPmenu(false);
  };
  const split = () => {
    const t = at0(), cur = idsRef.current, targets = cur.length ? blocks.filter((b) => cur.includes(b.id)) : clipsAt(blocks, t), made = [];
    if (!targets.length) return;
    editPreset(pid, 'Cắt khối', (p) => {
      const l = listOf(p, phase);
      for (const b of targets) { const i = l.findIndex((x) => x.id === b.id); const r = i < 0 ? null : splitClip(l[i], t, rid(b.kind)); if (r) { l[i] = r[0]; l.splice(i + 1, 0, r[1]); made.push(r[1].id); } }
    });
    if (made.length) pick([...cur, ...made]);
  };
  const nudge = (dir, big) => {
    const cur = idsRef.current;
    if (!cur.length) { PV.p && PV.p.pause(); previewApi.scrub(Math.max(0, live.current.ph + dir * (big ? 0.5 : FRAME))); return; }
    const to = moveClips(blocks, cur, dir * (big ? 0.5 : STEP));
    editPreset(pid, 'Dời khối', (p) => { for (const blk of listOf(p, phase)) if (blk.id in to) { blk.at = to[blk.id]; syncHandover(p, blk); } }, `io:${pid}:nudge`);
  };
  const captureKey = () => {
    const cam = window.__vp && window.__vp.camera;
    if (!cam) { M.toast('err', tx('Mở không gian Cảnh (Scene) trước để lấy camera viewport', 'Open the Scene workspace first to capture its viewport camera')); return; }
    const b = { ...newBlock('pose', at0(), phase), pose: poseFromCamera(cam, orient) };
    editPreset(pid, 'Lấy camera viewport làm key', (p) => { listOf(p, phase).push(b); });
    setSelB(b.id);
  };
  const togglePlay = () => { const p = PV.p; if (!p) return; p.controls.running ? p.pause() : p.resume(); pvEmit(); };
  // keys (only while this timeline is visible and no field has focus)
  useEffect(() => {
    const onKey = (e) => {
      const el = root.current, t = e.target;
      if (!el || !el.offsetParent || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || (t && t.isContentEditable)) return;
      const cur = idsRef.current, mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 'a') { e.preventDefault(); pick(blocksOf(presetOf(M.level, pid), phase).map(({ b }) => b.id)); }
      else if (!mod && (e.key === 'Delete' || e.key === 'Backspace') && cur.length) { e.preventDefault(); delBlocks(pid, phase, cur); pick([]); }
      else if (mod && k === 'd' && cur.length) { e.preventDefault(); pick(dupBlocks(pid, phase, cur)); }
      else if (mod) return;
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (k === 's') { e.preventDefault(); split(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); nudge(e.key === 'ArrowLeft' ? -1 : 1, e.shiftKey); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setS((z) => z * 1.25); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setS((z) => z / 1.25); }
      else if (e.key === 'Home') { e.preventDefault(); PV.p && PV.p.pause(); previewApi.scrub(0); }
      else if (k === 'n') { e.preventDefault(); setSnapOn((v) => !v); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [pid, phase]);
  // playhead scrubbing: press / drag on the ruler
  const scrubDrag = (e) => {
    e.preventDefault();
    const lane = e.currentTarget;
    const go = (ev) => { const r = lane.getBoundingClientRect(); PV.p && PV.p.pause(); previewApi.scrub(Math.max(0, (ev.clientX - r.left) / live.current.S)); };
    go(e);
    const up = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', go); window.addEventListener('pointerup', up);
  };
  // ctrl + wheel = zoom around the pointer
  const onWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const bd = body.current, r = bd.getBoundingClientRect(), t = (bd.scrollLeft + e.clientX - r.left - 140) / S, z = clampZoom(S * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    setS0(z); requestAnimationFrame(() => { bd.scrollLeft = t * z - (e.clientX - r.left - 140); });
  };
  const { major, ticks } = rulerTicks(S, end);
  const running = PV.p && PV.p.controls.running;
  const issues = validate(blocks, phase, { handover: phase === 'intro' ? preset?.intro?.handover ?? null : null });
  return (
    <section class="io-tl" data-io-timeline ref={root}>
      <div class="io-tl-top">
        <div class="seg" role="tablist">
          {PHASES.map(([id, vi, en]) => <button key={id} role="tab" class={'btn sm' + (phase === id ? ' on' : '')} data-phase={id} onClick={() => setPhase(id)}>{tx(vi, en)}</button>)}
        </div>
        <span class="io-tl-t" data-tl-time title={tx('Thời điểm hiện tại / tổng thời lượng', 'Playhead / total duration')}>{fmt(ph)} / {fmt(total)} s</span>
        <div class="seg">
          <button class="btn sm" data-tl="play" title={tx('Phát / dừng (Space)', 'Play / pause (Space)')} onClick={togglePlay}>{running ? '❚❚' : '▶'}</button>
          <button class="btn sm" data-tl="back" title={tx('Lùi 1 khung (←)', 'Step back 1 frame (←)')} onClick={() => { PV.p && PV.p.pause(); previewApi.scrub(Math.max(0, ph - FRAME)); }}>⏮</button>
          <button class="btn sm" data-tl="fwd" title={tx('Tiến 1 khung', 'Step forward 1 frame')} onClick={() => { PV.p && PV.p.pause(); previewApi.scrub(ph + FRAME); }}>⏭</button>
          <button class={'btn sm' + (PV.loop ? ' on' : '')} data-tl="loop" title={tx('Lặp lại', 'Loop')} onClick={() => { PV.loop = !PV.loop; pvEmit(); }}>⟲</button>
          <select class="io-speed" data-tl="speed" title={tx('Tốc độ phát', 'Playback speed')} value={PV.speed} onChange={(e) => { PV.speed = +e.currentTarget.value; PV.p && PV.p.controls.setSpeed(PV.speed); pvEmit(); }}>
            {SPEEDS.map((v) => <option key={v} value={v}>{v}x</option>)}
          </select>
        </div>
        <div class="seg">
          <button class="btn sm" data-tl="split" title={tx('Cắt clip tại đầu phát (S)', 'Split at the playhead (S)')} onClick={split}>✂</button>
          <button class="btn sm" data-tl="dup" disabled={!ids.length} title="Ctrl+D" onClick={() => ids.length && pick(dupBlocks(pid, phase, ids))}><Icon name="copy" size={12} /></button>
          <button class="btn sm danger" data-tl="del" disabled={!ids.length} title="Delete" onClick={() => { delBlocks(pid, phase, ids); pick([]); }}><Icon name="trash" size={12} /></button>
          <button class={'btn sm' + (snapOn ? ' on' : '')} data-tl="snap" title={tx('Bắt dính vào thước, clip khác và đầu phát (N; giữ Alt để tắt tạm)', 'Snap to ruler, other clips and playhead (N; hold Alt to bypass)')} onClick={() => setSnapOn(!snapOn)}>🧲</button>
        </div>
        <button class="btn sm" data-tl="capture" title={tx('Lấy camera của khung nhìn Cảnh làm key camera tại đầu phát', 'Grab the Scene viewport camera as a camera key at the playhead')} onClick={captureKey}>📷 {tx('Lấy viewport làm key', 'Capture viewport as key')}</button>
        <span class="io-pm"><button class="btn sm" data-tl="presets" onClick={() => setPmenu(!pmenu)}>✦ {tx('Khối mẫu', 'Templates')}</button>
          {pmenu && <span class="io-menu io-menu-p">{Object.entries(FILM_PRESETS).map(([k, f]) => <button key={k} class="btn xs" data-film={k} onClick={() => addFilm(k)}>{tx(f.vi, f.en)}</button>)}</span>}</span>
        <span class="io-zoom"><button class="btn xs" data-tl="zout" title="-" onClick={() => setS((z) => z / 1.25)}>−</button>
          <input type="range" min="40" max="600" value={S} title={tx('Thu phóng (+/-, Ctrl+lăn chuột)', 'Zoom (+/-, Ctrl+wheel)')} onInput={(e) => setS(+e.currentTarget.value)} />
          <button class="btn xs" data-tl="zin" title="+" onClick={() => setS((z) => z * 1.25)}>+</button>
          <button class="btn xs" data-tl="fit" title={tx('Vừa khung', 'Fit')} onClick={() => { const w = (body.current ? body.current.clientWidth : 800) - 160; setS(w / end); }}>⤢</button></span>
      </div>
      <div class="io-tl-body scroll" ref={body} onWheel={onWheel}>
        <div class="io-tl-grid" style={{ width: end * S + 150 + 'px' }} onPointerDown={startMarquee}>
          <div class="io-row io-ruler">
            <span class="io-th" />
            <div class="io-lane" data-io-ruler onPointerDown={scrubDrag}>
              {ticks.map((k) => <i key={k.t} style={{ left: k.t * S + 'px' }} class={k.major ? 'maj' : ''}>{k.major ? +k.t.toFixed(2) + 's' : ''}</i>)}
              <b class="io-head io-head-top" style={{ left: ph * S + 'px' }} />
            </div>
          </div>
          {tracks.map((tr) => { const lanes = pack(items.filter(({ b }) => (b.track || '') === tr), end); const nl = Math.max(1, ...lanes.map((x) => x.lane + 1)); return (
            <div class="io-row" key={tr} data-track={tr} style={{ height: nl * 22 + 4 + 'px' }}>
              <span class="io-th" style={{ borderColor: TRACK_COLOR[tr] }}>
                {tx(TRACK_NAME[tr][0], TRACK_NAME[tr][1])}
                <button class="btn xs" data-add={tr} title={tx('Thêm khối', 'Add block')} onClick={() => setMenu(menu === tr ? null : tr)}><Icon name="plus" size={11} /></button>
                {menu === tr && <span class="io-menu">{TRACKS[tr].map((k) => <button key={k} class="btn xs" data-kind={k} onClick={() => add(k)}>{kn(k)}</button>)}</span>}
              </span>
              <div class="io-lane" style={{ backgroundSize: major * S + 'px 100%' }}>
                {lanes.map(({ b, lane }) => {
                  const inst = isInstant(b);
                  const w = inst ? 14 : Math.max(10, Math.min(+b.dur, end) * S);
                  return (
                    <div key={b.id} class={'io-clip' + (inst ? ' inst' : '') + (ids.includes(b.id) ? ' sel' : '')} data-block={b.id} title={kn(b.kind) + ' · ' + fmt(startOf(b)) + 's' + (inst ? '' : ' → ' + fmt(endOf(b)) + 's')}
                      style={{ left: (+b.at || 0) * S - (inst ? 7 : 0) + 'px', top: lane * 22 + 3 + 'px', width: w + 'px', background: TRACK_COLOR[tr] }}
                      onPointerDown={(e) => startDrag(e, b, 'move')}>
                      {!inst && <em class="io-rs io-rl" data-resize-l={b.id} onPointerDown={(e) => startDrag(e, b, 'resize-l')} />}
                      {!inst && <span>{kn(b.kind)}{b.kind === 'caption' ? ': ' + textOf(b.text, lang()) : b.target ? ': ' + b.target : b.action ? ': ' + b.action : ''}</span>}
                      {!inst && <em class="io-rs" data-resize={b.id} onPointerDown={(e) => startDrag(e, b, 'resize')} />}
                    </div>
                  );
                })}
                <b class="io-head" style={{ left: ph * S + 'px' }} />
              </div>
            </div>
          ); })}
        </div>
      </div>
      <div class="io-tl-foot" data-tl-issues={issues.length}>
        {issues.length ? <><b class={issues.some((i) => i.severity === 'error') ? 'bad' : 'warntx'}>{issues.length} {tx('cảnh báo', 'issues')}</b>
          {issues.slice(0, 4).map((i, n) => <button key={n} class={'btn xs ' + (i.severity === 'error' ? 'bad' : 'warntx')} data-code={i.code} onClick={() => i.id && pick([i.id])}>{tx(i.vi, i.en)}</button>)}</> : <span class="good">{tx('Timeline ổn', 'Timeline OK')}</span>}
        <span class="io-keys">Space ▶ · S ✂ · ←/→ · Ctrl+D · Del · +/- · N</span>
      </div>
      {mq && <div class="io-marquee" style={{ left: mq.left + 'px', top: mq.top + 'px', width: mq.right - mq.left + 'px', height: mq.bottom - mq.top + 'px' }} />}
    </section>
  );
}
// delete / duplicate several clips at once (one store commit = one undo step)
function delBlocks(pid, phase, ids) { editPreset(pid, 'Xóa khối', (p) => removeBlocks(p, phase, ids)); }
function dupBlocks(pid, phase, ids) {
  const nids = [];
  editPreset(pid, 'Nhân bản khối', (p) => {
    for (const b of listOf(p, phase).filter((x) => ids.includes(x.id))) { const nb = { ...clone(b), id: b.id + '_' + Math.random().toString(36).slice(2, 5), at: +((+b.at || 0) + 0.2).toFixed(2) }; nids.push(nb.id); listOf(p, phase).push(nb); }
  });
  return nids;
}

// ---- inspector ---------------------------------------------------------------------------------------------------------
function useBlock(pid, phase, id) {
  const preset = presetOf(M.level, pid);
  const all = phase === 'intro' ? (preset?.intro?.scenes || []) : (preset?.outro?.scenes || []);
  return all.find((b) => b.id === id) || null;
}
function Inspector({ pid, phase, selB, setSelB, orient, multi = [], pick = () => {} }) {
  const b = useBlock(pid, phase, selB);
  const preset = presetOf(M.level, pid);
  if (!preset) return null;
  if (multi.length > 1) {
    const ids = multi.filter((id) => ((phase === 'intro' ? preset.intro?.scenes : preset.outro?.scenes) || []).some((x) => x.id === id));
    const shift = (d) => editPreset(pid, 'Dời khối', (p) => {
      const l = listOf(p, phase).filter((x) => ids.includes(x.id)); if (!l.length) return;
      d = Math.max(d, -Math.min(...l.map((x) => +x.at || 0)));
      for (const x of l) { x.at = +((+x.at || 0) + d).toFixed(2); if (x.kind === 'handover' && p.intro) p.intro.handover = x.at; }
    });
    return (
      <aside class="io-insp scroll" data-io-inspector data-multi={ids.length}>
        <h3>{ids.length} {tx('clip đã chọn', 'clips selected')}</h3>
        <p class="small">{tx('Kéo một clip để dời cả nhóm. Shift/Ctrl+bấm để thêm/bớt, Ctrl+A chọn hết, Delete xóa, Ctrl+D nhân bản.', 'Drag any clip to move the whole group. Shift/Ctrl+click to add/remove, Ctrl+A selects all, Delete removes, Ctrl+D duplicates.')}</p>
        <label class="io-f"><span>{tx('Dời tất cả (s)', 'Shift all (s)')}</span>
          <input type="number" step="0.05" value="0" data-num="groupShift" onChange={(e) => { const n = +e.currentTarget.value; e.currentTarget.value = '0'; if (Number.isFinite(n) && n) shift(n); }} /></label>
        <div class="io-row2 io-del">
          <button class="btn sm" data-act="dupblock" onClick={() => pick(dupBlocks(pid, phase, ids))}><Icon name="copy" size={13} /> {tx('Nhân bản', 'Duplicate')}</button>
          <button class="btn sm danger" data-act="delblock" onClick={() => { delBlocks(pid, phase, ids); pick([]); }}><Icon name="trash" size={13} /> {tx('Xóa khối', 'Delete block')}</button>
        </div>
      </aside>
    );
  }
  const firstCamId = ((preset.intro && preset.intro.scenes) || []).map((x, i) => [x, i]).filter(([x]) => x.track === 'camera' && ['shot', 'pose', 'point', 'follow', 'gameplay'].includes(x.kind)).sort((u, v) => (+u[0].at || 0) - (+v[0].at || 0) || u[1] - v[1]).map(([x]) => x.id)[0];
  if (!b && preset.fx) return <FxParams pid={pid} preset={preset} />; // OUTROFX: parametric presets edit their parameters
  const set = (k, v, label = 'Sửa khối') => editPreset(pid, label, (p) => {
    const blk = listOf(p, phase).find((x) => x.id === selB);
    if (!blk) return;
    if (v === undefined) delete blk[k]; else blk[k] = v;
    if (k === 'text') delete blk.textNoGoal; // an authored text replaces the preset's no-goal wording
    if (blk.kind === 'handover' && k === 'at' && p.intro) p.intro.handover = v;
  }, `io:${pid}:${selB}:${k}`);
  const num = (k, label, min, max, step, def) => (
    <label class="io-f"><span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={b[k] ?? def} data-field={k} onInput={(e) => set(k, +e.currentTarget.value)} />
      <input type="number" min={min} max={max} step={step} value={b[k] ?? def} data-num={k} onChange={(e) => { const n = +e.currentTarget.value; if (Number.isFinite(n)) set(k, n); }} />
    </label>
  );
  const sel = (k, label, opts, def, names) => (
    <label class="io-f"><span>{label}</span>
      <select data-field={k} value={b[k] ?? def} onChange={(e) => set(k, e.currentTarget.value)}>
        {opts.map((o) => <option key={o} value={o}>{names && names[o] ? tx(names[o][0], names[o][1]) : o}</option>)}
      </select>
    </label>
  );
  const color = (k, label, def) => (
    <label class="io-f"><span>{label}</span><input type="color" data-field={k} value={b[k] || def} onInput={(e) => set(k, e.currentTarget.value)} /></label>
  );
  const textPair = (k, label) => (
    <div class="io-f col"><span>{label}</span>
      {['vi', 'en'].map((l) => (
        <label class="io-tx" key={l}><em>{l === 'vi' ? 'Tiếng Việt' : 'English'}</em>
          <textarea rows="2" data-text={k + '.' + l} value={textOf(b[k], l)} onInput={(e) => set(k, { ...(typeof b[k] === 'object' && b[k] ? b[k] : {}), [l]: e.currentTarget.value })} /></label>
      ))}
    </div>
  );
  if (!b) {
    return (
      <aside class="io-insp scroll" data-io-inspector>
        <h3>{textOf(preset.name, lang())}</h3>
        <p class="small">{tx('Chọn một khối trên dòng thời gian để chỉnh. Kéo khối để đổi thời điểm, kéo mép phải để đổi thời lượng, bấm + để thêm khối.', 'Pick a block on the timeline to edit it. Drag a block to retime it, drag its right edge to resize, press + to add a block.')}</p>
        <EndcardStrings pid={pid} preset={preset} />
        <Checks pid={pid} phase={phase} pick={pick} />
      </aside>
    );
  }
  const capture = (src) => {
    const cam = src === 'scene' ? (window.__vp && window.__vp.camera) : (PV.p && PV.p.camera);
    if (!cam) { M.toast('err', tx('Không có camera để lấy', 'No camera to capture')); return; }
    const pose = poseFromCamera(cam, orient, b.pose);
    set('pose', pose, 'Lấy tư thế camera');
  };
  const acts = ACTIONS[b.kind];
  const clips = b.kind === 'logger' && PV.p && PV.p.game.world && PV.p.game.world.loggerView ? PV.p.game.world.loggerView.clipNames() : ['Idle', 'Walking', 'Chopping', 'CarryWalking', 'CarryIdle'];
  const P = b.pose && (b.pose[orient] || b.pose.portrait);
  const AIR = M.level && M.level.gameplay === 'airport';
  return (
    <aside class="io-insp scroll" data-io-inspector data-sel={b.id}>
      <h3 style={{ borderColor: TRACK_COLOR[b.track] }}>{kn(b.kind)} <small>{b.id}</small></h3>
      {num('at', tx('Bắt đầu (s)', 'Start (s)'), 0, 8, 0.05, 0)}
      {!['handover', 'endcard', 'sfx'].includes(b.kind) && num('dur', tx('Thời lượng (s)', 'Duration (s)'), 0.05, 6, 0.05, 1)}
      {phase !== 'intro' && sel('when', tx('Áp dụng cho', 'Applies to'), ['completed', 'timeout', 'any'], phase, { completed: ['Hoàn thành', 'Completed'], timeout: ['Hết giờ', 'Timeout'], any: ['Cả hai', 'Both'] })}
      {b.track === 'camera' && !['shot', 'pose', 'point', 'follow', 'gameplay'].includes(b.kind) ? null : b.track === 'camera' && (
        <div class="io-f col io-ease" data-ease-picker title={tx('Đường cong tốc độ của chuyển cảnh: trục ngang = thời gian, trục dọc = quãng đường', 'Speed curve of the move: x = time, y = progress')}>
          <span>{tx('Kiểu chuyển động', 'Easing')}</span>
          <div class="io-ease-g">{EASE_IDS.map((id) => (
            <button key={id} class={'io-ease-b' + ((b.ease || 'inOutCubic') === id ? ' on' : '')} data-ease={id} title={id} onClick={() => set('ease', id)}>
              <svg width="56" height="32" viewBox="0 0 56 32"><path d={easePath(id)} fill="none" stroke="currentColor" stroke-width="1.6" /></svg><small>{id}</small></button>
          ))}</div>
        </div>
      )}
      {phase === 'intro' && b.track === 'camera' && b.id === firstCamId && num('moveAt', tx('Bắt đầu chuyển cảnh', 'Transition start'), 0, 8, 0.05, b.at ?? 0)}
      {['shot', 'pose', 'point', 'follow'].includes(b.kind) && num('blend', tx('Thời gian chuyển cảnh (s)', 'Transition (s)'), 0, 3, 0.05, 0.4)}
      {['shot', 'pose', 'point', 'follow'].includes(b.kind) && (
        <label class="io-f" title={tx('Thời gian giữ nguyên khung sau khi chuyển xong = thời lượng − chuyển cảnh. Sửa ở đây sẽ đổi thời lượng.', 'Time the camera rests after the move = duration − transition. Editing it changes the duration.')}><span>{tx('Giữ khung (s)', 'Hold (s)')}</span>
          <input type="number" min="0" step="0.05" data-num="hold" value={+Math.max(0, (+b.dur || 0) - (b.blend ?? 0.4)).toFixed(2)} onChange={(e) => { const n = +e.currentTarget.value; if (Number.isFinite(n) && n >= 0) set('dur', +((b.blend ?? 0.4) + n).toFixed(2)); }} /><i /></label>
      )}
      {b.kind === 'shot' && <>{sel('target', tx('Khung vào', 'Frame'), TARGETS, 'yard', TARGET_NAME)}{num('zoom', tx('Thu phóng (<1 gần hơn)', 'Zoom (<1 closer)'), 0.4, 2, 0.05, 1)}{num('drift', tx('Trôi (đẩy vào/ra)', 'Drift (push in/out)'), -0.4, 0.4, 0.01, 0)}{num('minSize', tx('Cỡ tối thiểu (m)', 'Min size (m)'), 3, 40, 0.5, 7)}</>}
      {AIR && b.kind === 'pose' && <AirPose b={b} set={set} />}
      {AIR && b.kind === 'follow' && <>{num('fov', tx('Góc nhìn FOV (°)', 'Field of view (°)'), 5, 90, 0.5, 11)}
        <label class="io-f"><span>{tx('Dừng bám khi máy bay đỗ', 'Stop when the plane parks')}</span><input type="checkbox" data-field="untilPark" checked={b.untilPark !== false} onChange={(e) => set('untilPark', e.currentTarget.checked)} /></label>
        <p class="small">{tx('Camera bám máy bay đầu tiên đang vào (như PAIntroCamera của Unity), lệch theo camera bắt đầu của Map4.', 'The camera follows the first entering plane (Unity PAIntroCamera), offset from the Map4 start camera.')}</p></>}
      {!AIR && b.kind === 'pose' && (
        <div class="io-f col"><span>{tx('Tư thế', 'Pose')} ({orient === 'portrait' ? tx('dọc', 'portrait') : tx('ngang', 'landscape')})</span>
          <small>{P ? `x ${P.focus[0]}, z ${P.focus[1]}, ${tx('cỡ', 'size')} ${P.size}` : tx('chưa có: lấy từ camera', 'none yet: capture a camera')}</small>
          <div class="io-row2"><button class="btn sm" data-act="cap-preview" onClick={() => capture('preview')}>{tx('Lấy camera xem trước', 'Capture preview camera')}</button>
            <button class="btn sm" data-act="cap-scene" disabled={!window.__vp} onClick={() => capture('scene')}>{tx('Lấy camera Cảnh', 'Capture Scene camera')}</button></div>
          {P && [[0, 'X'], [1, 'Z']].map(([i, n]) => <label class="io-f" key={n}><span>{tx('Vị trí camera ', 'Camera ')}{n}</span><input type="number" step="0.5" data-num={'poseFocus' + n} value={P.focus[i]} onChange={(e) => { const v = +e.currentTarget.value; if (!Number.isFinite(v)) return; const f = [...P.focus]; f[i] = v; set('pose', { ...b.pose, [orient]: { ...P, focus: f, size: P.size } }); }} /></label>)}
          {P && <label class="io-f"><span>{tx('Cỡ ortho', 'Ortho size')}</span><input type="number" step="0.5" data-num="poseSize" value={P.size} onChange={(e) => set('pose', { ...b.pose, [orient]: { ...P, focus: [...P.focus], size: +e.currentTarget.value } })} /></label>}
        </div>
      )}
      {!AIR && b.kind === 'point' && <>{sel('point', tx('Điểm', 'Point'), ['outro', 'introStart'], 'outro', { outro: ['outroPoint (Unity)', 'outroPoint (Unity)'], introStart: ['introStartPoint (Unity)', 'introStartPoint (Unity)'] })}{num('size', tx('Cỡ ortho', 'Ortho size'), 4, 80, 0.5, 20)}</>}
      {!AIR && b.kind === 'follow' && <>{sel('target', tx('Bám theo', 'Follow'), ['truck', 'logger', 'forklift', 'sawmill'], 'truck', TARGET_NAME)}{num('size', tx('Cỡ ortho', 'Ortho size'), 4, 80, 0.5, 14)}</>}
      {['shake', 'punch'].includes(b.kind) && <>{num('amp', tx('Biên độ', 'Amplitude'), 0, 2, 0.05, 0.5)}{b.kind === 'shake' && num('freq', tx('Tần số', 'Frequency'), 2, 40, 1, 18)}</>}
      {b.track === 'text' && <>
        {b.kind === 'caption' ? textPair('text', tx('Nội dung ({goal} {time} {cash} {earned})', 'Text ({goal} {time} {cash} {earned})')) : <>{num('from', tx('Đếm từ', 'Count from'), 1, 9, 1, 3)}{textPair('go', tx('Chữ cuối', 'Last word'))}</>}
        {num('size', tx('Cỡ chữ (px @390)', 'Font size (px @390)'), 12, 80, 1, 34)}
        {color('color', tx('Màu chữ', 'Text colour'), '#ffffff')}
        {color('stroke', tx('Màu viền', 'Outline colour'), '#3a1d00')}
        {b.kind === 'caption' && sel('bg', tx('Nền', 'Background'), CAPTION_BGS, 'none', { none: ['Không', 'None'], pill: ['Viên thuốc', 'Pill'], board: ['Bảng gỗ', 'Wood board'], burst: ['Nổ vàng', 'Burst'], ribbon: ['Ruy băng', 'Ribbon'] })}
        {sel('anim', tx('Xuất hiện', 'Animation'), CAPTION_ANIMS, 'pop', { pop: ['Bật ra', 'Pop'], stamp: ['Đóng dấu', 'Stamp'], slide: ['Trượt lên', 'Slide'], drop: ['Rơi xuống', 'Drop'], type: ['Gõ chữ', 'Type'], wobble: ['Lắc lư', 'Wobble'], fade: ['Hiện dần', 'Fade'] })}
        {sel('pos', tx('Vị trí', 'Position'), ['top', 'center', 'bottom', 'target'], Array.isArray(b.pos) || typeof b.pos === 'object' ? 'center' : 'top', { top: ['Trên', 'Top'], center: ['Giữa', 'Centre'], bottom: ['Dưới', 'Bottom'], target: ['Trên đối tượng', 'Above target'] })}
        {b.pos === 'target' && sel('target', tx('Đối tượng', 'Target'), TARGETS, 'first', TARGET_NAME)}
      </>}
      {b.track === 'actor' && <>
        {sel('action', tx('Hành động', 'Action'), acts, acts[0], ACTION_NAME)}
        {b.action === 'clip' && sel('clip', tx('Hoạt ảnh', 'Clip'), clips, 'Chopping')}
        {['hop', 'cheer', 'honk', 'pulse', 'wake'].includes(b.action || acts[0]) && num('times', tx('Số lần', 'Times'), 1, 8, 1, 2)}
        {['hop', 'cheer'].includes(b.action || acts[0]) && num('height', tx('Độ cao (m)', 'Height (m)'), 0.2, 4, 0.1, 1.2)}
        {['spin', 'cheer'].includes(b.action) && num('turns', tx('Số vòng', 'Turns'), 0.25, 4, 0.25, 1)}
        {b.action === 'driveBy' && num('distance', tx('Quãng đường (m)', 'Distance (m)'), 5, 120, 1, 40)}
        {b.kind === 'machine' && sel('target', tx('Máy nào', 'Which'), ['all', 'unlocked', 'first'], 'unlocked', { all: ['Tất cả', 'All'], unlocked: ['Đã mở', 'Unlocked'], first: ['Máy đầu tiên', 'First'] })}
        {(b.kind === 'machine') && num('stagger', tx('Lệch nhịp (s)', 'Stagger (s)'), 0, 0.5, 0.01, 0.1)}
      </>}
      {b.track === 'vfx' && <>
        {['confetti', 'coinRain', 'sawdust', 'speedlines'].includes(b.kind) && num('count', tx('Số hạt', 'Count'), 4, b.kind === 'confetti' ? 140 : 60, 1, 40)}
        {b.kind === 'coinRain' && num('scale', tx('Cỡ tiền (x)', 'Cash size (x)'), 0.5, 4, 0.1, 1)}
        {['spotlight', 'vignette', 'tint', 'flash', 'speedlines'].includes(b.kind) && num('strength', tx('Cường độ', 'Strength'), 0, 1, 0.05, 0.5)}
        {b.kind === 'spotlight' && num('radius', tx('Bán kính (px)', 'Radius (px)'), 30, 240, 1, 90)}
        {['spotlight', 'vignette', 'tint', 'flash', 'zzz', 'pointer', 'speedlines'].includes(b.kind) && color('color', tx('Màu', 'Colour'), b.kind === 'tint' ? '#ff9a3c' : b.kind === 'flash' || b.kind === 'pointer' ? '#ffffff' : '#0a1430')}
        {b.kind === 'tint' && sel('blend', tx('Cách trộn', 'Blend'), ['soft-light', 'multiply', 'overlay', 'screen', 'color'], 'soft-light')}
        {b.kind === 'confetti' && sel('origin', tx('Bắn từ', 'Origin'), ['corners', 'top', 'target'], 'corners', { corners: ['Hai góc dưới', 'Lower corners'], top: ['Trên xuống', 'From the top'], target: ['Đối tượng', 'Target'] })}
        {['spotlight', 'sawdust', 'pointer', 'zzz'].includes(b.kind) && sel('target', tx('Đối tượng', 'Target'), TARGETS, b.kind === 'zzz' ? 'logger' : 'first', TARGET_NAME)}
        {b.kind === 'funfx' && sel('fx', tx('Hiệu ứng', 'Effect'), ['clouds', 'sunrays', 'sparkle', 'confetti', 'coins', 'stars', 'fireworks'], 'confetti')}
        {b.kind === 'funfx' && num('count', tx('Số lượng', 'Count'), 1, 140, 1, 40)}
        {b.kind === 'stars' && sel('count', tx('Số sao', 'Stars'), ['auto', '1', '2', '3'], 'auto', { auto: ['Tự động (theo kết quả)', 'Auto (from the result)'] })}
      </>}
      {b.kind === 'sfx' && <>
        {sel('event', tx('Sự kiện âm thanh', 'Sound event'), AUDIO_EVENTS.map((e) => e.id), 'unlock', Object.fromEntries(AUDIO_EVENTS.map((e) => [e.id, [e.label.vi, e.label.en]])))}
        {sel('clip', tx('Clip (trống = theo sự kiện)', 'Clip (empty = the event\'s)'), ['', ...catalog.clips.map((c) => c.id)], '', Object.fromEntries(catalog.clips.map((c) => [c.id, [c.name.vi, c.name.en]])))}
        {num('volume', tx('Âm lượng', 'Volume'), 0, 1.5, 0.05, 1)}
        <button class="btn sm" data-act="listen" onClick={() => { const a = PV.p && PV.p.audio; if (!a) return; a.unlock(); a.resume && a.resume(); if (b.clip && a.hasClip(b.clip)) a.playClip(b.clip, { volume: b.volume ?? 1 }); else a.trigger(b.event || 'unlock'); }}><Icon name="sound" size={13} /> {tx('Nghe thử', 'Listen')}</button>
      </>}
      {b.kind === 'handover' && <p class="small">{tx('Từ lúc này người chơi điều khiển: bàn tay hướng dẫn hiện ra và camera về khung chơi (có thể vẫn đang lướt). Chạm sớm hơn sẽ bỏ qua phần mở đầu.', 'From here the player is in control: the tutorial hand shows and the camera returns to gameplay (it may still be easing). An earlier tap skips the intro.')}</p>}
      {b.kind === 'handover' && phase === 'intro' && <label class="io-f"><span>{tx('Chạm để bỏ qua Intro', 'Tap to skip the intro')}</span><input type="checkbox" data-field="skippable" checked={!!preset.intro?.skippable} onChange={(e) => { const on = e.currentTarget.checked; editPreset(pid, 'Cho phép bỏ qua Intro', (p) => { if (p.intro) p.intro.skippable = on; }, `io:${pid}:skippable`); }} /></label>}
      {b.kind === 'endcard' && <>
        {sel('style', tx('Kiểu xuất hiện', 'Reveal'), ['pop', 'slide', 'drop'], 'pop', { pop: ['Bật ra (Unity)', 'Pop (Unity)'], slide: ['Trượt lên', 'Slide up'], drop: ['Rơi xuống', 'Drop'] })}
        {sel('cash', tx('Số tiền hiển thị', 'Cash shown'), ['earned', 'cash'], 'cash', { earned: ['Tổng đã kiếm', 'Total earned'], cash: ['Số dư', 'Balance'] })}
        {num('countUp', tx('Đếm tiền (s)', 'Count-up (s)'), 0, 2, 0.05, 0)}
        <label class="io-f"><span>{tx('Tia sáng nền', 'Background rays')}</span><input type="checkbox" data-field="rays" checked={!!b.rays} onChange={(e) => set('rays', e.currentTarget.checked)} /></label>
        <EndcardStrings pid={pid} preset={preset} />
      </>}
      <div class="io-row2 io-del">
        <button class="btn sm" data-act="dupblock" onClick={() => { const nb = { ...clone(b), id: b.id + '_' + Math.random().toString(36).slice(2, 5), at: +((+b.at || 0) + 0.2).toFixed(2) }; editPreset(pid, 'Nhân bản khối', (p) => { listOf(p, phase).push(nb); }); setSelB(nb.id); }}><Icon name="copy" size={13} /> {tx('Nhân bản', 'Duplicate')}</button>
        <button class="btn sm danger" data-act="delblock" onClick={() => { delBlocks(pid, phase, [b.id]); setSelB(null); }}><Icon name="trash" size={13} /> {tx('Xóa khối', 'Delete block')}</button>
      </div>
      <Checks pid={pid} phase={phase} pick={pick} />
    </aside>
  );
}
// camera path preview: top-down trace of the camera 'pose' keys (ground focus x/z) of the current ending, numbered in time order
function CamPath({ pid, phase, orient, selB, setSelB }) {
  const drag = useRef(null);
  const keys = blocksOf(presetOf(M.level, pid), phase).map(({ b }) => b).filter((b) => b.kind === 'pose' && b.pose && (b.pose[orient] || b.pose.portrait)).sort((x, y) => startOf(x) - startOf(y));
  // perspective view: mirror of the Preview canvas (same renderer, so exactly the game camera); picking a key parks the Preview on its frame
  const mir = useRef(null), selKey = keys.find((b) => b.id === selB);
  useEffect(() => { if (selKey && PV.p) { PV.p.pause(); previewApi.scrub(startOf(selKey) + (selKey.blend ?? 0.4)); } }, [selB]);
  useEffect(() => {
    const id = setInterval(() => {
      const cv = mir.current, src = document.querySelector('[data-io-preview] canvas');
      if (!cv || !src || !src.width) return;
      if (cv.width !== src.width / 2) { cv.width = Math.round(src.width / 2); cv.height = Math.round(src.height / 2); }
      cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    }, 120);
    return () => clearInterval(id);
  });
  if (!keys.length) return null;
  const pts = keys.map((b) => { const P = b.pose[orient] || b.pose.portrait; return { b, x: P.focus[0], y: -P.focus[1], s: P.size }; });
  // ground footprint of the game camera at each key (what the player sees): same tilt/yaw as the gameplay camera, ortho half-height = size
  const L = M.level, rot = (L.view && L.view.camera && L.view.camera.gameplay && L.view.camera.gameplay.rot) || [40, 0, 0];
  const yw = (rot[1] * Math.PI) / 180, sp = Math.max(0.2, Math.sin((rot[0] * Math.PI) / 180)), asp = orient === 'landscape' ? 844 / 390 : 390 / 844;
  const R = [Math.cos(yw), Math.sin(yw)], F = [Math.sin(yw), -Math.cos(yw)];
  const foot = (p) => { const w = p.s * asp, h = p.s / sp; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [p.x + R[0] * w * a + F[0] * h * c, p.y + R[1] * w * a + F[1] * h * c]); };
  const marks = [['L1', L.logger && L.logger.pos], ['L2', L.logger2 && (L.logger2.pos || L.logger2.originPoint)], ['N', L.river && L.river.net && L.river.net.pos],
    ...(L.machines || []).map((m, i) => ['S' + (i + 1), m.pos]), ...(L.truckSlots || []).map((t, i) => ['P' + (i + 1), t.pos])]
    .filter(([, q]) => Array.isArray(q) && q.length >= 3).map(([n, q]) => ({ n, x: q[0], y: -q[2] }));
  const fp = pts.map(foot), S = 260, pad = 14;
  const gx = [...fp.flat().map((q) => q[0]), ...marks.map((m) => m.x)], gy = [...fp.flat().map((q) => q[1]), ...marks.map((m) => m.y)];
  // the map frame is frozen while a point is dragged (otherwise the scale would shift under the pointer)
  const fr = drag.current ? drag.current.fr : { x0: Math.min(...gx), y0: Math.min(...gy), k: (S - 2 * pad) / Math.max(8, Math.max(...gx) - Math.min(...gx), Math.max(...gy) - Math.min(...gy)) };
  const X = (v) => pad + (v - fr.x0) * fr.k, Y = (v) => pad + (v - fr.y0) * fr.k;
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const r = e.currentTarget.getBoundingClientRect(), nx = fr.x0 + ((e.clientX - r.left) * (S / r.width) - pad) / fr.k, ny = fr.y0 + ((e.clientY - r.top) * (S / r.height) - pad) / fr.k;
    editPreset(pid, 'Kéo vị trí camera', (p) => {
      const blk = listOf(p, phase).find((x) => x.id === d.id); if (!blk) return;
      const P = blk.pose[orient] || blk.pose.portrait;
      blk.pose = { ...blk.pose, [orient]: { ...P, focus: [+nx.toFixed(1), +(-ny).toFixed(1)] } };
    }, `io:${pid}:${d.id}:pose`);
  };
  const poly = (q) => q.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ');
  return (
    <div class="io-path" data-cam-path title={tx('Bản đồ nhìn từ trên xuống: khung chữ nhật = vùng camera nhìn thấy ở từng key (khung sáng = key đang chọn). Kéo điểm để dời camera.', 'Top-down map: rectangle = what the camera sees at each key (bright = selected key). Drag a point to move the camera.')}>
      <small>{tx('Khung camera (kéo điểm để dời)', 'Camera frame (drag a point)')}</small>
      <div class="io-path-row">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} style={{ touchAction: 'none' }} onPointerMove={move}
        onPointerUp={() => { drag.current = null; pvEmit(); }} onPointerLeave={() => { drag.current = null; }}>
        {marks.map((m) => <g key={m.n} pointer-events="none"><rect x={X(m.x) - 2.5} y={Y(m.y) - 2.5} width="5" height="5" fill="#ffc94a" opacity="0.8" /><text x={X(m.x) + 4} y={Y(m.y) - 3} font-size="8" fill="#ffc94a" opacity="0.85">{m.n}</text></g>)}
        {pts.map((p, i) => <polygon key={'f' + p.b.id} points={poly(fp[i])} pointer-events="none" fill={p.b.id === selB ? 'rgba(70,230,255,.22)' : 'none'} stroke={p.b.id === selB ? '#fff' : '#46e6ff'} stroke-opacity={p.b.id === selB ? 1 : 0.35} stroke-width={p.b.id === selB ? 2 : 1} />)}
        <polyline points={pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke="#46e6ff" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none" />
        {pts.map((p, i) => <g key={p.b.id} data-cam-pt={p.b.id} style={{ cursor: 'grab' }} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.ownerSVGElement.setPointerCapture(e.pointerId); drag.current = { id: p.b.id, fr }; setSelB && setSelB(p.b.id); }}><circle cx={X(p.x)} cy={Y(p.y)} r={p.b.id === selB ? 9 : 7} fill={p.b.id === selB ? '#fff' : '#46e6ff'} /><text x={X(p.x)} y={Y(p.y) + 3} text-anchor="middle" font-size="9" fill="#0b0f18" pointer-events="none">{i + 1}</text></g>)}
      </svg>
      <div class="io-path-pv"><canvas ref={mir} data-cam-mirror style={{ width: (orient === 'landscape' ? 210 : 130) + 'px', aspectRatio: orient === 'landscape' ? '844/390' : '390/844' }} /><small>{tx('Phối cảnh (như Preview)', 'Perspective (as Preview)')}</small></div>
      </div>
      <small>{tx('Chọn khối: Preview nhảy tới đúng khung đó. L = Logger, N = lưới, S = xưởng, P = bãi đỗ.', 'Pick a clip: the Preview jumps to that frame. L = Logger, N = net, S = sawmill, P = parking.')}</small>
    </div>
  );
}
function EndcardStrings({ pid, preset }) {
  return (
    <div class="io-f col io-ec">
      <small data-ec-hint>{tx('Tiêu đề end card chỉnh ở tab Giao diện (mục Tiêu đề). Kịch bản không đổi chữ end card nữa.', 'The end card title is set in the UI tab (Title). The outro no longer changes the end card text.')}</small>
      <label class="io-tx"><em>{tx('Chữ nút CTA (cả quảng cáo)', 'CTA text (whole ad)')}</em>
        <input type="text" data-cta value={(M.level.ui && M.level.ui.strings && M.level.ui.strings.cta) || ''} onInput={(e) => { const v = e.currentTarget.value; M.commit('Sửa chữ CTA', (lv) => { lv.ui = lv.ui || {}; lv.ui.strings = { ...(lv.ui.strings || {}), cta: v }; }, { key: 'io:cta' }); }} /></label>
      <CtaDelay />
    </div>
  );
}
// OUTROLOGIC: end card / CTA delay after the Outro camera arrives (level.introOutro.outro.ctaDelay). Empty = the preset's own
// end card time (never before the camera arrives). Store commit: undo/redo, variant patches and autosave like the CTA text.
function CtaDelay() {
  const cur = ctaDelayOf(M.level);
  const set = (v) => M.commit(tx('Trễ CTA sau khi camera tới', 'CTA delay after camera arrives'), (lv) => {
    lv.introOutro = lv.introOutro || {};
    const o = { ...(lv.introOutro.outro || {}) };
    if (v === null) delete o.ctaDelay; else o.ctaDelay = v;
    if (Object.keys(o).length) lv.introOutro.outro = o; else delete lv.introOutro.outro;
  }, { key: 'io:ctadelay' });
  return (
    <div class="io-f col" data-io="cta-delay">
      <label class="io-tx"><em>{tx('Trễ CTA sau khi camera tới (s, trống = theo kịch bản)', 'CTA delay after camera arrives (s, empty = preset timing)')}</em>
        <input type="number" min="0" max={CTA_MAX} step="0.1" value={cur === null ? '' : cur} placeholder="—"
          onInput={(e) => { const s = e.currentTarget.value.trim(); if (s === '') return set(null); const v = Math.min(CTA_MAX, Math.max(0, Number(s))); if (Number.isFinite(v)) set(Math.round(v * 10) / 10); }} />
      </label>
      <button type="button" data-io="cta-delay-reset" disabled={cur === null} onClick={() => set(null)}>{tx('Đặt lại', 'Reset')}</button>
    </div>
  );
}
// OUTROFX: the parametric outro's parameters (preset.fx.params), shown when no block is selected. Every change is a store
// commit (undo/redo, variant patches, autosave); the preview and the checks re-run. Reset puts back the built-in values.
const FX_TOGGLES = [['confetti', 'Pháo giấy', 'Confetti'], ['coinRain', 'Mưa tiền', 'Money rain'], ['stars', 'Sao đánh giá', 'Stars'],
  ['vignette', 'Viền tối', 'Vignette'], ['tint', 'Màu nền vàng / tối', 'Colour tint'], ['flash', 'Chớp sáng', 'Flash'], ['sawdust', 'Mùn cưa', 'Sawdust'],
  ['logger', 'Thợ đốn nhảy / hát', 'Logger cheers'], ['truckReact', 'Xe tải phản ứng tại chỗ (không chạy)', 'Trucks react in place (never drive)'],
  ['emoji', 'Bong bóng emoji', 'Emoji bubbles'], ['clouds', 'Mây lướt qua', 'Clouds'], ['sunrays', 'Tia nắng', 'Sun rays'], ['sparkle', 'Lấp lánh', 'Sparkles'], ['fireworks', 'Pháo hoa', 'Fireworks'], ['sfx', 'Âm thanh', 'Sound cues'], ['zzz', 'Zzz (hết giờ)', 'Zzz (timeout)']];
const FUN_TG = ['clouds', 'sunrays', 'sparkle', 'fireworks', 'confetti', 'coinRain', 'stars'];
const FX_EASES = ['', 'inOutCubic', 'outCubic', 'inOutQuad', 'linear', 'cos'];
function FxParams({ pid, preset }) {
  const P = paramsOf(preset.fx.kind, preset.fx.params);
  const [trucks, setTrucks] = useState(PV.trucks);
  const commit = (label, fn, key) => editPreset(pid, label, (p) => {
    const f = (p.fx = p.fx && typeof p.fx === 'object' ? p.fx : { kind: preset.fx.kind, params: {} });
    f.params = f.params && typeof f.params === 'object' ? f.params : {};
    fn(f.params);
  }, key);
  const num = (k, label, min, max, step, get = (x) => x) => (
    <label class="io-f"><span>{label}</span>
      <input type="number" min={min} max={max} step={step} value={get(P[k])} data-fx={k} onChange={(e) => { const n = +e.currentTarget.value; if (Number.isFinite(n)) commit(label, (q) => { q[k] = n; }, `io:${pid}:fx:${k}`); }} />
    </label>
  );
  const pair = (k, label) => ['vi', 'en'].map((l) => (
    <label class="io-f" key={k + l}><span>{label} ({l})</span>
      <input type="text" value={P.texts[k][l]} data-fx-text={k + '.' + l} onInput={(e) => { const v = e.currentTarget.value; commit(label, (q) => { q.texts = { ...(q.texts || {}), [k]: { ...(q.texts?.[k] || P.texts[k]), [l]: v } }; }, `io:${pid}:fx:text:${k}:${l}`); }} />
    </label>
  ));
  const isFun = ['fun', 'fun2', 'fun3'].includes(preset.fx.kind);
  const sum = preset.fx.kind === 'fun3' ? tx('Vui nhộn 3 – Toàn cảnh: kết = camera chúi rồi lùi nảy ra toàn cảnh cả map (khung theo bounds map), xoay chậm, vòng sóng theo beat, pháo giấy/hoa, sao, mưa tiền.', 'Fun 3 – Overview: outro = camera dips then pulls back with a bounce to frame the whole map (fitted to the map bounds), slow orbit, beat rings, confetti/fireworks, stars, banknote rain.') : preset.fx.kind === 'fun2' ? tx('Vui nhộn 2: kết = camera chúi rồi bay nảy tới điểm PAOutroCamera của map, nhấn zoom, ẩn/hiện công trình, vòng sáng, tia nắng, pháo giấy/hoa, sao, mưa tiền.', 'Fun 2: outro = camera dips and bounces to the map PAOutroCamera point, zoom punch, hide/show objects, shock rings, sun rays, confetti/fireworks, stars, coin rain.') : preset.fx.kind === 'fun' ? tx('Vui nhộn: camera lao xuống có nảy, mây, tia nắng, banner nhảy chữ; kết: lùi camera, pháo giấy, pháo hoa, sao, mưa tiền, end card nảy.', 'Fun: bouncy camera swoop, clouds, sun rays, bouncing-letter banner; outro: pull-back, confetti, fireworks, stars, coin rain, bouncy end card.') : preset.fx.kind === 'celebration' ? tx('Ăn mừng: xe không chạy, camera tới bãi xe, pháo giấy, mưa tiền, đếm tiền.', 'Celebration: trucks stay put, camera to the lot, confetti, coin rain, count-up.') : tx('Vui nhộn: xe tải phản ứng tại chỗ (không chạy), bong bóng emoji, thợ đốn nhảy, banner lắc.', 'Playful: trucks react in place (never drive), emoji bubbles, logger hops, a wobbling banner.');
  return (
    <div class="io-fx" data-io="fx-params">
      <h4>{tx('Thông số kịch bản', 'Preset parameters')}</h4>
      <p class="small">{sum}</p>
      {isFun && num('introDuration', tx('Thời gian mở đầu trước khi chơi (s)', 'Intro length before play (s)'), 1.5, 6, 0.1)}
      {num('totalDuration', tx('Tổng thời gian hiệu ứng (s)', 'Total effect duration (s)'), 0.5, 30, 0.1)}
      {num('intensity', tx('Cường độ (%, 0–200)', 'Intensity (%, 0–200)'), 0, 200, 5)}
      {num('ctaDelay', tx('CTA sau khi camera tới (s, mặc định kịch bản)', 'CTA after the camera arrives (s, preset default)'), 0, 30, 0.1)}
      {num('maxOutro', tx('Giới hạn thời gian kết (s, kiểm tra)', 'Outro time limit (s, checked)'), 1, 60, 0.5)}
      <label class="io-f"><span>{tx('Thời gian camera (s, trống = theo anchor)', 'Camera move (s, empty = anchor)')}</span>
        <input type="number" min="0" max="10" step="0.1" value={P.cameraMove.duration ?? ''} placeholder="—" data-fx="cameraMove.duration"
          onChange={(e) => { const s = e.currentTarget.value.trim(); commit(tx('Thời gian camera', 'Camera move'), (q) => { q.cameraMove = { ...(q.cameraMove || {}), duration: s === '' ? null : Math.max(0, Math.min(10, +s)) }; }, `io:${pid}:fx:cam`); }} />
      </label>
      <label class="io-f"><span>{tx('Kiểu di chuyển camera', 'Camera ease')}</span>
        <select data-fx="cameraMove.ease" value={P.cameraMove.ease || ''} onChange={(e) => { const v = e.currentTarget.value || null; commit(tx('Kiểu camera', 'Camera ease'), (q) => { q.cameraMove = { ...(q.cameraMove || {}), ease: v }; }, `io:${pid}:fx:ease`); }}>
          {FX_EASES.map((x) => <option key={x} value={x}>{x || tx('theo anchor', 'anchor default')}</option>)}
        </select>
      </label>
      <div class="io-fx-t">
        <b class="small">{tx('Bật / tắt hiệu ứng', 'Effects on / off')}</b>
        {FX_TOGGLES.filter(([k]) => (FUN_TG.includes(k) ? isFun || ['confetti', 'coinRain', 'stars'].includes(k) : !isFun)).map(([k, vi, en]) => (
          <label class="io-f" key={k}><span>{tx(vi, en)}</span>
            <input type="checkbox" data-fx-toggle={k} checked={!!P.toggles[k]} onChange={(e) => { const on = e.currentTarget.checked; commit(tx(vi, en), (q) => { q.toggles = { ...(q.toggles || {}), [k]: on }; }, `io:${pid}:fx:t:${k}`); }} />
          </label>
        ))}
      </div>
      <div class="io-fx-t">
        <b class="small">{tx('Chữ (vi / en)', 'Texts (vi / en)')}</b> <span class="small">{tx('Mã: {orders} số đơn, {earned} tiền kiếm, {cash} số dư', 'Tokens: {orders} orders, {earned} earned, {cash} balance')}</span>
        {pair('completed', tx('Tiêu đề hoàn thành', 'Completed title'))}
        {pair('timeout', tx('Tiêu đề hết giờ', 'Timeout title'))}
        {isFun ? <>{pair('title', tx('Tên game ({game} = tên ở tab Xuất bản)', 'Game title ({game} = name from Publish tab)'))}{pair('hint', tx('Gợi ý mở đầu', 'Intro hint'))}</> : pair('badge', tx('Huy hiệu đơn hàng', 'Order badge'))}
      </div>
      <label class="io-f"><span>{tx('Emoji bong bóng (tối đa 3, cách nhau bằng dấu phẩy)', 'Emoji bubbles (max 3, comma separated)')}</span>
        <input type="text" value={P.emoji.join(', ')} data-fx="emoji" onChange={(e) => { const v = e.currentTarget.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3); commit(tx('Emoji', 'Emoji'), (q) => { q.emoji = v; }, `io:${pid}:fx:emoji`); }} />
      </label>
      <div class="io-fx-t" data-io="fx-preview">
        <b class="small">{tx('Xem thử (số xe tải trên bãi)', 'Preview (trucks on the lot)')}</b>
        <div class="seg">{[0, 1, 3].map((k) => (
          <button key={k} type="button" class={'btn sm' + (trucks === k ? ' on' : '')} data-fx-trucks={k} onClick={() => { PV.trucks = k; setTrucks(k); }}>{k}</button>
        ))}</div>
        <button type="button" class="btn sm pri" data-act="fx-preview-completed" onClick={() => previewApi.playOutro('completed')}>{tx('Xem thử outro (hoàn thành)', 'Preview outro (completed)')}</button>
        <button type="button" class="btn sm" data-act="fx-preview-timeout" onClick={() => previewApi.playOutro('timeout')}>{tx('Xem thử outro (hết giờ)', 'Preview outro (timeout)')}</button>
      </div>
      <button type="button" class="btn sm" data-act="fx-reset" onClick={() => editPreset(pid, tx('Đặt lại thông số', 'Reset parameters'), (p) => { p.fx = clone(BUILTIN_PRESETS[pid].fx); })}>
        {tx('Đặt lại về mẫu', 'Reset to preset')}
      </button>
      <Checks />
    </div>
  );
}
function Checks({ pid, phase, pick }) {
  const list = checkIntroOutro(M.level);
  const pr = pid ? presetOf(M.level, pid) : null;
  const tl = pr ? validate(blocksOf(pr, phase).map(({ b }) => b), phase, { handover: phase === 'intro' ? pr.intro?.handover ?? null : null }) : [];
  return (
    <div class="io-checks" data-io-checks>
      <h4>{tx('Kiểm tra', 'Checks')} {list.length + tl.length ? <em class="bad">{list.length + tl.length}</em> : <em class="good">OK</em>}</h4>
      {tl.map((i, n) => <p key={'t' + n} class={'small ' + (i.severity === 'error' ? 'bad' : 'warntx') + (i.id ? ' io-jump' : '')} data-code={i.code} onClick={() => i.id && pick && pick([i.id])}>{tx(i.vi, i.en)}</p>)}
      {list.map((i, n) => <p key={n} class={'small ' + (i.severity === 'error' ? 'bad' : 'warntx')} data-code={i.code}>{getLang() === 'en' ? i.message_en : i.message_vi}</p>)}
    </div>
  );
}

// ---- workspace ---------------------------------------------------------------------------------------------------------
export function IntroOutroWorkspace({ active = true }) {
  useStore();
  const [sel, setSel] = useState(() => (M.level && M.level.introOutro && M.level.introOutro.active) || 'wake');
  const [phase, setPhase] = useState('intro');
  const [selB, setSelB0] = useState(null);
  const [multi, setMulti] = useState([]); // every selected clip id (selB = the single one; null when none or several)
  const pick = (ids) => { setMulti(ids); setSelB0(ids.length === 1 ? ids[0] : null); };
  const setSelB = (id) => pick(id ? [id] : []);
  const [, bump] = useState(0);
  const stage = useRef(null);
  const [stageH, setStageH] = useState(520);
  useEffect(() => { const f = () => bump((n) => n + 1); PV.listeners.add(f); return () => PV.listeners.delete(f); }, []);
  useEffect(() => {
    const el = stage.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setStageH(Math.round(el.clientHeight - 24)));
    ro.observe(el); return () => ro.disconnect();
  });
  if (!M.project || !M.level) return null;
  const orient = M.orientation === 'landscape' ? 'landscape' : 'portrait';
  const list = presetList(M.level);
  const pid = list.some((x) => x.id === sel) ? sel : (M.level.introOutro?.active || 'wake');
  const isActive = (M.level.introOutro?.active || 'wake') === pid;
  PV.pid = pid;
  const running = PV.p && PV.p.controls.running;
  const choosePhase = (p) => { setPhase(p); setSelB(null); if (p === 'intro') previewApi.playIntro(); else previewApi.playOutro(p); };
  return (
    <div class="io" data-introoutro>
      <div class="io-top">
        <div class="io-title"><Icon name="film" size={18} /><h2>{tx('Mở đầu & Kết', 'Intro & outro')}</h2></div>
        {!isActive && <span class="io-warn">{tx('Đang sửa kịch bản không dùng.', 'Editing a preset that is not active.')} <button class="btn sm pri" onClick={() => setActive(pid)}>{tx('Dùng kịch bản này', 'Use this preset')}</button></span>}
        <div class="seg">
          <button class={'btn sm' + (orient === 'portrait' ? ' on' : '')} data-orient="portrait" onClick={() => M.setOrientation('portrait')}>{tx('Dọc', 'Portrait')}</button>
          <button class={'btn sm' + (orient === 'landscape' ? ' on' : '')} data-orient="landscape" onClick={() => M.setOrientation('landscape')}>{tx('Ngang', 'Landscape')}</button>
        </div>
        <button class="btn sm" disabled={!M.canUndo} onClick={() => M.undo()} title="Ctrl+Z"><Icon name="undo" size={14} /></button>
        <button class="btn sm" disabled={!M.canRedo} onClick={() => M.redo()} title="Ctrl+Shift+Z"><Icon name="redo" size={14} /></button>
      </div>
      <div class="io-body">
        <PresetPanel sel={pid} setSel={(id) => { setSel(id); setSelB(null); }} />
        <main class="io-main">
          <div class="io-stage" ref={stage}>
            {active ? <Preview orient={orient} key={orient} maxH={stageH} /> : <div class="io-phone" />}
            <div class="io-transport">
              <button class="btn pri" data-act="pv-intro" onClick={() => choosePhase('intro')}><Icon name="play" size={13} /> {tx('Xem trước Intro', 'Preview intro')}</button>
              <button class="btn" data-act="pv-outro" onClick={() => choosePhase(phase === 'timeout' ? 'timeout' : 'completed')}><Icon name="play" size={13} /> {tx('Xem trước Outro', 'Preview outro')}</button>
              <button class="btn" data-act="pv-both" onClick={() => { setPhase('intro'); previewApi.playBoth(); }}><Icon name="play" size={13} /> {tx('Xem trước cả hai', 'Preview both')}</button>
              <div class="io-row2">
                <button class="btn sm" data-act="pv-pause" onClick={() => { const p = PV.p; if (!p) return; running ? p.pause() : p.resume(); bump((n) => n + 1); }}><Icon name={running ? 'pause' : 'play'} size={13} /></button>
                <button class="btn sm" data-act="pv-step" onClick={() => { const p = PV.p; if (!p) return; p.pause(); p.controls.step(0.1); bump((n) => n + 1); }} title={tx('Tiến 0.1 s', 'Step 0.1 s')}><Icon name="step" size={13} /></button>
                <input type="range" class="io-scrub" data-act="pv-scrub" min="0" max="6" step="0.02" value={previewApi.phaseTime()} onInput={(e) => { PV.p && PV.p.pause(); previewApi.scrub(+e.currentTarget.value); }} />
                <span class="small">{fmt(previewApi.phaseTime())} s</span>
              </div>
              <CamPath pid={pid} phase={phase} orient={orient} selB={selB} setSelB={setSelB} />
              {PV.note ? <p class="small warntx">{PV.note}</p> : null}
              <p class="small io-help">{tx('Bản xem trước chạy đúng mã của quảng cáo xuất ra. Chạm vào màn hình trong lúc mở đầu sẽ bỏ qua nó.', 'The preview runs the exported ad\'s code. A tap during the intro skips it.')}</p>
            </div>
          </div>
          <Timeline pid={pid} phase={phase} setPhase={choosePhase} selB={selB} setSelB={setSelB} multi={multi} pick={pick} orient={orient} />
        </main>
        <Inspector pid={pid} phase={phase} selB={selB} setSelB={setSelB} orient={orient} multi={multi} pick={pick} />
      </div>
    </div>
  );
}

// EDITOR (airport): a perspective camera pose block {pos [x,y,z] Unity, rot [x,y,z,w] Unity quaternion, fov}; capture from the
// Scene viewport camera or the preview camera (src/runtime/sequence_play.js plays it).
function AirPose({ b, set }) {
  const pos = Array.isArray(b.pos) ? b.pos : [-250, 323, -110];
  const cap = (cam) => {
    if (!cam) { M.toast('err', tx('Không có camera để lấy', 'No camera to capture')); return; }
    cam.updateMatrixWorld(true);
    const u = toUnityTRS(cam.matrixWorld);
    editPresetSel(b, (blk) => { blk.pos = u.pos.map((v) => +v.toFixed(2)); blk.rot = u.rot.map((v) => +v.toFixed(5)); blk.fov = +(+cam.fov || 40).toFixed(2); });
  };
  return (
    <div class="io-f col" data-air-pose>
      <span>{tx('Camera (toạ độ Unity)', 'Camera (Unity coordinates)')}</span>
      {['X', 'Y', 'Z'].map((n, i) => <label class="io-f" key={n}><span>{n}</span><input type="number" step="1" data-num={'airPos' + n} value={pos[i]} onChange={(e) => { const v = +e.currentTarget.value; if (!Number.isFinite(v)) return; const q = [...pos]; q[i] = v; set('pos', q); }} /></label>)}
      <label class="io-f"><span>FOV (°)</span><input type="number" step="0.5" data-num="airFov" value={b.fov ?? 40} onChange={(e) => { const v = +e.currentTarget.value; if (Number.isFinite(v) && v > 1) set('fov', v); }} /></label>
      <div class="io-row2"><button class="btn sm" data-act="cap-scene" disabled={!window.__vp} onClick={() => cap(window.__vp && window.__vp.camera)}>{tx('Lấy camera Cảnh', 'Capture Scene camera')}</button>
        <button class="btn sm" data-act="cap-preview" onClick={() => cap(PV.p && PV.p.view && PV.p.view.camera)}>{tx('Lấy camera xem trước', 'Capture preview camera')}</button></div>
    </div>
  );
}
function editPresetSel(b, fn) {
  const pid = (M.level.introOutro && M.level.introOutro.active) || 'airport';
  editPreset(PV.pid || pid, 'Lấy tư thế camera', (p) => { for (const ph of ['intro', 'outro']) for (const blk of (p[ph] && p[ph].scenes) || []) if (blk.id === b.id) fn(blk); });
}
