// Lazy gameplay modules (GAMEPLAY REGISTRY, docs/GAMEPLAY_REGISTRY.md). Importing a module registers its descriptor.
// ThoMoc Studio holds ONE gameplay: 'airport' (src/games/airport/index.js, owner SIM; view*/world* owner SHELL).
// Studio boot awaits loadGameplay() for every id; the playable entry awaits only its level's id.
import { hasGameplay } from '../shared/gameplay.js';
import { setGameplayHost } from '../runtime/playable.js';

export const GAMEPLAY_LOADERS = {
  // SIM's descriptor first, then the SHELL view attaches createGameView to it (docs/SHELL.md §Airport)
  airport: () => import('./airport/index.js').then(() => import('./airport/view.js')).then((m) => m.attachAirportView()),
};
const loadHost = () => import('../runtime/gameplay_host.js').then((m) => setGameplayHost(m.createGameplayHost));

// loadGameplay(id) -> Promise<boolean>: true when the id is registered after loading. Unknown ids resolve false.
export async function loadGameplay(id) {
  const load = GAMEPLAY_LOADERS[id];
  if (load && !hasGameplay(id)) await load();
  if (load) await loadHost();
  return hasGameplay(id);
}
