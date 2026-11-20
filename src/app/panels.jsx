import { useRef, useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t, NumField, CheckField } from './ui.jsx';
import { HUD_ELEMENTS, ORIENTATIONS, routesByActor, findRoute, findEntity, moveTarget, unitOf } from './ops.js';
import { defaultLevel } from '../shared/index.js';
import { FRAME_ASPECTS } from './viewport.js';
const routeColor = (i) => [0x46e6ff, 0xffb41f, 0x7c6bff, 0x38e58f, 0xff5470][i % 5];

const STEP = 0.5;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round3 = (v) => Math.round(v * 1000) / 1000;
const focusRoute = (id) => window.__vp && window.__vp.focusRoute(id);

// ---------- Routes ----------
const ACTOR_KEY = { logger: 'routes.actor.logger', forklift: 'routes.actor.forklift', truck: 'routes.actor.truck', other: 'routes.actor.other', river1: 'routes.actor.river1', river2: 'routes.actor.river2' };
const ROLE_KEY = {
  toTree: 'role.toTree', fromTreeToSource: 'role.fromTreeToSource', routeToSource: 'role.routeToSource',
  fromSourceToMachine: 'role.fromSourceToMachine', returnFromMachineToSource: 'role.returnFromMachineToSource', toExit: 'role.toExit',
  toMachine1: 'role.toMachine', toMachine2: 'role.toMachine', toMachine3: 'role.toMachine',
  spawnToSlot1: 'role.spawnToSlot', spawnToSlot2: 'role.spawnToSlot', spawnToSlot3: 'role.spawnToSlot', spawnToFinalExit: 'role.spawnToFinalExit',
};
const shortName = (n) => String(n || '').split('/').pop().trim();
export function routeTitle(r, info) {
  if (!info) return r.name;
  if (info.title) return info.title; // MAP3 lane-2 river paths ('Waypoints 2 · k')
  const n = (info.role.match(/\d$/) || [''])[0];
  return `${shortName(info.owner)} · ${t(ROLE_KEY[info.role] || 'routes.actor.other', { n })}`;
}
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

export function RoutesPanel() {
  useStore();
  const { groups, idx } = routesByActor(M.level);
  const sel = M.sel;
  const cur = sel && sel.kind === 'route' ? findRoute(M.level, sel.id) : null;
  const order = (M.level.routes || []).map((r) => r.id);
  const bad = new Map();
  for (const i of M.issues) {
    if (!i.ref || i.ref.kind !== 'route' || i.severity === 'info') continue;
    bad.set(i.ref.id, i.severity === 'error' || bad.get(i.ref.id) === 'error' ? 'error' : 'warn');
  }
  const pick = (r) => {
    M.setSel({ kind: 'route', id: r.id });
    M.setTool('route');
    focusRoute(r.id);
  };
  return (
    <div class="pn">
      <p class="pn-hint">{t('routes.help')}</p>
      {!(M.level.routes || []).length && <p class="pn-empty">{t('routes.empty')}</p>}
      {cur && (
        <section class="pn-card">
          <strong>{routeTitle(cur, idx.get(cur.id))}</strong>
          <span class="rt-meta">{t('routes.points')} {cur.points.length} · {t('routes.length')} {(cur.lengthM ?? 0).toFixed(1)} m{sel.index != null ? ` · #${sel.index}` : ''}</span>
          <div class="row">
            <button class="sh-btn" onClick={() => focusRoute(cur.id)}>{t('vp.fit')}</button>
            <button class="sh-btn" onClick={() => M.clearRoute(cur.id)}>{t('routes.clear')}</button>
            {sel.index != null && (
              <button class="sh-btn" onClick={() => { M.deleteRoutePoint(cur.id, sel.index); M.setSel({ kind: 'route', id: cur.id }); }}>
                {t('routes.deletePoint')}
              </button>
            )}
          </div>
        </section>
      )}
      {Object.keys(ACTOR_KEY).map((a) => groups[a].length > 0 && (
        <section class="pn-group" key={a}>
          <h4>{t(ACTOR_KEY[a])}</h4>
          {groups[a].map((r) => (
            <button key={r.id} data-route={r.id} title={r.name} class={'rt-row' + (cur && cur.id === r.id ? ' on' : '')} onClick={() => pick(r)}>
              <span class="rt-sw" style={{ background: hex(routeColor(order.indexOf(r.id))) }} />
              <span class="rt-txt">
                <span class="rt-name">{routeTitle(r, idx.get(r.id))}</span>
                <span class="rt-meta">{t('routes.points')} {r.points.length} · {t('routes.length')} {(r.lengthM ?? 0).toFixed(1)} m</span>
              </span>
              {bad.has(r.id) && <span class={'rt-bad ' + bad.get(r.id)}>!</span>}
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

// ---------- Selection ----------
const KIND_LABEL = { route: 'kind.route', tree: 'kind.tree', storage: 'kind.storage', logger: 'kind.logger', forklift: 'kind.forklift', machine: 'kind.machine',
  truckSlot: 'kind.truckSlot', logSource: 'kind.logSource', spawn: 'kind.spawn', exit: 'kind.exit', focus: 'kind.focus' };
export function SelectionPanel() {
  useStore();
  const s = M.sel;
  if (!s) return <div class="pn"><p class="pn-empty">{t('sel.none')}</p></div>;
  let name = '';
  let xz = null;
  if (s.kind === 'route') {
    const r = findRoute(M.level, s.id);
    if (!r) return <div class="pn"><p class="pn-empty">{t('sel.none')}</p></div>;
    name = r.name;
    const p = s.index != null ? r.points[s.index] : null;
    if (p) xz = [p.pos[0], p.pos[2]];
  } else if (s.kind === 'focus') {
    name = t('sel.focus');
    xz = M.level.view.layouts[M.orientation].focus;
  } else {
    const e = findEntity(M.level, s.kind, s.id);
    const tg = moveTarget(M.level, s.kind, s.id, M.orientation);
    name = (e && (e.name || e.id)) || s.id;
    if (tg) xz = tg.anchor;
  }
  const nudge = (dx, dz) => M.nudge(dx, dz);
  return (
    <div class="pn">
      <dl class="kv">
        <dt>{t('sel.kind')}</dt><dd>{KIND_LABEL[s.kind] ? t(KIND_LABEL[s.kind]) : s.kind}{s.index != null ? ` #${s.index}` : ''}</dd>
        <dt>{t('sel.id')}</dt><dd>{name}</dd>
        <dt>{t('sel.pos')}</dt><dd>{xz ? `${xz[0].toFixed(2)}, ${xz[1].toFixed(2)}` : '-'}</dd>
      </dl>
      {xz && (
        <div class="nudge" role="group">
          <button class="sh-btn" onClick={() => nudge(-STEP, 0)}>←</button>
          <button class="sh-btn" onClick={() => nudge(0, STEP)}>↑</button>
          <button class="sh-btn" onClick={() => nudge(0, -STEP)}>↓</button>
          <button class="sh-btn" onClick={() => nudge(STEP, 0)}>→</button>
        </div>
      )}
      <p class="pn-hint">{t('sel.nudge')}</p>
      {s.kind === 'route' && s.index != null && (
        <button class="sh-btn" onClick={() => { M.deleteRoutePoint(s.id, s.index); M.setSel({ kind: 'route', id: s.id }); }}>
          {t('routes.deletePoint')}
        </button>
      )}
    </div>
  );
}

const fmtSec = (v) => (Number.isFinite(v) ? `${Math.round(v)} ${t('econ.sec')}` : '-');

// ---------- View / UI ----------
const ORI_KEY = { portrait: 'view.portrait', landscape: 'view.landscape' };
const HUD_ASPECT = { portrait: '9 / 16', landscape: '16 / 9' };
const PREVIEW_K = 0.4; // preview px per CSS px of the real canvas (offsets are authored at 1.0 UI scale)
const HUD_LABEL = { money: 'hud.money', dispatch: 'hud.dispatch', hand: 'hud.hand', tutorialText: 'hud.tutorialText', timer: 'hud.timer', endcard: 'hud.endcard', cta: 'hud.cta' };
export const hudLabel = (id) => (HUD_LABEL[id] ? t(HUD_LABEL[id]) : t('hud.unlock', { n: Number(id.split('.')[1]) + 1 }));

export function ViewPanel() {
  useStore();
  const o = M.orientation;
  const lay = M.level.view.layouts[o];
  const ui = M.ui;
  return (
    <div class="pn">
      <div class="seg" role="group">
        {ORIENTATIONS.map((x) => (
          <button key={x} class={o === x ? 'on' : ''} onClick={() => M.setOrientation(x)}>{t(ORI_KEY[x])}</button>
        ))}
      </div>
      <label class="fx fx-c">
        <input type="checkbox" checked={ui.frame} onChange={(e) => M.setUi({ frame: e.currentTarget.checked })} />
        <span class="fx-l">{t('view.frame')}</span>
      </label>
      <label class="fx">
        <span class="fx-l">{t('view.aspect')}</span>
        {/* landscape always uses 16:9 in the viewport (viewport.js frame), so the choice is disabled there */}
        <select value={o === 'landscape' ? '16:9' : (ui.aspect || '9:16')} disabled={o === 'landscape'} onChange={(e) => M.setUi({ aspect: e.currentTarget.value })}>
          {Object.keys(FRAME_ASPECTS).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </label>
      <label class="fx">
        <span class="fx-l">{t('view.orthoSize')}</span>
        <input type="range" min="5" max="120" step="0.5" value={lay.orthoSize}
          onInput={(e) => M.setField(`view.layouts.${o}.orthoSize`, Number(e.currentTarget.value))} />
        <output>{lay.orthoSize}</output>
      </label>
      <CameraFields />
      <h4>{t('view.hudTitle')}</h4>
      <p class="pn-hint">{t('view.hudHint')}</p>
      <HudFrame o={o} hud={lay.hud} />
      {ui.hudSel && lay.hud[ui.hudSel] && <HudEl o={o} id={ui.hudSel} el={lay.hud[ui.hudSel]} />}
      <button class="sh-btn" onClick={() => M.commit('view.reset', (l) => { l.view.layouts[o].hud = defaultLevel().view.layouts[o].hud; })}>
        {t('view.reset')}
      </button>
    </div>
  );
}

// Camera settings of view.camera (intro / outro / drag) with units.
const CAM_FIELDS = [
  ['drag', ['minX', 'maxX', 'minY', 'maxY', 'dragDistancePerScreen', 'dragThreshold']],
  ['intro', ['introTime', 'moveBackTime', 'orthographicSize']],
  ['outro', ['moveDuration', 'holdDuration', 'orthographicSize']],
];
const CAM_UNIT = { minX: 'm', maxX: 'm', minY: 'm', maxY: 'm', dragDistancePerScreen: 'm', dragThreshold: 'px', introTime: 's', moveBackTime: 's', moveDuration: 's', holdDuration: 's', orthographicSize: 'm' };
const camLabel = (k) => { const v = t('cam.f.' + k); return v === 'cam.f.' + k ? k : v; };
const CAM_GROUP = { drag: 'cam.drag', intro: 'cam.intro', outro: 'cam.outro' };
function CameraFields() {
  const cam = M.level.view.camera || {};
  return (
    <details class="pn-group">
      <summary>{t('cam.title')}</summary>
      {CAM_FIELDS.map(([g, keys]) => cam[g] && (
        <div key={g} class="sub">
          <h5>{t(CAM_GROUP[g])}</h5>
          {keys.filter((k) => typeof cam[g][k] === 'number' || (g === 'drag' && /^(min|max)Y$/.test(k))).map((k) => (
            <NumField key={k} path={`view.camera.${g}.${k}`} label={camLabel(k)} hint={`${g}.${k}`} unit={CAM_UNIT[k] || ''} />
          ))}
          {g === 'drag' && typeof cam.drag.invertDrag === 'boolean' && <CheckField path="view.camera.drag.invertDrag" label={camLabel('invertDrag')} />}
        </div>
      ))}
    </details>
  );
}

// Phone-frame HUD editor. anchor = [x, y] in 0..1 of the canvas, origin TOP-left (CONTRACTS §1, runtime placeAt).
export function HudFrame({ o, hud }) {
  const ref = useRef(null);
  const start = (id, e) => {
    e.preventDefault();
    const el = e.currentTarget;
    const box = ref.current.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    M.setUi({ hudSel: id });
    const session = M.drag('hud.move');
    const move = (ev) => {
      const ax = clamp01((ev.clientX - box.left) / box.width);
      const ay = clamp01((ev.clientY - box.top) / box.height);
      session.update((l) => {
        const item = l.view.layouts[o].hud[id];
        item.anchor = [round3(ax), round3(ay)];
        item.offset = [0, 0];
      });
    };
    // Named handlers: removeEventListener needs the same function objects that were added.
    const finish = (cancel) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', down);
      if (cancel) session.cancel(); else session.end();
    };
    const up = () => finish(false);
    const down = () => finish(true);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', down);
  };
  return (
    <div class={'hf ' + o} ref={ref} style={{ aspectRatio: o === 'portrait' && M.ui.aspect === '9:19.5' ? '9 / 19.5' : HUD_ASPECT[o] }}>
      {HUD_ELEMENTS.map((id) => {
        const el = hud[id];
        if (!el || !el.anchor) return null;
        return (
          <button key={id} class={'hf-el' + (id === 'endcard' ? ' panel' : '') + (M.ui.hudSel === id ? ' on' : '') + (el.visible === false ? ' off' : '')}
            style={{ left: `${el.anchor[0] * 100}%`, top: `${el.anchor[1] * 100}%`, transform: `translate(-50%,-50%) translate(${(el.offset || [0, 0])[0] * PREVIEW_K}px,${(el.offset || [0, 0])[1] * PREVIEW_K}px) scale(${el.scale ?? 1})` }}
            data-hud={id} onPointerDown={(e) => start(id, e)}>{hudLabel(id)}</button>
        );
      })}
    </div>
  );
}

export function HudEl({ o, id, el }) {
  const set = (key, val, label) => M.commit(label, (l) => { l.view.layouts[o].hud[id][key] = val; }, `hud:${o}:${id}:${key}`);
  const scale = el.scale ?? 1;
  return (
    <div class="hf-ctl">
      <strong>{hudLabel(id)} <em class="fx-u">{id}</em></strong>
      <label class="fx">
        <span class="fx-l">{t('view.scale')}</span>
        <input type="range" min="0.25" max="3" step="0.05" value={scale} onInput={(e) => set('scale', Number(e.currentTarget.value), 'hud.scale')} />
        <output>{scale.toFixed(2)}</output>
      </label>
      <label class="fx fx-c">
        <input type="checkbox" checked={el.visible !== false} onChange={(e) => set('visible', e.currentTarget.checked, 'hud.visible')} />
        <span class="fx-l">{t('view.visible')}</span>
      </label>
    </div>
  );
}

// ---------- Validation ----------
const SEV_KEY = { error: 'val.errors', warn: 'val.warnings', info: 'val.info' };
// Issue title: Vietnamese/English name from the dictionary (code.<issue code>), else the raw code.
const codeTitle = (c) => { const v = t('code.' + c); return v === 'code.' + c ? c : v; };
const ENTITY_KINDS = new Set(['tree', 'storage', 'logger', 'forklift', 'machine', 'truckSlot', 'logSource', 'spawn', 'exit']);

// Jump from an issue to its subject: route -> select + fit; entity -> select + fit; config/ad -> field in its tab.
export function goToIssue(i) {
  const ref = i.ref;
  if (!ref) return;
  const focusField = (path) => setTimeout(() => {
    const el = document.querySelector(`.ws.on [data-path="${path}"] input, .ws.on input[data-path="${path}"], .ws.on [data-path="${path}"]`);
    if (!el) return;
    const d = el.closest('details');
    if (d) d.open = true;
    el.scrollIntoView({ block: 'center' });
    if (el.focus) el.focus();
  }, 60);
  if (ref.kind === 'route') {
    M.setWorkspace('scene');
    M.setSel({ kind: 'route', id: ref.id });
    M.setUi({ tab: 'routes' });
    setTimeout(() => focusRoute(ref.id), 30);
  } else if (ENTITY_KINDS.has(ref.kind)) {
    M.setWorkspace('scene');
    M.setSel({ kind: ref.kind, id: ref.id });
    setTimeout(() => { if (window.__vp) window.__vp.focusEntity(ref.kind, ref.id); }, 30);
  } else if (ref.kind === 'config') {
    const ad = ref.id === 'ad' || String(ref.id).startsWith('ad.');
    M.setWorkspace(ad ? 'publish' : 'gameplay');
    focusField(ad ? 'config.ad.storeUrlIos' : `config.${ref.id}`);
  } else if (ref.kind === 'pacing') {
    M.setWorkspace('timeline');
  } else if (ref.kind === 'unlockButton' || ref.kind === 'ui') {
    M.setWorkspace('ui');
  }
}

export function ValidationPanel() {
  useStore();
  const issues = M.issues || [];
  const e = M.economy;
  return (
    <div class="pn">
      <div class="row">
        {Object.keys(SEV_KEY).map((s) => (
          <span key={s} class={'badge ' + s}>{issues.filter((i) => i.severity === s).length} {t(SEV_KEY[s])}</span>
        ))}
      </div>
      <p class="pn-hint">{t('val.help')}</p>
      {!issues.length && <p class="pn-empty">{t('val.ok')}</p>}
      {issues.map((i) => (
        <button key={i.id} class={'vl-row ' + i.severity} data-code={i.code} onClick={() => goToIssue(i)} title={t('val.jump')}>
          <span class="vl-title">{codeTitle(i.code)}</span>
          <span class="vl-msg">{i.message}</span>
          {i.fix && <span class="vl-fix">{t('val.fix')}: {i.fix}</span>}
          {i.code.startsWith('economy.') && e && (
            <span class="vl-econ">{t('econ.cashEnd')} {Math.round(e.endCash)} · {t('econ.firstUnlock')} {fmtSec(e.firstUnlockAt)} · {t('econ.cycle')} {fmtSec(e.cycleSec)}</span>
          )}
          <span class="vl-code">{i.code}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- History ----------
export function HistoryPanel() {
  useStore();
  const past = M.past;
  return (
    <div class="pn">
      <h4>{t('hist.title')}</h4>
      {!past.length && <p class="pn-empty">{t('hist.empty')}</p>}
      <ol class="hs">
        {past.map((e, i) => (
          <li key={i}><button onClick={() => M.undoTo(i - 1)}>{t(e.label)}</button></li>
        ))}
        <li class="cur">{t('hist.current')}</li>
      </ol>
      {M.future.length > 0 && <p class="pn-hint">{M.future.length} ↷</p>}
    </div>
  );
}
