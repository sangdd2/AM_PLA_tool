// Studio-side optimised sources (owner OPTIMIZE): the asset bank the Preview should draw and the sources the export ships,
// both from opt_core.optimizeSources over the studio's embedded pack / audio library.
//   previewBank(level) -> Promise<bank>   loadAssets() of the optimised pack, cached per settings (last 3)
//   exportSources(level) -> {assets, audioAssets}  for exportPlayable / exportNetwork options
import { assets as studioAssets, loadAssetsOnce } from '../assets.js';
import { loadAssets } from '../../runtime/index.js';
import { embeddedAudioLibrary } from '../../export/index.js'; // (embedded.js itself is only swapped for imports from src/export)
import { optimizeSources, effectiveOpt } from './opt_core.js';

const sigOf = (level) => { const e = effectiveOpt(level); return JSON.stringify([e.tex, e.models]); };
const banks = new Map();

export async function previewBank(level) {
  await loadAssetsOnce();
  const e = effectiveOpt(level);
  if (e.tex === 'orig' && Object.values(e.models).every((d) => d === 100)) return studioAssets.bank; // nothing swapped
  const sig = sigOf(level);
  if (!banks.has(sig)) {
    banks.set(sig, loadAssets(optimizeSources({ assets: studioAssets.pack }, level).assets));
    while (banks.size > 3) banks.delete(banks.keys().next().value);
  }
  return banks.get(sig);
}

export function exportSources(level) {
  const r = optimizeSources({ assets: studioAssets.pack, audio: embeddedAudioLibrary() }, level); // studioAssets.pack = the same full pack as EMBEDDED_PACK
  return { assets: r.assets, audioAssets: r.audio, report: r.report };
}
