// google: Google Ads HTML5 container. exitapi.js (ExitApi) is a literal script tag in the head of the profile (not
// injected here). CTA is ExitApi.exit(); the store URL is the one Google's exit uses, so no URL is passed.
import { T_HOST, waitHost } from './base.js';

export default {
  id: 'google',
  whenReady(api) {
    waitHost(api, () => !!api.env.ExitApi, T_HOST, () => api.resolve('sdk'), () => api.resolve('standalone'));
  },
  open(api) {
    const e = api.env.ExitApi;
    if (e && typeof e.exit === 'function') {
      e.exit();
      return true;
    }
    return false;
  },
};
