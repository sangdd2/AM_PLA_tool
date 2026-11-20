// SceneWorkspace (SCENE): Scene tab of the studio. SHELL mounts <SceneWorkspace active={bool} /> (docs/SHELL.md §1).
// Layout: left dock (Hierarchy · Assets · Layers) | viewport + toolbar + warning toast | right dock (Inspector · Routes ·
// Camera · Frame (HUD, SHELL's ViewPanel) · Checks · History).
// Split (docs/SCENE_SPLIT.md): 3D view = view3d.jsx (Scene3DView), panels/toolbar = panels_dock.jsx; this file keeps the
// session behaviour (useSceneSession) and the classic shell composing them.
import { useEffect, useRef } from 'preact/hooks';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { sceneModel, selNodes } from './graph.js';
import { ctx, setTransforms, deleteNodes, worldOf, refreshWarnings } from './edit.js';
import * as Edit from './edit.js';
import { thumbStats } from './thumbs.js';
import { Scene3DView } from './view3d.jsx';
import { SceneToolbar, SceneLeftPanels, SceneRightPanels, RIGHT } from './panels_dock.jsx';
import './scene.css';

const PREF_KEYS = ['scLayers', 'scSnap', 'scSpace', 'scGizmo', 'scRouteColors', 'scRouteHide', 'scArrows', 'scLeft'];
const PREF_LS = 'lcs.scene.prefs';

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_LS) || '{}');
    const patch = {};
    for (const k of PREF_KEYS) if (p[k] !== undefined) patch[k] = p[k];
    return patch;
  } catch { return {}; }
}
function savePrefs() {
  try { const o = {}; for (const k of PREF_KEYS) if (M.ui[k] !== undefined) o[k] = M.ui[k]; localStorage.setItem(PREF_LS, JSON.stringify(o)); } catch { /* ignore */ }
}


// Prefs persistence, dock auto-switching on selection and Scene keyboard shortcuts. Call once from whatever shell hosts the Scene.
export function useSceneSession(active) {
  // prefs (layers, snap, gizmo, route colours) survive reloads; right dock starts on the Inspector
  useEffect(() => {
    const p = loadPrefs();
    const tab = RIGHT.some(([id]) => id === M.ui.tab) && M.ui.tab !== 'routes' ? M.ui.tab : 'inspector';
    M.setUi({ ...p, tab });
    let last = '';
    let lastLevel = null;
    const un = M.subscribe(() => {
      const s = JSON.stringify(PREF_KEYS.map((k) => M.ui[k]));
      if (s !== last) { last = s; savePrefs(); }
      if (M.level !== lastLevel) { lastLevel = M.level; refreshWarnings(); }
    });
    window.__scene = { ctx, edit: Edit, thumbs: thumbStats, model: () => sceneModel(ctx.env) };
    return un;
  }, []);
  // selection-driven dock switching: node -> Inspector (from Routes/Camera), camera -> Camera
  const lastSel = useRef(null);
  useEffect(() => {
    const s = M.sel;
    if (s === lastSel.current) return;
    lastSel.current = s;
    if (!s) return;
    if (s.kind === 'camera' && M.ui.tab !== 'camera' && M.ui.tab !== 'inspector') M.setUi({ tab: 'camera' });
    else if (s.kind !== 'route' && s.kind !== 'camera' && (M.ui.tab === 'routes' || M.ui.tab === 'camera')) M.setUi({ tab: 'inspector' });
  });
  // keys (only while the Scene tab is shown)
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      const el = e.target || {};
      const typing = el.isContentEditable || /TEXTAREA|SELECT/.test(el.tagName || '') || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range', 'color'].includes(el.type));
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (M.workspace !== 'scene') return;
      const k = e.key.toLowerCase();
      const v = window.__vp;
      const m = sceneModel(ctx.env);
      const s = M.sel;
      if (k === 'w' || k === 'e' || k === 'r') { M.setUi({ scGizmo: { w: 'translate', e: 'rotate', r: 'scale' }[k] }); if (M.tool !== 'select') M.setTool('select'); }
      else if (k === 'q' || e.key === '1') M.setTool('select');
      else if (e.key === '3') M.setTool('move');
      else if (k === 'f') { if (v) v.focusSelection(); }
      else if (k === 'escape') M.setSel(null);
      else if (k === 'delete' || k === 'backspace') {
        { const ids = selNodes(m, s); if (ids.length) { e.preventDefault(); deleteNodes(ids); M.setSel(null); } }
      } else {
        const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
        if (!arrows[k] || !s) return;
        e.preventDefault();
        const d = e.shiftKey ? 5 : 0.5;
        const [dx, dz] = [arrows[k][0] * d, arrows[k][1] * d];
        const ids = selNodes(m, s);
        setTransforms(ids.map((id) => { const w = worldOf(id); return { id, pos: [w.pos[0] + dx, w.pos[1], w.pos[2] + dz] }; }), 'scene.move', 'nudge:' + ids.join(','));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}

export function SceneWorkspace({ active }) {
  useStore();
  useSceneSession(active);
  return (
    <div class="ws-scene sc-ws" data-scene="workspace">
      <SceneLeftPanels />
      <section class="sh-main sc-main">
        <SceneToolbar />
        <Scene3DView active={active} />
      </section>
      <SceneRightPanels />
    </div>
  );
}
