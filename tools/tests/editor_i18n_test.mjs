#!/usr/bin/env node
// SHELL i18n key scan: every dotted key literal used in src/app (SHELL files; scene/ and ui_editor/ belong to other
// owners) must exist in both vi and en dictionaries, and both dictionaries carry the same keys.
//   node tools/tests/editor_i18n_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadGameplay as __loadGp } from '../../src/games/loader.js';
await __loadGp('airport'); // ThoMoc: register the airport gameplay + view (the exporter / studio read the registry)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'src/app');
const { DICTS } = await import(pathToFileURL(path.join(APP, 'i18n.js')).href);

// Dotted literals that are not translation keys: file names, data paths, HUD ids, storage keys, sim event types,
// command ids, issue codes (shown through 'code.<code>' with a raw fallback).
const NOT_KEYS = /\.(json|png|html|js|jsx|css|mjs)$|^(config\.|view\.layouts|view\.camera|unlock\.\d+$|literal\.key$|lcs\.|tms\.|shared\/)/;
const EVENT = /^(tree|logs|forklift|machine|truck|order|item|tutorial|unlock|cash)\.[a-z]+$/;
const CMD = /^(edit|file|preview|publish|ui|variant)\.(undo|redo|save|exportProject|open|home|new|play|export|lang|palette|shortcuts|base)$/;
const CODES = /^(pacing|preflight|tl)\.[a-z_]+$/; // tl.*: intro/outro timeline issue codes, vi/en text inline (introoutro/timeline.js)
// Added with the Publish/network, cargo and intro-outro work: undo labels ('pub.nets', 'cargo.move'), data-fx attribute
// names ('cameraMove.duration'), network finding/requirement codes whose vi/en text is inline ('store.not_https'),
// store hostnames and SDK call names. None of these is looked up in the dictionaries.
const NOT_KEYS2 = /^(pub\.(nets|override|store)|cargo\.(move|rotate)|cameraMove\.(duration|ease)|store\.(https|not_https|not_url|wrong_host)|export\.(failed|refused)|luna\.unverified|size\.over_limit|mraid\.(open|ready)|window\.open|(apps|itunes)\.apple\.com|play\.google\.com|example\.com)$/;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  if (d.isDirectory()) return ['scene', 'ui_editor'].includes(d.name) ? [] : walk(p);
  return /\.(js|jsx)$/.test(d.name) ? [p] : [];
});
const files = walk(APP);
const literal = /['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_-]+)+)['"`]/g;
const used = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(literal)) {
    const key = m[1];
    if (NOT_KEYS.test(key) || NOT_KEYS2.test(key) || CMD.test(key) || CODES.test(key) || EVENT.test(key)) continue;
    if (!used.has(key)) used.set(key, new Set());
    used.get(key).add(path.relative(APP, f));
  }
}

const failures = [];
for (const [key, where] of used) {
  for (const lang of Object.keys(DICTS)) {
    if (!(key in DICTS[lang])) failures.push(`${lang} missing "${key}" (used in ${[...where].join(', ')})`);
  }
}
const viKeys = Object.keys(DICTS.vi);
const enKeys = Object.keys(DICTS.en);
for (const k of viKeys) if (!(k in DICTS.en)) failures.push(`en missing "${k}" (present in vi)`);
for (const k of enKeys) if (!(k in DICTS.vi)) failures.push(`vi missing "${k}" (present in en)`);

if (failures.length) {
  console.error(`i18n: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`i18n ok: ${used.size} literal keys used in ${files.length} files, ${viKeys.length} keys in each dictionary`);
