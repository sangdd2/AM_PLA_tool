// Public API of src/shared. Pure ES modules: no DOM, no THREE. CONTRACTS_V2 §1, §2.
// SHELL (ThoMoc): gameplay-neutral studio core; every rule function dispatches on level.gameplay (only 'airport' is registered).
export { SCHEMA, SCHEMA_V1, HUD_IDS, defaultLayouts, serializeLevel, parseLevel, defaultTutorial, normalizeCommon, autoCtaOf } from './level.js';
export { normalizeLevel } from './runtime_api.js'; // dispatch on level.gameplay
export { validateLevel, estimateEconomy, createSim, createBot, pacingReport, defaultLevel } from './gameplay_api.js'; // GAMEPLAY REGISTRY
export { getGameplay, registerGameplay, listGameplays, hasGameplay, gameplayIdOf, GameplayMissingError, DEFAULT_GAMEPLAY } from './gameplay.js';
export {
  PROJECT_SCHEMA, applyMergePatch, diffPatch, describePatch, resolveVariant, writeVariantLevel, projectFromLevel,
  normalizeProject, resolveAll, isProject,
} from './project.js';
export { moveNode, resetNode, setNodeFlags, nodeWorld, quatFromEuler, eulerFromQuat } from './scene_ops.js';
export { PACING_DEFAULTS, JUICE_DEFAULTS, GOAL_DEFAULTS, GOAL_KINDS, UI_STRING_DEFAULTS, checkField, getPath, setPath } from './schema.js';
export { DT } from './runtime_api.js';
export { hashString } from './project.js';
