// ironsource: DAPI host when the container exposes `dapi` (ready via isReady() or the 'ready' event, CTA via
// dapi.openStoreUrl), otherwise the MRAID path (mraid.open). The DAPI names come from open-source code, not from an
// official page (cheat-sheet confidence LOW); the emitted file is the Unity build's MRAID variant.
import { T_ANSWER, T_HOST, waitHost, mraidOf, mraidWhenReady, mraidOpen } from './base.js';

function dapiOf(env) {
  return env && env.dapi && typeof env.dapi === 'object' ? env.dapi : null;
}

function whenHost(api) {
  const d = dapiOf(api.env);
  const m = mraidOf(api.env);
  if (d) {
    const answer = () => api.resolve('sdk');
    if (api.safe('dapi-ready', () => typeof d.isReady === 'function' && !!d.isReady(), false)) answer();
    else {
      api.listen(d, 'ready', answer);
      api.bound(T_ANSWER, () => api.resolve('sdk-no-answer'));
    }
    return;
  }
  if (m) mraidWhenReady(api, m);
  else waitHost(api, () => !!dapiOf(api.env) || !!mraidOf(api.env), T_HOST, () => whenHost(api), () => api.resolve('standalone'));
}

export default {
  id: 'ironsource',
  whenReady(api) {
    whenHost(api);
  },
  open(api, url) {
    const d = dapiOf(api.env);
    if (d && typeof d.openStoreUrl === 'function') {
      d.openStoreUrl(url);
      return true;
    }
    return mraidOpen(mraidOf(api.env), url);
  },
};
