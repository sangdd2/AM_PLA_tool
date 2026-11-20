// mintegral (html) and mintegral_zip: the page defines gameStart() and gameClose() in its pre-script (profile markup,
// ES5). They record into window.__lcMw and tell this strategy through __lcMw.h. The SDK provides gameReady(), gameEnd()
// and install(). Lifecycle: gameReady() -> wait for gameStart (bounded T_MINT_START) -> play; gameClose() hides and
// pauses; gameEnd() once at the end, and before install() when the user taps early; CTA is install().
import { T_HOST, waitHost } from './base.js';

function mwOf(env) {
  if (!env.__lcMw) env.__lcMw = { s: 0, c: 0, h: null };
  return env.__lcMw;
}

export default {
  id: 'mintegral',
  whenReady(api) {
    const env = api.env;
    const mw = mwOf(env);
    mw.h = (ev) => {
      if (ev === 'start') {
        api.setVisible(true);
        api.resolve('sdk');
      } else if (ev === 'close') {
        api.setVisible(false);
      }
    };
    waitHost(
      api,
      () => typeof env.gameReady === 'function' || !!mw.s,
      T_HOST,
      () => {
        if (mw.s) {
          api.setVisible(true);
          api.resolve('sdk');
          return;
        }
        api.safe('gameReady', () => env.gameReady());
        api.bound(4000, () => api.resolve('sdk-no-start'));
      },
      () => api.resolve('standalone'),
    );
  },
  end(api) {
    const env = api.env;
    if (typeof env.gameEnd === 'function') env.gameEnd();
  },
  open(api) {
    api.end();
    const env = api.env;
    if (typeof env.install === 'function') {
      env.install();
      return true;
    }
    return false;
  },
};
