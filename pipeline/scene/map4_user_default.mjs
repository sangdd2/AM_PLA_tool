#!/usr/bin/env node
// Map_4 default level = the user-tuned base in data/maps/map4/map4.user_default.json (copy of the base of LumberCity_Map2.lcproj.json).
// Writes bundle.levelPatch of data/maps/map4/map4.json as a COMPLETE merge patch over the lumbercity_default base
// (every user value, explicit nulls aside + null for every base key the user level does not have), so applyMergePatch(base, patch) == user base
// even if Map_1's base changes later. Idempotent. Usage: node pipeline/scene/map4_user_default.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { applyMergePatch, normalizeLevel } from '../../src/shared/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// shortcut: arrays are replaced whole (merge-patch semantics), so only object keys can be deleted with null
const full = (u, b) => { const o = {}; for (const k of Object.keys(u)) o[k] = isObj(u[k]) && isObj(b?.[k]) ? full(u[k], b[k]) : u[k]; if (isObj(b)) for (const k of Object.keys(b)) if (!(k in u)) o[k] = null; return o; };

const user = rd('data/maps/map4/map4.user_default.json');
// forklift unlock button = Map4_Long "Canvas (3)" under Enviroment_Map1 (world [5.533,0,13.130] + local [-29.4,5,-24.2]), user scene edit 2026-11-18
const fk = (user.unlockButtons || []).find((b) => b.kind === 'forklift2');
if (fk && !fk.anchor) { fk.anchor = [-23.867, 5, -11.07]; fs.writeFileSync(path.join(ROOT, 'data/maps/map4/map4.user_default.json'), JSON.stringify(user, null, 1)); }
const base = rd('data/templates/lumbercity_default.project.json').base;
const bundle = rd('data/maps/map4/map4.json');
bundle.levelPatch = full(user, base);
bundle.baseLevel = user; // exact level (merge patches cannot carry explicit nulls): maps.js mapBaseLevel prefers it
const strip = (x) => (Array.isArray(x) ? x.map(strip) : isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, strip(v)])) : x);
const got = applyMergePatch(structuredClone(base), bundle.levelPatch);
assert.deepEqual(strip(normalizeLevel(got)), strip(normalizeLevel(structuredClone(user))), 'patch does not reproduce the user level');
assert.deepEqual(normalizeLevel(normalizeLevel(structuredClone(user))), normalizeLevel(structuredClone(user)), 'normalizeLevel not idempotent on the user level');
const out = JSON.stringify(bundle), file = path.join(ROOT, 'data/maps/map4/map4.json');
if (process.argv.includes('--check')) { if (fs.readFileSync(file, 'utf8') !== out) { console.error('map4.json levelPatch is stale: run node pipeline/scene/map4_user_default.mjs'); process.exit(1); } console.log('map4 user default up to date'); }
else { fs.writeFileSync(file, out); console.log('map4.json levelPatch updated, keys', Object.keys(bundle.levelPatch).length); }
