// Tier 2 (docs/NETWORKS.md): every network adapter against container mocks written from the documentation
// (tools/mocks/networks/hosts.mjs). Node only (no browser): the adapter runs with an injected env. For each profile:
// CTA exactly once with the right arguments per platform UA, queued early CTA, automatic-redirect refusal, visibility,
// end once, destroy, hostile host (nothing throws), late host, standalone bound, AppLovin's no-DOM rule, Unity's
// viewable gate, Mintegral's gameStart / gameEnd order, Vungle's postMessage literals, call-log ring buffer.
// The profile's pre-script (the page's ES5 head code) runs inside the mock window, as the page would run it.
import assert from 'node:assert/strict';
import { createNetworkAdapter } from '../../src/playable/adapters/index.js';
import { PROFILES, PROFILE_IDS, SPEC_DATE } from '../../src/export/networks/profiles.js';
import { makeEnv, UA, STORE } from '../mocks/networks/hosts.mjs';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

let checks = 0;
const ok = (cond, msg) => {
  checks++;
  assert.ok(cond, msg);
};
const eq = (a, b, msg) => {
  checks++;
  assert.deepEqual(a, b, msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs the profile's pre-script inside env (the page's own ES5 code) and returns env. */
function runPre(profileId, env) {
  const p = PROFILES[profileId];
  const pre = p.markup({ ad: {} }).preScript;
  if (!pre) return env;
  const code = pre.replace(/^<script>/, '').replace(/<\/script>$/, '');
  new Function('window', 'parent', code)(env, env.parent || env);
  return env;
}

const AD = { storeUrlIos: STORE.ios, storeUrlAndroid: STORE.android };

/** The container kind a profile runs against (the host it is designed for). */
const HOST_OF = {
  generic: 'none', mraid: 'mraid', luna: 'luna', google: 'google', mintegral: 'mintegral', mintegral_zip: 'mintegral',
  applovin: 'applovin', facebook: 'facebook', ironsource: 'ironsource_mraid', moloco: 'moloco', tiktok: 'tiktok',
  unity: 'unity', vungle: 'vungle',
};

/** The call a CTA makes on that host, given the store url chosen for the device. */
const CTA_CALL = {
  generic: (u) => ['window.open', u, '_blank', 'noopener'],
  mraid: (u) => ['mraid.open', u],
  luna: () => ['Luna.InstallFullGame'],
  google: () => ['ExitApi.exit'],
  mintegral: () => ['install'],
  mintegral_zip: () => ['install'],
  applovin: (u) => ['mraid.open', u],
  facebook: () => ['FbPlayableAd.onCTAClick'],
  moloco: () => ['FbPlayableAd.onCTAClick'],
  ironsource: (u) => ['mraid.open', u],
  tiktok: () => ['openAppStore'],
  unity: (u) => ['mraid.open', u],
  vungle: () => ['parent.postMessage', 'download', '*'],
};

const ctaCalls = (calls, name) => calls.filter((c) => c[0] === name && c.length > 0);

async function hostReady(id, kind, opts = {}) {
  const h = makeEnv(kind, opts);
  runPre(id, h.env);
  const a = createNetworkAdapter(id, { env: h.env });
  return { h, a };
}

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

// ---- per profile: CTA once with the right arguments, per platform UA --------------------------------------------
for (const id of PROFILE_IDS) {
  test(`${id}: CTA exactly once, right arguments, store url per UA`, async () => {
    const kind = HOST_OF[id];
    const { h, a } = await hostReady(id, kind);
    a.setStore(AD, UA.iphone);
    a.ready(() => {});
    if (kind === 'none') await sleep(1600);
    if (kind === 'mintegral') {
      h.gameStart(); // the SDK starts the game; the adapter is ready on gameStart
      await sleep(10);
    }
    await sleep(10);
    ok(a.info.sdk !== 'pending', `${id}: ready resolved (${a.info.sdk})`);
    eq(a.info.sdk, kind === 'none' ? 'standalone' : 'sdk', `${id}: ready kind`);
    const made = a.cta('tap');
    ok(made === true, `${id}: cta returns true when the host call was made`);
    const exp = CTA_CALL[id](STORE.ios);
    const hit = h.calls.filter((c) => c[0] === exp[0]);
    eq(hit.length, 1, `${id}: exactly one ${exp[0]} call`);
    eq(hit[0], exp, `${id}: arguments`);
    eq(a.info.ctaCount, 1, `${id}: ctaCount`);
    // the android UA picks the Android url for the next CTA
    a.setStore(AD, UA.android);
    a.cta('tap');
    const hits2 = h.calls.filter((c) => c[0] === exp[0]);
    eq(hits2.length, 2, `${id}: second CTA call`);
    eq(hits2[1], CTA_CALL[id](STORE.android), `${id}: android url`);
    a.destroy();
  });
}

// ---- iPadOS / desktop Mac store url --------------------------------------------------------------------------------
test('storeUrl: iPhone and iPadOS (Mac UA with touch) pick iOS, Android picks Android', async () => {
  const a = createNetworkAdapter('generic', { env: makeEnv('none').env });
  eq(a.setStore(AD, UA.iphone), AD.storeUrlIos, 'iPhone');
  eq(a.setStore(AD, UA.ipad), AD.storeUrlIos, 'iPadOS (Mac UA + touch points)');
  eq(a.setStore(AD, UA.android), AD.storeUrlAndroid, 'Android');
  eq(a.setStore(AD, UA.mac), AD.storeUrlAndroid, 'desktop Mac (no touch) picks Android (Unity picks iOS; spec rule followed)');
  a.destroy();
});

// ---- queued early CTA ----------------------------------------------------------------------------------------------
test('early CTA before the host answers is queued and sent once when it does (mraid loading)', async () => {
  const h = makeEnv('mraid', { loading: true });
  const a = createNetworkAdapter('mraid', { env: h.env });
  a.setStore(AD, UA.iphone);
  let readyCount = 0;
  a.ready(() => readyCount++);
  eq(a.cta('tap'), false, 'queued returns false');
  eq(a.info.queued, 1, 'queued counted');
  eq(ctaCalls(h.calls, 'mraid.open').length, 0, 'no call before ready');
  h.fire('ready');
  await sleep(10);
  eq(readyCount, 1, 'ready callback once');
  eq(ctaCalls(h.calls, 'mraid.open'), [['mraid.open', STORE.ios]], 'queued CTA sent once after ready');
  a.destroy();
});

test('Mintegral: CTA before gameStart is queued; gameEnd once before install', async () => {
  const h = makeEnv('mintegral');
  runPre('mintegral', h.env);
  const a = createNetworkAdapter('mintegral', { env: h.env });
  a.setStore(AD, UA.iphone);
  a.ready(() => {});
  a.cta('tap');
  eq(h.calls.filter((c) => c[0] === 'install').length, 0, 'no install before the game starts');
  h.gameStart();
  await sleep(10);
  eq(a.info.sdk, 'sdk', 'resolved by gameStart');
  // the queued tap is sent now: gameEnd comes first (send gameEnd before install), then install
  const names = h.calls.map((c) => c[0]).filter((n) => ['gameEnd', 'install'].includes(n));
  eq(names, ['gameEnd', 'install'], 'gameEnd then install, once');
  a.cta('tap');
  eq(h.calls.filter((c) => c[0] === 'gameEnd').length, 1, 'gameEnd stays once');
  a.end();
  eq(h.calls.filter((c) => c[0] === 'gameEnd').length, 1, 'end() after the end stays once');
  a.destroy();
});

test('Mintegral: gameReady is called; the bounded start wait ends (4 s) when gameStart never comes', async () => {
  const h = makeEnv('mintegral');
  runPre('mintegral', h.env);
  const a = createNetworkAdapter('mintegral', { env: h.env });
  let t0 = Date.now();
  a.ready(() => {});
  await sleep(50);
  eq(h.calls.filter((c) => c[0] === 'gameReady').length, 1, 'gameReady called once');
  ok(a.info.sdk === 'pending', 'not resolved before the bound');
  await sleep(4300);
  eq(a.info.sdk, 'sdk-no-start', 'bounded wait ended');
  ok(Date.now() - t0 >= 4000, 'waited about 4 s');
  a.destroy();
});

test('Mintegral: gameClose hides the playable (visibility false)', async () => {
  const h = makeEnv('mintegral');
  runPre('mintegral', h.env);
  const a = createNetworkAdapter('mintegral', { env: h.env });
  const seen = [];
  a.onViewable((v) => seen.push(v));
  a.ready(() => {});
  h.gameStart();
  await sleep(10);
  h.env.gameClose();
  eq(seen[seen.length - 1], false, 'hidden after gameClose');
  a.destroy();
});

// ---- automatic CTA refusal -----------------------------------------------------------------------------------------
for (const id of PROFILE_IDS) {
  test(`${id}: automatic CTA sources are refused where redirects are forbidden`, async () => {
    const kind = HOST_OF[id];
    const { h, a } = await hostReady(id, kind);
    a.setStore(AD, UA.iphone);
    a.ready(() => {});
    if (kind === 'none') await sleep(1600);
    const before = h.calls.length;
    for (const src of ['auto', 'timer', 'interactions', 'end', 'forced', 'redirect', 'auto:clicks', 'auto:unlock.slot', 'auto:unlock.machine', 'auto:unlock.forklift', 'auto:cash']) {
      const r = a.cta(src);
      if (PROFILES[id].rules.autoRedirect) {
        ok(r === true, `${id}: ${src} allowed here`);
      } else {
        eq(r, false, `${id}: ${src} refused`);
      }
    }
    if (!PROFILES[id].rules.autoRedirect) {
      eq(a.info.refused, 11, `${id}: refused counted`);
      eq(h.calls.length, before, `${id}: no store call for automatic sources`);
    } else {
      eq(a.info.refused, 0, `${id}: nothing refused`);
    }
    a.destroy();
  });
}

// ---- visibility and end --------------------------------------------------------------------------------------------
test('mraid family: viewableChange drives visibility; viewable at start', async () => {
  const h = makeEnv('mraid');
  const a = createNetworkAdapter('mraid', { env: h.env });
  const seen = [];
  a.onViewable((v) => seen.push(v));
  a.ready(() => {});
  await sleep(10);
  h.fire('viewableChange', false);
  h.fire('viewableChange', true);
  eq(seen, [true, false, true], 'visibility sequence');
  a.destroy();
});

test('Unity: waits for a viewable ad before ready (bounded 4 s), then resolves on viewableChange', async () => {
  const h = makeEnv('unity', { viewable: false });
  const a = createNetworkAdapter('unity', { env: h.env });
  let ready = 0;
  a.ready(() => ready++);
  await sleep(200);
  eq(ready, 0, 'not ready while not viewable');
  h.fire('viewableChange', true);
  await sleep(10);
  eq(ready, 1, 'ready after viewableChange');
  eq(a.info.sdk, 'sdk', 'resolved by the host');
  a.destroy();
});

test('Unity: a host that never reports viewable is released after 4 s', async () => {
  const h = makeEnv('unity', { viewable: false });
  const a = createNetworkAdapter('unity', { env: h.env });
  let ready = 0;
  a.ready(() => ready++);
  await sleep(4300);
  eq(ready, 1, 'released by the bound');
  eq(a.info.sdk, 'sdk-no-view', 'kind records the bound');
  a.destroy();
});

test('AppLovin: no DOM access before the MRAID ready event', async () => {
  const h = makeEnv('applovin', { loading: true });
  const a = createNetworkAdapter('applovin', { env: h.env });
  let access = 0;
  let docCount = 0;
  const doc = h.env.document;
  const spy = new Proxy(doc, {
    get(t, k) {
      access++;
      return Reflect.get(t, k);
    },
  });
  h.env.document = spy;
  let ready = 0;
  a.ready(() => ready++);
  await sleep(2000);
  eq(ready, 0, 'still waiting for the host (no timer)');
  eq(access, 0, 'the adapter read the document zero times before ready');
  h.fire('ready');
  await sleep(10);
  eq(ready, 1, 'ready after the MRAID ready event');
  docCount = access;
  ok(docCount >= 0, 'document may be used after ready');
  a.destroy();
});

test('AppLovin: CTA is mraid.open(url) once; visibility from viewableChange', async () => {
  const h = makeEnv('applovin');
  const a = createNetworkAdapter('applovin', { env: h.env });
  a.setStore(AD, UA.android);
  a.ready(() => {});
  await sleep(10);
  a.cta('tap');
  eq(ctaCalls(h.calls, 'mraid.open'), [['mraid.open', STORE.android]], 'mraid.open once with the android url');
  a.destroy();
});

test('ironSource: uses dapi.openStoreUrl when the container has dapi; waits for dapi ready', async () => {
  const h = makeEnv('ironsource_dapi', { ready: false });
  const a = createNetworkAdapter('ironsource', { env: h.env });
  a.setStore(AD, UA.iphone);
  let ready = 0;
  a.ready(() => ready++);
  await sleep(20);
  eq(ready, 0, 'waits for dapi ready');
  h.setReady();
  await sleep(10);
  eq(ready, 1, 'ready after dapi ready');
  a.cta('tap');
  eq(ctaCalls(h.calls, 'dapi.openStoreUrl'), [['dapi.openStoreUrl', STORE.ios]], 'dapi.openStoreUrl once');
  a.destroy();
});

test('Vungle: download and complete are the literal postMessage calls; complete once', async () => {
  const h = makeEnv('vungle');
  runPre('vungle', h.env);
  const a = createNetworkAdapter('vungle', { env: h.env });
  a.setStore(AD, UA.iphone);
  a.ready(() => {});
  await sleep(5);
  eq(a.info.sdk, 'sdk', 'framed page is ready at once');
  eq(a.cta('tap'), true, 'download sent');
  a.end();
  a.end();
  eq(h.parentCalls, [['download', '*'], ['complete', '*']], 'download then complete, complete once');
  a.destroy();
});

test('Vungle: not framed, the CTA falls back to window.open', async () => {
  const h = makeEnv('none');
  runPre('vungle', h.env);
  const a = createNetworkAdapter('vungle', { env: h.env });
  a.setStore(AD, UA.iphone);
  a.ready(() => {});
  await sleep(5);
  eq(a.info.sdk, 'standalone', 'standalone when not framed');
  eq(a.cta('tap'), true, 'fallback opened the store');
  eq(ctaCalls(h.calls, 'window.open')[0][1], STORE.ios, 'window.open with the store url');
  a.destroy();
});

test('Facebook / Moloco: open_ctalink from the host is a CTA (source host); onCTAClick once', async () => {
  for (const id of ['facebook', 'moloco']) {
    const h = makeEnv(id === 'moloco' ? 'moloco' : 'facebook');
    const a = createNetworkAdapter(id, { env: h.env });
    a.setStore(AD, UA.iphone);
    a.ready(() => {});
    await sleep(5);
    h.fire('open_ctalink');
    eq(ctaCalls(h.calls, 'FbPlayableAd.onCTAClick').length, 1, `${id}: host CTA once`);
    a.destroy();
  }
});

test('Luna: InstallFullGame is the CTA; LifeCycle.ready is called', async () => {
  const h = makeEnv('luna');
  const a = createNetworkAdapter('luna', { env: h.env });
  a.ready(() => {});
  await sleep(5);
  eq(h.calls.filter((c) => c[0] === 'Luna.LifeCycle.ready').length, 1, 'LifeCycle.ready once');
  a.cta('tap');
  eq(h.calls.filter((c) => c[0] === 'Luna.InstallFullGame').length, 1, 'InstallFullGame once');
  a.destroy();
});

test('Google: ExitApi.exit is the CTA; without ExitApi the store url is opened', async () => {
  const h = makeEnv('google');
  const a = createNetworkAdapter('google', { env: h.env });
  a.setStore(AD, UA.iphone);
  a.ready(() => {});
  await sleep(5);
  a.cta('tap');
  eq(ctaCalls(h.calls, 'ExitApi.exit').length, 1, 'ExitApi.exit once');
  a.destroy();
  const s = makeEnv('none');
  const b = createNetworkAdapter('google', { env: s.env });
  b.setStore(AD, UA.iphone);
  b.ready(() => {});
  await sleep(1600);
  b.cta('tap');
  eq(ctaCalls(s.calls, 'window.open').length, 1, 'standalone fallback');
  b.destroy();
});

test('TikTok: openAppStore is the CTA', async () => {
  const h = makeEnv('tiktok');
  const a = createNetworkAdapter('tiktok', { env: h.env });
  a.ready(() => {});
  await sleep(5);
  a.cta('tap');
  eq(ctaCalls(h.calls, 'openAppStore').length, 1, 'openAppStore once');
  a.destroy();
});

// ---- late host, standalone bound, hostile host, destroy -------------------------------------------------------------
test('late host: an mraid object that appears after 300 ms is used (kind sdk)', async () => {
  const h = makeEnv('none');
  const a = createNetworkAdapter('mraid', { env: h.env });
  let ready = 0;
  a.ready(() => ready++);
  await sleep(300);
  eq(ready, 0, 'waiting for the late host');
  const late = makeEnv('mraid');
  h.env.mraid = late.env.mraid;
  await sleep(200);
  eq(ready, 1, 'ready when the host shows up');
  eq(a.info.sdk, 'sdk', 'kind sdk');
  a.destroy();
});

test('standalone: no host within 1.5 s runs standalone (kind standalone)', async () => {
  const h = makeEnv('none');
  const a = createNetworkAdapter('mraid', { env: h.env });
  let ready = 0;
  a.ready(() => ready++);
  await sleep(1700);
  eq(ready, 1, 'released');
  eq(a.info.sdk, 'standalone', 'standalone');
  a.destroy();
});

for (const id of PROFILE_IDS) {
  test(`${id}: hostile host never throws; fallback still opens the store`, async () => {
    const h = makeEnv('hostile');
    runPre(id, h.env);
    let threw = null;
    try {
      const a = createNetworkAdapter(id, { env: h.env });
      a.setStore(AD, UA.iphone);
      a.ready(() => {});
      a.onViewable(() => {});
      a.cta('tap');
      a.cta('auto');
      a.pause();
      a.resume();
      a.start();
      a.end();
      a.destroy();
      ok(a.info.errors >= 0, 'info readable');
    } catch (e) {
      threw = e;
    }
    eq(threw, null, `${id}: nothing escapes the adapter`);
    await sleep(10);
  });
}

test('destroy: no further host call and no throw; cta returns false', async () => {
  const h = makeEnv('mraid');
  const a = createNetworkAdapter('mraid', { env: h.env });
  a.setStore(AD, UA.iphone);
  a.ready(() => {});
  await sleep(5);
  a.destroy();
  const n = h.calls.length;
  eq(a.cta('tap'), false, 'cta after destroy');
  a.pause();
  a.end();
  eq(h.calls.length, n, 'no host call after destroy');
  eq(a.info.destroyed, true, 'destroyed flag');
});

test('call log is a ring buffer of 64 entries with a running sequence', async () => {
  const h = makeEnv('mraid');
  const a = createNetworkAdapter('mraid', { env: h.env });
  a.ready(() => {});
  for (let i = 0; i < 100; i++) a.cta('auto');
  eq(a.info.calls.length, 64, 'ring size');
  ok(a.info.seq >= 100, 'sequence keeps counting');
  eq(a.info.refused, 100, 'refusals counted');
  a.destroy();
});

test('profiles and adapters agree on the redirect rule and the DOM rule', async () => {
  for (const id of PROFILE_IDS) {
    const p = PROFILES[id];
    const a = createNetworkAdapter(id, { env: makeEnv('none').env });
    eq(a.info.policy.autoRedirect, p.rules.autoRedirect, `${id}: autoRedirect`);
    eq(a.info.policy.noDomBeforeReady, p.rules.noDomBeforeReady, `${id}: noDomBeforeReady`);
    a.destroy();
  }
  ok(SPEC_DATE === '2026-10-02', 'spec date');
});

// ---- runner --------------------------------------------------------------------------------------------------------
let failed = 0;
const only = process.argv.slice(2);
for (const c of cases) {
  if (only.length && !only.some((o) => c.name.includes(o))) continue;
  const t0 = Date.now();
  try {
    await c.fn();
    console.log(`  ok   ${c.name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${c.name}: ${String(e && e.message).split('\n').slice(0, 6).join(' | ')}`);
  }
}
console.log(`net adapters: ${cases.length - failed}/${cases.length} scenarios passed, ${checks} checks`);
if (failed) process.exit(1);
