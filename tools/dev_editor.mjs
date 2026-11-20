#!/usr/bin/env node
// EDITOR dev server: bundles src/app/main.jsx with esbuild (in memory) and serves it with the asset pack.
//   node tools/dev_editor.mjs [port]      prints the URL
//   import { startDevServer } from './dev_editor.mjs'   (tests)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { studioPlugins } from '../src/app/build_plugins.mjs'; // SHELL (docs/SHELL.md R1)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// virtual:lc-pack = the full asset pack (same module build/build.mjs provides, uncompressed for speed).
const packPlugin = {
  name: 'lc-pack-dev',
  setup(build) {
    build.onResolve({ filter: /^virtual:lc-pack$/ }, () => ({ path: 'lc-pack', namespace: 'lc-pack' }));
    build.onLoad({ filter: /.*/, namespace: 'lc-pack' }, async () => {
      const { buildPack } = await import('../build/pack.mjs');
      const { packModuleSource } = await import('../build/build.mjs');
      return { contents: packModuleSource(buildPack({ full: true }).pack, { fast: true }), loader: 'js', resolveDir: ROOT };
    });
  },
};

const PAGE = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LumberCity Studio</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/editor.css"></head>
<body><div id="app"></div><script type="module" src="/editor.js"></script></body></html>`;

export async function buildBundle() {
  const res = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/app/main.jsx')],
    bundle: true,
    write: false,
    outdir: path.join(ROOT, 'build/_dev'), // in-memory only (write: false); lets CSS imports emit main.css
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    loader: { '.json': 'json' },
    logLevel: 'silent',
    plugins: [packPlugin, ...studioPlugins()],
    sourcemap: 'inline',
  });
  const out = {};
  for (const f of res.outputFiles) {
    if (f.path.endsWith('.css')) out.css = f.text;
    else if (f.path.endsWith('.js')) out.js = f.text;
  }
  return out;
}

export async function startDevServer({ port = 0 } = {}) {
  let bundle = await buildBundle();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (type, body) => {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };
    if (url.pathname === '/') return send('text/html; charset=utf-8', PAGE);
    if (url.pathname === '/editor.js') return send('text/javascript; charset=utf-8', bundle.js);
    if (url.pathname === '/editor.css') return send('text/css; charset=utf-8', bundle.css || '');
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const addr = server.address();
  return {
    url: `http://127.0.0.1:${addr.port}/`,
    rebuild: async () => { bundle = await buildBundle(); },
    close: () => new Promise((r) => server.close(r)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await startDevServer({ port: Number(process.argv[2] || 5173) });
  console.log(s.url);
}
