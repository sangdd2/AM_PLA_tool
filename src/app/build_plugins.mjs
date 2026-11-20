// SHELL build-time esbuild plugins (node only; used by build/build.mjs and tools/dev_editor.mjs).
//   lc-optional:<name>   resolves to the real module of another owner when it exists, else to a SHELL fallback in
//                        src/app/_stubs_v2/ (so the studio builds while other agents are still working).
//   virtual:lc-templates every data/templates/*.project.json (+ optional <id>.png/.webp/.jpg thumbnail as data URL).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STUBS = path.join(ROOT, 'src/app/_stubs_v2');

// name -> [real module candidates..., fallback]
export const OPTIONAL = {
  'shared/project': ['src/shared/project.js'],
  'shared/schema': ['src/shared/schema.js'],
  'shared/scene_ops': ['src/shared/scene_ops.js'],
  scene: ['src/app/scene/index.js', 'src/app/scene/index.jsx'],
  ui_editor: ['src/app/ui_editor/index.js', 'src/app/ui_editor/index.jsx'],
  ui: ['src/ui/index.js'],
  preflight: ['src/export/preflight.js'],
  audio_lab: ['src/app/audio_lab/index.jsx', 'src/app/audio_lab/index.js'], // AUDIO (CONTRACTS_V3): tab Âm thanh
  introoutro: ['src/app/introoutro/index.jsx'], // INTROOUTRO (CONTRACTS_V3): tab Mở đầu & Kết
  networks: ['src/export/networks/index.js'], // NETUI (CONTRACTS_V5 §A): listNetworks/exportNetwork/exportAllNetworks (NETCORE)
};

export function resolveOptional(name) {
  for (const rel of OPTIONAL[name] || []) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) return { path: abs, real: true };
  }
  const stub = path.join(STUBS, name.replace(/\//g, '_') + '.js');
  return { path: stub, real: false };
}

const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

export function templatesModuleSource() {
  const dir = path.join(ROOT, 'data/templates');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.project.json')).sort() : [];
  const lines = [];
  const items = [];
  files.forEach((f, i) => {
    const id = f.replace(/\.project\.json$/, '');
    lines.push(`import t${i} from ${JSON.stringify(path.join(dir, f).replace(/\\/g, '/'))};`);
    let thumb = null;
    for (const ext of Object.keys(MIME)) {
      const p = path.join(dir, id + ext);
      if (fs.existsSync(p)) { thumb = `data:${MIME[ext]};base64,${fs.readFileSync(p).toString('base64')}`; break; }
    }
    items.push(`{ id: ${JSON.stringify(id)}, project: t${i}, thumb: ${JSON.stringify(thumb)} }`);
  });
  lines.push(`export default [${items.join(', ')}];`);
  return lines.join('\n') + '\n';
}

export function studioPlugins() {
  return [{
    name: 'lc-shell',
    setup(b) {
      b.onResolve({ filter: /^lc-optional:/ }, (args) => ({ path: resolveOptional(args.path.slice('lc-optional:'.length)).path }));
      b.onResolve({ filter: /^virtual:lc-templates$/ }, () => ({ path: 'lc-templates', namespace: 'lc-templates' }));
      b.onLoad({ filter: /.*/, namespace: 'lc-templates' }, () => ({ contents: templatesModuleSource(), loader: 'js', resolveDir: ROOT }));
    },
  }];
}
