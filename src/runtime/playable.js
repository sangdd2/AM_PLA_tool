// createPlayable: runs the level through the host of its gameplay descriptor (src/runtime/gameplay_host.js). The host
// is set by src/games/loader.js; a bundle holds only the host of its own gameplay (build/playable_bundle.mjs).
import { getGameplay } from '../shared/runtime_api.js'; // GAMEPLAY REGISTRY (core API)

// GAMEPLAY REGISTRY: the host is set by src/games/loader.js, so an exported bundle holds only its own gameplay's host.
let gameplayHost = null;
export function setGameplayHost(createHost) { gameplayHost = createHost; }

export function createPlayable(opts) {
  const gp = getGameplay(opts.level);
  if (!gameplayHost) throw new Error(`gameplay "${gp.id}" host is not loaded: call loadGameplay("${gp.id}") first`);
  return gameplayHost({ ...opts, gameplay: gp });
}
