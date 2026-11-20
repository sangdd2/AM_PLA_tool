// mraid: MRAID 2 host (IAB reference). Waits for 'ready' while the state is loading; viewableChange / stateChange drive
// pause and resume; CTA is mraid.open(url). Without an mraid object after T_HOST the page runs standalone.
import { T_HOST, waitHost, mraidOf, mraidWhenReady, mraidOpen } from './base.js';

export default {
  id: 'mraid',
  whenReady(api) {
    const m = mraidOf(api.env);
    if (m) mraidWhenReady(api, m);
    else waitHost(api, () => !!mraidOf(api.env), T_HOST, () => mraidWhenReady(api, mraidOf(api.env)), () => api.resolve('standalone'));
  },
  open(api, url) {
    return mraidOpen(mraidOf(api.env), url);
  },
};
