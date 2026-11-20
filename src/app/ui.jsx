import { useEffect, useState } from 'preact/hooks';
import { M } from './store.js';
export { t } from './i18n.js';

// Re-renders the calling component on every store change. Components read M directly.
export function useStore() {
  const [, bump] = useState(0);
  useEffect(() => M.subscribe(() => bump((n) => n + 1)), []);
  return M;
}

// Numeric field bound to a dotted level path. Empty or non-numeric input is ignored.
export function NumField({ path, label, unit = '', step = 'any', hint = '' }) {
  const tip = [label, hint && hint !== label ? hint : '', unit ? `(${unit})` : ''].filter(Boolean).join(' ');
  return (
    <label class="fx" title={tip}>
      <span class="fx-l">{label}</span>
      <input type="number" step={step} data-path={path} value={M.get(path) ?? ''}
        onChange={(e) => {
          const raw = e.currentTarget.value;
          const n = Number(raw);
          if (raw !== '' && Number.isFinite(n)) M.setField(path, n);
        }} />
      {unit && <em class="fx-u">{unit}</em>}
    </label>
  );
}

export function TextField({ path, label, placeholder = '' }) {
  return (
    <label class="fx">
      <span class="fx-l">{label}</span>
      <input type="text" data-path={path} value={M.get(path) ?? ''} placeholder={placeholder}
        onChange={(e) => M.setField(path, e.currentTarget.value)} />
    </label>
  );
}

export function CheckField({ path, label }) {
  return (
    <label class="fx fx-c">
      <input type="checkbox" data-path={path} checked={!!M.get(path)} onChange={(e) => M.setField(path, e.currentTarget.checked)} />
      <span class="fx-l">{label}</span>
    </label>
  );
}

// Colour chip of a variant (null = base).
export function VariantChip({ v, size = 10 }) {
  return <span class="vchip" style={{ background: v ? v.color : 'var(--tx-3)', width: size + 'px', height: size + 'px' }} />;
}

// Number of changed leaves in a merge-patch.
export function countLeaves(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return 1;
  let n = 0;
  for (const k of Object.keys(patch)) n += countLeaves(patch[k]);
  return n;
}
