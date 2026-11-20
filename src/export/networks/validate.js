// validateArtifact (NETCORE, docs/NETWORKS.md section "Finding codes"). Static checks of the produced files against a
// profile. Never throws: a broken input becomes a finding. Codes are stable; the Studio translates them by code.
import { packZip } from './package.js';
import { getProfile } from './profiles.js';

const enc = new TextEncoder();
const bytesOf = (d) => (typeof d === 'string' ? enc.encode(d) : d);
const textOf = (d) => (typeof d === 'string' ? d : new TextDecoder('utf-8').decode(d));

const F = (code, severity, vi, en, ref) => ({ code, severity, message_vi: vi, message_en: en, ref: ref || null });

/** Stable finding codes (docs/NETWORKS.md lists them with their meaning). */
export const CODES = [
  'E_SIZE_OVER_LIMIT', 'W_SIZE_ADVISORY', 'I_SIZE_NEAR_LIMIT', 'E_EXTERNAL_URL', 'E_UNITY_PATH', 'E_FORBIDDEN_STRING',
  'E_STORAGE_API', 'E_EVAL', 'E_NON_ASCII', 'E_REQUIRED_LITERAL', 'E_ZIP_ENTRY_MISSING', 'E_ZIP_ENTRY_COUNT', 'E_MISSING_ASSET',
  'E_GLSL_LOCATION', 'E_CONFIG_JSON', 'W_VIEWPORT_UNITS', 'W_NO_STORE_URL', 'W_AUTO_CTA_REFUSED', 'I_LOW_CONFIDENCE',
  'I_DOM_RULE', 'I_LEVEL_NOTE', 'E_UNKNOWN_PROFILE',
];

/**
 * validateArtifact(files, profile, opts) -> findings.
 *   files: [{path, data: string|Uint8Array}] = the files inside the artifact (for html: one file, the page)
 *   opts:  { artifactBytes (zip size, when known), storeUrls: [..], adConfig: {...}, entryPath }
 */
export function validateArtifact(files, profileOrId, opts) {
  const o = opts || {};
  const profile = typeof profileOrId === 'string' ? getProfile(profileOrId) : profileOrId;
  const out = [];
  if (!profile) return [F('E_UNKNOWN_PROFILE', 'error', 'unknown network profile', 'unknown network profile')];
  const list = (files || []).map((f) => ({ path: String(f.path), data: f.data }));
  const wantEntry = profile.entry.replace('{name}', o.name || 'playable');
  const entryPath = o.entryPath || wantEntry;
  const entry = list.find((f) => f.path === entryPath) || list.find((f) => /\.html$/i.test(f.path)) || null;
  const html = entry ? textOf(entry.data) : '';

  // size on the network's basis
  let size = 0;
  if (profile.limitBasis === 'unzipped') {
    size = list.reduce((a, f) => a + bytesOf(f.data).length, 0);
  } else if (profile.limitBasis === 'zip') {
    size = o.artifactBytes !== undefined ? o.artifactBytes : packZip(list).length;
  } else {
    size = entry ? bytesOf(entry.data).length : 0;
  }
  if (size > profile.maxBytes) {
    out.push(F('E_SIZE_OVER_LIMIT', 'error', `${size} bytes is over the ${profile.maxBytes} byte limit (${profile.limitBasis})`,
      `${size} bytes is over the ${profile.maxBytes} byte limit (${profile.limitBasis})`));
  } else if (size > profile.maxBytes * 0.9) {
    out.push(F('I_SIZE_NEAR_LIMIT', 'info', `${Math.round((size / profile.maxBytes) * 100)} % of the limit`, `${Math.round((size / profile.maxBytes) * 100)} % of the limit`));
  }
  if (profile.advisoryBytes && size > profile.advisoryBytes) {
    out.push(F('W_SIZE_ADVISORY', 'warn', `above the advisory ${profile.advisoryBytes} bytes`, `above the advisory ${profile.advisoryBytes} bytes`));
  }

  // zip structure
  if (profile.output === 'zip') {
    if (!list.some((f) => f.path === wantEntry)) {
      out.push(F('E_ZIP_ENTRY_MISSING', 'error', `zip has no ${wantEntry}`, `zip has no ${wantEntry}`));
    }
    if (profile.id === 'mintegral_zip' && list.length !== 1) {
      out.push(F('E_ZIP_ENTRY_COUNT', 'error', `zip must hold exactly one file, found ${list.length}`, `zip must hold exactly one file, found ${list.length}`));
    }
    if (profile.id === 'tiktok' && list.length !== 2) {
      out.push(F('E_ZIP_ENTRY_COUNT', 'error', `zip must hold index.html and config.json, found ${list.length} files`, `zip must hold index.html and config.json, found ${list.length} files`));
    }
    if (profile.id === 'google' && list.length > 512) {
      out.push(F('E_ZIP_ENTRY_COUNT', 'error', `zip has ${list.length} files (max 512)`, `zip has ${list.length} files (max 512)`));
    }
    for (const f of list) {
      if (/\.json$/i.test(f.path)) {
        try {
          JSON.parse(textOf(f.data));
        } catch (e) {
          out.push(F('E_CONFIG_JSON', 'error', `${f.path} is not valid JSON`, `${f.path} is not valid JSON`, { file: f.path }));
        }
      }
    }
  }

  // text checks across every text file
  for (const f of list) {
    if (!/\.(html?|js|json|css|txt|svg)$/i.test(f.path) && typeof f.data !== 'string') continue;
    const s = textOf(f.data);
    let nonAscii = 0;
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 0x7f) nonAscii++;
    if (nonAscii) out.push(F('E_NON_ASCII', 'error', `${nonAscii} non-ASCII characters in ${f.path}`, `${nonAscii} non-ASCII characters in ${f.path}`, { file: f.path }));
    const urls = s.match(/https?:\/\/[^"'\s)<>\\`]+/gi) || [];
    const allowed = [].concat(profile.rules.allowHosts || [], o.storeUrls || []);
    const bad = Array.from(new Set(urls)).filter((u) => !allowed.some((a) => u.indexOf(a) === 0 || a.indexOf(u) === 0));
    for (const u of bad) out.push(F('E_EXTERNAL_URL', 'error', `external URL ${u.slice(0, 80)}`, `external URL ${u.slice(0, 80)}`, { file: f.path }));
    if (/file:\/\/|Assets\/|\/Users\/|[A-Z]:\\/.test(s)) {
      out.push(F('E_UNITY_PATH', 'error', `a Unity or local path appears in ${f.path}`, `a Unity or local path appears in ${f.path}`, { file: f.path }));
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(s)) out.push(F('E_EVAL', 'error', `eval or Function() in ${f.path}`, `eval or Function() in ${f.path}`, { file: f.path }));
    if (/layout\(location\s*=/.test(s)) out.push(F('E_GLSL_LOCATION', 'error', `layout(location = in ${f.path}`, `layout(location = in ${f.path}`, { file: f.path }));
  }

  // forbidden and required strings (the profile's rules)
  for (const s of profile.rules.forbid || []) {
    if (html.indexOf(s) >= 0) {
      const storage = /Storage/.test(s);
      out.push(F(storage ? 'E_STORAGE_API' : 'E_FORBIDDEN_STRING', 'error', `forbidden string "${s}" in the page`, `forbidden string "${s}" in the page`, { file: entryPath }));
    }
  }
  for (const s of profile.rules.require || []) {
    const hit = s.charAt(0) === '<' ? html.toLowerCase().indexOf(s.toLowerCase()) >= 0 : html.indexOf(s) >= 0;
    if (!hit) out.push(F('E_REQUIRED_LITERAL', 'error', `required literal "${s}" is missing`, `required literal "${s}" is missing`, { file: entryPath }));
  }

  // references from the page to files in the artifact
  if (entry && profile.output === 'zip') {
    const refs = html.match(/(?:src|href)="([^"]+)"/gi) || [];
    for (const r of refs) {
      const v = r.replace(/^(?:src|href)="/i, '').replace(/"$/, '');
      if (/^(https?:|data:|blob:|#|javascript:)/i.test(v)) continue;
      if (!list.some((f) => f.path === v)) out.push(F('E_MISSING_ASSET', 'error', `page refers to missing file ${v}`, `page refers to missing file ${v}`, { file: entryPath }));
    }
  }

  // viewport units in the page's own CSS (Vungle warns; the shell uses none)
  const styles = html.match(/<style[\s\S]*?<\/style>/gi) || [];
  if (styles.some((st) => /\d(\.\d+)?(vw|vh)\b/.test(st))) {
    out.push(F('W_VIEWPORT_UNITS', 'warn', 'vw or vh units in the page CSS', 'vw or vh units in the page CSS'));
  }

  // store URL and automatic CTA rules
  if (!o.storeUrls || !o.storeUrls.length) out.push(F('W_NO_STORE_URL', 'warn', 'no store URL in the ad config', 'no store URL in the ad config'));
  const ad = o.adConfig || {};
  const autoOn = ad.forceAutoCta === true || Number(ad.autoCtaAfterSeconds || 0) > 0;
  if (autoOn && !profile.rules.autoRedirect) {
    out.push(F('W_AUTO_CTA_REFUSED', 'warn', 'automatic CTA is set; this network refuses automatic store redirects (the adapter refuses them)',
      'automatic CTA is set; this network refuses automatic store redirects (the adapter refuses them)'));
  }
  if (profile.confidence === 'low') {
    out.push(F('I_LOW_CONFIDENCE', 'info', 'low-confidence profile: check the network preview tool', 'low-confidence profile: check the network preview tool'));
  }
  if (profile.rules.noDomBeforeReady) {
    out.push(F('I_DOM_RULE', 'info', 'the runtime waits for the host ready event before any DOM access (static check cannot prove it)',
      'the runtime waits for the host ready event before any DOM access (static check cannot prove it)'));
  }
  return out;
}
