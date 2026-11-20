// Browser entry for ui_runtime_test.mjs: the real playable (src/runtime) with the src/ui HUD. Query: w, h, o, theme, lang.
import { loadAssets, createPlayable } from '../../../src/runtime/index.js';
import { loadGameplay } from '../../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: register the airport gameplay before any sim/normalize

const q = new URLSearchParams(location.search);
const W = +q.get('w') || 390, H = +q.get('h') || 844;
const app = document.getElementById('app');
app.style.cssText = `position:relative;width:${W}px;height:${H}px`;
const get = (f) => fetch(f).then((r) => r.json());
window.__ready = (async () => {
  const [pack, level, env] = await Promise.all(['/pack.json', '/level.json', '/env.json'].map(get));
  level.params = { ...(level.params || {}), timeLimit: 90 }; // ThoMoc: an end card after the fast-forward
  level.ui = { ...(level.ui || {}), theme: q.get('theme') || 'lumber_classic', lang: q.get('lang') || 'en' };
  const bank = await loadAssets(pack);
  const game = createPlayable({ container: app, level, bank, env, options: { orientation: q.get('o') || 'portrait', autoplayBot: true, seed: 1, width: W, height: H } });
  game.start();
  game.pause();
  window.__game = game;
  return true;
})();
