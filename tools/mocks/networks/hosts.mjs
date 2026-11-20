// Container mocks for the network tests (NETCORE, docs/NETWORKS.md tiers 2 and 3). Written from the documented host
// APIs (Unity builder tails in src/export/networks/profiles.js sources, the skill's cheat-sheet and the MRAID 2 / DAPI /
// Mintegral / Vungle / Google / TikTok / Meta names), NOT from the adapter code. Each mock records every call so the
// tests can assert the exact arguments. A mock is an env object for createNetworkAdapter({env}) or a set of globals.
//
//   makeEnv(kind, opts) -> { env, calls, fire(name, detail), hostile?: boolean }
//   kinds: none | mraid | mraid_loading | applovin | unity | ironsource_dapi | ironsource_mraid | mintegral | vungle |
//          google | tiktok | facebook | moloco | luna | hostile

/** EventTarget with an explicit fire(name, detail). */
export class Emitter {
  constructor() {
    this.t = new globalThis.EventTarget();
  }
  addEventListener(type, fn) {
    this.t.addEventListener(type, fn);
  }
  removeEventListener(type, fn) {
    this.t.removeEventListener(type, fn);
  }
  dispatchEvent(e) {
    return this.t.dispatchEvent(e);
  }
  fire(type, detail) {
    const e = new Event(type);
    if (detail !== undefined) e.detail = detail;
    this.t.dispatchEvent(e);
  }
}

/** A page-like env: window-ish globals plus a document with a hidden flag and an access counter. */
function baseEnv(calls) {
  const win = new Emitter();
  const doc = new Emitter();
  doc.hidden = false;
  doc.access = 0;
  const env = {
    addEventListener: (t, f) => win.addEventListener(t, f),
    removeEventListener: (t, f) => win.removeEventListener(t, f),
    dispatchEvent: (e) => win.dispatchEvent(e),
    open(url, target, features) {
      calls.push(['window.open', url, target, features]);
      return null;
    },
    parent: null,
    document: doc,
  };
  env.fireWindow = (t, d) => win.fire(t, d);
  return env;
}

/** The mraid object (MRAID 2 reference behaviour). state: 'loading' until ready is fired. */
export function mraidObject(calls, { loading = false, viewable = true } = {}) {
  const em = new Emitter();
  const m = {
    state: loading ? 'loading' : 'default',
    viewable,
    getState() {
      calls.push(['mraid.getState']);
      return this.state;
    },
    isViewable() {
      calls.push(['mraid.isViewable']);
      return this.viewable;
    },
    open(url) {
      calls.push(['mraid.open', url]);
    },
    addEventListener(t, f) {
      em.addEventListener(t, f);
    },
    removeEventListener(t, f) {
      em.removeEventListener(t, f);
    },
    fire(t, d) {
      if (t === 'ready') this.state = 'default';
      if (t === 'viewableChange') this.viewable = !!d;
      em.fire(t, d);
    },
  };
  return m;
}

/** Makes an env for one container kind. */
export function makeEnv(kind, opts = {}) {
  const calls = [];
  const env = baseEnv(calls);
  const out = { env, calls, kind };
  const fire = (name, detail) => {
    if (name === 'ready' || name === 'viewableChange' || name === 'stateChange') {
      if (env.mraid) env.mraid.fire(name, detail);
    } else if (name === 'dapi:ready' && env.dapi) env.dapi.em.fire('ready');
    else env.fireWindow(name, detail);
  };
  out.fire = fire;
  switch (kind) {
    case 'none':
      break;
    case 'mraid':
    case 'unity':
    case 'applovin':
      env.mraid = mraidObject(calls, { loading: !!opts.loading, viewable: opts.viewable !== false });
      break;
    case 'mraid_loading':
      env.mraid = mraidObject(calls, { loading: true, viewable: true });
      break;
    case 'ironsource_mraid':
      env.mraid = mraidObject(calls, { loading: false, viewable: true });
      break;
    case 'ironsource_dapi': {
      const em = new Emitter();
      const ready = { v: !!opts.ready };
      env.dapi = {
        em,
        isReady() {
          calls.push(['dapi.isReady']);
          return ready.v;
        },
        openStoreUrl(url) {
          calls.push(['dapi.openStoreUrl', url]);
        },
        addEventListener(t, f) {
          em.addEventListener(t, f);
        },
        removeEventListener(t, f) {
          em.removeEventListener(t, f);
        },
      };
      out.setReady = () => {
        ready.v = true;
        em.fire('ready');
      };
      break;
    }
    case 'mintegral':
      env.gameReady = () => calls.push(['gameReady']);
      env.gameEnd = () => calls.push(['gameEnd']);
      env.install = () => calls.push(['install']);
      // the host starts the game: the page's gameStart() (from the pre-script) is called by the SDK
      out.gameStart = () => {
        calls.push(['SDK->gameStart']);
        if (typeof env.gameStart === 'function') env.gameStart();
      };
      break;
    case 'vungle': {
      const parentCalls = [];
      env.parent = {
        postMessage(msg, origin) {
          parentCalls.push([msg, origin]);
          calls.push(['parent.postMessage', msg, origin]);
        },
      };
      out.parentCalls = parentCalls;
      break;
    }
    case 'google':
      env.ExitApi = { exit: () => calls.push(['ExitApi.exit']) };
      break;
    case 'tiktok':
      env.openAppStore = () => calls.push(['openAppStore']);
      break;
    case 'facebook':
    case 'moloco':
      env.FbPlayableAd = { onCTAClick: () => calls.push(['FbPlayableAd.onCTAClick']) };
      break;
    case 'luna':
      env.Luna = {
        Unity: {
          LifeCycle: { ready: () => calls.push(['Luna.LifeCycle.ready']) },
          Playable: { InstallFullGame: () => calls.push(['Luna.InstallFullGame']) },
        },
      };
      break;
    case 'hostile': {
      // every host call throws; getters throw too (nothing may escape the adapter)
      const boom = () => {
        calls.push(['hostile']);
        throw new Error('hostile host');
      };
      env.mraid = {
        get state() {
          boom();
        },
        getState: boom,
        isViewable: boom,
        open: boom,
        addEventListener: boom,
        removeEventListener: boom,
      };
      env.ExitApi = { exit: boom };
      env.openAppStore = boom;
      env.FbPlayableAd = { onCTAClick: boom };
      env.gameReady = boom;
      env.gameEnd = boom;
      env.install = boom;
      env.dapi = { isReady: boom, openStoreUrl: boom, addEventListener: boom };
      env.parent = { postMessage: boom };
      env.Luna = { Unity: { LifeCycle: { ready: boom }, Playable: { InstallFullGame: boom } } };
      env.addEventListener = boom;
      env.document = new Proxy({}, { get: boom, set: boom });
      break;
    }
    default:
      throw new Error(`unknown container kind ${kind}`);
  }
  return out;
}

export const UA = {
  iphone: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', maxTouchPoints: 5 },
  ipad: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', maxTouchPoints: 5 },
  mac: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', maxTouchPoints: 0 },
  android: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', maxTouchPoints: 5 },
};

export const STORE = { ios: 'https://apps.apple.com/app/id1234567', android: 'https://play.google.com/store/apps/details?id=com.example.lumber' };
