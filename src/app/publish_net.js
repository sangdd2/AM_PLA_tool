// NETUI pure logic for the Publish network workspace (no DOM; node-testable).
// Catalog + run adapter: publish_api.js picks NETCORE's listNetworks/exportNetwork when they exist, else the fallback here
// (generic / mraid / luna through exportPlayable). Results are normalised to one shape (see runFallback / normResult).
// Honesty: nothing here says a network accepts the file. Tiers: 'static' (studio checks + profile checks ran),
// 'mock' (adapter ran against a mock host), 'none' (not run). Only the network's own preview tool proves acceptance.
import { exportPlayable, ExportError } from '../export/index.js';
import { preflight } from '../export/preflight.js';
import { variantFileName } from '../export/variants.js';
import { zipSync, strToU8 } from 'fflate';

export const FALLBACK_NETWORKS = [
  { id: 'generic', name: 'Generic (window.open)', group: 'Chung', unityName: null, output: 'html', files: ['index.html'], maxBytes: 5000000,
    limitBasis: 'file', confidence: 'high', verification: { staticChecks: true, mockHost: false, realPreview: false }, ctaCall: 'window.open(url)',
    requirements: [{ code: 'store.https', text_vi: 'Link cửa hàng phải là https://', text_en: 'Store link must be https://', severity: 'error' }],
    rules: { autoRedirect: true, forbid: [], require: [], noDomBeforeReady: false }, previewTool: 'Mở file HTML trong trình duyệt (không phải công cụ của mạng)',
    sources: [], specChecked: null, profile: 'generic', fallback: true },
  { id: 'mraid', name: 'MRAID 2 (mraid.open)', group: 'Chung', unityName: null, output: 'html', files: ['index.html'], maxBytes: 5000000,
    limitBasis: 'file', confidence: 'high', verification: { staticChecks: true, mockHost: false, realPreview: false }, ctaCall: 'mraid.open(url)',
    requirements: [{ code: 'mraid.ready', text_vi: 'Chờ sự kiện ready của mraid trước khi chạy', text_en: 'Wait for the mraid ready event before running', severity: 'info' }],
    rules: { autoRedirect: false, forbid: [], require: [], noDomBeforeReady: true }, previewTool: 'Công cụ preview MRAID của host quảng cáo (chưa kiểm trên host thật)',
    sources: [], specChecked: null, profile: 'mraid', fallback: true },
  { id: 'luna', name: 'Luna (InstallFullGame)', group: 'Luna', unityName: null, output: 'html', files: ['index.html'], maxBytes: 5000000,
    limitBasis: 'file', confidence: 'low', verification: { staticChecks: true, mockHost: false, realPreview: false }, ctaCall: 'Luna.Unity.Playable.InstallFullGame() hoặc window.open',
    requirements: [{ code: 'luna.unverified', text_vi: 'Tên lời gọi Luna chưa kiểm trên host Luna thật', text_en: 'Luna call names not checked on a real Luna host', severity: 'warn' }],
    rules: { autoRedirect: false, forbid: [], require: [], noDomBeforeReady: false }, previewTool: 'Công cụ preview của Luna (chưa kiểm)',
    sources: [], specChecked: null, profile: 'luna', fallback: true },
];

export const STORE_HOSTS = { ios: ['apps.apple.com', 'itunes.apple.com'], android: ['play.google.com'] };
export const BANNED_CLAIMS = ['đạt chuẩn', 'dat chuan', 'certified', 'approved', 'đã được duyệt', 'accepted by'];
export const PLATFORM_LABEL = { ios: { vi: 'App Store (iOS)', en: 'App Store (iOS)' }, android: { vi: 'Google Play (Android)', en: 'Google Play (Android)' }, default: { vi: 'Mặc định', en: 'Default' } };

/** Validate one store link. Empty is allowed (the no_store_url warning covers it). */
export function checkStoreUrl(raw, platform) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return { ok: true, empty: true, host: '' };
  let u = null;
  try { u = new URL(s); } catch { u = null; }
  if (!u) return { ok: false, code: 'store.not_url', vi: 'Không phải đường dẫn hợp lệ, ví dụ https://apps.apple.com/…', en: 'Not a valid URL, for example https://apps.apple.com/…' };
  if (u.protocol !== 'https:') return { ok: false, code: 'store.not_https', vi: 'Phải bắt đầu bằng https://', en: 'Must start with https://' };
  const hosts = STORE_HOSTS[platform];
  if (hosts && !hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) {
    return { ok: false, code: 'store.wrong_host', vi: `Link ${PLATFORM_LABEL[platform].vi} phải thuộc ${hosts.join(' hoặc ')}`, en: `${PLATFORM_LABEL[platform].en} link must be on ${hosts.join(' or ')}` };
  }
  return { ok: true, empty: false, host: u.host };
}

/** Project-level store links: meta.publish.storeUrls, else what the base config already has (migration). */
export function storeOf(project) {
  const pub = (project.meta && project.meta.publish) || {};
  if (pub.storeUrls) return { ios: pub.storeUrls.ios || '', android: pub.storeUrls.android || '', default: pub.storeUrls.default || '' };
  const ad = (project.base && project.base.config && project.base.config.ad) || {};
  return { ios: ad.storeUrlIos || '', android: ad.storeUrlAndroid || '', default: ad.storeUrlDefault || '' };
}

/** Effective links for one network: its override (if any) over the project links; default fills a missing platform. */
export function effectiveStore(project, netId) {
  const base = storeOf(project);
  const ov = ((project.meta && project.meta.publish && project.meta.publish.overrides) || {})[netId] || null;
  const pick = (k) => (ov && ov[k] != null && String(ov[k]).trim() !== '' ? String(ov[k]).trim() : (base[k] || '').trim());
  const d = pick('default');
  const ios = pick('ios') || d;
  const android = pick('android') || d;
  const hasOverride = ov ? Object.keys(ov).filter((k) => String(ov[k] || '').trim()) : [];
  return { ios, android, default: d, hasOverride };
}

const AD_KEYS = ['storeUrlIos', 'storeUrlAndroid', 'storeUrlDefault'];

/** A clone of the project whose base carries these links. Variants keep their own patch unless `strip` (overrides). */
export function projectWithStore(project, eff, strip = false) {
  const ad = (project.base && project.base.config && project.base.config.ad) || {};
  const base = { ...project.base, config: { ...project.base.config, ad: { ...ad, storeUrlIos: eff.ios, storeUrlAndroid: eff.android, storeUrlDefault: eff.default } } };
  const variants = !strip ? project.variants : (project.variants || []).map((v) => {
    const pa = v.patch && v.patch.config && v.patch.config.ad;
    if (!pa || !AD_KEYS.some((k) => k in pa)) return v;
    const ad2 = { ...pa };
    for (const k of AD_KEYS) delete ad2[k];
    return { ...v, patch: { ...v.patch, config: { ...v.patch.config, ad: ad2 } } };
  });
  return { ...project, base, variants };
}

const sevOf = (s) => (s === 'error' ? 'error' : s === 'warning' || s === 'warn' ? 'warn' : 'info');
export function normFinding(i, fallbackRef = null) {
  return {
    severity: sevOf(i.severity),
    code: String(i.code || 'unknown'),
    message_vi: i.message_vi || i.message || i.message_en || '',
    message_en: i.message_en || i.message || i.message_vi || '',
    ref: i.ref || fallbackRef,
  };
}

export function findingCounts(findings) {
  const c = { errors: 0, warnings: 0, info: 0 };
  for (const f of findings) {
    if (f.severity === 'error') c.errors++;
    else if (f.severity === 'warn') c.warnings++;
    else c.info++;
  }
  return c;
}

export function statusOf(hasArtifact, findings) {
  if (!hasArtifact) return 'error';
  const c = findingCounts(findings);
  if (c.errors) return 'error';
  if (c.warnings) return 'warn';
  return 'ok';
}

export const STATUS_LABEL = {
  ok: { vi: 'Xuất xong', en: 'Exported' },
  warn: { vi: 'Có cảnh báo', en: 'Warnings' },
  error: { vi: 'Có lỗi — bị chặn', en: 'Errors — blocked' },
  notrun: { vi: 'Chưa chạy', en: 'Not run' },
};
// Short line under the status pill (the pill itself never wraps)
export const STATUS_SUB = {
  ok: { vi: 'không có lỗi', en: 'no errors' },
};
export const TIER_LABEL = {
  static: { vi: 'đã kiểm tĩnh', en: 'static checks' },
  mock: { vi: 'đã chạy với host giả lập (mock)', en: 'run against a mock host' },
  none: { vi: 'chưa kiểm trên công cụ preview của mạng', en: 'not checked on the network preview tool' },
};

/** Percent of the network's limit on its own basis, one decimal. */
export const pctOf = (bytes, limit) => (limit > 0 && bytes != null ? Math.round((bytes / limit) * 1000) / 10 : null);
export const pctTone = (p) => (p == null ? 'none' : p > 100 ? 'bad' : p >= 85 ? 'warn' : 'ok');

/** Small summary kept in the project (no html, no file contents). */
export function summarize(r) {
  return {
    status: r.status, artifact: r.artifact ? { type: r.artifact.type, name: r.artifact.name, bytes: r.artifact.bytes } : null,
    limitBytes: r.limitBytes, limitBasis: r.limitBasis, pct: r.pctOfLimit, errors: r.counts.errors, warnings: r.counts.warnings,
    info: r.counts.info, tier: r.tier, at: r.at,
  };
}

/** Run one network through the fallback (preflight + exportPlayable). Never throws. */
export function runFallback(project, variantId, meta, eff, exportOpts = {}) {
  const at = new Date().toISOString();
  const findings = [];
  const proj = projectWithStore(project, eff, eff.hasOverride.length > 0);
  try {
    for (const i of preflight(proj, variantId || null, { ...exportOpts, network: meta.profile })) findings.push(normFinding(i)); // node callers' assets/media reach the checks too
  } catch (e) {
    findings.push(normFinding({ severity: 'error', code: 'preflight.crash', message_vi: 'Kiểm tra studio bị lỗi: ' + (e.message || e), message_en: 'Studio check crashed: ' + (e.message || e) }));
  }
  if (!eff.ios && !eff.android) {
    findings.push(normFinding({ severity: 'warn', code: 'no_store_url', message_vi: 'Chưa có link cửa hàng: nút cài đặt sẽ không mở trang nào', message_en: 'No store link yet: the install button will open no page', ref: { kind: 'publish', id: 'store' } }));
  }
  let html = null;
  let bytes = 0;
  try {
    const r = exportPlayable(proj, { variantId: variantId || null, network: meta.profile, force: false, ...exportOpts });
    html = r.html;
    bytes = r.bytes;
  } catch (e) {
    const refused = e instanceof ExportError;
    findings.push(normFinding({ severity: 'error', code: refused ? 'export.refused' : 'export.failed',
      message_vi: refused ? 'Không xuất được: dữ liệu màn có lỗi chặn (xem các mục lỗi bên dưới)' : 'Không xuất được: ' + (e.message || e),
      message_en: refused ? 'Export refused: the level has blocking errors (see the errors below)' : 'Export failed: ' + (e.message || e) }));
  }
  if (html && meta.maxBytes && bytes > meta.maxBytes) {
    findings.push(normFinding({ severity: 'error', code: 'size.over_limit', message_vi: `Dung lượng ${bytes} B vượt giới hạn ${meta.maxBytes} B (${meta.limitBasis})`, message_en: `Size ${bytes} B is over the ${meta.maxBytes} B limit (${meta.limitBasis})` }));
  }
  const res = {
    network: meta.id, name: meta.name, variantId: variantId || null, html, zip: null, bytes: html ? bytes : 0,
    limitBytes: meta.maxBytes, limitBasis: meta.limitBasis, pctOfLimit: pctOf(html ? bytes : 0, meta.maxBytes),
    artifact: html ? { type: 'html', name: variantFileName(project, variantId || null, meta.profile), bytes } : null,
    findings, counts: findingCounts(findings), tier: html ? 'static' : 'none', checks: findings.length, at, meta, error: null,
  };
  res.status = statusOf(!!html, findings);
  return res;
}

/** The download name: NETCORE's name when it names the network, else <project>_<variant>_<network>.<ext> (unique per variant). */
function fileNameOf(raw, meta, variantId, project) {
  const n = raw.artifact && raw.artifact.name;
  if (n && n.includes(meta.id)) return n;
  const ext = raw.artifact && raw.artifact.type === 'zip' ? 'zip' : 'html';
  return variantFileName(project, variantId || null, meta.id).replace(/.html$/, '.' + ext);
}

/** Normalise NETCORE's exportNetwork() result (CONTRACTS_V5 §A) to the same shape as runFallback. */
export function normResult(raw, meta, variantId, project) {
  const rep = raw.report || {};
  const findings = [];
  const sevMap = { errors: 'error', warnings: 'warn', info: 'info' };
  for (const k of Object.keys(sevMap)) for (const i of rep[k] || []) findings.push(normFinding({ ...i, severity: sevMap[k] }));
  const files = raw.files || [];
  // html: the page to preview (index.html, also inside a zip); zip: the zip artifact (NETCORE's bytes, else built from the files)
  const htmlFile = files.find((f) => /(^|\/)index\.html$/.test(f.path)) || files.find((f) => /\.html$/.test(f.path));
  const html = htmlFile && htmlFile.data ? new TextDecoder().decode(htmlFile.data) : null;
  const isZip = !!(raw.artifact && raw.artifact.type === 'zip');
  const mtime = new Date(Date.UTC(2026, 0, 1));
  const zip = isZip ? (raw.artifact.data || zipSync(Object.fromEntries(files.filter((f) => f.data).map((f) => [f.path, [f.data, { level: 6, mtime }]])), { mtime })) : null;
  const bytes = zip ? zip.length : (raw.artifact && raw.artifact.bytes) || rep.sizeBytes || 0;
  const limit = rep.limitBytes || meta.maxBytes;
  const res = {
    network: meta.id, name: meta.name, variantId: variantId || null, html, zip, bytes,
    limitBytes: limit, limitBasis: rep.limitBasis || meta.limitBasis, pctOfLimit: rep.pctOfLimit != null ? rep.pctOfLimit : pctOf(bytes, limit),
    artifact: raw.artifact ? { type: raw.artifact.type, name: fileNameOf(raw, meta, variantId, project), bytes: raw.artifact.bytes } : null,
    files, findings, counts: findingCounts(findings), tier: (rep.verified && rep.verified.tier) || 'static',
    checks: (rep.verified && rep.verified.checks) || 0, at: new Date().toISOString(), meta, error: null,
  };
  res.status = rep.ok === false ? 'error' : statusOf(!!(raw.artifact && (html || files.length)), findings);
  return res;
}

export function errorResult(meta, variantId, err) {
  const findings = [normFinding({ severity: 'error', code: 'export.failed', message_vi: 'Không xuất được: ' + err, message_en: 'Export failed: ' + err })];
  return { network: meta.id, name: meta.name, variantId: variantId || null, html: null, zip: null, bytes: 0, limitBytes: meta.maxBytes, limitBasis: meta.limitBasis,
    pctOfLimit: null, artifact: null, findings, counts: findingCounts(findings), tier: 'none', checks: 0, at: new Date().toISOString(), meta, error: String(err), status: 'error' };
}

/** SIZES table as plain text (inside the bundle and in the UI). Fixed columns for diffing. */
export function sizesTable(results) {
  const rows = [['network', 'variant', 'artifact', 'bytes', 'limit_bytes', 'basis', 'pct', 'errors', 'warnings', 'status', 'tier']];
  for (const r of results) {
    rows.push([r.network, r.variantId || 'base', r.artifact ? r.artifact.name : '-', r.bytes || 0, r.limitBytes || '', r.limitBasis || '',
      r.pctOfLimit == null ? '-' : r.pctOfLimit.toFixed(1) + '%', r.counts.errors, r.counts.warnings, r.status, r.tier]);
  }
  return rows.map((r) => r.map((c) => String(c).padEnd(12)).join(' ').replace(/\s+$/, '')).join('\n') + '\n';
}

/** One zip: each ok artifact, SIZES.txt and report.json (fixed mtime: deterministic). */
export function bundleZip(results) {
  const MTIME = new Date(Date.UTC(2026, 0, 1));
  const files = {};
  for (const r of results) {
    if (!(r.zip || r.html) || !r.artifact) continue;
    let name = r.artifact.name;
    for (let n = 2; files[name]; n++) name = name.replace(/(\.\w+)$/, `_${n}$1`);
    files[name] = [r.zip ? r.zip : strToU8(r.html), { mtime: MTIME, level: 6 }];
  }
  files['SIZES.txt'] = [strToU8(sizesTable(results)), { mtime: MTIME, level: 6 }];
  const report = results.map((r) => ({ network: r.network, variant: r.variantId || 'base', status: r.status, bytes: r.bytes, limitBytes: r.limitBytes,
    pct: r.pctOfLimit, tier: r.tier, errors: r.counts.errors, warnings: r.counts.warnings }));
  files['report.json'] = [strToU8(JSON.stringify(report, null, 1)), { mtime: MTIME, level: 6 }];
  return zipSync(files, { mtime: MTIME });
}

/** Text that must never reach the DOM as a claim. Returns the banned phrases found. */
export function bannedIn(text) {
  const s = String(text || '').toLowerCase();
  return BANNED_CLAIMS.filter((b) => s.includes(b));
}

/** Publish settings kept in the project (meta.publish): selected networks (null = not chosen yet), overrides, last summaries. */
export function publishState(project) {
  const pub = (project.meta && project.meta.publish) || {};
  return { nets: Array.isArray(pub.nets) ? pub.nets : null, overrides: pub.overrides || {}, last: pub.last || {}, lastAt: pub.lastAt || null };
}

/** True when the result has a file to download (html page or zip artifact). */
export const hasFile = (r) => !!(r && (r.html || r.zip));
