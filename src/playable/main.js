// Standalone playable entry (CONTRACTS §3, §6; TEMPLATE §4). Built by build/playable_bundle.mjs as one IIFE
// and inlined by src/export/index.js after window.__NETWORK__, __LEVEL__, __ENV__, __PACK__ are set.
//
// Flow: loading shell (#pl-boot, painted by the HTML before this script) -> loadAssets(pack) with retries ->
// network ready gate -> createPlayable -> start() at once.
// window.__PLAYABLE__ is the host object for tests and the network glue: { state, network, ctaCount, lastCta,
// error, game, cta(source), retry() }. state: loading | ready | running | ended | error.
import { createPlayable, loadAssets } from '../runtime/index.js';
import { loadGameplay } from '../games/loader.js'; // GAMEPLAY REGISTRY: only this level's gameplay module is bundled (playable_bundle.mjs)
import { createNetworkAdapter } from './adapters/index.js';
import { installSequence } from '../runtime/sequence_play.js'; // EDITOR: intro/outro camera, tutorial, end card rules (same as the Studio Preview)
import { getGameplay } from '../shared/runtime_api.js';

const LOAD_TRIES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const net = window.__NETWORK__ || { id: 'generic' };
const adapter = createNetworkAdapter(net.id, {});
const level = window.__LEVEL__;
const env = window.__ENV__ === undefined ? null : window.__ENV__;
const pack = window.__PACK__;
const ad = (level && level.config && level.config.ad) || {};
adapter.setStore(ad); // no DOM access: the store URL is read from the ad config and navigator only
const themes = window.__THEMES__ || null;
const uiAssets = window.__UI_ASSETS__ || null;

// Audio (RUNTIME R4): the used sounds only. OGG Vorbis clips are dropped where the browser cannot decode them
// (older iOS Safari), so those events are silent instead of failing a decode (docs: NOTES.md, preflight audio.ogg_ios).
function playableAudio(src, canPlay) {
  if (!src || !src.sounds) return null;
  const sounds = {};
  const skipped = [];
  for (const [id, s] of Object.entries(src.sounds)) {
    let ok = true;
    try { ok = !s.mime || !canPlay || canPlay(s.mime) !== ''; } catch { ok = false; }
    if (ok) sounds[id] = s; else skipped.push(id);
  }
  return { ...src, sounds, skipped };
}
function canPlayType(mime) {
  const a = typeof Audio === 'function' ? new Audio() : null;
  if (!a || !a.canPlayType) return '';
  return a.canPlayType(mime === 'audio/ogg' ? 'audio/ogg; codecs="vorbis"' : mime);
}
const audioAssets = playableAudio(window.__AUDIO__ || null, canPlayType);

const host = {
  version: 1,
  network: net.id,
  state: 'loading',
  ctaCount: 0,
  lastCta: null,
  error: null,
  game: null,
  audioSkipped: audioAssets ? audioAssets.skipped : [],
  adapter: adapter.info,
  // the adapter's ring buffer (last 64 calls: [seq, name, detail]) for the Studio preview frame; a copy, never throws
  adapterLog() {
    try {
      return adapter.info.calls.slice();
    } catch (e) {
      return [];
    }
  },
  // source 'tap' for a user tap on the CTA; automatic sources are refused by the adapter where the network forbids them
  // tracking (EDITOR, docs/EDITOR.md): game_start, first_interaction, tutorial_step, tutorial_done, unlock, goal, endcard,
  // cta_click, end -> the network adapter's analytics call (where the network has one) + window event 'lc:track'
  events: [],
  track(name, data) {
    host.events.push({ name, data: data || {}, ms: Date.now() });
    if (host.events.length > 100) host.events.shift();
    adapter.track(name, data);
    if (name === 'endcard') adapter.end(); // Mintegral gameEnd / Vungle complete once the end card is up (also early end cards)
    try { window.dispatchEvent(new CustomEvent('lc:track', { detail: { name, data: data || {} } })); } catch (e) { /* old webviews */ }
  },
  cta(source) {
    const src = source || 'tap';
    const ok = adapter.cta(src);
    host.ctaCount++;
    host.lastCta = { source: src, ok, url: adapter.info.storeUrl };
    window.dispatchEvent(new CustomEvent('lc:cta', { detail: { source: src, ok } }));
    return ok;
  },
  retry() {
    if (host.game && typeof host.game.restart === 'function') {
      host.state = 'running';
      host.game.restart();
    }
  },
};
window.__PLAYABLE__ = host;
// '?fps=1' in the page URL: rAF frame counter in the top-left corner (off by default; display only, the sim is untouched)
if (/[?&]fps=1(&|$)/.test((typeof location !== 'undefined' && location.search) || '')) {
  const el = document.createElement('div');
  el.id = 'lc-fps'; el.style.cssText = 'position:fixed;left:4px;top:4px;z-index:99999;padding:2px 6px;font:700 24px monospace;color:#0f0;background:rgba(0,0,0,.6);pointer-events:none';
  el.textContent = 'FPS --';
  const add = () => document.body.appendChild(el);
  document.body ? add() : addEventListener('DOMContentLoaded', add);
  let n = 0, t0 = performance.now();
  const tick = (t) => { n++; if (t - t0 >= 500) { host.fps = Math.round((n * 1000) / (t - t0)); el.textContent = 'FPS ' + host.fps; n = 0; t0 = t; } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// DOM rule (AppLovin): nothing below touches the document before adapter.ready() has run.
let loadingProgress = 15;
function updateLoadingProgress(percent) {
  if (percent <= loadingProgress) return null;
  const bar = document.querySelector('#pl-boot .pl-bar');
  if (bar) {
    loadingProgress = percent;
    bar.setAttribute('aria-valuenow', percent);
  }
  return bar;
}

async function finishLoadingProgress() {
  const bar = updateLoadingProgress(100);
  if (!bar || document.hidden) return;
  const fill = bar.firstElementChild;
  // Hand the time-based animation over: freeze at the current scale, then glide to full.
  fill.style.transform = getComputedStyle(fill).transform;
  fill.classList.add('pl-end');
  void fill.offsetWidth;
  fill.style.transform = 'scaleX(1)';
  await new Promise((resolve) => setTimeout(resolve, 320));
}

function hideBoot() {
  const boot = document.getElementById('pl-boot');
  if (boot) boot.remove();
}

function showError(message) {
  const boot = document.getElementById('pl-boot') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'pl-boot' }));
  boot.textContent = '';
  const p = document.createElement('p');
  p.textContent = message;
  const btn = document.createElement('button');
  btn.id = 'pl-retry';
  btn.textContent = 'Retry';
  btn.addEventListener('click', () => {
    boot.remove();
    load(0);
  });
  boot.append(p, btn);
}

// The game starts as soon as it is ready, without a tap (first frame = the game's intro, never a TAP TO PLAY overlay);
// audio is armed by src/runtime/audio.js and starts at the first user gesture.
function startNow() {
  host.state = 'running';
  adapter.start();
  host.game.start();
}

async function load(attempt) {
  host.state = 'loading';
  host.error = null;
  try {
    // the host gate first: loadAssets creates elements, so nothing touches the DOM before the host answered
    await new Promise((r) => adapter.ready(r));
    updateLoadingProgress(30);
    const bank = await loadAssets(pack, (fraction) => updateLoadingProgress(30 + Math.round(60 * fraction)));
    if (!(await loadGameplay((level && level.gameplay) || 'airport'))) throw new Error(`gameplay "${level && level.gameplay}" is not in this build`);
    installSequence(getGameplay(level));
    const container = document.getElementById('app');
    host.game = createPlayable({
      container,
      level,
      bank,
      env,
      options: {
        seed: 1,
        orientation: 'auto',
        ...(themes ? { themes } : {}),
        ...(uiAssets ? { uiAssets } : {}),
        ...(audioAssets ? { audioAssets, audio: true } : { audio: false }),
        // Test/demo hook: '?lcbot=1' in the page URL lets the built-in bot play (tools/sample_shots.mjs). Off otherwise.
        autoplayBot: /[?&]lcbot=1(&|$)/.test(location.search || ''),
        onCta: (source) => host.cta(source),
        onTrack: (name, data) => host.track(name, data),
        onEnd: () => {
          host.state = 'ended';
          adapter.end();
        },
      },
    });
    await finishLoadingProgress();
    host.state = 'ready';
    hideBoot();
    // the host's viewability only resumes a game that the player started (tap to play); hidden always pauses
    adapter.onViewable((visible) => {
      if (!host.game) return;
      if (!visible) host.game.pause();
      else if (host.state === 'running') host.game.resume();
    });
    document.addEventListener('visibilitychange', () => {
      if (!host.game) return;
      if (document.hidden) host.game.pause();
      else if (host.state === 'running') host.game.resume();
    });
    startNow();
  } catch (e) {
    host.error = String((e && e.message) || e);
    if (attempt + 1 < LOAD_TRIES) {
      await sleep(300 * (attempt + 1));
      return load(attempt + 1);
    }
    host.state = 'error';
    showError('The playable could not load.');
  }
}

// Paint first: the shell is already in the HTML; yield one frame before the heavy work.
requestAnimationFrame(() => setTimeout(() => load(0), 0));
