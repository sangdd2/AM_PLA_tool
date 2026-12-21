// Boot loader of an exported playable (BUILD). Inlined by src/export/index.js after the base64 payload
// (<script id="lc-z-{meta,level,env,models,runtime}" type="application/octet-stream">, one deflated container each)
// and window.__LC_MEDIA__ = {textures, ui, audio}.
// Inflates the payload (fflate), sets the globals src/playable/main.js reads (__LEVEL__, __ENV__, __PACK__, __THEMES__,
// __UI_ASSETS__, __AUDIO__) and runs the runtime script it carries. No network access, no eval: the runtime is a normal
// inline <script> element created from the payload text.
import { decodeContainer, textOf } from '../export/container.js';
import { POLICY } from './adapters/policy.js';

// Boot blocks the main thread (inflate + runtime parse). Run it after the loading screen has been painted, else the bar
// never starts; the timer is the fallback when rAF does not fire (hidden tab).
function afterPaint(run) {
  let done = false;
  const go = () => { if (!done) { done = true; run(); } };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(go, 0)));
  setTimeout(go, 400);
}

// AppLovin rule (POLICY.noDomBeforeReady): no DOM access before the MRAID ready event. Hosts without mraid run at once
// after a short wait (standalone).
function whenDomAllowed(run) {
  const id = (window.__NETWORK__ && window.__NETWORK__.id) || 'generic';
  const pol = POLICY[id];
  if (!pol || !pol.noDomBeforeReady) {
    afterPaint(run);
    return;
  }
  const t0 = Date.now();
  const tick = () => {
    const m = window.mraid;
    if (m && typeof m.getState === 'function') {
      if (m.getState() !== 'loading') afterPaint(run);
      else if (typeof m.addEventListener === 'function') m.addEventListener('ready', () => afterPaint(run));
      return;
    }
    if (Date.now() - t0 >= 1500) afterPaint(run);
    else setTimeout(tick, 50);
  };
  tick();
}

function boot() {
  try {
    const part = (name) => {
      const node = document.getElementById('lc-z-' + name);
      const c = decodeContainer(node.textContent.trim());
      node.remove();
      return c;
    };
    const meta = part('meta').json;
    const level = part('level').json;
    const env = part('env').json;
    const models = part('models').blobs;
    const runtime = part('runtime').blobs.js;
    const media = window.__LC_MEDIA__ || {};
    const pack = meta.pack;
    pack.models = {};
    for (const id of Object.keys(models)) pack.models[id] = models[id];
    pack.textures = media.textures || {};
    window.__LEVEL__ = level;
    window.__ENV__ = env;
    window.__PACK__ = pack;
    window.__THEMES__ = meta.themes || null;
    window.__UI_ASSETS__ = media.ui || null;
    window.__AUDIO__ = media.audio || null;
    const s = document.createElement('script');
    s.textContent = textOf(runtime);
    document.body.appendChild(s);
  } catch (e) {
    window.__PLAYABLE__ = { state: 'error', error: String((e && e.message) || e) };
    const b = document.getElementById('pl-boot');
    if (b) b.textContent = 'The playable could not load.';
  }
}

whenDomAllowed(boot);
