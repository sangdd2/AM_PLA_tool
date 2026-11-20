// Rule API for the playable runtime (src/runtime, src/playable): the sim, the bot and the normaliser only. It does not
// import validate/pacing/economy, so the ad bundle stays small (the full API is src/shared/index.js).
import { getGameplay, hasGameplay, gameplayIdOf } from './gameplay.js';
import { normalizeCommon } from './level.js'; // SHELL: studio fields (view, ui, introOutro, sceneOverrides...) every tab reads

export { getGameplay, registerGameplay, listGameplays, hasGameplay, gameplayIdOf, GameplayMissingError, DEFAULT_GAMEPLAY } from './gameplay.js';

export function createSim(level, opts) { return getGameplay(level).createSim(level, opts); }
export function createBot(level, opts) { return getGameplay(level).createBot(level, opts); }

// Unknown gameplay: the level comes back unchanged (never throws here; validateLevel reports gameplay.missing).
// Known gameplay: its own normalizeLevel, then normalizeCommon fills the studio fields it does not know (existing values kept).
export function normalizeLevel(json) {
  const src = typeof json === 'string' ? JSON.parse(json) : json;
  return hasGameplay(gameplayIdOf(src)) ? normalizeCommon(getGameplay(src).normalizeLevel(src)) : src;
}

// Fixed sim step (s) of the studio host (src/runtime/gameplay_host.js); was sim.js DT.
export const DT = 0.02;
