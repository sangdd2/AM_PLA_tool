// Playable runtime bundles (node only). The studio build embeds the results (src/export/embedded.js); node callers pass
// them to exportPlayable.
//
//   buildPlayableRuntime({minify}) -> string  src/playable/main.js as one IIFE (three tree-shaken; it bundles
//                                             data/ui/embedded_core.json + the font; exports add only other used UI images)
//   buildBootJs({minify})          -> string  src/playable/boot.js (payload inflater, fflate inflate only)
//   readMedia(root)                -> {audio, ui}  data/audio/embedded.json, data/ui/embedded.json (+ index.json ids)
//   nodeExportDefaults({minify})   -> {assets, runtimeJs (airport), runtimeFor(gameplayId), bootJs, env, audioAssets, uiAssets}
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { ROOT, readSourcePack } from './pack.mjs';

const cache = new Map();

// gameplay: the level's gameplay id; esbuild folds __LC_GAMEPLAY__ and drops the other gameplays' lazy modules (src/games/loader.js).
function bundle(entry, minify, gameplay = 'airport') {
  const r = esbuild.buildSync({
    absWorkingDir: ROOT,
    entryPoints: [path.join(ROOT, entry)],
    outfile: path.join(ROOT, 'dist/_bundle.js'),
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify,
    treeShaking: true,
    legalComments: 'none',
    sourcemap: false,
    define: { 'process.env.NODE_ENV': '"production"', __LC_GAMEPLAY__: JSON.stringify(gameplay) },
    logLevel: 'silent',
  });
  return r.outputFiles[0].text;
}

export function buildPlayableRuntime({ minify = true, gameplay = 'airport' } = {}) {
  const key = `rt:${minify}:${gameplay}`;
  if (!cache.has(key)) cache.set(key, bundle('src/playable/main.js', minify, gameplay));
  return cache.get(key);
}

export function buildBootJs({ minify = true } = {}) {
  const key = `boot:${minify}`;
  if (!cache.has(key)) cache.set(key, bundle('src/playable/boot.js', minify));
  return cache.get(key);
}

export function readMedia(root = ROOT) {
  const j = (rel) => (fs.existsSync(path.join(root, rel)) ? JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) : null);
  return { audio: j('data/audio/embedded.json'), ui: j('data/ui/embedded.json') };
}

export function nodeExportDefaults({ minify = true } = {}) {
  const envFile = path.join(ROOT, 'data/env.json');
  const media = readMedia();
  return {
    assets: readSourcePack(),
    runtimeJs: buildPlayableRuntime({ minify }), // airport (the only gameplay)
    runtimeFor: (gameplay) => buildPlayableRuntime({ minify, gameplay }), // GAMEPLAY REGISTRY: per-gameplay runtime (exportPlayable)
    bootJs: buildBootJs({ minify }),
    env: fs.existsSync(envFile) ? JSON.parse(fs.readFileSync(envFile, 'utf8')) : null,
    audioAssets: media.audio,
    uiAssets: media.ui,
  };
}
