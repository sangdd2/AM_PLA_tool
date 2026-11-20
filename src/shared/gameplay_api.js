// Full rule API of src/shared (same names and signatures as before the registry). Each function dispatches on
// level.gameplay through getGameplay(). Missing gameplay: validateLevel reports an Issue (gameplay.missing); the others
// throw GameplayMissingError with a bilingual message (Studio shows it, never crashes silently).
import { getGameplay, GameplayMissingError, DEFAULT_GAMEPLAY } from './gameplay.js';

import { normalizeLevel } from './runtime_api.js';
export { createSim, createBot, normalizeLevel } from './runtime_api.js';

// The Studio default level (new project, reset): the default gameplay's own level (the airport level).
export function defaultLevel() { return normalizeLevel(getGameplay({ gameplay: DEFAULT_GAMEPLAY }).defaultLevel()); } // studio fields included

// optional hooks: a gameplay without them reports null (Studio panels show '–')
export function estimateEconomy(level) { const g = getGameplay(level); return g.estimateEconomy ? g.estimateEconomy(level) : null; }
export function pacingReport(level, opts) { const g = getGameplay(level); return g.pacingReport ? g.pacingReport(level, opts) : null; }

export function validateLevel(level, opts) {
  try {
    const g = getGameplay(level);
    return g.validateLevel ? g.validateLevel(level, opts) : [];
  } catch (e) {
    if (!(e instanceof GameplayMissingError)) throw e;
    return [{ id: `${e.code}:${e.gameplay}`, severity: 'error', code: e.code, message: e.message, ref: { kind: 'level', id: 'gameplay' }, fix: 'Chọn lối chơi có sẵn / choose an available gameplay' }];
  }
}
