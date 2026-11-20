// unity: MRAID host (Unity Ads). The reference spec says to wait for viewableChange before running: POLICY.unity.
// awaitViewable makes the ready gate wait for a viewable ad (bounded T_VIEW, then go). CTA is mraid.open(url) with the
// store URL chosen by device (base storeUrl()). Unity's build emits the mraid tail (Luna event names are not used here).
import { T_HOST, waitHost, mraidOf, mraidWhenReady, mraidOpen } from './base.js';

export default {
  id: 'unity',
  whenReady(api) {
    const m = mraidOf(api.env);
    if (m) mraidWhenReady(api, m);
    else waitHost(api, () => !!mraidOf(api.env), T_HOST, () => mraidWhenReady(api, mraidOf(api.env)), () => api.resolve('standalone'));
  },
  open(api, url) {
    return mraidOpen(mraidOf(api.env), url);
  },
};
