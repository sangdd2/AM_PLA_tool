// Preview workspace: the real playable (createPlayable, same code path as the ad) in a device frame, with play/pause,
// restart, step, speed 0.5-4x, seek (re-sim from start), state checkpoints, event log, bot toggle, screenshot.
// Uses playable.controls (FX, CONTRACTS_V2 §3) when present; otherwise drives the V1 handle (pause + fastForward).
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t, VariantChip } from './ui.jsx';
import { Icon } from './icons.jsx';
import { createPlayable } from '../runtime/index.js';
import { installSequence } from '../runtime/sequence_play.js'; // EDITOR: intro/outro camera, tutorial, end card rules (same as the ad)
import { getGameplay } from '../shared/gameplay.js';
import { assets, loadAssetsOnce } from './assets.js';
import { previewBank } from './optimize/preview_bank.js'; // OPTIMIZE R2
import { downloadBlob, safeName } from './commands.js';
import { fmtN } from './fmt.js';
import { previewAudioOptions } from './v2.js'; // AUDIO
import { RecordButton } from './RecordButton.jsx'; // REC

export const DEVICES = [
  { id: 'iphone-se', name: 'iPhone SE', w: 375, h: 667 },
  { id: 'iphone-14', name: 'iPhone 14', w: 390, h: 844 },
  { id: 'iphone-pm', name: 'iPhone 14 Pro Max', w: 430, h: 932 },
  { id: 'pixel-7', name: 'Pixel 7', w: 412, h: 915 },
  { id: 'ipad', name: 'iPad', w: 810, h: 1080, tablet: true },
];
// Unity Game-view style sizes (portrait w x h) + a custom size, only for the Preview workspace
const UNITY_SIZES = [
  { id: 'a1610', name: '16:10', w: 1200, h: 1920 }, { id: 'fhd', name: 'Full HD', w: 1080, h: 1920 }, { id: 'wxga', name: 'WXGA', w: 768, h: 1366 },
  { id: 'qhd', name: 'QHD', w: 1440, h: 2560 }, { id: 'uhd', name: '4K UHD', w: 2160, h: 3840 },
];
const clampPx = (v) => Math.min(4000, Math.max(100, Math.round(+v) || 100));
const SPEEDS = [0.5, 1, 2, 4];
// the sawmill wrapper keeps the sim on .game; the gameplay host (river) keeps it on .sim
const simOf = (g) => (g && (g.sim || (g.game && g.game.sim))) || null;
const RESTART_MS = 400;
const EV_FILTER = { all: null, cash: ['cash', 'cash.gain', 'order.collected'], unlock: ['unlock'], truck: ['truck.ready', 'truck.dispatched', 'truck.parked', 'order.ready'] };
const evLabel = (type) => { const k = 'ev.' + type; const v = t(k); return v === k ? type : v; };

function checkpoints(level) {
  const pc = M.services.pacing(level);
  const first = (type) => { const e = pc.events.find((x) => x.type === type); return e ? e.t : null; };
  return [
    { id: 'start', key: 'pv.cp.start', t: 0 },
    { id: 'firstCash', key: 'pv.cp.firstCash', t: pc.firstCash != null ? pc.firstCash + 0.4 : null },
    { id: 'firstUnlock', key: 'pv.cp.firstUnlock', t: pc.firstUnlock != null ? pc.firstUnlock + 0.6 : null },
    { id: 'truckReady', key: 'pv.cp.truckReady', t: first('truck.ready') != null ? first('truck.ready') + 0.2 : null },
    { id: 'end', key: 'pv.cp.end', t: first('end') != null ? first('end') + 1.5 : null },
  ];
}

export function PreviewWorkspace({ active }) {
  useStore();
  const level = M.level;
  const stage = useRef(null);
  const host = useRef(null);
  const h = useRef(null);
  const st = useRef({ playing: true, speed: 1, log: [], all: [], t: 0 });
  const [dev, setDev] = useState(() => { try { return localStorage.getItem('lcs.pv.dev') || 'iphone-14'; } catch { return 'iphone-14'; } });
  const [drag, setDrag] = useState(false);
  const [cu, setCu] = useState(() => { try { const m = /^(\d+)x(\d+)$/.exec(localStorage.getItem('lcs.pv.custom') || ''); return m ? [+m[1], +m[2]] : [360, 640]; } catch { return [360, 640]; } });
  const [bot, setBot] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeedS] = useState(1);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState('all');
  const [err, setErr] = useState('');
  const [fit, setFit] = useState(0.6);
  const [, bump] = useState(0);
  const [restarts, setRestarts] = useState(0); // REC: a restart ends the current recording take
  const [rebuildKey, setRebuildKey] = useState(0); // UI-R2: river host has no setLevel, so a level edit rebuilds the playable
  const activeRef = useRef(active); activeRef.current = active; // R15: a hidden Preview never plays (nor rebuilds: its sound kept playing in the Scene)
  const builtLevel = useRef(null);
  const [ori, setOri] = useState(() => { try { return localStorage.getItem('lcs.pv.ori') === 'landscape' ? 'landscape' : 'portrait'; } catch { return 'portrait'; } });
  const D = dev === 'custom' ? { w: cu[0], h: cu[1] } : DEVICES.concat(UNITY_SIZES).find((d) => d.id === dev) || DEVICES[1];
  // presets are portrait sizes: Ngang swaps them; a custom size is exactly what was typed / dragged (rotate swaps it in place)
  const swap = dev !== 'custom' && ori === 'landscape';
  const W = swap ? D.h : D.w;
  const H = swap ? D.w : D.h;
  const land = W > H;
  const setOrient = (o) => {
    if ((o === 'landscape') === land) return;
    if (dev === 'custom') { const n = [cu[1], cu[0]]; setCu(n); try { localStorage.setItem('lcs.pv.custom', n.join('x')); } catch { /* ignore */ } }
    setOri(o); try { localStorage.setItem('lcs.pv.ori', o); } catch { /* ignore */ }
  };
  const pad = D.tablet ? 14 : 12;
  const dur = Math.max(30, Math.min(Number(level.config && level.config.playableDuration) || 120, (M.services.pacing(level).duration || 120) + 10));

  // fit the device into the stage
  useEffect(() => {
    const el = stage.current;
    if (!el || drag) return undefined; // the scale is frozen while dragging so the corner follows the pointer
    const ro = new ResizeObserver(() => {
      const s = Math.min((el.clientWidth - 40) / (W + pad * 2 + 2), (el.clientHeight - 40) / (H + pad * 2 + 2), 1.25);
      setFit(Math.max(0.2, s));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H, pad, drag]);

  // playable lifecycle (recreated on device / bot change)
  useEffect(() => {
    let alive = true;
    let raf = 0;
    let prev = 0;
    let lastStat = 0;
    let lastLevel = M.level;
    builtLevel.current = M.level;
    let timer = null;
    const s = st.current;
    s.log = [];
    s.all = [];
    const tee = (g) => {
      const sim = simOf(g);
      if (!sim || sim.__shellTee) return;
      const orig = sim.drainEvents.bind(sim);
      sim.drainEvents = () => {
        const evs = orig();
        for (const e of evs) { s.all.push(e); s.log.push(e); }
        if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
        if (s.all.length > 5000) s.all.splice(0, s.all.length - 5000);
        return evs;
      };
      sim.__shellTee = true;
    };
    loadAssetsOnce().then(() => previewBank(M.level)).then((bank) => { // OPTIMIZE R2: the optimised models / textures of level.optimize
      if (!alive) return;
      try {
        installSequence(getGameplay(M.level));
        const g = createPlayable({
          container: host.current, level: M.level, bank: bank || assets.bank, env: assets.env,
          options: { onTrack: (name, data) => { s.track = [...(s.track || []).slice(-99), { t: h.current ? +h.current.controls.t.toFixed(2) : 0, name, data }]; }, onCta: () => { s.ctas = (s.ctas || 0) + 1; return true; }, orientation: 'portrait', autoplayBot: bot, seed: 1, ...previewAudioOptions(M.level), project: M.project, variantId: M.activeVariant }, // AUDIO: sound in Preview
        });
        h.current = g;
        window.__playtest = g;
        window.__preview = api;
        tee(g);
        g.start();
        sync(); // speed / play state of the Preview onto the new host
        setErr('');
      } catch (e) {
        setErr(String((e && e.message) || e));
      }
      const tick = (now) => {
        if (!alive) return;
        raf = requestAnimationFrame(tick);
        const g = h.current;
        if (!g) return;
        tee(g);
        const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0;
        prev = now;
        if (s.playing && s.speed !== 1 && dt > 0 && !g.controls) g.fastForward(dt * s.speed);
        if (now - lastStat > 250) {
          lastStat = now;
          const sim = simOf(g);
          const snap = sim.snapshot();
          s.t = sim.t;
          M.ui.previewEvents = { t: sim.t, events: s.all.slice() };
          const sq = g.view && g.view.sequence ? g.view.sequence.rules.state : null; // EDITOR: tutorial / end card state
          setStats({ tut: sq ? { step: sq.step, id: sq.stepId, done: sq.done, end: sq.endCard ? sq.endReason : null } : null, cash: snap.cash, timeLeft: snap.timeLeft, phase: snap.phase, t: sim.t, done: sim.done, wait: snap.wait, orders: s.all.filter((e) => e.type === 'cash' || e.type === 'order.collected').length });
        }
      };
      raf = requestAnimationFrame(tick);
    });
    const unsub = M.subscribe(() => {
      if (!h.current || M.level === lastLevel || !activeRef.current) return;
      lastLevel = M.level;
      builtLevel.current = M.level;
      clearTimeout(timer);
      timer = setTimeout(() => { if (h.current && (!h.current.setLevel || h.current.view)) { setRebuildKey((k) => k + 1); return; } if (h.current) { h.current.setLevel(M.level); s.log = []; s.all = []; sync(); } }, RESTART_MS);
    });
    return () => {
      alive = false;
      unsub();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      if (h.current) h.current.destroy();
      if (window.__playtest === h.current) window.__playtest = null;
      h.current = null;
    };
  }, [bot, rebuildKey]); // device / size never rebuild: the playable follows its container's size

  // drag the bottom-right corner of the frame = custom size
  const startDrag = (e) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, w0 = W, h0 = H, f = fit;
    setDrag(true); setDev('custom');
    const mv = (m) => {
      const w = clampPx(w0 + (m.clientX - x0) / f), hh = clampPx(h0 + (m.clientY - y0) / f), n = [w, hh];
      setCu(n); try { localStorage.setItem('lcs.pv.custom', n.join('x')); localStorage.setItem('lcs.pv.dev', 'custom'); } catch { /* ignore */ }
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setDrag(false); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  // pause the game while another workspace is shown
  useEffect(() => {
    const g = h.current;
    if (!g) return;
    if (!active) g.pause();
    else if (builtLevel.current !== M.level) setRebuildKey((k) => k + 1); // edited while hidden: rebuild with the current level
    else sync();
  }, [active]);

  // the host runs `speed` x the fixed sim steps per frame (controls.setSpeed): a speed other than 1 never pauses it
  function sync() {
    const g = h.current;
    const s = st.current;
    if (!g) return;
    if (g.controls && g.controls.setSpeed) g.controls.setSpeed(s.speed);
    if (s.playing && activeRef.current) g.resume(); else g.pause();
  }
  const api = {
    play() { st.current.playing = true; setPlaying(true); sync(); },
    pause() { st.current.playing = false; setPlaying(false); sync(); },
    toggle() { if (st.current.playing) api.pause(); else api.play(); },
    setSpeed(v) { st.current.speed = v; setSpeedS(v); sync(); },
    step(dt = 0.1) {
      const g = h.current;
      if (!g) return;
      api.pause();
      if (g.controls) g.controls.step(dt); else g.fastForward(dt);
      bump((n) => n + 1);
    },
    restart() {
      setRestarts((n) => n + 1); // REC
      const g = h.current;
      if (!g) return;
      st.current.log = [];
      st.current.all = [];
      st.current.track = [];
      st.current.ctas = 0;
      // the host has no controls.restart (this call used to throw): seek(0) = new sim with the same seed, recorded moves dropped,
      // frame 0 drawn (so a paused preview shows it); the sequence layer sees t < lastT and rebuilds tutorial / end card / intro camera
      if (g.controls && g.controls.seek) g.controls.seek(0); else g.restart();
      sync();
    },
    seek(tt) {
      const g = h.current;
      if (!g) return;
      st.current.log = [];
      st.current.all = [];
      if (g.controls && g.controls.seek) g.controls.seek(tt);
      else { g.restart(); g.pause(); tee2(g); g.fastForward(Math.max(0, tt)); }
      sync();
    },
    get handle() { return h.current; },
    get state() { return { ...st.current, log: undefined, all: st.current.all.length }; },
  };
  const tee2 = (g) => { const sim = simOf(g); if (sim && !sim.__shellTee) { const orig = sim.drainEvents.bind(sim); sim.drainEvents = () => { const evs = orig(); st.current.all.push(...evs); st.current.log.push(...evs); return evs; }; sim.__shellTee = true; } };
  if (typeof window !== 'undefined' && h.current) window.__preview = api;

  // keys: Space play/pause, '.' step, R restart
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); api.toggle(); }
      if (e.key === '.') api.step();
      if (e.key === 'r' || e.key === 'R') api.restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const shot = () => {
    const url = h.current && h.current.screenshot();
    if (!url) { M.toast('err', 'play.unavailable'); return; }
    fetch(url).then((r) => r.blob()).then((b) => downloadBlob(`${safeName(M.project.name)}_${(stats && stats.t || 0).toFixed(0)}s.png`, b));
    M.toast('ok', 'pv.shotSaved');
  };
  const cps = checkpoints(level);
  const needBot = (cp) => cp.id !== 'start' && !bot;
  const goCp = (cp) => {
    if (cp.t == null) return;
    if (needBot(cp)) { setBot(true); M.toast('info', 'pv.botOn'); setTimeout(() => api.seek(cp.t), 300); return; }
    api.seek(cp.t);
  };
  const log = st.current.log.filter((e) => !EV_FILTER[filter] || EV_FILTER[filter].includes(e.type)).slice(-80).reverse();
  const tNow = stats ? stats.t : 0;
  return (
    <div class="ws-pv">
      <div class="pv-bar">
        <div class="grp">
          <button class="icb big" onClick={() => api.toggle()} title={`${t('pv.playPause')} (Space)`} aria-label={t('pv.playPause')} data-pv="play">
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button class="icb" onClick={() => api.step()} title={`${t('pv.step')} (.)`} aria-label={t('pv.step')}><Icon name="step" /></button>
          <button class="icb" onClick={() => api.restart()} title={`${t('pv.restart')} (R)`} aria-label={t('pv.restart')}><Icon name="restart" /></button>
        </div>
        <div class="seg" role="group" aria-label={t('play.speed')}>
          {SPEEDS.map((v) => <button key={v} class={speed === v ? 'on' : ''} onClick={() => api.setSpeed(v)}>{v}x</button>)}
        </div>
        <div class="seg" role="group" aria-label={t('view.orientation')} title={t('view.orientation')}>
          {['portrait', 'landscape'].map((o) => <button key={o} class={(o === 'landscape') === land ? 'on' : ''} data-pv-ori={o} onClick={() => setOrient(o)}><Icon name="phone" size={14} />{t('view.' + o)}</button>)}
        </div>
        <div class="seek">
          <span class="mono">{tNow.toFixed(1)}s</span>
          <input type="range" min="0" max={dur} step="0.5" value={Math.min(dur, tNow)} aria-label={t('pv.seek')} onChange={(e) => api.seek(Number(e.currentTarget.value))} />
          <span class="mono muted">{Math.round(dur)}s</span>
        </div>
        <span class="grow" />
        <label class="tog" title={t('pv.botTip')}><input type="checkbox" checked={bot} onChange={(e) => setBot(e.currentTarget.checked)} /><i /><Icon name="bot" size={14} />{t('pv.bot')}</label>
        <RecordButton getCanvas={() => host.current && host.current.querySelector('canvas')} restartKey={[bot, rebuildKey, restarts].join('|')} />
        <button class="icb" onClick={shot} title={t('play.shot')} aria-label={t('play.shot')}><Icon name="camera" /></button>
      </div>
      <div class="pv-main">
        <div class="pv-stage" ref={stage}>
          <div class="pv-fit" style={{ width: `${(W + pad * 2 + 2) * fit}px`, height: `${(H + pad * 2 + 2) * fit}px` }}>
            <div class={'pv-device' + (D.tablet ? ' tablet' : '')} style={{ transform: `scale(${fit})` }}>
              <div class="pv-screen" style={{ width: W + 'px', height: H + 'px' }}><div class="pv-view" ref={host} /></div>
              <i class="pv-grip" data-pv-grip style={{ width: 26 / fit + 'px', height: 26 / fit + 'px', right: -12 / fit + 'px', bottom: -12 / fit + 'px', borderWidth: '0 ' + 3 / fit + 'px ' + 3 / fit + 'px 0' }} onPointerDown={startDrag} title={t('np.sizeCustom')} />
            </div>
          </div>
          {err && <div class="pv-err"><Icon name="warn" />{t('play.unavailable')}: {err}</div>}
        </div>
        <aside class="pv-side scroll">
          <section class="card tight">
            <h3><Icon name="phone" />{t('pv.device')}</h3>
            <div class="devs">
              {DEVICES.map((d) => (
                <button key={d.id} class={'dev' + (dev === d.id ? ' on' : '')} data-device={d.id}
                  onClick={() => { setDev(d.id); try { localStorage.setItem('lcs.pv.dev', d.id); } catch { /* ignore */ } }}>
                  <Icon name={d.tablet ? 'tablet' : 'phone'} size={14} /><span>{d.name}</span><em>{d.w}×{d.h}</em>
                </button>
              ))}
              {UNITY_SIZES.map((d) => (
                <button key={d.id} class={'dev' + (dev === d.id ? ' on' : '')} data-device={d.id}
                  onClick={() => { setDev(d.id); try { localStorage.setItem('lcs.pv.dev', d.id); } catch { /* ignore */ } }}>
                  <Icon name="phone" size={14} /><span>{d.name}</span><em>{d.w}×{d.h}</em>
                </button>
              ))}
              <div class={'dev' + (dev === 'custom' ? ' on' : '')} data-device="custom"
                onClick={() => { setDev('custom'); try { localStorage.setItem('lcs.pv.dev', 'custom'); } catch { /* ignore */ } }}>
                <Icon name="phone" size={14} /><span>{t('np.sizeCustom')}</span>
                <input type="number" min="100" max="4000" value={cu[0]} style="width:58px" onClick={(e) => e.stopPropagation()} onChange={(e) => { const n = [clampPx(e.currentTarget.value), cu[1]]; setCu(n); setDev('custom'); try { localStorage.setItem('lcs.pv.custom', n.join('x')); localStorage.setItem('lcs.pv.dev', 'custom'); } catch { /* ignore */ } }} />×
                <input type="number" min="100" max="4000" value={cu[1]} style="width:58px" onClick={(e) => e.stopPropagation()} onChange={(e) => { const n = [cu[0], clampPx(e.currentTarget.value)]; setCu(n); setDev('custom'); try { localStorage.setItem('lcs.pv.custom', n.join('x')); localStorage.setItem('lcs.pv.dev', 'custom'); } catch { /* ignore */ } }} />
              </div>
            </div>
          </section>
          <section class="card tight">
            <h3><Icon name="flag" />{t('pv.checkpoints')}</h3>
            <div class="cps">
              {cps.map((cp) => (
                <button key={cp.id} class="cp" disabled={cp.t == null} data-cp={cp.id} onClick={() => goCp(cp)} title={needBot(cp) ? t('pv.botOn') : ''}>
                  <span>{t(cp.key)}</span><em>{cp.t == null ? '–' : `${cp.t.toFixed(1)}s`}</em>
                </button>
              ))}
            </div>
          </section>
          <section class="card tight">
            <h3><Icon name="info" />{t('pv.state')} <span class="vtag"><VariantChip v={M.variant} size={8} />{M.variant ? M.variant.name : t('var.base')}</span></h3>
            <dl class="kv">
              <dt>{t('play.cash')}</dt><dd data-stat="cash">{stats ? fmtN(stats.cash) : '–'}</dd>
              <dt>{t('play.orders')}</dt><dd data-stat="orders">{stats ? stats.orders : '–'}</dd>
              {(!stats || stats.timeLeft != null) && <><dt>{t('play.timeLeft')}</dt><dd>{stats ? `${Math.ceil(stats.timeLeft)} s` : '–'}</dd></>} {/* FINAL-R7: river sim has no session timer, row hidden */}
              <dt>{t('play.phase')}</dt><dd>{stats ? (t('phase.' + stats.phase) === 'phase.' + stats.phase ? stats.phase : t('phase.' + stats.phase)) : '–'}</dd>
              {stats && stats.wait && stats.wait.kind && stats.wait.kind !== 'none' && <><dt>{t('pv.wait')}</dt><dd>{t('wait.' + stats.wait.kind) === 'wait.' + stats.wait.kind ? stats.wait.kind : t('wait.' + stats.wait.kind)}</dd></>}
            </dl>
          </section>
          <section class="card tight" data-pv-track>
            <h3><Icon name="flag" />{t('tr.title')}</h3>
            {stats && stats.tut && <p class="small" data-pv-tut>{stats.tut.done ? t('tr.tutDone') : t('tr.tutStep', { n: stats.tut.step + 1, id: stats.tut.id })}{stats.tut.end ? ' · ' + t('tr.endcard', { why: t('ec.why.' + stats.tut.end) }) : ''}</p>}
            <ol class="evlog" data-track-log>
              {(st.current.track || []).slice(-40).reverse().map((e, i) => <li key={i}><span class="mono">{(e.t || 0).toFixed(1)}</span><span>{t('tr.ev.' + e.name)}</span><em class="muted small">{e.data && (e.data.id || e.data.reason || e.data.kind || e.data.source || '')}</em></li>)}
              {!(st.current.track || []).length && <li class="muted">{t('pv.logEmpty')}</li>}
            </ol>
          </section>
          <section class="card tight grow-card">
            <h3><Icon name="history" />{t('pv.log')}</h3>
            <div class="seg full sm">
              {Object.keys(EV_FILTER).map((k) => <button key={k} class={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t('pv.f.' + k)}</button>)}
            </div>
            <ol class="evlog" data-evlog>
              {log.map((e, i) => <li key={i} class={'ev-' + e.type.replace(/\./g, '-')}><span class="mono">{e.t.toFixed(1)}</span><span>{evLabel(e.type)}</span>{e.cash != null && <em>{fmtN(e.cash)}</em>}</li>)}
              {!log.length && <li class="muted">{t('pv.logEmpty')}</li>}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
