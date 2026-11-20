// Variant exports (CONTRACTS_V2 §6, BUILD). Pure + fflate: node (CLI) and browser (Publish).
//
//   exportVariants(project, {network, variantIds, force, ...exportOptions}) -> [{variantId, name, file, html, bytes, report, error?}]
//       variantIds: array of ids (null or 'base' = the base level); default = base + every variant.
//       A variant that fails (validation errors without force, ...) gets {error, issues} and no html.
//   zipExports(list, {name}) -> {bytes: Uint8Array, files:[names]}   deterministic zip (fixed mtime), html files + report.json
//   variantFileName(project, variantId, network) -> '<project>_<variant>_<network>.html'
import { zipSync, strToU8 } from 'fflate';
import { exportPlayable } from './index.js';

const safe = (s) => String(s || '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'x';

export function variantFileName(project, variantId, network = 'generic') {
  const v = variantId ? (project.variants || []).find((x) => x.id === variantId) : null;
  return `${safe(project.name)}_${safe(v ? v.id : 'base')}_${network}.html`;
}

export function exportVariants(project, opts = {}) {
  const network = opts.network || 'generic';
  const ids = opts.variantIds && opts.variantIds.length ? opts.variantIds : [null, ...(project.variants || []).map((v) => v.id)];
  return ids.map((raw) => {
    const variantId = raw === 'base' ? null : raw || null;
    const v = variantId ? (project.variants || []).find((x) => x.id === variantId) : null;
    const name = v ? v.name : 'base';
    const file = variantFileName(project, variantId, network);
    try {
      const r = exportPlayable(project, { ...opts, variantId, network });
      return { variantId, name, file, html: r.html, bytes: r.bytes, report: r.report };
    } catch (e) {
      return { variantId, name, file, html: null, bytes: 0, report: null, error: String((e && e.message) || e), issues: e.issues || null };
    }
  });
}

const MTIME = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));

export function zipExports(list, { report = true } = {}) {
  const files = {};
  for (const x of list) if (x.html) files[x.file] = [strToU8(x.html), { mtime: MTIME, level: 6 }];
  if (report) {
    const summary = list.map((x) => ({ variantId: x.variantId, name: x.name, file: x.file, bytes: x.bytes, error: x.error || null,
      sizeBreakdown: x.report ? (({ uncompressed, ...s }) => s)(x.report.sizeBreakdown) : null, warnings: x.report ? x.report.warnings : [] }));
    files['report.json'] = [strToU8(JSON.stringify(summary, null, 1)), { mtime: MTIME, level: 6 }];
  }
  return { bytes: zipSync(files, { mtime: MTIME }), files: Object.keys(files) };
}
