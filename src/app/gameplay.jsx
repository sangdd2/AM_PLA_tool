// Gameplay workspace: grouped friendly controls generated from src/shared/schema.js (GAMEPLAY) or a fallback schema,
// sliders + numbers with units, Vietnamese tooltips, per-field "Unity original" reset, variant override markers,
// presets, live pacing numbers and the cash-over-time chart (measured with the real sim + bot).
import { useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t, VariantChip } from './ui.jsx';
import { getLang } from './i18n.js';
import { Icon } from './icons.jsx';
import { gameplaySchema, schemaPresets, unityLevel, applyMergePatch, templateById, resolveVariant, grade } from './v2.js';
import { CONFIG_GROUPS, MACHINE_LEVEL_KEYS, unitOf, getPath, setPath } from './ops.js';
import { fmtS, fmtN } from './fmt.js';

// ---------- fallback schema (level/1 config + numeric leaves of level/2 pacing/juice/goal) ----------
const RANGE = {
  coin: [0, 1000, 10], s: [0, 30, 0.1], 'm/s': [0.5, 40, 0.5], 'deg/s': [30, 1080, 10], pcs: [0, 40, 1], '': [0, 100, 1],
};
const SPECIAL = { playableDuration: [15, 1000, 5], sourceStorageCapacity: [1, 100, 1], maxActiveTrucks: [1, 12, 1], laneCount: [1, 4, 1], level: [1, 2, 1],
  truckSpawnInterval: [0.5, 30, 0.5], moveTimeout: [5, 60, 1], logsPerOrder: [1, 20, 1], outputPerLog: [1, 6, 1] };
const cfgName = (k) => { const v = t('cfg.f.' + k); return v === 'cfg.f.' + k ? k : v; };
function fallbackField(path, key, labelPrefix = '') {
  const unit = unitOf(key);
  const [min, max, step] = SPECIAL[key] || RANGE[unit] || RANGE[''];
  const tipKey = 'gp.tip.' + key;
  const tip = t(tipKey) === tipKey ? '' : t(tipKey);
  return { path, unit, min, max, step, type: 'number', label: labelPrefix + cfgName(key), tip, key };
}
const GROUP_ICON = { economy: 'flag', trees: 'scene', logger: 'bot', forklift: 'sliders', sawmill: 'sliders', trucks: 'export', timeouts: 'history', pacing: 'timeline', juice: 'preview', goal: 'flag' };

function numericLeaves(obj, base, out = []) {
  for (const k of Object.keys(obj || {})) {
    const v = obj[k];
    const p = base ? `${base}.${k}` : k;
    if (typeof v === 'number') out.push([p, k]);
    else if (typeof v === 'boolean') out.push([p, k, 'bool']);
    else if (v && typeof v === 'object' && !Array.isArray(v)) numericLeaves(v, p, out);
  }
  return out;
}

export function buildSchema(level) {
  const lang = getLang();
  const real = gameplaySchema();
  if (real && real.length) {
    return [...real.map((g) => ({
      id: g.id, label: lang === 'en' ? g.label_en : g.label_vi,
      fields: g.fields.map((f) => ({ ...f, label: lang === 'en' ? f.label_en : f.label_vi, tip: lang === 'en' ? f.tip_en : f.tip_vi, key: f.path.split('.').pop() })),
    }))];
  }
  const groups = CONFIG_GROUPS.map((g) => ({
    id: g.id, label: t('cfg.group.' + g.id),
    fields: g.keys.flatMap((k) => (k === 'machineLevel1' || k === 'machineLevel2'
      ? MACHINE_LEVEL_KEYS.filter((mk) => typeof getPath(level, `config.${k}.${mk}`) === 'number').map((mk) => fallbackField(`config.${k}.${mk}`, mk, `${cfgName(k)} · `))
      : typeof getPath(level, `config.${k}`) === 'number' ? [fallbackField(`config.${k}`, k)] : [])),
  }));
  for (const top of ['pacing', 'juice', 'goal']) {
    if (!level[top] || typeof level[top] !== 'object') continue;
    const fields = numericLeaves(level[top], top).map(([p, k, type]) => ({ ...fallbackField(p, k), type: type === 'bool' ? 'bool' : 'number', label: p.slice(top.length + 1) }));
    if (fields.length) groups.push({ id: top, label: t('gp.group.' + top), fields });
  }
  return groups.filter((g) => g.fields.length);
}

// ---------- presets ----------
const FALLBACK_PRESETS = [
  { id: 'fast', patch: { config: { startingCash: 100, treeChopDuration: 1.5, loggerMoveSpeed: 9, forkliftMoveSpeed: 16, truckSpawnInterval: 3, machineLevel1: { processDurationPerLog: 0.3 } } } },
  { id: 'generous', patch: { config: { startingCash: 200, orderReward: 180 } } },
  { id: 'short', patch: { config: { playableDuration: 60 } } },
];
function presets() {
  const real = schemaPresets();
  const lang = getLang();
  const list = (Array.isArray(real) ? real : real && typeof real === 'object' ? Object.entries(real).map(([id, p]) => ({ id, ...p })) : [])
    .filter((p) => p && (p.patch || p.values || p.apply))
    .map((p) => ({ id: p.id, label: (p.label && (p.label[lang] || p.label.vi || p.label)) || p.label_vi || p.id, tip: p.description || '', patch: p.patch || p.values, apply: p.apply }));
  const out = list.length ? list : FALLBACK_PRESETS.map((p) => ({ ...p, label: t('gp.preset.' + p.id), tip: t('gp.preset.' + p.id + '.tip') }));
  out.push({ id: 'unity', label: t('gp.preset.unity'), tip: t('gp.preset.unity.tip'), unity: true });
  const tpl = M.project && templateById(M.project.template);
  if (tpl) out.push({ id: 'template', label: t('gp.preset.template'), tip: t('gp.preset.template.tip'), template: tpl });
  return out;
}
function applyPreset(p, schema) {
  M.commit('gp.preset', (l) => {
    if (p.unity || p.template) {
      const src = p.unity ? unityLevel() : resolveVariant(p.template.project, null);
      for (const g of schema) for (const f of g.fields) { const v = getPath(src, f.path); if (v !== undefined) setPath(l, f.path, v); }
      return l;
    }
    if (typeof p.apply === 'function') return p.apply(l) || l;
    return applyMergePatch(l, p.patch);
  }, { detail: p.label });
  M.toast('ok', 'gp.presetApplied', { name: p.label });
}

// ---------- field row ----------
const fmtU = (v) => (v === null ? '–' : typeof v === 'boolean' ? (v ? t('common.on') : t('common.off')) : String(v));
const decimals = (step) => { const s = String(step || 1); return s.includes('.') ? s.split('.')[1].length : 0; };
export function FieldRow({ f, level, base, unity }) {
  const v = getPath(level, f.path);
  const bv = getPath(base, f.path);
  const uv = getPath(unity, f.path);
  const overridden = !!M.activeVariant && JSON.stringify(v) !== JSON.stringify(bv);
  const differsUnity = uv !== undefined && JSON.stringify(v) !== JSON.stringify(uv);
  const set = (val) => M.setField(f.path, val, 'gp.set', { detail: f.label });
  if (f.type === 'bool') {
    return (
      <div class={'fr' + (overridden ? ' ov' : '')} data-path={f.path}>
        <label class="fr-l" title={f.tip || f.label}>{f.label}{f.tip && <Icon name="info" size={12} class="tipi" />}</label>
        <label class="switch"><input type="checkbox" checked={!!v} onChange={(e) => set(e.currentTarget.checked)} /><i /></label>
        <span />
        <FieldActions f={f} overridden={overridden} differsUnity={differsUnity} uv={uv} />
      </div>
    );
  }
  if (f.type === 'select' && f.options) {
    const lang = getLang();
    return (
      <div class={'fr' + (overridden ? ' ov' : '')} data-path={f.path}>
        <label class="fr-l" title={f.tip || f.label}>{f.label}{f.tip && <Icon name="info" size={12} class="tipi" />}</label>
        <select class="fr-sel" value={v ?? ''} aria-label={f.label} data-path={f.path}
          onChange={(e) => { const o = f.options.find((x) => String(x.value) === e.currentTarget.value); set(o ? o.value : e.currentTarget.value); }}>
          {f.options.map((o) => <option key={String(o.value)} value={String(o.value)}>{lang === 'en' ? o.label_en : o.label_vi}</option>)}
        </select>
        <span />
        <FieldActions f={f} overridden={overridden} differsUnity={differsUnity} uv={uv} />
        {f.tip && <p class="fr-tip">{f.tip}</p>}
      </div>
    );
  }
  const min = Number.isFinite(f.min) ? f.min : 0;
  const max = Math.max(Number.isFinite(f.max) ? f.max : 100, Number(v) || 0);
  const step = f.step || (max - min > 50 ? 1 : 0.1);
  const unitTxt = f.unit ? t('unit.' + f.unit) === 'unit.' + f.unit ? f.unit : t('unit.' + f.unit) : '';
  return (
    <div class={'fr' + (overridden ? ' ov' : '')} data-path={f.path}>
      <label class="fr-l" title={[f.tip, `${f.path}`, unitTxt && `(${unitTxt})`].filter(Boolean).join('\n')}>
        {f.label}{f.tip && <Icon name="info" size={12} class="tipi" />}
        {f.badge && <span class={'rv-badge ' + f.badge} data-badge={f.badge}>{f.badge}</span>}
      </label>
      <input type="range" class={'fr-s' + (v == null ? ' unset' : '')} min={min} max={max} step={step} value={v == null ? min : Number(v) || 0} aria-label={f.label}
        onInput={(e) => set(Number(e.currentTarget.value))} />
      <span class="fr-n">
        <input type="number" step={step} min={min} value={v ?? ''} data-path={f.path} aria-label={f.label} placeholder={f.nullable ? t('gp.empty') : ''}
          onChange={(e) => {
            const raw = e.currentTarget.value;
            if (raw === '' && f.nullable) { set(null); return; }
            const n = Number(raw);
            if (raw !== '' && Number.isFinite(n)) set(n);
          }} />
        {unitTxt && <em>{unitTxt}</em>}
      </span>
      <FieldActions f={f} overridden={overridden} differsUnity={differsUnity} uv={uv} />
      {(f.tip || differsUnity) && <p class="fr-tip">{f.tip}{differsUnity && <span class="fr-u"> {t('gp.unityWas', { v: typeof uv === 'number' ? fmtN(uv, decimals(step) + 1) : fmtU(uv) })}</span>}</p>}
    </div>
  );
}
function FieldActions({ f, overridden, differsUnity, uv }) {
  return (
    <span class="fr-a">
      {overridden && (
        <button class="chipbtn var" style={{ '--vc': M.variant.color }} title={t('gp.revertBase')}
          onClick={() => M.commit('gp.revert', (l) => { setPath(l, f.path, getPath(M.baseLevel, f.path)); }, { detail: f.label })}>
          <VariantChip v={M.variant} size={8} />{t('gp.override')}
        </button>
      )}
      <button class="chipbtn" disabled={!differsUnity} data-reset={f.path} title={t('gp.unityResetTip', { v: fmtU(uv) })}
        onClick={() => M.setField(f.path, uv, 'gp.unityReset', { detail: f.label })}><Icon name="reset" size={12} />Unity</button>
    </span>
  );
}

// ---------- results: pacing numbers + cash chart ----------
export function PacingCards({ level, compact = false }) {
  const pc = M.services.pacing(level);
  const econ = M.services.economy(level);
  const cards = [
    ['firstCash', 'pace.firstCash', pc.firstCash, 'pace.firstCash.tip'],
    ['firstUnlock', 'pace.firstUnlock', pc.firstUnlock, 'pace.firstUnlock.tip'],
    ['firstCta', 'pace.cta', pc.firstCta, 'pace.cta.tip'],
    ['gap', 'pace.gap', pc.maxGapDt, 'pace.gap.tip'],
  ];
  return (
    <div class={'kpis' + (compact ? ' compact' : '')}>
      {cards.map(([k, label, v, tip]) => (
        <div key={k} class={'kpi ' + grade(k, v, level)} title={t(tip)} data-kpi={k}>
          <span class="kpi-l">{t(label)}</span>
          <b>{fmtS(v)}</b>
          {!compact && <span class="kpi-h">{t(tip)}</span>}
        </div>
      ))}
      {!compact && econ && (
        <div class="kpi plain"><span class="kpi-l">{t('econ.earned')}</span><b>{fmtN(econ.earned)}</b><span class="kpi-h">{t('econ.orders')}: {fmtN(econ.orders)}</span></div>
      )}
    </div>
  );
}

export function CashChart({ level, height = 140 }) {
  const [hover, setHover] = useState(null);
  const pc = M.services.pacing(level);
  const c0 = Number(level.config && level.config.startingCash) || 0;
  const dur = Math.max(10, Math.min(pc.duration || 60, Number(level.config && level.config.playableDuration) || 60));
  const series = [[0, c0]];
  for (const e of pc.events) if ((e.type === 'cash' || e.type === 'unlock' || e.type === 'cash.gain') && typeof e.cash === 'number') series.push([e.t, e.cash]);
  series.push([dur, series[series.length - 1][1]]);
  const top = Math.max(50, ...series.map((p) => p[1])) * 1.15;
  const W = 520;
  const H = height;
  const X = (x) => (x / dur) * W;
  const Y = (y) => H - 14 - (y / top) * (H - 24);
  let d = '';
  series.forEach(([x, y], i) => { d += i ? `H${X(x).toFixed(1)}V${Y(y).toFixed(1)}` : `M${X(x).toFixed(1)},${Y(y).toFixed(1)}`; });
  const marks = [['firstCash', pc.firstCash, 'var(--ok)'], ['firstUnlock', pc.firstUnlock, 'var(--acc)'], ['firstCta', pc.firstCta, 'var(--warm)']].filter((m) => m[1] != null && m[1] <= dur);
  const cashAt = (tt) => { let v = c0; for (const [x, y] of series) if (x <= tt) v = y; return v; };
  const ticks = Array.from({ length: 6 }, (_, i) => (dur * i) / 5);
  return (
    <figure class="chart">
      <figcaption>{t('gp.chart')}<span class="muted"> · {t('gp.chartHint')}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('gp.chart')}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur))); }}
        onPointerLeave={() => setHover(null)}>
        {ticks.map((x) => <g key={x}><line x1={X(x)} x2={X(x)} y1="0" y2={H - 14} class="ch-grid" /><text x={X(x) + 2} y={H - 2} class="ch-t">{Math.round(x)}s</text></g>)}
        <path d={d + `V${H - 14}H0Z`} class="ch-area" />
        <path d={d} class="ch-line" />
        {marks.map(([k, x, col]) => <g key={k}><line x1={X(x)} x2={X(x)} y1="4" y2={H - 14} stroke={col} stroke-dasharray="3 3" /><circle cx={X(x)} cy={Y(cashAt(x))} r="4" fill={col} /></g>)}
        {hover != null && <g><line x1={X(hover)} x2={X(hover)} y1="0" y2={H - 14} class="ch-cross" /><circle cx={X(hover)} cy={Y(cashAt(hover))} r="3.5" class="ch-dot" /></g>}
      </svg>
      <div class="ch-leg">
        <span><i style={{ background: 'var(--ok)' }} />{t('pace.firstCash')}</span>
        <span><i style={{ background: 'var(--acc)' }} />{t('pace.firstUnlock')}</span>
        <span><i style={{ background: 'var(--warm)' }} />{t('pace.cta')}</span>
        <span class="grow" />
        <span class="mono">{hover != null ? `${hover.toFixed(1)} s · ${fmtN(cashAt(hover))}` : `${t('econ.cashEnd')} ${fmtN(series[series.length - 1][1])}`}</span>
      </div>
    </figure>
  );
}

// Task bar (level.taskBar, contract: enabled/totalSlots/tasks[3]). Missing key = disabled; first edit creates it with defaults.
const defaultTaskBar = () => ({ enabled: false, totalSlots: 9, milestones: [{ at: 3, reward: 300 }, { at: 6, reward: 600 }, { at: 9, reward: 1000 }], repeat: { enabled: true, targetMult: 1.5, rewardMult: 1.25 }, tasks: [
  { id: 'earn', kind: 'earn', target: 500, reward: 100, cta: false, text: '' },
  { id: 'trucks', kind: 'trucks', target: 3, reward: 150, cta: false, text: '' },
  { id: 'unlock', kind: 'unlock', target: 1, reward: 200, cta: true, text: '' },
] });
export function TaskBarSection({ level }) {
  const tb = level.taskBar || defaultTaskBar();
  const edit = (fn) => M.commit('tb.set', (l) => { if (!l.taskBar) l.taskBar = defaultTaskBar(); const b = l.taskBar; const d = defaultTaskBar(); if (!Array.isArray(b.milestones)) b.milestones = d.milestones; if (!b.repeat || typeof b.repeat !== 'object') b.repeat = d.repeat; fn(b); return l; });
  const rp = tb.repeat || defaultTaskBar().repeat;
  const ms = Array.isArray(tb.milestones) ? tb.milestones : defaultTaskBar().milestones;
  const num = (v, set) => (e) => { const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n)) edit((b) => set(b, n)); };
  return (
    <section class="card" data-group="taskBar">
      <h3><Icon name="flag" />{t('tb.title')}</h3>
      <div class="fr" data-path="taskBar.enabled">
        <label class="fr-l">{t('tb.enabled')}</label>
        <label class="switch"><input type="checkbox" data-tb="enabled" checked={!!tb.enabled} onChange={(e) => edit((b) => { b.enabled = e.currentTarget.checked; })} /><i /></label>
      </div>
      <div class="fr" data-path="taskBar.totalSlots">
        <label class="fr-l">{t('tb.slots')}</label>
        <span class="fr-n"><input type="number" min="1" step="1" data-tb="totalSlots" value={tb.totalSlots ?? ''} onChange={num(0, (b, n) => { b.totalSlots = n; })} /></span>
      </div>
      <div class="fr" data-path="taskBar.secondText"><label class="fr-l">{t('tb.second')}</label>
        <input type="text" data-tb="secondText" placeholder={t('tb.second.ph')} value={tb.secondText || ''} onChange={(e) => edit((b) => { b.secondText = e.currentTarget.value; })} /></div>
      <p class="fr-tip">{t('tb.second.hint')}</p>
      <h4 class="nav-h">{t('tb.milestones')}</h4>
      {ms.map((m, i) => (
        <div class="fr" key={i} data-tb-milestone={i}><label class="fr-l">{t('tb.milestone', { n: m.at })}</label>
          <span class="fr-n"><input type="number" min="0" step="1" data-tb={`ms.${i}.reward`} value={m.reward ?? ''} onChange={num(0, (b, n) => { b.milestones[i].reward = Math.max(0, n); })} /></span></div>
      ))}
      <h4 class="nav-h">{t('tb.repeat')}</h4>
      <div class="fr" data-path="taskBar.repeat.enabled"><label class="fr-l">{t('tb.repeat.on')}</label>
        <label class="switch"><input type="checkbox" data-tb="repeat.enabled" checked={!!rp.enabled} onChange={(e) => edit((b) => { b.repeat.enabled = e.currentTarget.checked; })} /><i /></label></div>
      <div class="fr"><label class="fr-l">{t('tb.repeat.tm')}</label>
        <span class="fr-n"><input type="number" min="1" step="0.05" data-tb="repeat.targetMult" value={rp.targetMult ?? ''} onChange={num(0, (b, n) => { b.repeat.targetMult = Math.max(1, n); })} /></span></div>
      <div class="fr"><label class="fr-l">{t('tb.repeat.rm')}</label>
        <span class="fr-n"><input type="number" min="1" step="0.05" data-tb="repeat.rewardMult" value={rp.rewardMult ?? ''} onChange={num(0, (b, n) => { b.repeat.rewardMult = Math.max(1, n); })} /></span></div>
      <p class="fr-tip">{t('tb.repeat.hint')}</p>
      {(tb.tasks || []).map((k, i) => (
        <div key={k.id || i} data-tb-task={i}>
          <h4 class="nav-h">{i + 1}. {t('tb.kind.' + k.kind) === 'tb.kind.' + k.kind ? k.kind : t('tb.kind.' + k.kind)}</h4>
          <div class="fr"><label class="fr-l">{t('tb.target')}</label>
            <span class="fr-n"><input type="number" min="0" step="1" data-tb={`${i}.target`} value={k.target ?? ''} onChange={num(0, (b, n) => { b.tasks[i].target = n; })} /></span></div>
          <div class="fr"><label class="fr-l">{t('tb.reward')}</label>
            <span class="fr-n"><input type="number" min="0" step="1" data-tb={`${i}.reward`} value={k.reward ?? ''} onChange={num(0, (b, n) => { b.tasks[i].reward = n; })} /></span></div>
          <div class="fr"><label class="fr-l">{t('tb.cta')}</label>
            <label class="switch"><input type="checkbox" data-tb={`${i}.cta`} checked={!!k.cta} onChange={(e) => edit((b) => { b.tasks[i].cta = e.currentTarget.checked; })} /><i /></label></div>
          <div class="fr"><label class="fr-l">{t('tb.text')}</label>
            <input type="text" data-tb={`${i}.text`} value={k.text || ''} onChange={(e) => edit((b) => { b.tasks[i].text = e.currentTarget.value; })} /></div>
        </div>
      ))}
    </section>
  );
}

export function GameplayWorkspace() {
  useStore();
  const level = M.level;
  const schema = buildSchema(level);
  const [gid, setGid] = useState(null);
  const [q, setQ] = useState('');
  const base = M.baseLevel;
  const unity = unityLevel();
  const cur = schema.find((g) => g.id === gid) || null;
  const words = q.trim().toLowerCase();
  const shown = (words ? schema : cur ? [cur] : schema).map((g) => ({
    ...g, fields: words ? g.fields.filter((f) => `${f.label} ${f.path} ${f.tip || ''}`.toLowerCase().includes(words)) : g.fields,
  })).filter((g) => g.fields.length);
  const ovCount = (g) => g.fields.filter((f) => M.activeVariant && JSON.stringify(getPath(level, f.path)) !== JSON.stringify(getPath(base, f.path))).length;
  const pre = presets();
  return (
    <div class="ws-3">
      <nav class="side-nav" aria-label={t('ws.gameplay')}>
        <div class="search"><Icon name="search" size={14} /><input value={q} placeholder={t('gp.search')} onInput={(e) => setQ(e.currentTarget.value)} /></div>
        <button class={'nav-i' + (!cur && gid !== 'taskbar' ? ' on' : '')} onClick={() => setGid(null)}><Icon name="sliders" /><span>{t('gp.all')}</span></button>
        {schema.map((g) => (
          <button key={g.id} class={'nav-i' + (cur && cur.id === g.id ? ' on' : '')} data-group={g.id} onClick={() => { setGid(g.id); setQ(''); }}>
            <Icon name={GROUP_ICON[g.id] || 'sliders'} /><span>{g.label}</span>
            {ovCount(g) > 0 ? <em class="ovn" style={{ '--vc': M.variant.color }}>{ovCount(g)}</em> : <em>{g.fields.length}</em>}
          </button>
        ))}
        <button class={'nav-i' + (gid === 'taskbar' ? ' on' : '')} data-group="taskbar" onClick={() => { setGid('taskbar'); setQ(''); }}>
          <Icon name="flag" /><span>{t('tb.title')}</span>
        </button>
        <div class="nav-sep" />
        <h4 class="nav-h">{t('gp.presets')}</h4>
        {pre.map((p) => (
          <button key={p.id} class="nav-i preset" title={p.tip} data-preset={p.id} onClick={() => applyPreset(p, schema)}><Icon name="check" /><span>{p.label}</span></button>
        ))}
      </nav>
      {gid === 'taskbar' && !words ? <div class="ws-center scroll" style={{ gridColumn: '2 / 4', minHeight: 0 }}><TaskBarSection level={level} /></div> : <>
      <div class="ws-center scroll">
        <div class="ws-head">
          <div>
            <h2>{cur ? cur.label : t('gp.title')}</h2>
            <p class="muted">{M.activeVariant ? t('gp.variantHint', { name: M.variant.name }) : t('gp.baseHint')}</p>
          </div>
        </div>
        {!shown.length && <div class="empty"><Icon name="search" size={24} /><p>{t('gp.noMatch')}</p></div>}
        {shown.map((g) => (
          <section class="card" key={g.id} data-group={g.id}>
            <h3><Icon name={GROUP_ICON[g.id] || 'sliders'} />{g.label}</h3>
            {g.fields.map((f) => <FieldRow key={f.path} f={f} level={level} base={base} unity={unity} />)}
          </section>
        ))}
      </div>
      <aside class="ws-right scroll">
        <h3 class="panel-h">{t('gp.results')}</h3>
        <PacingCards level={level} />
        <CashChart level={level} />
        <p class="muted small">{t('gp.measureNote')}</p>
      </aside>
      </>}
    </div>
  );
}
