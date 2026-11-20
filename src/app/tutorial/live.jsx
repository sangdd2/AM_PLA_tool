// LiveGame: the real playable (createPlayable + the sequence layer, same path as the Preview and the ad) in a phone frame,
// rebuilt 400 ms after a level edit. Used by the Tutorial tab. pick(cb): the next click on the game picks a target
// ({kind:'plane'|'gate'|'slot'|'ui', ...}) instead of playing.
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { createPlayable } from '../../runtime/index.js';
import { installSequence } from '../../runtime/sequence_play.js';
import { getGameplay } from '../../shared/gameplay.js';
import { assets, loadAssetsOnce } from '../assets.js';

// screen point (px in the game container) -> target, from the HUD DOM first, then the 3D actors (nearest projected)
export function pickAt(game, container, x, y) {
  const r = container.getBoundingClientRect();
  const snap = game && game.sim ? game.sim.snapshot() : null;
  // rect test (the HUD layer is pointer-events:none, so elementsFromPoint would miss it); the smallest visible box wins
  const hits = [...container.querySelectorAll('[data-btn],[data-ui]')].filter((b) => !/^pan:/.test(b.dataset.btn || '')).map((b) => ({ b, q: b.getBoundingClientRect() }))
    .filter(({ b, q }) => q.width > 0 && q.height > 0 && b.offsetParent !== null && !b.closest('[data-sequence]')
      && r.left + x >= q.left && r.left + x <= q.right && r.top + y >= q.top && r.top + y <= q.bottom)
    .sort((a, c) => a.q.width * a.q.height - c.q.width * c.q.height);
  for (const { b } of hits) {
    const id = b.dataset.btn || b.dataset.ui;
    const m = /^truck\.(\d+)$/.exec(id);
    if (m) {
      const p = snap && snap.planes.find((q) => String(q.id) === m[1]);
      return { kind: 'plane', which: p && p.state === 'ReadyToLeave' ? 'ready' : p && p.state === 'Waiting' ? 'waiting' : 'any' };
    }
    if (id === 'unlock.0' || id === 'unlock.1') {
      const kind = id === 'unlock.1' ? 'gate' : 'slot';
      const next = snap && snap[kind + 's'].find((g) => !g.unlocked);
      return { kind, index: next ? next.index : 'next' };
    }
    if (id === 'hand' || id === 'tutorialText') continue;
    return { kind: 'ui', id };
  }
  const cam = game && game.view && game.view.camera;
  if (!cam || !snap) return null;
  const W = r.width || 1, H = r.height || 1;
  let best = null;
  const near = (u, hit) => {
    const v = cam.position.clone().set(u[0], u[1], -u[2]).project(cam);
    if (v.z > 1) return;
    const d = Math.hypot((v.x * 0.5 + 0.5) * W - x, (-v.y * 0.5 + 0.5) * H - y);
    if (d < 70 && (!best || d < best.d)) best = { d, hit };
  };
  for (const p of snap.planes) near([p.pos[0], p.pos[1] + 2, p.pos[2]], { kind: 'plane', which: p.state === 'ReadyToLeave' ? 'ready' : p.state === 'Waiting' ? 'waiting' : 'any' });
  for (const g of snap.gates) near(g.pos, { kind: 'gate', index: g.index });
  for (const s of snap.slots) near(s.pos, { kind: 'slot', index: s.index });
  return best ? best.hit : null;
}

export function LiveGame({ w = 300, h = 540, land = false, picking = null, onPick, apiRef }) {
  const box = useRef(null);
  const game = useRef(null);
  const [err, setErr] = useState('');
  const [key, setKey] = useState(0);
  const W = land ? h : w, H = land ? w : h;
  useEffect(() => {
    let alive = true;
    let timer = 0;
    let built = M.level;
    loadAssetsOnce().then(() => {
      if (!alive || !box.current) return;
      try {
        installSequence(getGameplay(M.level));
        const g = createPlayable({ container: box.current, level: M.level, bank: assets.bank, env: assets.env,
          options: { seed: 1, audio: false, onCta: () => true, onTrack: (name, data) => { const l = (g.track = g.track || []); l.push({ name, data }); if (l.length > 60) l.shift(); } } });
        game.current = g;
        window.__tutorialGame = g;
        g.start();
        setErr('');
      } catch (e) { setErr(String((e && e.message) || e)); }
    });
    const unsub = M.subscribe(() => {
      if (M.level === built) return;
      built = M.level;
      clearTimeout(timer);
      timer = setTimeout(() => alive && setKey((k) => k + 1), 400);
    });
    return () => { alive = false; unsub(); clearTimeout(timer); if (game.current) game.current.destroy(); game.current = null; };
  }, [key]);
  if (apiRef) apiRef.current = { get game() { return game.current; }, restart: () => setKey((k) => k + 1), container: () => box.current };
  const click = (e) => {
    if (!picking) return;
    e.preventDefault(); e.stopPropagation();
    const r = box.current.getBoundingClientRect();
    const sc = r.width / W;
    const hit = pickAt(game.current, box.current, (e.clientX - r.left) / sc, (e.clientY - r.top) / sc);
    onPick && onPick(hit);
  };
  return (
    <div class="tu-phone" style={{ width: W + 'px', height: H + 'px' }}>
      <div class="tu-game" ref={box} />
      {picking && <div class="tu-pick" data-tu-pick onPointerDown={click}><span>{picking}</span></div>}
      {err && <div class="pv-err">{err}</div>}
    </div>
  );
}
