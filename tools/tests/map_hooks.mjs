// ROUTEPTS node loader hook: resolves the studio's build-time specifiers the same way the build does
// (build_plugins.mjs resolveOptional for lc-optional:<name>, empty modules for virtual:* except lc-templates).
// Used only by map_tab_test that import src/app/store.js.
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { resolveOptional } from '../../src/app/build_plugins.mjs';
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('lc-optional:')) {
    const name = specifier.slice('lc-optional:'.length);
    let f = resolveOptional(name).path;
    if (!name.startsWith('shared/')) f = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/app/_stubs_v2', name.split('/').join('_') + '.js'); // views (scene, ui_editor, ...) are DOM/JSX: the stub is used; only shared/* real modules are loaded
    if (!fs.existsSync(f)) return { url: 'data:text/javascript,export const __stub = true;', shortCircuit: true };
    return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if (specifier.startsWith('virtual:')) return { url: 'data:text/javascript,export default {};', shortCircuit: true };
  return next(specifier, context);
}
