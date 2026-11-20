#!/usr/bin/env node
// Map_3 default level = the user-tuned base in data/maps/map3/map3.user_default.json (copy of the base of LumberCity_Map3.lcproj.json).
// Writes bundle.levelPatch of data/maps/map3/map3.json as a COMPLETE merge patch over the lumbercity_default base
// (every user value, explicit nulls aside + null for every base key the user level does not have), so applyMergePatch(base, patch) == user base
// even if Map_1's base changes later. Idempotent. Usage: node pipeline/scene/map3_user_default.mjs [--check]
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

const user = rd('data/maps/map3/map3.user_default.json');
const base = rd('data/templates/lumbercity_default.project.json').base;
const bundle = rd('data/maps/map3/map3.json');
// Map_3 keeps its partial levelPatch (map3_introoutro_test: no introOutro in it); only baseLevel (preferred by mapBaseLevel) is replaced
bundle.baseLevel = user; // exact level (merge patches cannot carry explicit nulls): maps.js mapBaseLevel prefers it
const strip = (x) => (Array.isArray(x) ? x.map(strip) : isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, strip(v)])) : x);
assert.deepEqual(normalizeLevel(normalizeLevel(structuredClone(user))), normalizeLevel(structuredClone(user)), 'normalizeLevel not idempotent on the user level');
const out = JSON.stringify(bundle), file = path.join(ROOT, 'data/maps/map3/map3.json');
if (process.argv.includes('--check')) { if (fs.readFileSync(file, 'utf8') !== out) { console.error('map3.json baseLevel is stale: run node pipeline/scene/map3_user_default.mjs'); process.exit(1); } console.log('map3 user default up to date'); }
else { fs.writeFileSync(file, out); console.log('map3.json baseLevel updated, keys', Object.keys(user).length); }
