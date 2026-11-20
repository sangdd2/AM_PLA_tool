// Number formatting for the UI (Vietnamese-friendly, but plain dots for decimals to match inputs).
export const fmtS = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : `${v.toFixed(d)} s`);
export const fmtN = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d }));
export const fmtMB = (n) => (n == null ? '–' : `${(n / 1048576).toFixed(2)} MB`);
export const fmtKB = (n) => (n == null ? '–' : `${(n / 1024).toFixed(0)} KB`);
export const fmtClock = (s) => { const v = Math.max(0, Math.floor(s || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
export function fmtAgo(iso, t) {
  const ms = Date.now() - Date.parse(iso || 0);
  if (!Number.isFinite(ms)) return '';
  const m = Math.round(ms / 60000);
  if (m < 1) return t('time.now');
  if (m < 60) return t('time.min', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t('time.hour', { n: h });
  return t('time.day', { n: Math.round(h / 24) });
}
