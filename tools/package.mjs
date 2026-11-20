#!/usr/bin/env node
// Delivery packaging:
//   source/ThoMocStudio_source.zip : everything needed to rebuild (package.json, package-lock.json, build/, src/,
//       tools/, pipeline/, data/ minus _shots/_contact/_template, docs/, README.md, NOTES.md). No node_modules, dist,
//       samples, scratch, lane lock files. Deterministic (sorted entries, fixed timestamps).
//   MANIFEST.json : path, bytes, sha256 of dist/ThoMocStudio.html, samples/*, docs/*, the source zip.
//   node tools/package.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { zipSync } from 'fflate';
import { ROOT } from '../build/pack.mjs';

const INCLUDE = ['package.json', 'package-lock.json', 'README.md', 'NOTES.md', 'build', 'src', 'tools', 'pipeline', 'data', 'docs'];
const SKIP_DIRS = new Set(['node_modules', '.git', 'data/_shots', 'data/_contact', 'data/_template', 'data/_ref_river', 'data/_ref_unity_river', /* FINAL-R6: UREF dumps (reference screenshots), not used at runtime */ 'dist', 'samples', 'source', 'scratch', '.cache', '_shots', '_contact']); // .cache = pipeline/scene/.cache (index of Unity Library/Artifacts, regenerable)
const SKIP_FILE = [/^\.lane\./, /\.jks$/i, /\.keystore$/i, /^\.env/, /^google-services/i, /^GoogleService-Info/i];

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const files = [];
const walk = (p) => {
  const st = fs.statSync(p);
  const r = rel(p);
  if (st.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(p)) || SKIP_DIRS.has(r)) return;
    for (const e of fs.readdirSync(p).sort()) walk(path.join(p, e));
  } else if (!SKIP_FILE.some((re) => re.test(path.basename(p)))) files.push(r);
};
for (const i of INCLUDE) if (fs.existsSync(path.join(ROOT, i))) walk(path.join(ROOT, i));
files.sort();

const mtime = new Date('2026-01-01T00:00:00Z');
const entries = {};
for (const f of files) entries[`ThoMocStudio/${f}`] = [new Uint8Array(fs.readFileSync(path.join(ROOT, f))), { mtime, level: 9 }];
const zip = zipSync(entries, { mtime });
const zipPath = path.join(ROOT, 'source/ThoMocStudio_source.zip');
fs.mkdirSync(path.dirname(zipPath), { recursive: true });
fs.writeFileSync(zipPath, zip);
console.log(`source zip: ${files.length} files, ${zip.length} bytes -> ${rel(zipPath)}`);

const entry = (f) => {
  const b = fs.readFileSync(path.join(ROOT, f));
  return { path: f, bytes: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') };
};
const listDir = (d) => fs.readdirSync(path.join(ROOT, d)).sort().map((n) => `${d}/${n}`).filter((f) => fs.statSync(path.join(ROOT, f)).isFile());
const manifest = {
  name: 'ThoMoc Studio',
  note: 'sha256 and bytes of the delivered files. Rebuild: npm ci && npm run build (dist), node tools/make_samples.mjs (samples).',
  files: ['dist/ThoMocStudio.html', ...listDir('samples'), ...listDir('docs'), 'README.md', 'NOTES.md', 'source/ThoMocStudio_source.zip'].filter((f) => fs.existsSync(path.join(ROOT, f))).map(entry),
};
fs.writeFileSync(path.join(ROOT, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`MANIFEST.json: ${manifest.files.length} files`);
