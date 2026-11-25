// Browser entry for ui_editor_test.mjs / ui_inspector_test.mjs: mounts UIEditorPanel with an in-memory commit and an
// undo/redo history that coalesces like the SHELL store (same key within 900 ms = one step). No SHELL store.
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { UIEditorPanel } from '../../../src/app/ui_editor/editor.jsx';
import { defaultLevel } from '../../../src/shared/index.js';
import { ensureFont, createUI, overridesFor, mergeTheme, resolveTheme } from '../../../src/ui/index.js';
import { previewFrames } from '../../../src/app/ui_editor/preview.js';
window.__rt = { createUI, overridesFor, mergeTheme, resolveTheme, previewFrames }; // runtime render check (ui_endcard_split_test)
import { loadGameplay } from '../../../src/games/loader.js';
await loadGameplay('airport'); // ThoMoc: register the airport gameplay before any sim/normalize

window.__log = { commits: [], saved: [], applied: [] };
const H = { past: [], future: [] };
let setLevelRef = () => {};
window.__setLevel = (l) => { window.__level = l; setLevelRef(l); };
window.__undo = () => { const e = H.past.pop(); if (!e) return false; H.future.push(window.__level); window.__setLevel(e.before); return true; };
window.__redo = () => { const n = H.future.pop(); if (!n) return false; H.past.push({ before: window.__level, key: null, t: 0 }); window.__setLevel(n); return true; };
window.__history = H;
function Host() {
  const [level, setLevel] = useState(window.__initialLevel || defaultLevel());
  const [themes, setThemes] = useState({});
  setLevelRef = setLevel;
  window.__level = level;
  const commit = (label, mutate, opts) => {
    const before = window.__level;
    const draft = JSON.parse(JSON.stringify(before));
    const next = mutate(draft) || draft;
    const key = opts && opts.key;
    window.__log.commits.push({ label, key });
    const t = Date.now();
    const last = H.past[H.past.length - 1];
    if (key && last && last.key === key && t - last.t < 900) last.t = t;
    else H.past.push({ before, key, t });
    H.future = [];
    window.__level = next;
    setLevel(next);
    return true;
  };
  return (
    <UIEditorPanel active level={level} themes={themes} lang="vi" commit={commit}
      undo={window.__undo} redo={window.__redo} canUndo={H.past.length > 0} canRedo={H.future.length > 0}
      saveTheme={(t) => { window.__log.saved.push(t.id); setThemes((x) => ({ ...x, [t.id]: t })); }}
      applyTheme={(id) => { window.__log.applied.push(id); commit('apply', (l) => { l.ui = { ...(l.ui || {}), theme: id }; delete l.ui.overrides; }); }} />
  );
}
document.body.style.cssText = 'margin:0;background:#070910';
const app = document.getElementById('app');
app.style.cssText = 'position:relative;width:100vw;height:100vh';
window.__ready = ensureFont(document).then(() => { render(<Host />, app); return true; });
