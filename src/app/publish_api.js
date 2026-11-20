// NETUI adapter (browser): NETCORE's API when src/export/networks/index.js exists (lc-optional:networks), else the fallback
// catalog in publish_net.js. Contract: docs/CONTRACTS_V5.md §A. Everything returned is normalised (publish_net.js).
import * as Net from 'lc-optional:networks';
import { FALLBACK_NETWORKS, runFallback, normResult, errorResult, bundleZip } from './publish_net.js';

const real = typeof Net.listNetworks === 'function' && typeof Net.exportNetwork === 'function';

export const NET_SOURCE = real ? 'networks' : 'fallback';

/** Catalog: [{id, name, group, output, files, maxBytes, limitBasis, confidence, verification, ctaCall, requirements, previewTool, specChecked, ...}] */
export function catalog() {
  if (!real) return FALLBACK_NETWORKS;
  try {
    const list = Net.listNetworks() || [];
    return list.map((n) => ({ ...n, maxBytes: n.maxBytes, profile: n.profile || n.id }));
  } catch (e) {
    console.warn('listNetworks failed; using the fallback catalog', e);
    return FALLBACK_NETWORKS;
  }
}

export const metaOf = (id) => catalog().find((n) => n.id === id) || null;

/** Run one (variant, network). Always resolves; never throws. eff = effectiveStore(project, net). */
export async function runNetwork(project, variantId, netId, eff) {
  const meta = metaOf(netId);
  if (!meta) return errorResult({ id: netId, name: netId, maxBytes: 0, limitBasis: 'file' }, variantId, 'unknown network ' + netId);
  if (!real) return runFallback(project, variantId, meta, eff);
  try {
    // exportNetwork resolves the variant to a level, so the project's themes travel as the `themes` option (SHELL R1)
    const raw = await Net.exportNetwork(project, { variantId: variantId || null, network: netId, themes: project.themes,
      storeUrls: { ios: eff.ios, android: eff.android, default: eff.default } });
    return normResult(raw, meta, variantId, project);
  } catch (e) {
    return errorResult(meta, variantId, (e && e.message) || e);
  }
}

/** Zip of the ok artifacts (fallback: built here; NETCORE: its exportAllNetworks when it is present and asked). */
export function bundle(results) {
  return bundleZip(results);
}
