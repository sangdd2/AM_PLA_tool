// 'Airport' gameplay (Map4.unity, Map_1 of ThoMoc Studio): public entry point. Importing it registers the descriptor.
// Standalone too: node tests import createSim / createBot directly. No DOM, no THREE. The view/input hooks belong to the
// view owner (src/games/airport/view*.js, world*.js): see docs/SIM.md R1.
import { PLANE_MODELS } from './plane_models.js';
import { registerGameplay } from '../../shared/gameplay.js';
import { createSim, DT, rng, hashString } from './sim.js';
import { createBot } from './bot.js';
import { validateAirportLevel } from './validate.js';
import { estimateAirportEconomy } from './economy.js';
import { defaultAirportLevel, normalizeAirportLevel, serializeAirportLevel, parseAirportLevel, airportLevelSchema, AIRPORT_SCHEMA, LAYOUT_SCHEMA, AIRPORT_FIELDS, AIRPORT_GROUPS, DEFAULT_PARAMS, FALLBACK_LAYOUT, AIRPORT_LAYOUT } from './level.js';

export { createSim, createBot, validateAirportLevel, estimateAirportEconomy, DT, rng, hashString };
export { defaultAirportLevel, normalizeAirportLevel, serializeAirportLevel, parseAirportLevel, airportLevelSchema, AIRPORT_SCHEMA, LAYOUT_SCHEMA, AIRPORT_FIELDS, AIRPORT_GROUPS, DEFAULT_PARAMS, FALLBACK_LAYOUT, AIRPORT_LAYOUT };

export const AIRPORT_EVENTS = ['plane_spawn', 'plane_park', 'plane_emoji', 'plane_dispatch', 'plane_at_gate', 'plane_timeout', 'plane_gone', 'worker_walk', 'board_start', 'fuel_start', 'fuel_done', 'board_done', 'cash_spawn', 'cash_collect', 'takeoff', 'unlock', 'task.ready', 'task.complete', 'task.pay', 'task.milestone', 'task.cta', 'tutorial.step', 'goal', 'outro_reveal', 'end'];

export const airportGameplay = {
  id: 'airport',
  assetModels: [...PLANE_MODELS, 'worker'],
  label_vi: 'Sân bay (chạm để điều máy bay)',
  label_en: 'Airport (tap planes)',
  createSim: (level, opts) => createSim(level, opts),
  validateLevel: (level) => validateAirportLevel(level),
  estimateEconomy: (level) => estimateAirportEconomy(level),
  pacingReport: (level) => estimateAirportEconomy(level),
  createBot: (level) => createBot(level),
  defaultLevel: () => defaultAirportLevel(),
  normalizeLevel: (level) => normalizeAirportLevel(level),
  schema: airportLevelSchema(),
  tutorialSteps: () => ['dispatch', 'collect', 'unlock'],
  inputMode: 'tap',
  cameraMode: 'fixed',
  endReasons: ['Completed', 'Timeout'],
  events: AIRPORT_EVENTS,
  schemaId: AIRPORT_SCHEMA,
};

registerGameplay(airportGameplay);
