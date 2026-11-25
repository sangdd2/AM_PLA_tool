// SCENE side panels: Hierarchy (virtualised), Asset Library, Layers, Inspector, Camera, Validation.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore, t } from '../ui.jsx';
import { goToIssue } from '../panels.jsx';
import { FRAME_ASPECTS } from '../viewport.js';
import { quatFromEuler, eulerFromQuat } from '../../shared/scene_ops.js';
import modelIndex from '../../../data/models/index.json';
import { sceneModel, LAYERS, selFor, selNodes, nodeOfSel, flagUp, addedById, nodeName, nodePath } from './graph.js';
import {
  ctx, worldOf, setTransforms, resetNodes, resetAll, setFlags, deleteNodes, addAsset, renameAdded, setCameraPose,
} from './edit.js';
import { thumbnail } from './thumbs.js';
import { assets } from '../assets.js';
import { ts } from './i18n.js';
import { outroAnchor, OUTRO_EASES } from '../../shared/outro.js'; // OUTROLOGIC

const vp = () => window.__vp;
const model = () => sceneModel(ctx.env);
const f2 = (v) => (Number.isFinite(v) ? (Math.round(v * 100) / 100).toString() : '');
const hex = (c) => '#' + Number(c).toString(16).padStart(6, '0');
const KIND_ICON = { tree: '🌲', machine: '⚙', storage: '▦', forklift: '⛟', truckSlot: 'P', logger: '☺', truckSpawn: '⇥', exit: '⇤', logSource: '◎', truck: '🚚', truckManager: 'T' };
const KIND_KEY = { tree: 'kind.tree', machine: 'kind.machine', storage: 'kind.storage', forklift: 'kind.forklift', truckSlot: 'kind.truckSlot', logger: 'kind.logger', logSource: 'kind.logSource', truckSpawn: 'kind.spawn', exit: 'kind.exit' };
const kindLabel = (k) => { const key = KIND_KEY[k]; const v = key ? t(key) : k; return v === key ? k : v; };

// ======================= Hierarchy =======================
const ROW = 22;
export function HierarchyPanel() {
  useStore();
  const m = model();
  const level = M.level;
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('parent');
  const [open, setOpen] = useState(() => new Set(['@added', ...m.roots.filter((r) => r.children.length < 30).map((r) => r.id)]));
  const [scroll, setScroll] = useState(0);
  const [hgt, setHgt] = useState(400);
  const box = useRef(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setHgt(el.clientHeight || 400));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sel = M.sel;
  const selected = new Set(selNodes(m, sel));
  const primary = nodeOfSel(m, sel);
  // reveal the selected node (viewport click): expand its ancestors once per selection
  const lastSel = useRef(null);
  useEffect(() => {
    if (!primary || primary === lastSel.current) return;
    lastSel.current = primary;
    const n = m.byId.get(primary);
    if (!n) return;
    const next = new Set(open);
    let p = n.parentId ? m.byId.get(n.parentId) : null;
    let changed = false;
    while (p) { if (!next.has(p.id)) { next.add(p.id); changed = true; } p = p.parentId ? m.byId.get(p.parentId) : null; }
    if (mode === 'layer' && !next.has('@' + n.layer)) { next.add('@' + n.layer); changed = true; }
    if (changed) setOpen(next);
    setTimeout(() => {
      const i = rowsRef.current.findIndex((r) => r.id === primary);
      const el = box.current;
      if (i >= 0 && el && (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
    }, 0);
  }, [primary]);

  const rows = useMemo(() => {
    const out = [];
    const added = level.addedNodes || [];
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      for (const a of added) if ((a.name || a.model).toLowerCase().includes(s)) out.push({ id: a.id, depth: 0, name: a.name || a.model, added: true, path: ts('h.added') });
      for (const n of m.nodes) {
        if (out.length >= 400) break;
        if (n.name.toLowerCase().includes(s) || (n.entity && kindLabel(n.entity.kind).toLowerCase().includes(s))) out.push({ id: n.id, depth: 0, n, path: nodePath(m, n.parentId) });
      }
      return out;
    }
    if (added.length) {
      out.push({ id: '@added', group: true, depth: 0, name: `${ts('h.added')} (${added.length})` });
      if (open.has('@added')) for (const a of added) out.push({ id: a.id, depth: 1, name: a.name || a.model, added: true });
    }
    const walk = (n, d) => {
      out.push({ id: n.id, depth: d, n });
      if (n.children.length && open.has(n.id)) for (const c of n.children) walk(c, d + 1);
    };
    if (mode === 'layer') {
      for (const L of LAYERS) {
        const tops = m.nodes.filter((n) => n.layer === L && (!n.parentId || m.byId.get(n.parentId).layer !== L));
        if (!tops.length) continue;
        out.push({ id: '@' + L, group: true, depth: 0, name: `${ts('l.' + L)} (${m.nodes.filter((n) => n.layer === L).length})` });
        if (open.has('@' + L)) for (const n of tops) walk(n, 1);
      }
    } else for (const r of m.roots) walk(r, 0);
    return out;
  }, [q, mode, open, level.addedNodes, m]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const toggle = (id) => { const next = new Set(open); if (next.has(id)) next.delete(id); else next.add(id); setOpen(next); };
  const pick = (id, e) => {
    const v = vp();
    if (v) v.selectNode(id, { toggle: e && (e.shiftKey || e.ctrlKey || e.metaKey) });
    else M.setSel(selFor(m, M.level, id));
  };
  const focus = (id) => { pick(id); setTimeout(() => vp() && vp().focusNodes([id]), 0); };
  const overrides = level.sceneOverrides || {};
  const start = Math.max(0, Math.floor(scroll / ROW) - 10);
  const end = Math.min(rows.length, start + Math.ceil(hgt / ROW) + 20);
  const onKey = (e) => {
    if (e.key === 'Enter' && rows.length && !rows[0].group) { e.preventDefault(); focus(rows[0].id); }
    if (e.key === 'Escape') setQ('');
  };
  return (
    <div class="sc-hier">
      <div class="sc-hbar">
        <input class="sc-search" type="search" placeholder={ts('h.search')} value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={onKey} data-scene="search" />
        <div class="seg sm">
          <button class={mode === 'parent' ? 'on' : ''} onClick={() => setMode('parent')}>{ts('h.byParent')}</button>
          <button class={mode === 'layer' ? 'on' : ''} onClick={() => setMode('layer')}>{ts('h.byLayer')}</button>
        </div>
      </div>
      <div class="sc-hmeta">{q.trim() ? ts('h.results', { n: rows.length }) : ts('h.nodes', { n: m.nodes.length + (level.addedNodes || []).length })}
        {!q.trim() && <span><button class="sc-link" onClick={() => setOpen(new Set(['@added', ...LAYERS.map((L) => '@' + L), ...m.nodes.filter((n) => n.children.length).map((n) => n.id)]))} data-scene="expand-all">{ts('h.expandAll')}</button> · <button class="sc-link" onClick={() => setOpen(new Set())}>{ts('h.collapseAll')}</button></span>}</div>
      <div class="sc-hlist" ref={box} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} data-scene="hierarchy">
        <div style={{ height: rows.length * ROW + 'px', position: 'relative' }}>
          {rows.slice(start, end).map((r, k) => {
            const i = start + k;
            if (r.group) {
              return (
                <div key={r.id} class="sc-row grp" data-group={r.id} style={{ top: i * ROW + 'px', paddingLeft: 6 + (r.depth || 0) * 12 + 'px' }} onClick={() => { toggle(r.id); if (r.sel) M.setSel(r.sel); }}>
                  <span class="sc-caret">{open.has(r.id) ? '▾' : '▸'}</span><span class="sc-name">{r.name}</span>
                </div>
              );
            }
            if (r.marker) {
              const on = sel && (sel.kind === 'marker' || sel.kind === 'waterfall' || sel.kind === 'emojiStop' || sel.kind === 'cargo' || sel.kind === 'cargoModel' || sel.kind === 'carryMachine') && sel.id === r.id;
              return (
                <div key={r.id} data-marker={r.id} class={'sc-row sc-mkrow' + (on ? ' on pri' : '')} style={{ top: i * ROW + 'px', paddingLeft: 6 + r.depth * 12 + 'px' }}
                  title={r.path ? `${r.path} / ${r.name}` : r.name} onClick={() => M.setSel(r.sel)} onDblClick={() => { M.setSel(r.sel); setTimeout(() => vp() && vp().focusSelection(), 0); }}>
                  <span class="sc-caret" /><span class="sc-badge mk">◉</span><span class="sc-name">{r.name}</span>{r.path && <span class="sc-path">{r.path}</span>}
                </div>
              );
            }
            const n = r.n;
            const o = overrides[r.id] || (r.added ? addedById(level, r.id) : null) || {};
            const hidden = !!o.hidden, locked = !!o.locked;
            const edited = !!(o.pos || o.rot || o.scale);
            return (
              <div key={r.id} data-node={r.id} class={'sc-row' + (selected.has(r.id) ? ' on' : '') + (hidden ? ' off' : '') + (r.id === primary ? ' pri' : '')}
                style={{ top: i * ROW + 'px', paddingLeft: 6 + r.depth * 12 + 'px' }} title={r.path ? `${r.path} / ${r.name || n.name}` : (n ? n.name : r.name)}
                onClick={(e) => pick(r.id, e)} onDblClick={() => focus(r.id)}>
                <span class="sc-caret" onClick={(e) => { e.stopPropagation(); if (n && n.children.length) toggle(r.id); }}>{n && n.children.length && !q.trim() ? (open.has(r.id) ? '▾' : '▸') : ''}</span>
                {n && n.entity && <span class="sc-badge" title={kindLabel(n.entity.kind)}>{KIND_ICON[n.entity.kind] || '◆'}</span>}
                {r.added && <span class="sc-badge add">+</span>}
                <span class="sc-name">{r.name || n.name}</span>
                {r.path && <span class="sc-path">{r.path}</span>}
                {edited && <span class="sc-dot" title={ts('i.overridden')} />}
                <button class={'sc-ico' + (hidden ? ' act' : '')} title={ts('h.hide')} onClick={(e) => { e.stopPropagation(); setFlags([r.id], { hidden: !hidden }); }}>{hidden ? '◌' : '●'}</button>
                <button class={'sc-ico' + (locked ? ' act' : '')} title={ts('h.lock')} onClick={(e) => { e.stopPropagation(); setFlags([r.id], { locked: !locked }); }}>{locked ? '🔒' : '·'}</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ======================= Asset library =======================
function Thumb({ id }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    const v = vp();
    if (v && assets.bank) thumbnail(v.renderer, assets.bank, id).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [id]);
  return url ? <img src={url} alt="" draggable={false} /> : <span class="sc-thumb-wait">{ts('a.rendering')}</span>;
}
let avail = null;
function availableModels() {
  if (!avail && assets.bank) avail = (modelIndex.models || []).filter((x) => { try { return !!(assets.bank.cloneScene && assets.bank.cloneScene(x.id)); } catch { return false; } });
  return avail || [];
}
export function AssetPanel() {
  useStore();
  const models = availableModels();
  const add = (id) => {
    const v = vp();
    const p = v ? v.viewCenterGround() : [0, 0, 0];
    const nid = addAsset(id, [p[0], 0, p[2]]);
    if (v) v.selectNode(nid);
  };
  return (
    <div class="pn">
      <p class="pn-hint">{ts('a.hint')}</p>
      <div class="sc-assets" data-scene="assets">
        {models.map((x) => (
          <div key={x.id} class="sc-asset" draggable onDragStart={(e) => { e.dataTransfer.setData('text/lc-model', x.id); e.dataTransfer.effectAllowed = 'copy'; }} data-model={x.id} title={x.note || x.id}>
            <div class="sc-thumb"><Thumb id={x.id} /></div>
            <div class="sc-aname">{x.id}</div>
            <div class="sc-ameta">{x.cat} · {ts('a.tris', { n: x.tris })}</div>
            <button class="sh-btn" onClick={() => add(x.id)} data-add={x.id}>{ts('a.add')}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ======================= Layers =======================
const LAYER_ROWS = ['ground', 'road', 'props', 'trees', 'buildings', 'gameplay', 'fx', 'routes', 'frames', 'grid', 'anchors', 'sawmillMarkers', 'cameras'];
export function LayersPanel() {
  useStore();
  const L = { ...(vp() ? vp().layers : {}) };
  const set = (k, on) => { if (k === 'frames') M.setUi({ frame: on }); else M.setUi({ scLayers: { ...(M.ui.scLayers || {}), [k]: on } }); };
  const out = vp() ? vp().outside : { portrait: [], landscape: [] };
  return (
    <div class="pn" data-scene="layers">
      <h4>{ts('l.title')}</h4>
      {LAYER_ROWS.map((k) => {
        const on = k === 'frames' ? !!M.ui.frame : L[k] !== false;
        return (
          <label key={k} class="fx fx-c" data-layer={k}>
            <input type="checkbox" checked={on} onChange={(e) => set(k, e.currentTarget.checked)} />
            <span class="fx-l">{ts('l.' + k)}</span>
          </label>
        );
      })}
      <h4>{ts('c.title')}</h4>
      <label class="fx fx-c" data-layer="outside">
        <input type="checkbox" checked={!!M.ui.scOutside} onChange={(e) => M.setUi({ scOutside: e.currentTarget.checked })} />
        <span class="fx-l">{ts('l.outside')}</span>
      </label>
      <p class={'pn-hint' + (out[M.orientation].length ? ' bad' : '')} data-outside={out[M.orientation].length}>
        {ts('l.outsideN', { n: out.portrait.length, o: ts('view.portrait') })}<br />{ts('l.outsideN', { n: out.landscape.length, o: ts('view.landscape') })}
      </p>
      {M.ui.scOutside && out[M.orientation].slice(0, 30).map((id) => (
        <button key={id} class="sc-orow" onClick={() => { vp().selectNode(id); vp().focusNodes([id]); }}>{nodeName(model(), M.level, id)}</button>
      ))}
    </div>
  );
}

// ======================= Inspector =======================
function Vec3({ label, unit, value, step = 0.1, onSet, name }) {
  return (
    <div class="sc-vec" data-field={name}>
      <span class="sc-vl">{label}</span>
      {[0, 1, 2].map((i) => (
        <label key={i} class="sc-vi"><em>{'xyz'[i]}</em>
          <input type="number" step={step} value={f2(value[i])} data-f={`${name}.${i}`}
            onChange={(e) => { const v = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(v)) onSet(i, v); }} />
        </label>
      ))}
      <span class="fx-u">{unit}</span>
    </div>
  );
}
export function InspectorPanel() {
  useStore();
  const m = model();
  const sel = M.sel;
  if (sel && sel.kind === 'camera') return <CameraPanel />;
  const ids = selNodes(m, sel);
  const nOver = Object.keys(M.level.sceneOverrides || {}).length;
  if (!ids.length) {
    return (
      <div class="pn">
        <p class="pn-empty">{ts('i.none')}</p>
        <p class="pn-hint">{ts('i.overrides', { n: nOver })}</p>
        <button class="sh-btn" disabled={!nOver} onClick={() => resetAll()} data-scene="reset-all">{ts('i.resetAll')}</button>
      </div>
    );
  }
  const id = ids[0];
  const n = m.byId.get(id);
  const added = addedById(M.level, id);
  const w = worldOf(id) || { pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1] };
  const euler = eulerFromQuat(w.rot).map((v) => (v > 180 ? v - 360 : v));
  const o = (M.level.sceneOverrides || {})[id] || {};
  const hidden = added ? !!added.hidden : !!o.hidden;
  const locked = added ? !!added.locked : !!o.locked;
  const box = vp() ? vp().nodeBox([id]) : null;
  const size = box && !box.isEmpty() ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] : null;
  const key = (f) => `insp:${id}:${f}`;
  const setPos = (i, v) => { const p = w.pos.slice(); p[i] = v; setTransforms([{ id, pos: p }], 'scene.move', key('pos')); };
  const setRot = (i, v) => { const e = euler.slice(); e[i] = v; setTransforms([{ id, rot: quatFromEuler(e) }], 'scene.rotate', key('rot')); };
  const setScale = (i, v) => { const s = w.scale.slice(); s[i] = v; setTransforms([{ id, scale: s }], 'scene.scale', key('scale')); };
  const ent = n && n.entity;
  const parent = n && n.parentId;
  return (
    <div class="pn" data-scene="inspector">
      {ids.length > 1 && <p class="pn-hint sc-multi">{ts('i.multi', { n: ids.length })}</p>}
      <dl class="kv">
        <dt>{ts('i.name')}</dt>
        <dd>{added ? <input class="sc-text" value={added.name || ''} onChange={(e) => renameAdded(id, e.currentTarget.value)} data-f="name" /> : <span data-f="name">{n ? n.name : id}</span>}</dd>
        {ent && <><dt>{ts('i.entity')}</dt><dd>{KIND_ICON[ent.kind] || ''} {kindLabel(ent.kind)}</dd></>}
        <dt>{ts('i.layer')}</dt><dd>{n ? ts('l.' + n.layer) : ts('h.added')}</dd>
        {(n?.model || added?.model) && <><dt>{ts('i.model')}</dt><dd class="mono">{n?.model || added.model}</dd></>}
      </dl>
      <p class="pn-hint">{ts('i.world')}</p>
      <Vec3 label={ts('i.pos')} unit="m" value={w.pos} step={0.5} onSet={setPos} name="pos" />
      <Vec3 label={ts('i.rot')} unit="°" value={euler} step={5} onSet={setRot} name="rot" />
      <Vec3 label={ts('i.scale')} unit="×" value={w.scale} step={0.1} onSet={setScale} name="scale" />
      {size && <div class="sc-vec"><span class="sc-vl">{ts('i.bounds')}</span><span class="mono sc-size">{size.map((v) => v.toFixed(2)).join(' × ')} m</span></div>}
      <div class="row sc-btns">
        <button class="sh-btn" onClick={() => resetNodes(ids)} disabled={!ids.some((x) => (M.level.sceneOverrides || {})[x]?.pos || addedById(M.level, x))} data-scene="reset">{ts('i.reset')}</button>
        <button class="sh-btn" onClick={() => vp() && vp().focusNodes(ids)}>{ts('i.focus')}</button>
        {parent && <button class="sh-btn" onClick={() => vp().selectNode(parent)}>{ts('i.parent')}</button>}
        <button class="sh-btn" onClick={() => setFlags(ids, { hidden: !hidden })}>{hidden ? ts('i.show') : ts('i.hide')}</button>
        <button class="sh-btn" onClick={() => setFlags(ids, { locked: !locked })}>{locked ? ts('i.unlock') : ts('i.lock')}</button>
        {added && <button class="sh-btn sc-danger" onClick={() => { deleteNodes(ids); M.setSel(null); }} data-scene="delete">{ts('i.delete')}</button>}
      </div>
      {ent && (
        <section class="pn-card sc-ent">
          <strong>{ts('i.gameplay')}</strong>
          <span class="pn-hint">{ts('i.gameplayHint')}</span>
          <button class="sh-btn" onClick={() => M.setWorkspace('gameplay')} data-scene="gameplay-link">{t('ws.gameplay')} →</button>
        </section>
      )}
      <hr class="sc-hr" />
      <button class="sh-btn" disabled={!Object.keys(M.level.sceneOverrides || {}).length} onClick={() => resetAll()} data-scene="reset-all">{ts('i.resetAll')}</button>
    </div>
  );
}

// ======================= Camera =======================
const POSES = ['gameplay', 'intro', 'outro'];
export function CameraPanel() {
  useStore();
  const lv = M.level;
  const cam = lv.view.camera || {};
  const o = M.orientation;
  const lay = lv.view.layouts[o];
  const pose = M.sel && M.sel.kind === 'camera' ? M.sel.id : (M.ui.scCamPose || 'gameplay');
  // OUTROLOGIC: the outro anchor is the resolved one (parking lot by default; an edit makes it 'custom')
  const outro = pose === 'outro' ? outroAnchor(lv) : null;
  const p = pose === 'intro' ? (cam.intro?.startPoint || lv.layout?.camera?.start?.pos) : pose === 'outro' ? outro.point : cam.gameplay?.pos;
  const rot = cam.gameplay?.rot || [40, 0, 0];
  const v = vp();
  const looking = v && v.view === 'cam';
  const orthoPath = pose === 'gameplay' ? `view.layouts.${o}.orthoSize` : `view.camera.${pose}.orthographicSize`;
  const ortho = pose === 'gameplay' ? lay.orthoSize : pose === 'outro' ? outro.orthographicSize : cam.intro?.orthographicSize ?? (lay.orthoSize * Math.tan((lv.layout?.camera?.intro?.introFOV || 11) * Math.PI / 360) / Math.tan((cam.gameplay?.fov || 40) * Math.PI / 360));
  const setOutro = (label, patch) => M.commit(ts('scene.camera'), (l) => {
    const a = outroAnchor(l), o2 = l.view.camera.outro || {};
    l.view.camera.outro = { ...o2, anchorKind: 'custom', point: a.point.slice(), rot: a.rot.slice(), orthographicSize: a.orthographicSize, moveDuration: a.moveDuration, holdDuration: a.holdDuration, ease: a.ease, ...patch };
  }, { detail: label });
  const setOrtho = (val) => (pose === 'outro' ? setOutro('view.camera.outro.orthographicSize', { orthographicSize: val }) : M.setField(orthoPath, val, ts('scene.camera'), { detail: orthoPath }));
  const selectPose = (x) => { M.setSel({ kind: 'camera', id: x }); M.setUi({ scCamPose: x }); if (looking) v.setView('cam', x); };
  return (
    <div class="pn" data-scene="camera">
      <p class="pn-hint">{ts('c.hint')}</p>
      <div class="seg full" role="group" aria-label={ts('c.pose')}>
        {POSES.map((x) => <button key={x} class={pose === x ? 'on' : ''} onClick={() => selectPose(x)} data-pose={x}>{ts('c.' + x)}</button>)}
      </div>
      {p && <Vec3 label={ts('c.pos')} unit="m" value={p} step={1} name="cam.pos" onSet={(i, val) => { const q = p.slice(); q[i] = val; setCameraPose(pose, { pos: q }); }} />}
      {pose === 'gameplay' && <Vec3 label={ts('c.rot')} unit="°" value={rot} step={1} name="cam.rot" onSet={(i, val) => { const r = rot.slice(); r[i] = val; setCameraPose('gameplay', { rot: r }); }} />}
      {pose === 'outro' && (
        <div class="row" data-outro="anchor">
          <label class="fx"><span>{ts('c.outroDur')}</span>
            <input type="number" min="0" max="10" step="0.1" value={outro.moveDuration} onChange={(e) => setOutro('moveDuration', { moveDuration: Math.max(0, Number(e.currentTarget.value) || 0) })} data-scene="outro-dur" />
          </label>
          <label class="fx"><span>{ts('c.outroEase')}</span>
            <select value={outro.ease} onChange={(e) => setOutro('ease', { ease: e.currentTarget.value })} data-scene="outro-ease">
              {OUTRO_EASES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <button onClick={() => M.commit(ts('scene.camera'), (l) => { const o2 = { ...(l.view.camera.outro || {}) }; for (const k of ['point', 'rot', 'orthographicSize']) delete o2[k]; l.view.camera.outro = { ...o2, anchorKind: 'parking' }; })} data-scene="outro-parking">{ts('c.outroParking')}</button>
          <output>{outro.anchorKind}</output>
        </div>
      )}
      {Number.isFinite(ortho) && (
        <label class="fx" data-field="ortho">
          <span class="fx-l">{ts('c.ortho')}{pose === 'gameplay' ? ` (${o === 'landscape' ? ts('view.landscape') : ts('view.portrait')})` : ''}</span>
          <input type="range" min="5" max="250" step="0.5" value={ortho} onInput={(e) => setOrtho(Number(e.currentTarget.value))} data-scene="ortho" />
          <output>{+ortho.toFixed(2)}</output>
        </label>
      )}
      <div class="row">
        <div class="seg sm">
          {['portrait', 'landscape'].map((x) => <button key={x} class={o === x ? 'on' : ''} onClick={() => M.setOrientation(x)} data-ori={x}>{ts('view.' + x)}</button>)}
        </div>
        <label class="fx"><span>{ts('c.aspect')}</span>
          <select value={o === 'landscape' ? '16:9' : (M.ui.aspect || '9:16')} disabled={o === 'landscape'} onChange={(e) => M.setUi({ aspect: e.currentTarget.value })}>
            {Object.keys(FRAME_ASPECTS).filter((a) => a !== '16:9').map((a) => <option key={a} value={a}>{a}</option>)}
            {o === 'landscape' && <option value="16:9">16:9</option>}
          </select>
        </label>
      </div>
      <div class="row">
        <button class={'sh-btn' + (looking ? ' on' : '')} onClick={() => (looking ? v.setView('persp') : v && v.setView('cam', pose))} data-scene="look">{looking ? ts('c.exitLook') : ts('c.look')}</button>
        <button class={'sh-btn' + (v && v.view === 'game' ? ' on' : '')} onClick={() => v && v.setView(v.view === 'game' ? 'persp' : 'game')}>{ts('view.game')}</button>
      </div>
      {cam.drag && (
        <>
          <h4>{ts('c.limits')}</h4>
          <label class="fx" data-field="drag.rotated">
            <span class="fx-l">{ts('c.rotated')}</span>
            <input type="checkbox" checked={cam.drag.rotated === true} data-path="view.camera.drag.rotated"
              onChange={(e) => M.setField('view.camera.drag.rotated', e.currentTarget.checked, ts('scene.camera'))} />
          </label>
          {cam.drag.rotated === true && (
            <label class="fx" data-field="drag.yaw">
              <span class="fx-l">{ts('c.dragYaw')}</span>
              <input type="number" step="1" placeholder={String(cam.gameplay?.rot?.[1] ?? 0)} value={Number.isFinite(cam.drag.yaw) ? cam.drag.yaw : ''} data-path="view.camera.drag.yaw"
                onChange={(e) => { const raw = e.currentTarget.value.trim(), val = Number(raw); if (raw === '') M.setField('view.camera.drag.yaw', null, ts('scene.camera')); else if (Number.isFinite(val)) M.setField('view.camera.drag.yaw', val, ts('scene.camera')); }} />
              <em class="fx-u">°</em>
            </label>
          )}
          {cam.drag.rotated === true && <p class="small mono">{ts('c.dragHint')}</p>}
          {['minX', 'maxX', 'minY', 'maxY'].map((k2) => (
            <label key={k2} class="fx" data-field={'drag.' + k2}>
              <span class="fx-l">{ts('c.' + k2)}</span>
              <input type="number" step="1" value={cam.drag[k2] ?? ''} data-path={`view.camera.drag.${k2}`}
                onChange={(e) => { const val = Number(e.currentTarget.value); if (Number.isFinite(val)) M.setField(`view.camera.drag.${k2}`, val, ts('scene.camera')); }} />
              <em class="fx-u">m</em>
            </label>
          ))}
          {['speedX', 'speedY'].map((k2) => (
            <label key={k2} class="fx" data-field={'drag.' + k2}>
              <span class="fx-l">{ts('c.' + k2)}</span>
              <input type="number" step="0.05" min="0.1" max="10" value={cam.drag[k2] ?? 1} data-path={`view.camera.drag.${k2}`}
                onChange={(e) => { const val = Number(e.currentTarget.value); if (Number.isFinite(val) && val > 0) M.setField(`view.camera.drag.${k2}`, val, ts('scene.camera')); }} />
              <em class="fx-u">×</em>
            </label>
          ))}
        </>
      )}
      <h4>{ts('c.focus')}</h4>
      <span class="mono small">{o}: {lay.focus.map((x) => x.toFixed(2)).join(', ')}</span>
    </div>
  );
}

// ======================= Validation (with "fix") =======================
const SEV_KEY = { error: 'val.errors', warn: 'val.warnings', info: 'val.info' };
const codeTitle = (c) => { const v = t('code.' + c); return v === 'code.' + c ? c : v; };
export function ValidationPanel() {
  useStore();
  const issues = M.issues || [];
  // moves that broke a link the validator does not list (shared moveNode warnings) are shown first
  const extra = ctx.warnings.filter((w) => !issues.some((i) => i.id === w.id || (i.code === w.code && i.ref?.id === w.ref?.id)));
  const all = [...extra, ...issues];
  return (
    <div class="pn" data-scene="validation">
      <div class="row">
        {Object.keys(SEV_KEY).map((s) => <span key={s} class={'badge ' + s}>{all.filter((i) => i.severity === s).length} {t(SEV_KEY[s])}</span>)}
      </div>
      <p class="pn-hint">{t('val.help')}</p>
      {!all.length && <p class="pn-empty">{t('val.ok')}</p>}
      {all.map((i) => (
        <div key={i.id} role="button" tabIndex={0} class={'vl-row ' + i.severity} data-code={i.code} data-ref={i.ref && i.ref.id} onClick={() => goToIssue(i)} title={t('val.jump')}>
          <span class="vl-title">{codeTitle(i.code)}</span>
          <span class="vl-msg">{i.message_vi || i.message}</span>
          {i.fix && <span class="vl-fix">{t('val.fix')}: {i.fix}</span>}
          <span class="vl-code">{i.code}</span>
        </div>
      ))}
    </div>
  );
}

export { kindLabel, nodeName };
