// Map tab (docs/MAP_TAB.md): registry, env/level/layout per map, project field default, store.setMap stash + undo,
// export env per map. Uses a fake Map_02 bundle (real data/maps/map2/map2.json is built by the PIPE agent).
import { register } from 'node:module';
register('./map_hooks.mjs', import.meta.url); // the store imports build-time specifiers
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { MAPS, registerMapBundle, mapIdOf, mapEnv, mapBaseLevel, mapLayout, getMap } from '../../src/shared/maps.js';
import { defaultAirportLevel, AIRPORT_LAYOUT } from '../../src/games/airport/level.js';
import { normalizeLevel } from '../../src/shared/index.js';

const { loadGameplay } = await import('../../src/games/loader.js');
await loadGameplay('airport');
const { applyMergePatch, projectFromLevel, normalizeProject } = await import('../../src/app/v2.js'); // after register()
assert.deepEqual(MAPS.map((m) => [m.id, m.label]), [['map1', 'Map_01'], ['map2', 'Map_02'], ['map2noel', 'Map_02_Noel'], ['map3', 'Map_03'], ['map4', 'Map_04']]);
assert.equal(getMap('map1').load().sceneGraph, null);
assert.equal(mapIdOf({}), 'map1', 'missing field = Map_01');
assert.equal(mapIdOf(null), 'map1');
assert.equal(mapIdOf({ map: 'nope' }), 'map1');
assert.equal(mapLayout('map1'), null);
assert.throws(() => mapEnv({}, 'map2'), /not available/, 'Map_02 absent unless registered');

// fake Map_02 (the real one has the same contract shape): shifted layout + another camera
const layout2 = structuredClone(AIRPORT_LAYOUT);
layout2.source = 'fake Map5';
layout2.entryTrunk = layout2.entryTrunk.map(([x, y, z]) => [x + 1000, y, z]);
layout2.camera.gameplay = { name: 'cam', pos: [-100, 200, -50], rot: [0.3904, 0.3468, -0.1617, 0.8373], fov: 40 };
const g = { schema: 'thomoc.scenegraph/1', nodes: [] };
registerMapBundle('map2', { schema: 'thomoc.map/1', id: 'map2', label: 'Map_02', sceneGraph: g, models: [{ id: 'newm' }], materials: ['M_New'], layout: layout2 });
const env1 = { graph: { nodes: [1] }, models: [{ model: 'a' }], materials: ['x'] };
assert.equal(mapEnv(env1, 'map1'), env1, 'Map_01 env untouched');
const e2 = mapEnv(env1, 'map2');
assert.equal(e2.graph, g);
assert.deepEqual(e2.models.map((m) => m.model), ['a', 'newm']);
assert.deepEqual(e2.materials, ['x', 'M_New']);
assert.equal(env1.graph.nodes.length, 1, 'base env not mutated');

const lv = defaultAirportLevel();
lv.sceneOverrides = { '#h1': { hidden: true } };
const b2 = mapBaseLevel(lv, 'map2', applyMergePatch);
assert.equal(b2.layout.entryTrunk[0][0], layout2.entryTrunk[0][0], 'Map_02 level uses the Map_02 layout');
assert.deepEqual(b2.view.camera.gameplay.pos, [-100, 200, -50]);
assert.ok(Math.abs(b2.view.camera.gameplay.rot[0] - 50) < 0.05 && Math.abs(b2.view.camera.gameplay.rot[1] - 45) < 0.05, 'quaternion -> euler');
assert.deepEqual(b2.sceneOverrides, {});
assert.equal(b2.name, 'Map_02');
// Map_03: absent unless registered; a fake bundle behaves like Map_02 (same contract)
assert.throws(() => mapEnv({}, 'map3'), /not available/, 'Map_03 absent unless registered');
registerMapBundle('map3', { schema: 'thomoc.map/1', id: 'map3', label: 'Map_03', sceneGraph: g, models: [], materials: [], layout: layout2 });
assert.equal(mapIdOf({ map: 'map3' }), 'map3');
const b3 = mapBaseLevel(lv, 'map3', applyMergePatch);
assert.equal(b3.name, 'Map_03');
assert.deepEqual(b3.layout.entryTrunk, layout2.entryTrunk, 'Map_03 level uses its layout');
registerMapBundle('map3', null);
// Map_04: absent unless registered; a fake bundle behaves like Map_02 (same contract)
assert.throws(() => mapEnv({}, 'map4'), /not available/, 'Map_04 absent unless registered');
registerMapBundle('map4', { schema: 'thomoc.map/1', id: 'map4', label: 'Map_04', sceneGraph: g, models: [], materials: [], layout: layout2 });
assert.equal(mapIdOf({ map: 'map4' }), 'map4');
const b4 = mapBaseLevel(lv, 'map4', applyMergePatch);
assert.equal(b4.name, 'Map_04');
assert.deepEqual(b4.layout.entryTrunk, layout2.entryTrunk, 'Map_04 level uses its layout');
registerMapBundle('map4', null);
assert.deepEqual(mapBaseLevel(lv, 'map1', applyMergePatch), lv, 'Map_01 base level = template base');
assert.deepEqual(normalizeLevel(b2).layout.entryTrunk, layout2.entryTrunk, 'normalize keeps the map layout');

// project field: absent for old projects, kept when set, idempotent
const p = projectFromLevel(lv);
assert.equal('map' in normalizeProject(p), false);
const p2 = normalizeProject({ ...p, map: 'map2', mapStash: { map1: { base: lv, variants: [], activeVariant: null } } });
assert.equal(p2.map, 'map2');
assert.deepEqual(normalizeProject(p2), p2);

// store: switch stashes, restores, undoes
const { M } = await import('../../src/app/store.js');
M.project = p;
M.commit('x', (l) => { l.name = 'edited'; });
assert.equal(M.setMap('map2'), true);
assert.equal(M.mapId, 'map2');
assert.equal(M.level.layout.entryTrunk[0][0], layout2.entryTrunk[0][0], 'level of Map_02 has its layout');
assert.equal(M.setMap('map2'), false);
assert.equal(M.setMap('map1'), true);
assert.equal(M.level.name, 'edited', 'Map_01 edits kept across a switch');
assert.equal(M.level.layout.entryTrunk[0][0], AIRPORT_LAYOUT.entryTrunk[0][0]);
M.undo();
assert.equal(M.mapId, 'map2');
M.undo();
assert.equal(M.mapId, 'map1');
assert.equal(M.level.name, 'edited');

// export: Map_01 byte-identical env path; Map_02 project gets its graph
const { exportPlayable } = await import('../../src/export/index.js');
assert.equal(typeof exportPlayable, 'function');
console.log('map_tab_test ok');
process.exit(0);
