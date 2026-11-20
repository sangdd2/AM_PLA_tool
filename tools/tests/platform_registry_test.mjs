// Platform (ThoMoc, single gameplay): registry API, the lazy loader registers 'airport' + attaches the SHELL view,
// missing-gameplay error path, normalizeLevel = gameplay normaliser + studio fields (docs/GAMEPLAY_REGISTRY.md, docs/SHELL.md).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../../src/shared/index.js';
import { loadGameplay, GAMEPLAY_LOADERS } from '../../src/games/loader.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { getGameplay, hasGameplay, listGameplays, GameplayMissingError, DEFAULT_GAMEPLAY, defaultLevel, normalizeLevel, validateLevel,
  createSim, createBot, estimateEconomy, resolveAll, normalizeProject } = S;
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// one gameplay, lazy: nothing registered before the loader runs
ok(DEFAULT_GAMEPLAY === 'airport', 'default gameplay is airport');
ok(JSON.stringify(Object.keys(GAMEPLAY_LOADERS)) === '["airport"]', 'only the airport loader');
ok(listGameplays().length === 0 && !hasGameplay('airport'), 'nothing registered before loadGameplay');
assert.throws(() => getGameplay({}), (e) => e instanceof GameplayMissingError && /chưa có/.test(e.message) && /not available/.test(e.message));
ok(validateLevel({ gameplay: 'airport' })[0].code === 'gameplay.missing', 'missing gameplay = one Issue, no crash');
ok(await loadGameplay('airport') === true, 'loader registers airport');
ok(await loadGameplay('sawmill') === false && await loadGameplay('river') === false, 'other gameplays are not in this build');
const gp = getGameplay({});
ok(gp.id === 'airport' && listGameplays().length === 1, 'a level without the key resolves to airport');
for (const k of ['createSim', 'createBot', 'normalizeLevel', 'defaultLevel', 'validateLevel', 'createGameView']) ok(typeof gp[k] === 'function', `airport.${k}`);
ok(gp.schema && Array.isArray(gp.schema.fields) && gp.schema.fields.length > 5, 'schema for the Lối chơi tab');

// normalizeLevel: airport fields + the studio fields every tab reads; idempotent; existing values kept
const L = normalizeLevel(defaultLevel());
for (const k of ['params', 'layout', 'view', 'ui', 'sceneOverrides', 'addedNodes', 'introOutro', 'goal', 'tutorial']) ok(k in L, `normalizeLevel adds ${k}`);
ok(L.view.layouts.portrait && L.view.layouts.landscape, 'HUD layouts for both orientations');
ok(JSON.stringify(normalizeLevel(L)) === JSON.stringify(L), 'normalizeLevel idempotent');
ok(normalizeLevel({ ...L, params: { ...L.params, rewardPerPlane: 777 } }).params.rewardPerPlane === 777, 'values kept');

// the sim runs from the template and earns cash with the bot; economy hook answers
const tpl = normalizeProject(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates/thomoc_map1.project.json'), 'utf8')));
for (const r of resolveAll(tpl)) {
  ok(r.level.gameplay === 'airport', `${r.variantId || 'base'} is airport`);
  ok(validateLevel(r.level).filter((i) => i.severity === 'error').length === 0, `${r.variantId || 'base'} validates`);
  const sim = createSim(r.level, { seed: 1 });
  const bot = createBot(r.level);
  while (!sim.done && sim.t < 40) { bot(sim); sim.step(); }
  ok(sim.snapshot().cash > 0 || sim.snapshot().earned > 0, `${r.variantId || 'base'}: the bot earns cash in 40 s`);
}
ok(estimateEconomy(L) !== undefined, 'economy hook');
console.log(`platform_registry_test ok (${n} checks)`);
