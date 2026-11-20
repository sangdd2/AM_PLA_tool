// Exporter hook (owner OPTIMIZE, docs/OPTIMIZE.md R1): the asset pack and audio library an export of `level` ships, with
// level.optimize applied. Pure and synchronous (the tiers are baked), node and browser alike.
//   opts = { ...opts, ...optimizeExportOpts(opts, level, EMBEDDED_PACK, EMBEDDED_MEDIA) }; // in exportPlayable, after the level
// The embedded values come from the caller: the build swaps src/export/embedded.js only for imports made from src/export.
// Keeps the exporter's own source rules: opts.assets || pack, opts.audioAssets ?? media.audio (opts.audio === false still
// disables audio). Idempotent: options already optimised by the Tối ưu tab are unchanged.
import { optimizeSources } from './opt_core.js';

export function optimizeExportOpts(opts, level, pack = null, media = null) {
  const assets = opts.assets || pack;
  const audio = opts.audioAssets === undefined ? (media && media.audio) || null : opts.audioAssets;
  const r = optimizeSources({ assets, audio }, level);
  return { assets: r.assets, audioAssets: r.audio };
}
