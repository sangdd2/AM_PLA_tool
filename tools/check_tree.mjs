#!/usr/bin/env node
// Fails when secrets or signing material sit in the project or in dist/ (CONTRACTS §0).
//   node tools/check_tree.mjs            exit 0 clean, 1 forbidden file found
// Forbidden: *.jks, *.keystore, .env and .env.* files, google-services.json. node_modules and .git are skipped.
// data/ (except the _shots/_contact scratch renders) may hold only converted assets: no raw Unity files (.unity, .prefab,
// .asset, .meta, .mat, .fbx, .anim, .controller, .unitypackage), nothing from Unity's Library cache (Library/, Artifacts/,
// hash-named artifact files) and no Luna build dumps (LunaTemp/, stage*/ folders, .luna files).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FORBIDDEN = [/\.jks$/i, /\.keystore$/i, /^\.env(\..*)?$/, /\.env$/, /^google-services/i, /^GoogleService-Info.*\.plist$/i];
const SKIP = new Set(['node_modules', '.git']);

export function findForbidden(dirs = [ROOT, path.join(ROOT, 'dist')]) {
  const hits = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(full);
      } else if (FORBIDDEN.some((re) => re.test(e.name))) {
        hits.push(path.relative(ROOT, full));
      }
    }
  };
  for (const d of dirs) walk(d);
  return hits;
}

const DATA_EXT = /\.(json|glb|webp|png|jpg|mp3|ogg|woff2|ttf|txt|html|css|md|mjs)$/i; // .mjs: generator scripts (data/templates/build.mjs); .ttf: the subset font of data/fonts/index.json (UIAUDIO, converted, not the Unity source)
const DATA_BAD_DIR = /^(Library|Artifacts|LunaTemp|Temp|stage\d*|ShaderCache|il2cpp.*)$/i;
const DATA_BAD_FILE = /\.(unity|prefab|asset|meta|mat|fbx|anim|controller|unitypackage|luna|info|resS|resource)$/i;
export function findDataProblems(dir = path.join(ROOT, 'data')) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name), rel = path.relative(ROOT, full).split(path.sep).join('/');
      if (e.isDirectory()) {
        if (rel === 'data/_shots' || rel === 'data/_contact') continue;
        if (DATA_BAD_DIR.test(e.name)) hits.push(rel + '/');
        else walk(full);
      } else if (DATA_BAD_FILE.test(e.name) || !DATA_EXT.test(e.name) || /^[0-9a-f]{32}$/i.test(e.name)) hits.push(rel);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return hits;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hits = findForbidden();
  const data = findDataProblems();
  if (data.length) {
    console.error(`data/ holds files that are not converted assets:\n  ${data.join('\n  ')}`);
    process.exit(1);
  }
  if (hits.length) {
    console.error(`forbidden files:\n  ${hits.join('\n  ')}`);
    process.exit(1);
  }
  console.log('check_tree ok: no keystores, .env or google-services.json in project or dist; data/ holds only converted assets');
}
