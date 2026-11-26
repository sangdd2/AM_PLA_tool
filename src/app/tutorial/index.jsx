// Tutorial workspace ("Hướng dẫn", owner EDITOR, docs/EDITOR.md): the steps of level.tutorial.steps (src/runtime/
// sequence_rules.js) — add / delete / duplicate / reorder (drag or arrows), per step text, target (picked by clicking in the
// live game), hand (style, animation, offset, size, rotation), mask, trigger and completion condition bound to real sim
// actions. The live game on the centre runs the same sequence layer as the Preview and the exported ad.
import { useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore, t } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { LiveGame } from './live.jsx';
import { DEFAULT_STEPS, SIM_EVENTS, normalizeStep, TARGET_KINDS, DONE_TYPES, TRIGGER_TYPES, HAND_STYLES, HAND_ANIMS, MASKS } from '../../runtime/sequence_rules.js';
import { textOf } from '../../shared/introoutro.js';
import './tutorial.css';

const clone = (x) => JSON.parse(JSON.stringify(x));
const stepsOf = (level) => (level.tutorial && Array.isArray(level.tutorial.steps) && level.tutorial.steps.length ? level.tutorial.steps : DEFAULT_STEPS);
const EVENTS = SIM_EVENTS;
const UI_IDS = ['money', 'unlock.0', 'unlock.1', 'cta', 'endcard'];
const KIND_ICON = { auto: 'bot', plane: 'rocket', gate: 'flag', slot: 'phone', ui: 'ui', none: 'edit' };

// one undo step per edit; the default steps are copied into the level on the first edit
function edit(label, fn, key) {
  M.commit(label, (l) => {
    l.tutorial = { enabled: true, ...(l.tutorial || {}) };
    if (!Array.isArray(l.tutorial.steps) || (!l.tutorial.steps.length && !l.tutorial.own)) l.tutorial.steps = clone(DEFAULT_STEPS);
    l.tutorial.own = true;
    fn(l.tutorial.steps, l);
  }, key ? { key } : undefined);
}
export const tutorialOps = {
  add(at) { edit('tut.add', (s) => s.splice(at ?? s.length, 0, { id: 's' + Date.now().toString(36), text: 'Tap here', target: { kind: 'plane', which: 'waiting' }, done: { type: 'tapPlane' }, trigger: { type: 'after' } })); },
  remove(i) { edit('tut.remove', (s) => s.splice(i, 1)); },
  dup(i) { edit('tut.dup', (s) => s.splice(i + 1, 0, { ...clone(s[i]), id: s[i].id + '_2' })); },
  move(i, j) { edit('tut.move', (s) => { if (j < 0 || j >= s.length) return; const [x] = s.splice(i, 1); s.splice(j, 0, x); }); },
  set(i, path, v) { edit('tut.set', (s) => { let o = s[i]; const k = path.split('.'); for (const p of k.slice(0, -1)) { if (typeof o[p] !== 'object' || !o[p]) o[p] = {}; o = o[p]; } o[k[k.length - 1]] = v; }, 'tut.' + i + '.' + path); },
  reset() { M.commit('tut.reset', (l) => { l.tutorial = { ...(l.tutorial || {}), enabled: true, own: true, steps: clone(DEFAULT_STEPS) }; }); },
  unlockGate(v) { M.commit('tut.unlockGate', (l) => { l.tutorial = { ...(l.tutorial || {}), unlockGate: v === 'money' ? 'money' : 'tutorial' }; }); },
  hint(k, v) { M.commit('tut.hint', (l) => { l.tutorial = { ...(l.tutorial || {}), [k]: v }; }); },
  enable(on) { M.commit('tut.enable', (l) => { l.tutorial = { ...(l.tutorial || {}), enabled: on }; }); },
};

export function targetLabel(tg) {
  if (!tg) return t('tu.k.auto');
  if (tg.kind === 'plane') return t('tu.k.plane') + ' · ' + t('tu.which.' + (tg.which || 'waiting'));
  if (tg.kind === 'gate' || tg.kind === 'slot') return t('tu.k.' + tg.kind) + ' ' + (tg.index === 'next' || tg.index == null ? t('tu.next') : '#' + (+tg.index + 1));
  if (tg.kind === 'ui') return t('tu.k.ui') + ' · ' + (tg.id || '?');
  return t('tu.k.' + tg.kind);
}
export function doneLabel(d) {
  if (!d) return '';
  const n = d.count > 1 ? ' ×' + d.count : '';
  if (d.type === 'unlock') return t('tu.d.unlock') + ' ' + (d.kind && d.kind !== 'any' ? t('tu.k.' + d.kind) : '') + (d.index != null && d.index !== 'next' ? ' #' + (+d.index + 1) : '') + n;
  if (d.type === 'cash') return t('tu.d.cash') + ' ≥ ' + (d.min || 0);
  if (d.type === 'time') return t('tu.d.time') + ' ' + (d.sec ?? 2) + ' s';
  if (d.type === 'event') return t('tu.d.event') + ' ' + (d.event || '?');
  return t('tu.d.' + d.type) + n;
}

function Sel({ value, list, label, onChange, tip, data }) {
  return (
    <label class="fx" title={tip || label}>
      <span class="fx-l">{label}</span>
      <select value={value} data-tu={data} onChange={(e) => onChange(e.currentTarget.value)}>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
}
function Num({ value, label, onChange, unit, step = 'any', data, min }) {
  return (
    <label class="fx">
      <span class="fx-l">{label}</span>
      <input type="number" step={step} min={min} value={value ?? ''} data-tu={data} onChange={(e) => { const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n)) onChange(n); }} />
      {unit && <em class="fx-u">{unit}</em>}
    </label>
  );
}

function StepInspector({ i, step, onPick, picking }) {
  const s = normalizeStep(step, i);
  const set = (...a) => { const v = a.pop(); tutorialOps.set(i, a.join('.'), v); }; // set('hand', 'scale', 2)
  const tg = s.target, d = s.done, tr = s.trigger, h = s.hand;
  const idxList = (kind) => [['next', t('tu.next')], ...[0, 1, 2, 3].map((k) => [String(k), (kind === 'gate' ? t('tu.k.gate') : t('tu.k.slot')) + ' #' + (k + 1)])];
  return (
    <div class="tu-insp" data-tu-insp={i}>
      <section class="card tight">
        <h3><Icon name="edit" />{t('tu.text')}</h3>
        {['vi', 'en'].map((lg) => <textarea key={lg} class="tu-text" rows="2" value={textOf(s.text, lg)} data-tu={'text.' + lg} data-tu-text={lg} placeholder={lg.toUpperCase() + ' · ' + t('tu.textPh')} onInput={(e) => set('text', { vi: textOf(s.text, 'vi'), en: textOf(s.text, 'en'), [lg]: e.currentTarget.value })} />)}
        <div class="seg full sm" role="group" aria-label={t('tu.textPos')}>
          {['auto', 'top', 'bottom'].map((x) => <button key={x} class={s.textPos === x ? 'on' : ''} onClick={() => set('textPos', x)}>{t('tu.pos.' + x)}</button>)}
        </div>
      </section>
      <section class="card tight">
        <h3><Icon name="flag" />{t('tu.target')}<span class="grow" />
          <button class={'btn sm' + (picking ? ' on' : '')} data-tu="pick" onClick={onPick} title={t('tu.pickTip')}><Icon name="search" size={13} />{picking ? t('tu.picking') : t('tu.pick')}</button></h3>
        <p class="tu-tg" data-tu-target>{targetLabel(tg)}</p>
        <div class="form2">
          <Sel label={t('tu.kind')} data="kind" value={tg.kind} list={TARGET_KINDS.map((k) => [k, t('tu.k.' + k)])} onChange={(v) => set('target', v === 'plane' ? { kind: v, which: 'waiting' } : v === 'gate' || v === 'slot' ? { kind: v, index: 'next' } : v === 'ui' ? { kind: v, id: 'money' } : { kind: v })} />
          {tg.kind === 'plane' && <Sel label={t('tu.which')} value={tg.which || 'waiting'} list={['waiting', 'ready', 'any'].map((k) => [k, t('tu.which.' + k)])} onChange={(v) => set('target', 'which', v)} />}
          {(tg.kind === 'gate' || tg.kind === 'slot') && <Sel label={t('tu.index')} value={String(tg.index ?? 'next')} list={idxList(tg.kind)} onChange={(v) => set('target', 'index', v === 'next' ? 'next' : +v)} />}
          {tg.kind === 'ui' && <Sel label={t('tu.uiId')} value={tg.id} list={[...new Set([...UI_IDS, tg.id])].map((k) => [k, k])} onChange={(v) => set('target', 'id', v)} />}
        </div>
        <label class="fx fx-c"><input type="checkbox" checked={!!s.waitAffordable} onChange={(e) => set('waitAffordable', e.currentTarget.checked)} /><span class="fx-l">{t('tu.waitAff')}</span></label>
      </section>
      <section class="card tight">
        <h3><Icon name="phone" />{t('tu.hand')}</h3>
        <div class="seg full sm" role="group" aria-label={t('tu.handStyle')}>
          {HAND_STYLES.map((x) => <button key={x} class={h.style === x ? 'on' : ''} data-tu-hand={x} onClick={() => set('hand', 'style', x)}>{t('tu.hs.' + x)}</button>)}
        </div>
        <div class="seg full sm" role="group" aria-label={t('tu.handAnim')}>
          {HAND_ANIMS.map((x) => <button key={x} class={h.anim === x ? 'on' : ''} data-tu-anim={x} onClick={() => set('hand', 'anim', x)}>{t('tu.ha.' + x)}</button>)}
        </div>
        <div class="form2">
          <Num label={t('tu.offX')} data="offX" value={h.offset[0]} unit="px" onChange={(v) => set('hand', 'offset', [v, h.offset[1]])} />
          <Num label={t('tu.offY')} data="offY" value={h.offset[1]} unit="px" onChange={(v) => set('hand', 'offset', [h.offset[0], v])} />
          <Num label={t('tu.scale')} value={h.scale} step="0.1" min="0.2" onChange={(v) => set('hand', 'scale', v)} />
          <Num label={t('tu.rot')} value={h.rot} unit="°" onChange={(v) => set('hand', 'rot', v)} />
        </div>
      </section>
      <section class="card tight">
        <h3><Icon name="preview" />{t('tu.mask')}</h3>
        <div class="seg full sm" role="group" aria-label={t('tu.mask')}>
          {MASKS.map((x) => <button key={x} class={s.mask === x ? 'on' : ''} data-tu-mask={x} onClick={() => set('mask', x)}>{t('tu.m.' + x)}</button>)}
        </div>
      </section>
      <section class="card tight">
        <h3><Icon name="play" />{t('tu.trigger')}</h3>
        <div class="form2">
          <Sel label={t('tu.when')} data="trigger" value={tr.type} list={TRIGGER_TYPES.map((k) => [k, t('tu.tr.' + k)])} onChange={(v) => set('trigger', { type: v, ...(v === 'delay' ? { delay: 1 } : v === 'event' ? { event: 'plane_park' } : {}) })} />
          {tr.type === 'delay' && <Num label={t('tu.delay')} value={tr.delay} unit="s" min="0" onChange={(v) => set('trigger', 'delay', v)} />}
          {tr.type === 'event' && <Sel label={t('tu.event')} value={tr.event} list={EVENTS.map((e) => [e, t('tu.ev.' + e) === 'tu.ev.' + e ? e : t('tu.ev.' + e)])} onChange={(v) => set('trigger', 'event', v)} />}
        </div>
      </section>
      <section class="card tight">
        <h3><Icon name="check" />{t('tu.done')}</h3>
        <div class="form2">
          <Sel label={t('tu.cond')} data="done" value={d.type} list={DONE_TYPES.map((k) => [k, t('tu.d.' + k)])} onChange={(v) => set('done', { type: v, ...(v === 'unlock' ? { kind: 'gate' } : v === 'cash' ? { min: 600 } : v === 'time' ? { sec: 2 } : v === 'event' ? { event: 'plane_park' } : {}) })} />
          {d.type === 'unlock' && <Sel label={t('tu.kind')} value={d.kind || 'any'} list={['gate', 'slot', 'any'].map((k) => [k, t('tu.k.' + k)])} onChange={(v) => set('done', 'kind', v)} />}
          {d.type === 'unlock' && d.kind !== 'any' && <Sel label={t('tu.index')} value={d.index == null ? 'next' : String(d.index)} list={[['next', t('tu.anyIdx')], ...[0, 1, 2, 3].map((k) => [String(k), '#' + (k + 1)])]} onChange={(v) => set('done', 'index', v === 'next' ? null : +v)} />}
          {d.type === 'cash' && <Num label={t('tu.cashMin')} value={d.min} unit="$" min="0" onChange={(v) => set('done', 'min', v)} />}
          {d.type === 'time' && <Num label={t('tu.sec')} value={d.sec} unit="s" min="0" onChange={(v) => set('done', 'sec', v)} />}
          {d.type === 'event' && <Sel label={t('tu.event')} value={d.event} list={EVENTS.map((e) => [e, t('tu.ev.' + e) === 'tu.ev.' + e ? e : t('tu.ev.' + e)])} onChange={(v) => set('done', 'event', v)} />}
          {['tapPlane', 'collect', 'tapGate', 'unlock', 'anyTap', 'event'].includes(d.type) && <Num label={t('tu.count')} value={d.count || 1} step="1" min="1" onChange={(v) => set('done', 'count', Math.max(1, Math.round(v)))} />}
        </div>
        <label class="fx fx-c"><input type="checkbox" checked={!!s.skipIfDone} onChange={(e) => set('skipIfDone', e.currentTarget.checked)} /><span class="fx-l">{t('tu.skip')}</span></label>
      </section>
    </div>
  );
}

export function TutorialWorkspace() {
  useStore();
  const level = M.level;
  const steps = stepsOf(level);
  const own = !!(level.tutorial && level.tutorial.own);
  const enabled = !(level.tutorial && level.tutorial.enabled === false);
  const [sel, setSel] = useState(0);
  const [picking, setPicking] = useState(false);
  const [land, setLand] = useState(false);
  const [drag, setDrag] = useState(null);
  const live = useRef(null);
  const i = Math.min(sel, steps.length - 1);
  const api = { select: setSel, pick: () => setPicking(true), get live() { return live.current; }, ops: tutorialOps };
  if (typeof window !== 'undefined') window.__tutorial = api;
  const gs = live.current && live.current.game && live.current.game.view && live.current.game.view.sequence ? live.current.game.view.sequence.rules.state : null;
  return (
    <div class="ws-3 tu" data-workspace-tutorial>
      <nav class="side-nav wide tu-list">
        <h4 class="nav-h">{t('tu.steps')} <span class="muted small">({steps.length})</span></h4>
        <label class="fx fx-c"><input type="checkbox" checked={enabled} data-tu="enabled" onChange={(e) => tutorialOps.enable(e.currentTarget.checked)} /><span class="fx-l">{t('tu.enabled')}</span></label>
        <label class="fx fx-c"><span class="fx-l">{t('tu.unlockGate')}</span>
          <select data-tu="unlockGate" value={level.tutorial && level.tutorial.unlockGate === 'money' ? 'money' : 'tutorial'} onChange={(e) => tutorialOps.unlockGate(e.currentTarget.value)}>
            <option value="tutorial">{t('tu.ug.tutorial')}</option><option value="money">{t('tu.ug.money')}</option></select></label>
        <label class="fx fx-c"><input type="checkbox" checked={!(level.tutorial && level.tutorial.gateCam === false)} data-tu="gateCam" onChange={(e) => tutorialOps.hint('gateCam', e.currentTarget.checked)} /><span class="fx-l">{t('tu.gateCam')}</span></label>
        <label class="fx fx-c"><span class="fx-l">{t('tu.gateCamHold')}</span>
          <input type="number" data-tu="gateCamHold" min="0.5" max="6" step="0.25" value={(level.tutorial && +level.tutorial.gateCamHold) || 1.75} onChange={(e) => { const n = +e.currentTarget.value; if (e.currentTarget.value !== '' && Number.isFinite(n)) tutorialOps.hint('gateCamHold', Math.min(6, Math.max(0.5, n))); }} /></label>
        {[['hintWidth', 'tu.hintWidth', 0, 390, 'auto'], ['hintSize', 'tu.hintSize', 0, 60, '22']].map(([k, lab, mn, mx, ph]) => (
          <label class="fx fx-c" key={k}><span class="fx-l">{t(lab)}</span>
            <input type="number" data-tu={k} min={mn} max={mx} step="1" placeholder={ph} value={(level.tutorial && +level.tutorial[k]) || ''} onChange={(e) => { const n = Math.round(+e.currentTarget.value); tutorialOps.hint(k, Number.isFinite(n) && n > 0 ? Math.min(mx, n) : 0); }} /></label>
        ))}
        {!own && <p class="muted small">{t('tu.defaultNote')}</p>}
        <ol class="tu-steps">
          {steps.map((x, k) => {
            const s = normalizeStep(x, k);
            return (
              <li key={s.id + k} class={'tu-step' + (k === i ? ' on' : '') + (gs && gs.step === k && !gs.done ? ' live' : '') + (drag === k ? ' drag' : '')} data-tu-step={k}
                draggable onDragStart={(e) => { setDrag(k); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (drag != null && drag !== k) { tutorialOps.move(drag, k); setSel(k); } setDrag(null); }} onDragEnd={() => setDrag(null)}
                onClick={() => setSel(k)}>
                <span class="tu-n">{k + 1}</span>
                <span class="tu-b"><b>{textOf(s.text, 'en') || textOf(s.text, 'vi') || <em class="muted">{t('tu.noText')}</em>}</b><em><Icon name={KIND_ICON[s.target.kind] || 'flag'} size={11} /> {targetLabel(s.target)} → {doneLabel(s.done)}</em></span>
                <span class="tu-act">
                  <button class="icb sm" title={t('tu.up')} aria-label={t('tu.up')} disabled={k === 0} onClick={(e) => { e.stopPropagation(); tutorialOps.move(k, k - 1); setSel(k - 1); }}>↑</button>
                  <button class="icb sm" title={t('tu.down')} aria-label={t('tu.down')} disabled={k === steps.length - 1} onClick={(e) => { e.stopPropagation(); tutorialOps.move(k, k + 1); setSel(k + 1); }}>↓</button>
                  <button class="icb sm" title={t('tu.dup')} aria-label={t('tu.dup')} onClick={(e) => { e.stopPropagation(); tutorialOps.dup(k); setSel(k + 1); }}><Icon name="copy" size={12} /></button>
                  <button class="icb sm" title={t('tu.del')} aria-label={t('tu.del')} data-tu-del={k} onClick={(e) => { e.stopPropagation(); tutorialOps.remove(k); setSel(Math.max(0, k - 1)); }}><Icon name="trash" size={12} /></button>
                </span>
              </li>
            );
          })}
        </ol>
        <button class="btn wide" data-tu="add" onClick={() => { tutorialOps.add(i + 1); setSel(i + 1); }}><Icon name="plus" />{t('tu.add')}</button>
        <button class="lnk small" data-tu="reset" onClick={() => { tutorialOps.reset(); setSel(0); }}>{t('tu.reset')}</button>
      </nav>
      <div class="ws-center tu-center">
        <div class="ui-bar">
          <button class="btn" data-tu="restart" onClick={() => live.current && live.current.restart()}><Icon name="restart" />{t('tu.replay')}</button>
          <div class="seg" role="group" aria-label={t('view.orientation')}>
            <button class={!land ? 'on' : ''} onClick={() => setLand(false)}><Icon name="phone" size={13} />{t('view.portrait')}</button>
            <button class={land ? 'on' : ''} onClick={() => setLand(true)}><Icon name="phoneL" size={13} />{t('view.landscape')}</button>
          </div>
          <span class="grow" />
          <span class="small muted" data-tu-live>{gs ? (gs.done ? t('tr.tutDone') : t('tr.tutStep', { n: gs.step + 1, id: gs.stepId })) : ''}</span>
        </div>
        <div class="tu-stage">
          <LiveGame land={land} apiRef={live} picking={picking ? t('tu.pickHint') : null}
            onPick={(hit) => { setPicking(false); if (hit) { tutorialOps.set(i, 'target', hit); M.toast('ok', 'tu.picked', { what: targetLabel(hit) }); } else M.toast('info', 'tu.pickNone'); }} />
        </div>
        <p class="muted small center">{t('tu.liveHint')}</p>
      </div>
      <aside class="ws-right scroll">
        {steps[i] ? <StepInspector key={i} i={i} step={steps[i]} picking={picking} onPick={() => setPicking(!picking)} /> : <div class="empty small"><p>{t('tu.empty')}</p></div>}
      </aside>
    </div>
  );
}
