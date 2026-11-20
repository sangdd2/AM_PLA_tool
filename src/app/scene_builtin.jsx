// Built-in Scene workspace (V1 viewport + panels). Used until SCENE's src/app/scene/index.js exists.
import { useEffect, useRef } from 'preact/hooks';
import { M } from './store.js';
import { Viewport } from './viewport.js';
import { assets, loadAssetsOnce } from './assets.js';
import { useStore, t } from './ui.jsx';
import { RoutesPanel, SelectionPanel, ViewPanel, ValidationPanel, HistoryPanel } from './panels.jsx';

const TOOLS = [['select', 'tool.select'], ['route', 'tool.route'], ['move', 'tool.move']];
const HINT = { select: 'vp.hint.select', route: 'vp.hint.route', move: 'vp.hint.move' };
const TABS = [['routes', 'tabs.routes'], ['selection', 'tabs.selection'], ['view', 'tabs.view'], ['validation', 'tabs.validation'], ['history', 'tabs.history']];
const PANELS = { routes: RoutesPanel, selection: SelectionPanel, view: ViewPanel, validation: ValidationPanel, history: HistoryPanel };

function ViewportPane({ active }) {
  const host = useRef(null);
  useEffect(() => {
    let vp = null;
    let alive = true;
    loadAssetsOnce().then(() => {
      if (!alive) return;
      vp = new Viewport(host.current, { bank: assets.bank, env: assets.env });
      vp.onCursor = (g) => M.setUi({ cursor: g });
      window.__vp = vp;
      vp.sync();
      vp.fit();
    });
    return () => {
      alive = false;
      if (vp) vp.dispose();
      if (window.__vp === vp) window.__vp = null;
    };
  }, []);
  useEffect(() => { if (active && window.__vp) { window.__vp.resize(); window.__vp.dirty = true; } }, [active]);
  return <div class="vx-host" ref={host} />;
}

export function BuiltinScene({ active }) {
  useStore();
  // scene keys (only while this workspace is shown): 1/2/3 tools, Delete point, arrows nudge (Shift x10)
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.key === '1') M.setTool('select');
      else if (e.key === '2') M.setTool('route');
      else if (e.key === '3') M.setTool('move');
      else if (k === 'delete' || k === 'backspace') {
        const s = M.sel;
        if (s && s.kind === 'route' && s.index != null) { e.preventDefault(); M.deleteRoutePoint(s.id, s.index); M.setSel({ kind: 'route', id: s.id }); }
      } else {
        const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
        if (arrows[k] && M.sel) { e.preventDefault(); const d = e.shiftKey ? 5 : 0.5; M.nudge(arrows[k][0] * d, arrows[k][1] * d); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
  const ui = M.ui;
  const tab = PANELS[ui.tab] ? ui.tab : 'routes';
  const Panel = PANELS[tab];
  return (
    <div class="ws-scene">
      <nav class="sh-rail" aria-label={t('tool.select')}>
        {TOOLS.map(([id, key], i) => (
          <button key={id} class={'sh-tool' + (M.tool === id ? ' on' : '')} title={`${t(key)} (${i + 1})`} onClick={() => M.setTool(id)}>{t(key)}</button>
        ))}
        <span class="sh-sep" />
        <button class="sh-btn" onClick={() => window.__vp && window.__vp.topDown()}>{t('vp.topdown')}</button>
        <button class="sh-btn" onClick={() => window.__vp && window.__vp.perspective()}>{t('vp.persp')}</button>
        <button class="sh-btn" onClick={() => window.__vp && window.__vp.fit()}>{t('vp.fit')}</button>
        <button class={'sh-btn' + (ui.grid ? ' on' : '')} onClick={() => M.setUi({ grid: !ui.grid })}>{t('vp.grid')}</button>
        <button class={'sh-btn' + (ui.frame ? ' on' : '')} onClick={() => M.setUi({ frame: !ui.frame })}>{t('vp.frame')}</button>
      </nav>
      <section class="sh-main">
        <ViewportPane active={active} />
        <div class="vx-hint">{t(HINT[M.tool])}</div>
      </section>
      <aside class="sh-side">
        <nav class="sh-tabs" role="tablist">
          {TABS.map(([id, key]) => (
            <button key={id} role="tab" aria-selected={tab === id} class={'sh-tab' + (tab === id ? ' on' : '')}
              onClick={() => M.setUi({ tab: id })}>{t(key)}</button>
          ))}
        </nav>
        <div class="sh-panel"><Panel /></div>
      </aside>
    </div>
  );
}
