// facebook: Meta playable container. FbPlayableAd.onCTAClick() is the CTA; the host may also dispatch 'open_ctalink'
// on window, which is treated as a CTA request from the host (source 'host'). Without FbPlayableAd the store URL is
// opened by the base fallback. Moloco uses this same strategy (src/playable/adapters/moloco.js).
import { T_HOST, waitHost } from './base.js';

export default {
  id: 'facebook',
  whenReady(api) {
    api.listen(api.env, 'open_ctalink', () => api.requestCta('host'));
    waitHost(
      api,
      () => !!(api.env.FbPlayableAd && typeof api.env.FbPlayableAd.onCTAClick === 'function'),
      T_HOST,
      () => api.resolve('sdk'),
      () => api.resolve('standalone'),
    );
  },
  open(api) {
    const f = api.env.FbPlayableAd;
    if (f && typeof f.onCTAClick === 'function') {
      f.onCTAClick();
      return true;
    }
    return false;
  },
};
