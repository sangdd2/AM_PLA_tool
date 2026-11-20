// Variants workspace: list (base + variants, colour), create from base / duplicate, rename, colour, description,
// delete, diff view "what this variant changes" in human language (remove one override), compare two side by side.
import { useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t, VariantChip, countLeaves } from './ui.jsx';
import { Icon } from './icons.jsx';
import { VARIANT_COLORS, grade } from './v2.js';
import { describeVariant, fmtVal } from './diff.js';
import { dropPatchKeys } from '../shared/project.js';
import { LevelMap } from './levelmap.jsx';
import { PacingCards } from './gameplay.jsx';
import { fmtS, fmtN } from './fmt.js';

function VariantCard({ v, on, onPick }) {
  const n = v ? countLeaves(v.patch) : 0;
  const empty = v && !Object.keys(v.patch || {}).length;
  return (
    <button class={'vcard' + (on ? ' on' : '') + (v && M.activeVariant === v.id ? ' active' : !v && !M.activeVariant ? ' active' : '')}
      style={{ '--vc': v ? v.color : 'var(--tx-3)' }} data-vcard={v ? v.id : 'base'} onClick={onPick}>
      <VariantChip v={v} size={12} />
      <span class="vcard-t"><strong>{v ? v.name : t('var.base')}</strong><em>{v ? (empty ? t('var.noChanges') : t('var.nChanges', { n })) : t('var.baseHint')}</em></span>
      {(v ? M.activeVariant === v.id : !M.activeVariant) && <span class="pill">{t('var.editing')}</span>}
    </button>
  );
}

function DiffList({ v }) {
  const items = describeVariant(M.baseLevel, v.patch);
  if (!items.length) return <div class="empty small"><Icon name="check" size={22} /><p>{t('var.diffEmpty')}</p><span class="muted">{t('var.diffEmptyHint')}</span></div>;
  return (
    <ul class="diff" data-diff={v.id}>
      {items.map((d) => (
        <li key={d.path} data-path={d.path}>
          <span class="diff-l">{d.label}</span>
          {d.kind === 'list' ? <span class="diff-v">{d.note}</span> : d.kind === 'remove' ? <span class="diff-v"><s>{fmtVal(d.from)}</s> {t('diff.removed')}</span> : (
            <span class="diff-v"><span class="from">{fmtVal(d.from)}</span><Icon name="chevron" size={12} class="rot" /><b class="to">{fmtVal(d.to)}</b></span>
          )}
          <button class="icb sm" title={t('var.dropOverride')} aria-label={t('var.dropOverride')}
            onClick={() => M.commitProject('var.dropOverride', (p) => { const x = p.variants.find((y) => y.id === v.id); x.patch = dropPatchKeys(x.patch, d.keys); }, { detail: d.label })}>
            <Icon name="x" size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detail({ v }) {
  const level = M.resolve(v ? v.id : null);
  if (!v) {
    return (
      <div class="vdetail">
        <div class="vd-head">
          <VariantChip v={null} size={16} />
          <div class="vd-t"><h2>{t('var.base')}</h2><p class="muted">{t('var.baseLong')}</p></div>
          <div class="vd-a">
            <button class="btn" disabled={!M.activeVariant} onClick={() => M.setVariant(null)}><Icon name="edit" /><span>{t('var.editThis')}</span></button>
            <button class="btn primary" onClick={() => { M.createVariant(); M.toast('ok', 'var.created'); }} data-action="create-variant"><Icon name="plus" /><span>{t('var.newFromBase')}</span></button>
          </div>
        </div>
        <PacingCards level={level} />
        <div class="vd-map"><LevelMap level={level} /></div>
      </div>
    );
  }
  const n = M.project.variants.indexOf(v);
  return (
    <div class="vdetail" data-variant-detail={v.id}>
      <div class="vd-head">
        <VariantChip v={v} size={16} />
        <div class="vd-t">
          <input class="h2in" value={v.name} aria-label={t('var.name')} data-field="variant-name"
            onChange={(e) => M.updateVariant(v.id, { name: e.currentTarget.value.trim() || v.name }, 'variant.rename')} />
          <input class="subin" value={v.description || ''} placeholder={t('var.descPh')} aria-label={t('var.desc')}
            onChange={(e) => M.updateVariant(v.id, { description: e.currentTarget.value })} />
        </div>
        <div class="vd-a">
          <button class="btn" disabled={M.activeVariant === v.id} onClick={() => M.setVariant(v.id)} data-action="edit-variant"><Icon name="edit" /><span>{t('var.editThis')}</span></button>
          <button class="btn" onClick={() => { M.createVariant({ from: v.id }); M.toast('ok', 'var.duplicated'); }}><Icon name="copy" /><span>{t('var.duplicate')}</span></button>
          <button class="icb" title={t('var.applyBase')} aria-label={t('var.applyBase')} onClick={() => { if (window.confirm(t('var.applyBaseConfirm', { name: v.name }))) M.applyVariantToBase(v.id); }}><Icon name="upload" /></button>
          <button class="icb danger" title={t('var.delete')} aria-label={t('var.delete')} onClick={() => { if (window.confirm(t('var.deleteConfirm', { name: v.name }))) { M.deleteVariant(v.id); M.toast('ok', 'var.deleted'); } }}><Icon name="trash" /></button>
        </div>
      </div>
      <div class="swatches" role="radiogroup" aria-label={t('var.color')}>
        {VARIANT_COLORS.map((c) => <button key={c} role="radio" aria-checked={v.color === c} class={'sw' + (v.color === c ? ' on' : '')} style={{ background: c }} onClick={() => M.updateVariant(v.id, { color: c }, 'variant.color')} title={c} />)}
        <span class="muted small">#{n + 1}</span>
      </div>
      <PacingCards level={level} compact />
      <h3 class="sec-t">{t('var.diffTitle')}</h3>
      <DiffList v={v} />
    </div>
  );
}

const ROWS = [
  ['pace.firstCash', (l) => M.services.pacing(l).firstCash, 's', 'firstCash'],
  ['pace.firstUnlock', (l) => M.services.pacing(l).firstUnlock, 's', 'firstUnlock'],
  ['pace.cta', (l) => M.services.pacing(l).firstCta, 's', 'firstCta'],
  ['pace.gap', (l) => M.services.pacing(l).maxGapDt, 's', 'gap'],
  ['cfg.f.startingCash', (l) => l.config.startingCash],
  ['cfg.f.orderReward', (l) => l.config.orderReward],
  ['cfg.f.playableDuration', (l) => l.config.playableDuration, 's'],
  ['econ.earned', (l) => (M.services.economy(l) || {}).earned],
  ['econ.orders', (l) => (M.services.economy(l) || {}).orders],
  ['val.errors', (l) => M.services.issues(l).filter((i) => i.severity === 'error').length],
  ['val.warnings', (l) => M.services.issues(l).filter((i) => i.severity === 'warn').length],
];

function Compare() {
  const vs = M.project.variants;
  const [a, setA] = useState('');
  const [b, setB] = useState(vs[0] ? vs[0].id : '');
  const ids = ['', ...vs.map((v) => v.id)];
  const A = ids.includes(a) ? a : '';
  const B = ids.includes(b) ? b : (vs[0] ? vs[0].id : '');
  const name = (id) => (id ? vs.find((v) => v.id === id).name : t('var.base'));
  const la = M.resolve(A || null);
  const lb = M.resolve(B || null);
  const sel = (val, set) => (
    <select value={val} onChange={(e) => set(e.currentTarget.value)}>
      {ids.map((id) => <option key={id} value={id}>{name(id)}</option>)}
    </select>
  );
  return (
    <section class="card cmp">
      <h3><Icon name="compare" />{t('var.compare')}</h3>
      <table class="cmp-t">
        <thead><tr><th /><th>{sel(A, setA)}</th><th>{sel(B, setB)}</th></tr></thead>
        <tbody>
          {ROWS.map(([key, fn, unit, g]) => {
            const x = fn(la);
            const y = fn(lb);
            const f = (v) => (unit === 's' ? fmtS(v) : fmtN(v, 2));
            const diff = JSON.stringify(x) !== JSON.stringify(y);
            return (
              <tr key={key} class={diff ? 'd' : ''}>
                <th>{t(key)}</th>
                <td class={g ? grade(g, x, la) : ''}>{f(x)}</td>
                <td class={g ? grade(g, y, lb) : ''}>{f(y)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function VariantsWorkspace() {
  useStore();
  const vs = M.project.variants;
  const [pick, setPick] = useState(M.activeVariant || 'base');
  const curId = pick === 'base' ? null : vs.some((v) => v.id === pick) ? pick : null;
  const cur = curId ? vs.find((v) => v.id === curId) : null;
  return (
    <div class="ws-3">
      <nav class="side-nav wide">
        <div class="nav-row"><h4 class="nav-h">{t('ws.variants')}</h4><span class="grow" />
          <button class="icb" title={t('var.new')} aria-label={t('var.new')} onClick={() => { const id = M.createVariant(); setPick(id); M.toast('ok', 'var.created'); }}><Icon name="plus" /></button>
        </div>
        <VariantCard v={null} on={!cur} onPick={() => setPick('base')} />
        {vs.map((v) => <VariantCard key={v.id} v={v} on={cur && cur.id === v.id} onPick={() => setPick(v.id)} />)}
        {!vs.length && <div class="empty small"><p>{t('var.none')}</p><span class="muted">{t('var.noneHint')}</span></div>}
      </nav>
      <div class="ws-center scroll"><Detail v={cur} /></div>
      <aside class="ws-right scroll">
        {vs.length ? <Compare /> : <div class="empty"><Icon name="compare" size={24} /><p>{t('var.compareEmpty')}</p></div>}
      </aside>
    </div>
  );
}
