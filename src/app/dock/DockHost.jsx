// <DockHost centre={vnode}/>: zones around a centre area + floating windows + PiP. State lives in the layout store (index.js).
import { useEffect, useRef, useState } from 'preact/hooks';
import { layout, openFloat, closePanel, dockPanel, toggleMax } from './core.js';
import { getPanel, subscribePanels } from './registry.mjs';
import * as M from './model.mjs';
import './dock.css';

function useTick(sub) {
  const [, set] = useState(0);
  useEffect(() => sub(() => set((n) => n + 1)), []);
}
const useLayout = () => { useTick(layout.subscribe); return layout.get(); };

const body = (id) => { const p = getPanel(id); try { return p ? p.render() : null; } catch (e) { return <div class="dk-err">{String(e)}</div>; } };
const dropAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('[data-dz]') : null; };
const dropOf = (hit, x) => {
  if (!hit) return null;
  const zone = hit.getAttribute('data-dz');
  if (hit.hasAttribute('data-index')) { const r = hit.getBoundingClientRect(); return { zone, index: +hit.getAttribute('data-index') + (x > r.left + r.width / 2 ? 1 : 0) }; }
  return { zone, index: null };
};

/** drag helper: calls move(dx, dy, ev) while the pointer is down, end(ev, moved) on release */
function drag(e, move, end) {
  const x0 = e.clientX, y0 = e.clientY; let moved = false;
  const mv = (ev) => { const dx = ev.clientX - x0, dy = ev.clientY - y0; if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return; moved = true; move(dx, dy, ev); };
  const up = (ev) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); end && end(ev, moved); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}

function Tab({ id, zone, index, active }) {
  const p = getPanel(id) || {};
  const [dragging, setDragging] = useState(false);
  const down = (e) => {
    if (e.button !== 0 || e.target.closest('.dk-x')) return;
    drag(e, () => setDragging(true), (ev, moved) => {
      setDragging(false);
      if (!moved) return layout.set((s) => M.setZone(s, zone, { active: id }));
      const d = dropOf(dropAt(ev.clientX, ev.clientY), ev.clientX);
      if (d) dockPanel(id, d.zone, d.index);
      else { const h = document.querySelector('.dk-host').getBoundingClientRect(); openFloat(id, { x: ev.clientX - h.left - 40, y: ev.clientY - h.top - 12 }); }
    });
  };
  return (
    <div class={'dk-tab' + (active ? ' on' : '') + (dragging ? ' drag' : '')} data-dz={zone} data-index={index} onPointerDown={down} title={p.title}>
      {p.icon ? <span class="dk-ic">{p.icon}</span> : null}<span class="dk-tt">{p.title || id}</span>
      <button class="dk-x" title="Close" onClick={() => closePanel(id)}>×</button>
    </div>
  );
}

function Zone({ z, s }) {
  const zn = s.zones[z];
  if (!zn.tabs.length) return null;
  const horiz = z === 'left' || z === 'right';
  if (!zn.open) {
    return (
      <div class={'dk-rail dk-' + z} data-dz={z}>
        <button class="dk-b" title="Expand" onClick={() => layout.set((x) => M.setZone(x, z, { open: true }))}>{horiz ? (z === 'left' ? '»' : '«') : (z === 'top' ? '▾' : '▴')}</button>
        {zn.tabs.map((id) => { const p = getPanel(id) || {}; return <button class="dk-b" title={p.title} onClick={() => layout.set((x) => M.setZone(M.setZone(x, z, { active: id }), z, { open: true }))}>{p.icon || (p.title || id)[0]}</button>; })}
      </div>
    );
  }
  const size = M.zoneSize(z, zn.size, { w: innerWidth, h: innerHeight });
  const grip = (e) => {
    e.preventDefault();
    const sz0 = size, sign = z === 'left' || z === 'top' ? 1 : -1;
    drag(e, (dx, dy) => layout.set((x) => M.setZone(x, z, { size: sz0 + sign * (horiz ? dx : dy) })));
  };
  return (
    <section class={'dk-zone dk-' + z} style={horiz ? { width: size + 'px' } : { height: size + 'px' }}>
      <div class="dk-head" data-dz={z}>
        <div class="dk-tabs">{zn.tabs.map((id, i) => <Tab key={id} id={id} zone={z} index={i} active={id === zn.active} />)}</div>
        <button class="dk-b" title="Float" onClick={() => openFloat(zn.active)}>⧉</button>
        <button class="dk-b" title="Maximize" onClick={() => toggleMax(zn.active)}>▢</button>
        <button class="dk-b" title="Collapse" onClick={() => layout.set((x) => M.setZone(x, z, { open: false }))}>—</button>
      </div>
      <div class="dk-body" data-dz={z}>{zn.active && zn.active !== s.max ? body(zn.active) : null}</div>
      <div class={'dk-grip dk-grip-' + z} onPointerDown={grip} />
    </section>
  );
}

function Win({ f, host, s }) {
  const p = getPanel(f.id) || {};
  const r = host ? M.clampFloat(f, { w: host.clientWidth, h: host.clientHeight }) : f;
  const head = (e) => {
    if (e.target.closest('button')) return;
    const x0 = r.x, y0 = r.y; const el = e.currentTarget.parentNode;
    layout.set((s) => M.moveFloat(s, f.id, {}));
    drag(e, (dx, dy) => { el.classList.add('drag'); layout.set((s) => M.moveFloat(s, f.id, { x: x0 + dx, y: y0 + dy })); }, (ev, moved) => {
      el.classList.remove('drag');
      if (!moved || f.pip) return;
      const d = dropOf(dropAt(ev.clientX, ev.clientY), ev.clientX);
      if (d) dockPanel(f.id, d.zone, d.index);
    });
  };
  const size = (e) => {
    e.preventDefault(); e.stopPropagation();
    const w0 = r.w, h0 = r.h;
    drag(e, (dx, dy) => layout.set((s) => M.moveFloat(s, f.id, { w: Math.max(f.pip ? 160 : 200, w0 + dx), h: Math.max(f.pip ? 100 : 120, h0 + dy) })));
  };
  return (
    <div class={'dk-win' + (f.pip ? ' pip' : '')} style={{ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', zIndex: (f.pip ? 10000 : 100) + f.z }}
      onPointerDown={() => layout.get().focus !== f.id && layout.set((s) => M.reveal(s, f.id))}>
      <div class="dk-whead" onPointerDown={head}>
        {p.icon ? <span class="dk-ic">{p.icon}</span> : null}<span class="dk-tt">{p.title || f.id}{f.pip ? ' (PiP)' : ''}</span>
        {f.pip ? null : <button class="dk-b" title="Maximize" onClick={() => toggleMax(f.id)}>▢</button>}
        <button class="dk-b" title="Dock" onClick={() => dockPanel(f.id, M.ZONES.includes((getPanel(f.id) || {}).defaultZone) ? getPanel(f.id).defaultZone : 'bottom')}>⇲</button>
        <button class="dk-b" title="Close" onClick={() => closePanel(f.id)}>×</button>
      </div>
      <div class="dk-body">{s.max === f.id ? null : body(f.id)}</div>
      <div class="dk-size" onPointerDown={size} />
    </div>
  );
}

export function DockHost({ centre }) {
  const s = useLayout();
  useTick(subscribePanels);
  const ref = useRef(null);
  const [host, setHost] = useState(null);
  useEffect(() => { setHost(ref.current); const on = () => setHost(null) || setHost(ref.current); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []);
  const mp = s.max && getPanel(s.max);
  return (
    <div class="dk-host" ref={ref}>
      <Zone z="left" s={s} />
      <div class="dk-col">
        <Zone z="top" s={s} />
        <div class="dk-centre">{centre}</div>
        <Zone z="bottom" s={s} />
      </div>
      <Zone z="right" s={s} />
      {s.floats.map((f) => <Win key={f.id} f={f} host={host} s={s} />)}
      {mp ? (
        <div class="dk-max">
          <div class="dk-whead"><span class="dk-tt">{mp.title}</span><button class="dk-b" title="Restore" onClick={() => toggleMax(s.max)}>▣</button></div>
          <div class="dk-body">{body(s.max)}</div>
        </div>
      ) : null}
    </div>
  );
}

