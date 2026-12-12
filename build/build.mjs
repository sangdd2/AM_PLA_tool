#!/usr/bin/env node
// Studio build (CONTRACTS §6): dist/ThoMocStudio.html, one offline file.
//   src/app/main.jsx (+ app.css)  -> esbuild bundle (JSX via preact, json loader, CSS inlined)
//   full asset pack (pack.mjs)    -> deflated by fflate, base64, exposed as virtual:lc-pack
//
//   node build/build.mjs [--fast] [--quiet] [-o file]
//   --fast   no minify, no pack compression (quick iteration)
//   --quiet  no report on stdout
// Deterministic: same inputs -> same bytes (no timestamps, no absolute paths in output).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { zlibSync } from 'fflate';
import { buildPack, ROOT } from './pack.mjs';
import { buildPlayableRuntime, buildBootJs } from './playable_bundle.mjs';
import { studioPlugins } from '../src/app/build_plugins.mjs'; // SHELL: lc-optional + virtual:lc-templates (docs/SHELL.md R1)

const DIST = path.join(ROOT, 'dist');
const ENTRY = path.join(ROOT, 'src/app/main.jsx');

// Placeholders so the build works before EDITOR's real entry exists. Created only if missing (never overwrite).
const PLACEHOLDERS = {
  'src/app/main.jsx': `// PLACEHOLDER written by BUILD. EDITOR replaces this file.
import { render } from 'preact';
import './app.css';
function App() {
  return <main class="lc-placeholder">ThoMoc Studio (placeholder entry)</main>;
}
render(<App />, document.getElementById('app'));
`,
  'src/app/app.css': `/* PLACEHOLDER written by BUILD. EDITOR replaces this file. */
.lc-placeholder { font: 14px system-ui, sans-serif; padding: 16px; color: #e9eef8; background: #070910; }
`,
};

export function ensurePlaceholders() {
  for (const [rel, body] of Object.entries(PLACEHOLDERS)) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    try {
      fs.writeFileSync(abs, body, { flag: 'wx' });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

/** JS module exporting the parsed full pack. Non-fast: deflated + base64 (decoded with fflate at start-up). */
export function packModuleSource(pack, { fast = false } = {}) {
  const json = JSON.stringify(pack);
  if (fast) return `export default JSON.parse(${JSON.stringify(json)});\n`;
  const b64 = Buffer.from(zlibSync(Buffer.from(json, 'utf8'), { level: 9 })).toString('base64');
  return [
    "import { unzlibSync } from 'fflate';",
    `const B = ${JSON.stringify(b64)};`,
    'const s = atob(B);',
    'const u = new Uint8Array(s.length);',
    'for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);',
    "export default JSON.parse(new TextDecoder().decode(unzlibSync(u)));",
    '',
  ].join('\n');
}

const packPlugin = (source) => ({
  name: 'lc-pack',
  setup(b) {
    b.onResolve({ filter: /^virtual:lc-pack$/ }, () => ({ path: 'lc-pack', namespace: 'lc-pack' }));
    b.onLoad({ filter: /.*/, namespace: 'lc-pack' }, () => ({ contents: source, loader: 'js', resolveDir: ROOT }));
  },
});

// src/export/embedded.js is null in source; inside the studio bundle it carries the real runtime, boot loader, full pack,
// env and media (audio + all UI images) so the Publish tab exports offline.
const embeddedPlugin = (runtimeJs, bootJs, runtimes) => ({
  name: 'lc-embedded',
  setup(b) {
    b.onResolve({ filter: /embedded\.js$/ }, (args) => (/src[\\/]export$/.test(args.resolveDir) ? { path: 'lc-embedded', namespace: 'lc-embedded' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'lc-embedded' }, () => ({
      contents: [
        "import pack from 'virtual:lc-pack';",
        // SHELL: data/ is written by SCENE / UIAUDIO; a missing file embeds null (the studio still builds)
        ...[['env', 'data/env.json'], ['audio', 'data/audio/embedded.json'], ['ui', 'data/ui/embedded.json']].map(([n, f]) =>
          (fs.existsSync(path.join(ROOT, f)) ? `import ${n} from './${f}';` : `const ${n} = null;`)),
        // MAP tab: data/maps/<id>/<id>.json (docs/MAP_TAB.md); a missing file = button disabled
        ...['map2', 'map3', 'map4'].filter((id) => fs.existsSync(path.join(ROOT, `data/maps/${id}/${id}.json`))).flatMap((id) =>
          [`import { registerMapBundle as reg_${id} } from './src/shared/maps.js';`, `import ${id} from './data/maps/${id}/${id}.json';`, `reg_${id}('${id}', ${id});`]),
        // Map_02_Noel is derived from the Map_02 bundle (no data copy)
        ...(fs.existsSync(path.join(ROOT, 'data/maps/map2/map2.json'))
          ? ["import { registerMapBundle as reg_noel } from './src/shared/maps.js';", "import { makeMap2Noel } from './src/shared/map2_noel.js';", "reg_noel('map2noel', makeMap2Noel(map2));"] : []),
        'export const EMBEDDED_PACK = pack;',
        'export const EMBEDDED_ENV = env;',
        'export const EMBEDDED_MEDIA = { audio, ui };',
        `export const EMBEDDED_RUNTIMES = ${JSON.stringify(runtimes)};`, // GAMEPLAY REGISTRY: runtime per gameplay
        'export const EMBEDDED_RUNTIME = EMBEDDED_RUNTIMES.airport;', // the one gameplay (no second copy of the runtime string)
        `export const EMBEDDED_BOOT = ${JSON.stringify(bootJs)};`,
        '',
      ].join('\n'),
      loader: 'js',
      resolveDir: ROOT,
    }));
  },
});

// Inline <script>/<style> bodies must not contain their closing tag.
const escapeTag = (s, tag) => s.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);
// Inline script body: every '</script' becomes '<\/script' and every '<!--' becomes '\x3C!--' (EDITOR R1: '<!--' then
// '<script' puts the HTML parser in the double-escaped state and the closing tag is lost). In esbuild output these only
// occur inside strings, regexes, templates or comments, where both rewrites keep their meaning.
// '<script' opening tags inside strings (network profile markup) are also rewritten to '\x3Cscript' so the built page
// has no literal '<script src=' outside real script tags.
export const inlineScript = (js) => escapeTag(js, 'script').replace(/<!--/g, '\\x3C!--').replace(/<script/gi, '\\x3Cscript');

export async function buildStudio({ fast = false, quiet = false, out = path.join(DIST, 'ThoMocStudio.html') } = {}) {
  const t0 = Date.now();
  ensurePlaceholders();
  const { pack, report } = buildPack({ full: true });
  const packSrc = packModuleSource(pack, { fast });
  const runtimeJs = buildPlayableRuntime({ minify: !fast });
  const runtimes = { airport: runtimeJs }; // GAMEPLAY REGISTRY: the one gameplay's runtime

  const res = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: [ENTRY],
    outfile: path.join(DIST, 'studio.js'),
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: !fast,
    legalComments: 'none',
    sourcemap: false,
    jsx: 'automatic',
    jsxImportSource: 'preact',
    alias: { react: 'preact/compat', 'react-dom': 'preact/compat' },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [packPlugin(packSrc), embeddedPlugin(runtimeJs, buildBootJs({ minify: !fast }), runtimes), ...studioPlugins()],
    logLevel: 'silent',
  });
  const jsFile = res.outputFiles.find((f) => f.path.endsWith('.js'));
  const cssFile = res.outputFiles.find((f) => f.path.endsWith('.css'));
  const js = jsFile.text;
  const css = cssFile ? cssFile.text : '';

  const html = [
    '<!doctype html>',
    '<html lang="vi">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>ThoMoc Studio</title>',
    `<style>${escapeTag(css, 'style')}</style>`,
    '</head>',
    '<body>',
    '<div id="app"></div>',
    // EDITOR fix (R1 in docs/EDITOR.md): '<!--' followed by '<script' inside a script switches the HTML parser to the
    // double-escaped state and the real closing tag is lost (studio never ran). '\x3C' is '<' in JS strings/regexes.
    `<script>${inlineScript(js)}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');

  const bytes = Buffer.from(html, 'utf8');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, bytes);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const result = {
    file: out,
    bytes: bytes.length,
    sha256,
    fast,
    parts: { js: js.length, css: css.length, packModule: packSrc.length, packJson: JSON.stringify(pack).length, playableRuntime: runtimeJs.length, packSizes: report.bytes },
    ms: Date.now() - t0,
  };
  if (!quiet) {
    const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
    console.log(`studio ${path.relative(ROOT, out)}: ${kb(bytes.length)} (${(bytes.length / 1048576).toFixed(2)} MB)${fast ? ' [fast]' : ''}`);
    console.log(`  js ${kb(js.length)}  css ${kb(css.length)}  pack module ${kb(packSrc.length)} (json ${kb(result.parts.packJson)}, ${report.models.length} models, ${report.textures.length} textures)`);
    console.log(`  sha256 ${sha256}  ${result.ms} ms`);
  }
  return result;
}

function parseArgs(argv) {
  const a = { fast: false, quiet: false, out: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--fast') a.fast = true;
    else if (v === '--quiet') a.quiet = true;
    else if (v === '-o') a.out = path.resolve(argv[++i]);
    else throw new Error(`unknown arg ${v}`);
  }
  return a;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = parseArgs(process.argv.slice(2));
  buildStudio({ fast: a.fast, quiet: a.quiet, out: a.out || undefined }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
