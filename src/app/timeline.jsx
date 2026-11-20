// Timeline workspace: horizontal time axis with lanes (player taps, feedback, cash, unlock, tutorial, CTA) from the pacing
// measurement (real sim + bot) or from events recorded in the Preview; idle gaps highlighted; pacing knobs inline with
// instant re-measure.
import { useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t } from './ui.jsx';
import { Icon } from './icons.jsx';
import { PacingCards, FieldRow, buildSchema } from './gameplay.jsx';
import { unityLevel, grade, PACING_TARGETS } from './v2.js';
import { fmtS } from './fmt.js';

const LANES = [
  { id: 'tap', key: 'tl.lane.tap', color: 'var(--acc)', types: ['tap', 'plane_dispatch', 'unlock_open'] },
  { id: 'feedback', key: 'tl.lane.feedback', color: 'var(--info)', types: ['plane_spawn', 'plane_park', 'plane_emoji', 'plane_at_gate', 'fuel_start', 'fuel_done', 'board_start', 'board_done', 'takeoff'] }, // airport sim events (docs/SIM.md)
  { id: 'cash', key: 'tl.lane.cash', color: 'var(--ok)', types: ['cash_spawn', 'cash_collect'] },
  { id: 'unlock', key: 'tl.lane.unlock', color: 'var(--acc-2)', types: ['unlock'] },
  { id: 'tutorial', key: 'tl.lane.tutorial', color: '#ff8ad8', types: ['tutorial', 'tutorial.step'] },
  { id: 'cta', key: 'tl.lane.cta', color: 'var(--warm)', types: ['end', 'cta'] },
];
const EV_KEY = (type) => { const k = 'ev.' + type; const v = t(k); return v === k ? type : v; };
// The bot's taps are the unlock / dispatch events themselves (a tap that does something).
function laneEvents(events) {
  const out = Object.fromEntries(LANES.map((l) => [l.id, []]));
  for (const e of events) {
    if (e.type === 'unlock' || e.type === 'truck.dispatched') out.tap.push({ ...e, type: 'tap', of: e.type });
    for (const l of LANES) if (l.types.includes(e.type)) { out[l.id].push(e); break; }
  }
  return out;
}

const KNOB_PATHS = ['config.startingCash', 'config.orderReward', 'config.treeChopDuration', 'config.loggerMoveSpeed', 'config.forkliftMoveSpeed',
  'config.truckSpawnInterval', 'config.truckMoveSpeed', 'config.machineLevel1.processDurationPerLog', 'config.finalTransferDuration'];

export function TimelineWorkspace() {
  useStore();
  const level = M.level;
  const pc = M.services.pacing(level);
  const rec = M.ui.previewEvents;
  const [src, setSrc] = useState('sim');
  const [hover, setHover] = useState(null);
  const useRec = src === 'rec' && rec && rec.events && rec.events.length;
  const events = useRec ? rec.events : pc.events;
  const dur = Math.max(20, Math.ceil(((useRec ? rec.t : pc.duration) || 60) / 10) * 10);
  const lanes = laneEvents(events);
  const pct = (x) => `${Math.max(0, Math.min(100, (x / dur) * 100))}%`;
  const ticks = [];
  const stepT = dur > 240 ? 30 : dur > 120 ? 20 : 10;
  for (let x = 0; x <= dur; x += stepT) ticks.push(x);
  const schema = buildSchema(level);
  const pacingGroup = schema.find((g) => g.id === 'pacing');
  const all = schema.flatMap((g) => g.fields);
  const knobs = pacingGroup ? pacingGroup.fields : KNOB_PATHS.map((p) => all.find((f) => f.path === p)).filter(Boolean);
  const gaps = useRec ? [] : pc.gaps;
  const marks = [['firstCash', pc.firstCash], ['firstUnlock', pc.firstUnlock], ['firstCta', pc.firstCta]].filter((m) => m[1] != null);
  return (
    <div class="ws-tl">
      <div class="tl-top">
        <div>
          <h2>{t('ws.timeline')}</h2>
          <p class="muted">{t('tl.sub')}</p>
        </div>
        <span class="grow" />
        <div class="seg" role="group" aria-label={t('tl.source')}>
          <button class={!useRec ? 'on' : ''} onClick={() => setSrc('sim')}>{t('tl.src.sim')}</button>
          <button class={useRec ? 'on' : ''} disabled={!(rec && rec.events && rec.events.length)} title={rec ? '' : t('tl.src.recHint')} onClick={() => setSrc('rec')}>{t('tl.src.rec')}{rec && rec.events ? ` (${rec.events.length})` : ''}</button>
        </div>
      </div>
      <PacingCards level={level} compact />
      <div class="tl" data-timeline>
        <div class="tl-axis">
          <span class="tl-lab" />
          <div class="tl-track">{ticks.map((x) => <span key={x} class="tl-tick" style={{ left: pct(x) }}>{x}s</span>)}</div>
        </div>
        {LANES.map((l) => (
          <div class="tl-lane" key={l.id} data-lane={l.id}>
            <span class="tl-lab"><i style={{ background: l.color }} />{t(l.key)}<em>{lanes[l.id].length}</em></span>
            <div class="tl-track">
              {ticks.map((x) => <span key={x} class="tl-grid" style={{ left: pct(x) }} />)}
              {gaps.map((g, i) => <span key={'g' + i} class="tl-gap" style={{ left: pct(g.t0), width: `calc(${pct(g.t1)} - ${pct(g.t0)})` }} />)}
              {marks.map(([k, x]) => <span key={k} class={'tl-mark ' + grade(k, x, level)} style={{ left: pct(x) }} />)}
              {lanes[l.id].map((e, i) => (
                <span key={i} class={'tl-ev' + (l.id === 'cash' || l.id === 'unlock' || l.id === 'cta' ? ' big' : '')} style={{ left: pct(e.t), background: l.color }}
                  onPointerEnter={() => setHover({ e, lane: l })} onPointerLeave={() => setHover(null)} />
              ))}
            </div>
          </div>
        ))}
        <div class="tl-lane gapl" data-lane="wait">
          <span class="tl-lab"><i class="gapi" />{t('tl.lane.wait')}<em>{gaps.length}</em></span>
          <div class="tl-track">
            {gaps.map((g, i) => (
              <span key={i} class={'tl-gapbar' + (g.dt > PACING_TARGETS.gap * 2 ? ' bad' : '')} style={{ left: pct(g.t0), width: `calc(${pct(g.t1)} - ${pct(g.t0)})` }}
                onPointerEnter={() => setHover({ gap: g })} onPointerLeave={() => setHover(null)}>{g.dt >= 4 ? `${g.dt.toFixed(1)}s` : ''}</span>
            ))}
          </div>
        </div>
        <div class="tl-info">
          {hover ? (hover.gap ? <span>{t('tl.gapInfo', { t0: hover.gap.t0.toFixed(1), t1: hover.gap.t1.toFixed(1), dt: hover.gap.dt })}</span>
            : <span><b>{hover.e.t.toFixed(2)} s</b> · {t(hover.lane.key)} · {EV_KEY(hover.e.of || hover.e.type)}{hover.e.cash != null ? ` · ${t('play.cash')} ${hover.e.cash}` : ''}{hover.e.cost ? ` · −${hover.e.cost}` : ''}</span>)
            : <span class="muted">{t('tl.hoverHint')}</span>}
        </div>
      </div>
      <div class="tl-bottom">
        <section class="card knobs">
          <h3><Icon name="sliders" />{t('tl.knobs')}<span class="muted small"> · {t('tl.knobsHint')}</span></h3>
          <div class="knob-grid">
            {knobs.map((f) => <FieldRow key={f.path} f={f} level={level} base={M.baseLevel} unity={unityLevel()} />)}
          </div>
        </section>
        <section class="card steps">
          <h3><Icon name="flag" />{t('tl.steps')}</h3>
          {pc.steps.length ? (
            <table class="st">
              <tbody>
                {pc.steps.map((s, i) => <tr key={i}><th>{t('pace.step.' + s.name) === 'pace.step.' + s.name ? s.name : t('pace.step.' + s.name)}</th><td>{fmtS(s.t)}</td><td class="muted">+{fmtS(s.dt)}</td></tr>)}
              </tbody>
            </table>
          ) : <p class="muted">{t('tl.noSteps')}</p>}
          {pc.bottleneck && <p class="warnline"><Icon name="warn" size={13} />{t('tl.bottleneck', { t0: (pc.bottleneck.t0 ?? 0).toFixed?.(1) ?? '', dt: pc.bottleneck.dt ?? '' })}</p>}
          <p class="muted small">{pc.source === 'gameplay' ? t('tl.srcGameplay') : t('tl.srcShell')}</p>
        </section>
      </div>
    </div>
  );
}
