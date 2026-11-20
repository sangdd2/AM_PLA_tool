// tiktok: the TikTok playable SDK (script tag in the profile head) provides window.openAppStore(). The CTA calls it;
// without the SDK the base opens the store URL. The orientation is in config.json (zip profile).
import { T_HOST, waitHost } from './base.js';

export default {
  id: 'tiktok',
  whenReady(api) {
    waitHost(api, () => typeof api.env.openAppStore === 'function', T_HOST, () => api.resolve('sdk'), () => api.resolve('standalone'));
  },
  open(api) {
    if (typeof api.env.openAppStore === 'function') {
      api.env.openAppStore();
      return true;
    }
    return false;
  },
};
