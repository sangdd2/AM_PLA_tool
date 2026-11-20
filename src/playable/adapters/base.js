// Shared network adapter machinery (NETCORE, docs/NETWORKS.md section "Adapters"). ES2019, runs in the playable
// runtime bundle. Never throws (every host call goes through safe()), no network, no storage, no eval. Every host
// call is recorded in a ring buffer (info.calls, last 64 entries) that the tests read.
//
// A strategy (src/playable/adapters/<network>.js) provides:
//   whenReady(api)            call api.resolve(kind) when the host answered, or when the bounded wait ends
//   open(api, url, source)    the network's CTA call; return true when a host call was made (false = standalone fallback)
//   start / pause / resume / end / destroy (api)   optional lifecycle hooks; end runs once
// The base adds: queueing of a CTA sent before ready, refusal of automatic sources where POLICY forbids them,
// the window.open fallback, once-only end(), visibility fan-out and the bounded waits below.
import { POLICY, AUTO_SOURCES } from './policy.js';

export const T_HOST = 1500; // no host object shows up: standalone
export const T_ANSWER = 6000; // host object exists but never answers ready
export const T_VIEW = 4000; // host never reports viewable (awaitViewable networks)
export const T_MINT_START = 4000; // Mintegral: gameStart never comes after gameReady
const RING = 64;
const QUEUE_MAX = 4;

/** Store URL for this device: iOS URL on iPhone, iPad (iPadOS reports a Mac UA with touch points) and iPod. */
export function storeUrl(ad, nav) {
  const a = ad || {};
  const n = nav === undefined ? (typeof navigator !== 'undefined' ? navigator : null) : nav;
  const ua = String((n && n.userAgent) || '');
  const touch = Number((n && n.maxTouchPoints) || 0);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1);
  return (ios ? a.storeUrlIos : a.storeUrlAndroid) || a.storeUrlAndroid || a.storeUrlIos || '';
}

/** Poll test() every 50 ms for up to ms: found() when it passes, missing() when the bound ends. */
export function waitHost(api, test, ms, found, missing) {
  const t0 = Date.now();
  const tick = () => {
    if (api.info.destroyed) return;
    if (api.safe('test', test, false)) {
      found();
      return;
    }
    if (Date.now() - t0 >= ms) {
      missing();
      return;
    }
    api.timers.push(setTimeout(tick, 50));
  };
  tick();
}

export function createAdapter(id, strategy, opts) {
  const o = opts || {};
  const env = o.env || (typeof window !== 'undefined' ? window : {});
  const policy = POLICY[id] || POLICY.generic;
  const info = {
    id,
    strategy: strategy.id || id,
    sdk: 'pending',
    ready: false,
    calls: [],
    seq: 0,
    ctaCount: 0,
    queued: 0,
    refused: 0,
    errors: 0,
    viewable: null,
    started: false,
    ended: false,
    paused: false,
    destroyed: false,
    storeUrl: '',
    policy: { autoRedirect: policy.autoRedirect, noDomBeforeReady: policy.noDomBeforeReady, awaitViewable: policy.awaitViewable },
  };
  const readyCbs = [];
  const viewCbs = [];
  const queue = [];
  const unlisten = [];
  const timers = [];
  let resolved = false;
  let begun = false;
  let visibleNow = null;
  let storeUrlNow = '';
  let endSent = false;

  const note = (name, extra) => {
    info.seq++;
    info.calls.push(extra === undefined ? [info.seq, name] : [info.seq, name, extra]);
    if (info.calls.length > RING) info.calls.shift();
  };
  const safe = (name, fn, dflt) => {
    try {
      return fn();
    } catch (e) {
      info.errors++;
      note('error', String(name));
      return dflt;
    }
  };

  function clearTimers() {
    while (timers.length) clearTimeout(timers.pop());
  }

  function dispatch(src, url) {
    let made = false;
    let how = 'none';
    if (strategy.open) {
      made = !!safe('open', () => strategy.open(api, url, src), false);
      if (made) how = 'host';
    }
    if (!made && url && typeof env.open === 'function') {
      made = !!safe('fallback', () => {
        env.open(url, '_blank', 'noopener');
        return true;
      }, false);
      if (made) how = 'fallback';
    }
    if (made) info.ctaCount++;
    note('cta', [src, how]);
    return made;
  }

  function cta(source, url) {
    if (info.destroyed) return false;
    const src = String(source || 'tap');
    const u = url === undefined || url === null ? storeUrlNow : String(url);
    if ((AUTO_SOURCES.indexOf(src) >= 0 || src.indexOf('auto:') === 0) && !policy.autoRedirect) {
      info.refused++;
      note('refuse', src);
      return false;
    }
    if (!resolved) {
      if (queue.length < QUEUE_MAX) queue.push({ source: src, url: u });
      info.queued++;
      note('queue', src);
      return false;
    }
    return dispatch(src, u);
  }

  function endOnce() {
    if (endSent || info.destroyed) return;
    endSent = true;
    info.ended = true;
    note('end');
    if (strategy.end) safe('end', () => strategy.end(api));
  }

  const api = {
    env,
    info,
    policy,
    timers,
    safe,
    note,
    listen(target, type, fn) {
      safe('listen', () => {
        if (!target || typeof target.addEventListener !== 'function') return;
        target.addEventListener(type, fn);
        unlisten.push(() => target.removeEventListener(type, fn));
      });
    },
    bound(ms, fn) {
      timers.push(setTimeout(fn, ms));
    },
    resolve(kind) {
      if (resolved || info.destroyed) return;
      resolved = true;
      info.sdk = kind;
      info.ready = true;
      note('ready', kind);
      // standalone pages follow the page's own visibility (the DOM is allowed once ready)
      if (kind === 'standalone' || strategy.docVisibility) {
        safe('doc-visibility', () => {
          const doc = env.document;
          if (!doc || typeof doc.addEventListener !== 'function') return;
          api.listen(doc, 'visibilitychange', () => api.setVisible(!doc.hidden));
          api.setVisible(!doc.hidden);
        });
      }
      for (const cb of readyCbs.splice(0)) safe('ready-cb', cb);
      for (const q of queue.splice(0)) safe('queued-cta', () => dispatch(q.source, q.url));
    },
    setVisible(v) {
      if (info.destroyed) return;
      visibleNow = !!v;
      info.viewable = !!v;
      note('visible', !!v);
      for (const cb of viewCbs.slice()) safe('view-cb', () => cb(!!v));
    },
    requestCta(source) {
      return cta(source, storeUrlNow);
    },
    end() {
      safe('end', endOnce);
    },
  };

  function begin() {
    if (begun) return;
    begun = true;
    // every adapter answers within the bound, except a policy that forbids DOM work before the host (AppLovin)
    if (!policy.noDomBeforeReady) api.bound(T_ANSWER, () => api.resolve('timeout'));
    if (strategy.whenReady) safe('whenReady', () => strategy.whenReady(api));
    else api.resolve('standalone');
  }

  return {
    id,
    info,
    /** Store URL for this device, from the ad config (storeUrlIos / storeUrlAndroid). */
    setStore(ad, nav) {
      storeUrlNow = safe('store', () => storeUrl(ad, nav), '');
      info.storeUrl = storeUrlNow;
      return storeUrlNow;
    },
    /** cb runs once when the host answered (or the bounded wait ended). */
    ready(cb) {
      if (resolved) {
        safe('ready-cb', cb);
        return;
      }
      readyCbs.push(cb);
      begin();
    },
    onViewable(cb) {
      viewCbs.push(cb);
      if (visibleNow !== null) safe('view-cb', () => cb(visibleNow));
    },
    isViewable() {
      return visibleNow === null ? true : visibleNow;
    },
    /** The CTA: source 'tap' for a user tap; automatic sources are refused where POLICY forbids them. */
    cta(source, url) {
      return safe('cta', () => cta(source, url), false);
    },
    /** Tracking event (EDITOR: game_start, first_interaction, tutorial_step, tutorial_done, unlock, goal, endcard,
     *  cta_click, end): recorded in the ring buffer; the strategy forwards it to the network's analytics where one exists. */
    track(name, data) {
      if (info.destroyed) return false;
      const n = String(name || '');
      info.tracked = (info.tracked || 0) + 1;
      const sent = strategy.track ? !!safe('track', () => strategy.track(api, n, data || {}), false) : false;
      note('track', sent ? [n, 'sdk'] : [n]);
      return sent;
    },
    start() {
      if (info.started || info.destroyed) return;
      info.started = true;
      note('start');
      if (strategy.start) safe('start', () => strategy.start(api));
    },
    end() {
      safe('end', endOnce);
    },
    pause() {
      if (info.destroyed) return;
      info.paused = true;
      note('pause');
      if (strategy.pause) safe('pause', () => strategy.pause(api));
    },
    resume() {
      if (info.destroyed) return;
      info.paused = false;
      note('resume');
      if (strategy.resume) safe('resume', () => strategy.resume(api));
    },
    destroy() {
      if (info.destroyed) return;
      note('destroy');
      clearTimers();
      while (unlisten.length) safe('unlisten', unlisten.pop());
      queue.length = 0;
      readyCbs.length = 0;
      viewCbs.length = 0;
      if (strategy.destroy) safe('destroy', () => strategy.destroy(api));
      info.destroyed = true;
    },
  };
}

/** mraid-family host (MRAID 2/3, AppLovin, Unity, ironSource): the Unity build's visibility rule (viewable and not hidden). */
export function mraidOf(env) {
  return env && env.mraid && typeof env.mraid === 'object' ? env.mraid : null;
}

export function mraidVisible(m) {
  return !!m.isViewable() && m.getState() !== 'hidden';
}

/** Wires an mraid host: waits for 'ready' while loading, then resolves (awaitViewable networks wait for viewable). */
export function mraidWhenReady(api, m) {
  const go = () => {
    api.setVisible(api.safe('mraid-visible', () => mraidVisible(m), true));
    api.listen(m, 'viewableChange', () => api.setVisible(api.safe('mraid-visible', () => mraidVisible(m), true)));
    api.listen(m, 'stateChange', () => api.setVisible(api.safe('mraid-visible', () => mraidVisible(m), true)));
    if (!api.policy.awaitViewable) {
      api.resolve('sdk');
      return;
    }
    if (api.safe('mraid-visible', () => mraidVisible(m), false)) {
      api.resolve('sdk');
      return;
    }
    // the event argument is not trusted (hosts differ): re-read the state
    api.listen(m, 'viewableChange', () => {
      if (api.safe('mraid-visible', () => mraidVisible(m), false)) api.resolve('sdk');
    });
    api.bound(T_VIEW, () => api.resolve('sdk-no-view'));
  };
  if (api.safe('mraid-state', () => m.getState() === 'loading', false)) api.listen(m, 'ready', go);
  else go();
}

export function mraidOpen(m, url) {
  if (m && typeof m.open === 'function') {
    if (typeof mraid !== 'undefined' && m === mraid) mraid.open(url); else m.open(url); // literal "mraid.open(": network validators (Unity Ads) grep the file for it
    return true;
  }
  return false;
}
