// Gameplay registry (CONTRACTS_V7 §1, docs/GAMEPLAY_REGISTRY.md). Pure: no imports, no DOM, no THREE.
// A level picks its gameplay with `level.gameplay`; a level without the key is DEFAULT_GAMEPLAY ('airport').
// Every shared API that depends on the rules (createSim, validateLevel, pacingReport, estimateEconomy, createBot, normalizeLevel)
// dispatches through getGameplay() in src/shared/index.js; the only descriptor is registered in
// src/games/airport/index.js.

export const DEFAULT_GAMEPLAY = 'airport';
const REQUIRED = ['createSim', 'createBot', 'normalizeLevel'];
const REG = new Map();

// Thrown by getGameplay for an id nothing registered. `code` is the Issue code validateLevel reports.
export class GameplayMissingError extends Error {
  constructor(id) {
    super(missingMessage(id));
    this.name = 'GameplayMissingError';
    this.code = 'gameplay.missing';
    this.gameplay = id;
  }
}

export function missingMessage(id) {
  return `Lối chơi "${id}" chưa có trong bản Studio này. / Gameplay "${id}" is not available in this build.`;
}

// registerGameplay(descriptor) -> descriptor. Re-registering an id replaces it (lazy loaders may run twice).
export function registerGameplay(d) {
  if (!d || typeof d.id !== 'string' || !d.id) throw new TypeError('registerGameplay: id is required');
  for (const k of REQUIRED) if (typeof d[k] !== 'function') throw new TypeError(`registerGameplay(${d.id}): ${k} must be a function`);
  REG.set(d.id, d);
  return d;
}

// The gameplay id of a level or of a project (its base). Missing or non-string -> DEFAULT_GAMEPLAY.
export function gameplayIdOf(x) {
  const lvl = x && x.schema && x.base && typeof x.base === 'object' ? x.base : x;
  const id = lvl && lvl.gameplay;
  return typeof id === 'string' && id ? id : DEFAULT_GAMEPLAY;
}

// getGameplay(levelOrProject) -> descriptor. Throws GameplayMissingError when the id is not registered.
export function getGameplay(levelOrProject) {
  const id = gameplayIdOf(levelOrProject);
  const d = REG.get(id);
  if (!d) throw new GameplayMissingError(id);
  return d;
}

export function hasGameplay(id) { return REG.has(id); }
export function listGameplays() { return [...REG.values()]; }
