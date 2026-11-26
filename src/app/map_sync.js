// MAP tab: keeps assets.env (scene graph) and the Scene viewport on the project's selected map. Subscribes once at
// import, so open / switch / undo / redo / load all follow project.map (docs/MAP_TAB.md). Map_01 env is data/env.json.
import { M } from './store.js';
import { assets } from './assets.js';
import { mapEnv, mapIdOf, registerMapBundle } from '../shared/maps.js';

const env1 = assets.env;
let cur = 'map1';
function sync() {
  const id = M.project ? mapIdOf(M.project) : cur;
  if (id === cur) return;
  let env;
  try { env = mapEnv(env1, id); } catch (e) { console.warn('map:', e.message); return; }
  cur = id;
  assets.env = env;
  const v = typeof window !== 'undefined' ? window.__vp : null;
  if (v && v.setEnv) { v.setEnv(env); v.sync(); v.fitScene(); }
}
queueMicrotask(() => M.subscribe(sync)); // deferred: this module can be evaluated before store.js in the bundled import cycle
export const currentMapId = () => cur;
if (typeof window !== 'undefined') window.__maps = { registerMapBundle, mapEnv, current: currentMapId }; // test hook
