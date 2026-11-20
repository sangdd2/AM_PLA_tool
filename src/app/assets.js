// Asset pack + env, embedded in the bundle (works from file://). `virtual:lc-pack` is provided by
// build/build.mjs (studio build) and by tools/dev_editor.mjs (dev server); env comes from data/env.json.
import pack from 'virtual:lc-pack';
import env from '../../data/env.json';
import { loadAssets } from '../runtime/index.js';

export const assets = { bank: null, env, pack, error: null };
let loading = null;

export function loadAssetsOnce() {
  if (!loading) {
    loading = (async () => {
      try {
        assets.bank = await loadAssets(pack);
      } catch (e) {
        assets.error = String((e && e.message) || e);
        console.warn('asset pack failed to load:', assets.error);
      }
      return assets;
    })();
  }
  return loading;
}
