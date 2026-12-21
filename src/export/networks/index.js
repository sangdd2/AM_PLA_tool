// Public network API (NETCORE, docs/NETWORKS.md section "API"; CONTRACTS_V5 section A). Pure + fflate: browser (Studio
// Publish tab) and node (build/export-cli.mjs). Deterministic: same input -> same bytes.
//
//   listNetworks() -> [{ id, name, group, unityName, output, files, maxBytes, limitBasis, advisoryBytes, confidence,
//                        verification, ctaCall, adapter, requirements, rules, previewTool, sources, specChecked, ... }]
//   exportNetwork(project|level, { network, variantId, storeUrls:{ios,android,default}, ...exportPlayableOptions })
//       -> { network, files:[{path,bytes,mime,data}], artifact:{type,name,bytes,data}, report:{ ok, sizeBytes, limitBytes,
//            limitBasis, pctOfLimit, errors, warnings, info, parts, verified:{tier,checks}, hygiene, confidence, specChecked } }
//       Fatal input problems throw (unknown network, level validation errors, missing assets); problems found in the
//       finished file never throw: they go into report.errors/warnings/info and set report.ok = false.
//   exportAllNetworks(project|level, { variantId, storeUrls, networks? }) -> { results:[...], bundle:{name,bytes,data}, sizes }
//   validateArtifact(files, profile, opts) -> findings (see validate.js for the codes)
import { exportPlayable, resolveInput } from '../index.js';
import { PROFILES, PROFILE_IDS, PAID_IDS, getProfile, SPEC_DATE } from './profiles.js';
import { safeName, toAscii, defuseScanner, packZip, utf8 } from './package.js';
import { validateArtifact, CODES } from './validate.js';

export { validateArtifact, CODES, PROFILE_IDS, PAID_IDS, getProfile };

/** Description of every network, without functions (safe to send to the UI or to JSON). */
export function listNetworks() {
  return PROFILE_IDS.map((id) => {
    const p = PROFILES[id];
    return {
      id: p.id,
      name: p.name,
      group: p.group,
      unityName: p.unityName,
      output: p.output,
      files: [p.entry].concat(Object.keys(p.extra)),
      artifact: p.artifact,
      maxBytes: p.maxBytes,
      limitBasis: p.limitBasis,
      advisoryBytes: p.advisoryBytes || null,
      confidence: p.confidence,
      verification: { staticChecks: true, mockHost: !!p.verification.mockHost, realPreview: false },
      ctaCall: p.ctaCall,
      adapter: p.rules.adapter,
      requirements: p.requirements,
      rules: { autoRedirect: p.rules.autoRedirect, noDomBeforeReady: p.rules.noDomBeforeReady, awaitViewable: p.rules.awaitViewable,
        forbid: p.rules.forbid, require: p.rules.require, allowHosts: p.rules.allowHosts },
      previewTool: p.previewTool,
      sources: p.sources,
      specChecked: p.specChecked,
      verified: p.verified,
      disagreements: p.disagreements,
      unityEmit: p.unityEmit,
    };
  });
}

/** Ad config with the store URLs of this export (storeUrls {ios, android, default}); the level itself is not changed. */
function withStoreUrls(level, storeUrls) {
  const ad = { ...((level.config && level.config.ad) || {}) };
  if (storeUrls) {
    const d = storeUrls.default || '';
    ad.storeUrlIos = storeUrls.ios || d || ''; // never fall back to the level's old link (stale/variant value)
    ad.storeUrlAndroid = storeUrls.android || d || '';
  }
  return { ...level, config: { ...(level.config || {}), ad } };
}

function storeList(ad) {
  return [ad.storeUrlIos, ad.storeUrlAndroid].filter((x) => typeof x === 'string' && /^https:\/\//.test(x));
}

const level0 = (input, variantId) => resolveInput(input, variantId || null).level;

/** exportNetwork: one profile -> artifact (html, or zip) + report. See the header for the contract. */
export function exportNetwork(input, opts) {
  const o = opts || {};
  const profile = getProfile(o.network || 'generic');
  if (!profile) throw new Error(`unknown network "${o.network}" (known: ${PROFILE_IDS.join(', ')})`);
  const level = withStoreUrls(level0(input, o.variantId), o.storeUrls);
  const ad = level.config.ad;

  // fatal input problems (validation errors without force, missing assets) throw here, as exportPlayable does (ExportError)
  const rawIn = typeof input === 'string' ? JSON.parse(input) : input; // MAP tab: exportPlayable gets the level, so the project's selected map travels as opts.map
  const core = exportPlayable(level, { ...o, map: o.map ?? (rawIn && rawIn.map), network: profile.id, variantId: null });

  const h1 = toAscii(core.html);
  const h2 = defuseScanner(h1.text);
  const html = h2.text;
  const name = safeName(level.name || 'playable', profile.nameRule);
  const entryPath = profile.entry.replace('{name}', name);

  const inner = [{ path: entryPath, data: utf8(html) }];
  for (const [file, gen] of Object.entries(profile.extra)) inner.push({ path: file, data: utf8(gen({ ad })) });

  let artifact;
  if (profile.output === 'html') {
    artifact = { type: 'html', name: profile.artifact.replace('{name}', name), bytes: utf8(html).length, data: utf8(html) };
  } else {
    const zip = packZip(inner);
    artifact = { type: 'zip', name: profile.artifact.replace('{name}', name), bytes: zip.length, data: zip };
  }

  const urls = storeList(ad);
  const findings = validateArtifact(inner, profile, {
    artifactBytes: artifact.bytes, storeUrls: urls, adConfig: ad, name, entryPath,
  });
  for (const w of core.report.warnings || []) {
    findings.push({ code: 'I_LEVEL_NOTE', severity: 'info', message_vi: w, message_en: w, ref: null });
  }
  if (h1.count) findings.push({ code: 'I_LEVEL_NOTE', severity: 'info', message_vi: `${h1.count} non-ASCII characters escaped`, message_en: `${h1.count} non-ASCII characters escaped`, ref: null });
  if (h2.count) findings.push({ code: 'I_LEVEL_NOTE', severity: 'info', message_vi: `${h2.count} GLSL layout(location = fixed`, message_en: `${h2.count} GLSL layout(location = fixed`, ref: null });

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warn');
  const info = findings.filter((f) => f.severity === 'info');
  const sizeBytes = artifact.bytes;
  const basisBytes = profile.limitBasis === 'unzipped' ? inner.reduce((a, f) => a + f.data.length, 0) : sizeBytes;

  return {
    network: profile.id,
    files: inner.map((f) => ({ path: f.path, bytes: f.data.length, mime: /\.html$/.test(f.path) ? 'text/html' : /\.json$/.test(f.path) ? 'application/json' : 'application/octet-stream', data: f.data })),
    artifact,
    report: {
      ok: errors.length === 0,
      network: profile.id,
      name: profile.name,
      sizeBytes: basisBytes,
      artifactBytes: artifact.bytes,
      limitBytes: profile.maxBytes,
      limitBasis: profile.limitBasis,
      pctOfLimit: Math.round((basisBytes / profile.maxBytes) * 1000) / 10,
      advisoryBytes: profile.advisoryBytes || null,
      errors,
      warnings,
      info,
      parts: core.report.sizeBreakdown,
      // what the project put into the file (diagnoses a size that differs between two projects, not two code paths)
      inputs: {
        models: core.report.models.length,
        textures: core.report.textures.length,
        sounds: core.report.audio.ids.length,
        soundsProcessed: core.report.audio.processed.length,
        uiImagesAdded: core.report.uiImages.added.length,
        uiFonts: core.report.uiFonts.length,
        theme: core.report.theme,
        levelName: core.report.level,
      },
      verified: { tier: 'static', checks: findings.length + inner.length, mockHost: !!profile.verification.mockHost, realPreview: false },
      hygiene: { nonAsciiEscaped: h1.count, layoutFixed: h2.count },
      confidence: profile.confidence,
      specChecked: profile.specChecked,
      previewTool: profile.previewTool,
      requirements: profile.requirements,
      disagreements: profile.disagreements,
      level: core.report.level,
      variantId: o.variantId || null,
    },
  };
}

const SIZE_HEAD = ['network', 'artifact', 'bytes', 'limit_bytes', 'limit_basis', 'pct_of_limit', 'ok', 'errors', 'warnings'];

/** exportAllNetworks: every paid network (or the given ids) and one zip with the artifacts and a SIZES table. */
export function exportAllNetworks(input, opts) {
  const o = opts || {};
  const ids = o.networks && o.networks.length ? o.networks : PAID_IDS;
  const results = [];
  for (const id of ids) {
    try {
      results.push({ network: id, ok: true, result: exportNetwork(input, { ...o, network: id }) });
    } catch (e) {
      results.push({ network: id, ok: false, error: String((e && e.message) || e), result: null });
    }
  }
  const rows = results.filter((r) => r.result).map((r) => {
    const x = r.result;
    return [x.network, x.artifact.name, x.artifact.bytes, x.report.limitBytes, x.report.limitBasis, x.report.pctOfLimit,
      x.report.ok ? 'yes' : 'no', x.report.errors.length, x.report.warnings.length];
  });
  const table = [SIZE_HEAD.join('\t')].concat(rows.map((r) => r.join('\t'))).join('\n') + '\n';
  const entries = [{ path: 'SIZES.txt', data: table }];
  for (const r of results) {
    if (r.result) entries.push({ path: `${r.network}/${r.result.artifact.name}`, data: r.result.artifact.data });
  }
  const bundleName = safeName(((input && input.name) || (input && input.level && input.level.name)) || 'playable', 'safe') + '_networks.zip';
  const bundle = packZip(entries);
  return { results, bundle: { name: bundleName, bytes: bundle.length, data: bundle }, sizes: { head: SIZE_HEAD, rows }, zipFiles: entries.map((e) => e.path) };
}

/** Helper for the Studio: the hygiene of a finished html (ASCII, GLSL), without packaging. */
export function hygieneOf(html) {
  const a = toAscii(html);
  const b = defuseScanner(a.text);
  return { html: b.text, nonAsciiEscaped: a.count, layoutFixed: b.count };
}

export const NETWORKS_SPEC_DATE = SPEC_DATE;
