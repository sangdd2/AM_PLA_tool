// Scene side panels + toolbar, split from workspace.jsx so a docking shell can place them freely around <Scene3DView />.
import { M } from '../store.js';
import { useStore, t } from '../ui.jsx';
import { ViewPanel, HistoryPanel } from '../panels.jsx';
import { HierarchyPanel, AssetPanel, LayersPanel, InspectorPanel, CameraPanel, ValidationPanel } from './panels.jsx';
import { AirportPanel } from '../airport_panel.jsx'; // SHELL: 'Sân bay' tab (level.layout: slots, gates, trunks)
import { RoutePanel } from '../route/panel.jsx'; // ROUTE: 'Đường đi' tab (plane routes of level.layout)
import { MapPanel } from './map_panel.jsx'; // MAP tab (docs/MAP_TAB.md)
import { ts } from './i18n.js';
import { ctx } from './edit.js';
import './scene.css';

export const LEFT = [['hierarchy', 'tab.hierarchy', HierarchyPanel], ['assets', 'tab.assets', AssetPanel], ['layers', 'tab.layers', LayersPanel]];
export const RIGHT = [['inspector', 'tab.inspector', InspectorPanel], ['airport', 'tab.airport', AirportPanel], ['routepath', 'tab.routepath', RoutePanel], ['camera', 'tab.camera', CameraPanel],
  ['view', 'tab.view', ViewPanel], ['validation', 'tab.validation', ValidationPanel], ['history', 'tab.history', HistoryPanel], ['map', 'tab.map', MapPanel]];

const VIEWS = ['persp', 'top', 'front', 'side', 'game'];
export function SceneToolbar() {
  useStore();
  const v = window.__vp;
  const ui = M.ui;
  const snap = { on: false, grid: 1, angle: 15, scale: 0.1, ...(ui.scSnap || {}) };
  const setSnap = (p) => M.setUi({ scSnap: { ...snap, ...p } });
  const gz = ui.scGizmo || 'translate';
  const view = v ? v.view : 'persp';
  const tool = M.tool;
  const setGizmo = (m) => { M.setUi({ scGizmo: m }); if (M.tool !== 'select') M.setTool('select'); };
  return (
    <div class="sc-tools" data-scene="toolbar">
      <div class="seg sm">
        <button class={tool === 'select' && gz === 'translate' ? 'on' : ''} title={ts('tool.translate')} onClick={() => setGizmo('translate')} data-gizmo="translate">✥ W</button>
        <button class={tool === 'select' && gz === 'rotate' ? 'on' : ''} title={ts('tool.rotate')} onClick={() => setGizmo('rotate')} data-gizmo="rotate">⟳ E</button>
        <button class={tool === 'select' && gz === 'scale' ? 'on' : ''} title={ts('tool.scale')} onClick={() => setGizmo('scale')} data-gizmo="scale">⤢ R</button>
        <button class={tool === 'move' ? 'on' : ''} title={ts('tool.move')} onClick={() => M.setTool('move')} data-tool="move">✋</button>
      </div>
      <div class="seg sm" title={ts('space.tip')}>
        <button class={(ui.scSpace || 'world') === 'world' ? 'on' : ''} onClick={() => M.setUi({ scSpace: 'world' })}>{ts('space.world')}</button>
        <button class={ui.scSpace === 'local' ? 'on' : ''} onClick={() => M.setUi({ scSpace: 'local' })}>{ts('space.local')}</button>
      </div>
      <div class="sc-snap">
        <label class="fx-c"><input type="checkbox" checked={snap.on} onChange={(e) => setSnap({ on: e.currentTarget.checked })} data-scene="snap" /> {ts('snap')}</label>
        <input type="number" min="0.05" step="0.25" value={snap.grid} title={ts('snap.grid')} onChange={(e) => setSnap({ grid: Number(e.currentTarget.value) || 1 })} /><em>m</em>
        <input type="number" min="1" step="5" value={snap.angle} title={ts('snap.angle')} onChange={(e) => setSnap({ angle: Number(e.currentTarget.value) || 15 })} /><em>°</em>
        <input type="number" min="0.01" step="0.05" value={snap.scale} title={ts('snap.scale')} onChange={(e) => setSnap({ scale: Number(e.currentTarget.value) || 0.1 })} /><em>×</em>
      </div>
      <span class="grow" />
      <div class="seg sm">
        {VIEWS.map((x) => <button key={x} class={view === x ? 'on' : ''} onClick={() => v && v.setView(x)} data-view={x}>{ts('view.' + x)}</button>)}
      </div>
      {(view === 'game' || view === 'cam') && (
        <div class="seg sm">
          {['portrait', 'landscape'].map((x) => <button key={x} class={M.orientation === x ? 'on' : ''} onClick={() => M.setOrientation(x)} data-ori={x}>{ts('view.' + x)}</button>)}
        </div>
      )}
      <button class="sh-btn" onClick={() => v && v.fitScene()} title={ts('view.fit')}>⤧</button>
      <button class="sh-btn" onClick={() => v && v.focusSelection()} title={ts('view.focus')}>F</button>
    </div>
  );
}


export function SceneLeftPanels() {
  useStore();
  const ui = M.ui;
  const LEFT_V = LEFT;
  const left = LEFT_V.some(([id]) => id === ui.scLeft) ? ui.scLeft : 'hierarchy';
  const L = LEFT_V.find((x) => x[0] === left)[2];
  return (
    <aside class="sc-left">
      <nav class="sh-tabs sc-tabs3" role="tablist">
        {LEFT_V.map(([id, key]) => (
          <button key={id} role="tab" aria-selected={left === id} class={'sh-tab' + (left === id ? ' on' : '')} onClick={() => M.setUi({ scLeft: id })} data-left={id}>{ts(key)}</button>
        ))}
      </nav>
      <div class={'sh-panel' + (left === 'hierarchy' ? ' sc-noscroll' : '')}>{ctx.vp || left !== 'assets' ? <L /> : null}</div>
    </aside>
  );
}

export function SceneRightPanels() {
  useStore();
  const ui = M.ui;
  const RIGHT_V = RIGHT.filter(([id]) => id !== 'view'); // 'view' (Khung) tab hidden from the Inspector dock; ViewPanel code kept
  const right = RIGHT_V.some(([id]) => id === ui.tab) ? ui.tab : 'inspector';
  const R = RIGHT_V.find((x) => x[0] === right)[2];
  return (
    <aside class="sh-side">
      <nav class="sh-tabs sc-tabs6" role="tablist">
        {RIGHT_V.map(([id, key]) => (
          <button key={id} role="tab" aria-selected={right === id} class={'sh-tab' + (right === id ? ' on' : '')} onClick={() => M.setUi({ tab: id })} data-right={id}>{ts(key)}</button>
        ))}
      </nav>
      <div class="sh-panel"><R /></div>
    </aside>
  );
}

// side: 'left' | 'right' (default both, left then right, as one fragment)
export function ScenePanels({ side }) {
  return <>{side !== 'right' && <SceneLeftPanels />}{side !== 'left' && <SceneRightPanels />}</>;
}
