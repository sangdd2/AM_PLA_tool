// DockShell: docking frame for the LumberWorking (non-river) levels. Centre = Scene3DView (always shown), Scene panels in the
// left/right docks, Gameplay/Timeline/Audio as bottom tabs, UI/Preview/Publish/Intro&Outro as floating windows (Preview can be PiP).
// The old tabbed Frame (shell.jsx) stays for river levels.
import { useEffect, useRef } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t } from './ui.jsx';
import { Icon } from './icons.jsx';
import { getLang } from './i18n.js';
import { ts } from './scene/i18n.js';
import { exportProjectFile } from './commands.js';
import { LangSwitch } from './lang_switch.jsx';
import { AudioLabWorkspace, IntroOutroWorkspace } from './v2.js';
import { GameplayWorkspace } from './gameplay.jsx';
import { TimelineWorkspace } from './timeline.jsx';
import { PreviewWorkspace } from './preview.jsx';
import { VariantsWorkspace } from './variants.jsx';
import { PublishWorkspace } from './publish.jsx';
import { FxStyleWorkspace } from './fx_style/index.jsx'; // FXAUDIO
import { TutorialWorkspace } from './tutorial/index.jsx'; // EDITOR: Hướng dẫn
import { registerOptimizePanels } from './optimize/register.jsx'; // OPTIMIZE: Tối ưu tab + Model Lab window
import { NoelWorkspace } from './noel_panel.jsx'; // GPA-1172: Noel + Intro/Outro/CTA panel
import { UiWindow } from './ui_window.jsx';
import { Scene3DView } from './scene/view3d.jsx';
import { SceneToolbar, SceneLeftPanels, SceneRightPanels } from './scene/panels_dock.jsx';
import { useSceneSession } from './scene/workspace.jsx';
import { RoleSwitch } from './RoleSwitch.jsx';
import { DockHost, registerPanel, openFloat, openPip, openPanel, layout, model } from './dock/index.js';
import { VariantSwitcher, StatusBar, SAVE_KEY } from './shell.jsx';

const tab = (n) => ts('tab.' + n); // scene-dictionary keys (the shell i18n scan only knows the shell dictionary)
const wrap = (id, C) => () => <div class="dk-ws" data-workspace={id}><C active /></div>;
const FLOAT = { ui: { w: 1400, h: 800 }, preview: { w: 460, h: 700 }, publish: { w: Math.round(Math.min(innerWidth * 0.96, 1360)), h: Math.round(Math.min(innerHeight * 0.9, 860)) } /* FINAL: 760 px clipped the network cards */, introoutro: { w: Math.round(Math.min(innerWidth * 0.96, 1500)), h: Math.round(Math.min(innerHeight * 0.9, 900)) }, variants: { w: 760, h: 560 }, tutorial: { w: 1180, h: 760 } };
const FLOATS = new Set(Object.keys(FLOAT));
// workspace ids that old code still sets through M.setWorkspace (Ctrl+Enter, status bar, Variants menu, palette, Alt+n) -> panel ids
const TARGET = { preview: 'preview', publish: 'publish', ui: 'ui', introoutro: 'introoutro', variants: 'variants', gameplay: 'gameplay', timeline: 'timeline', audio: 'audio', tutorial: 'tutorial', noel: 'noel' };

function registerAll() {
  const reg = (id, key, icon, C, defaultZone) => registerPanel({ id, title: t(key), icon: <Icon name={icon} size={13} />, defaultZone, render: wrap(id, C) });
  registerPanel({ id: 'sceneLeft', title: tab('hierarchy'), defaultZone: 'left', render: () => <div class="dk-ws" data-dock="scene-left"><SceneLeftPanels /></div> });
  registerPanel({ id: 'sceneRight', title: tab('inspector'), defaultZone: 'right', render: () => <div class="dk-ws" data-dock="scene-right"><SceneRightPanels /></div> });
  reg('gameplay', 'ws.gameplay', 'sliders', GameplayWorkspace, 'bottom');
  reg('timeline', 'ws.timeline', 'timeline', TimelineWorkspace, 'bottom');
  if (AudioLabWorkspace) reg('audio', 'ws.audio', 'sound', AudioLabWorkspace, 'bottom');
  registerPanel({ id: 'fx', title: getLang() === 'en' ? 'Effects' : 'Hiệu ứng', icon: <Icon name="rocket" size={13} />, defaultZone: 'bottom', render: wrap('fx', FxStyleWorkspace) }); // FXAUDIO
  registerPanel({ id: 'noel', title: getLang() === 'en' ? 'Noel theme' : 'Chủ đề Noel', icon: <Icon name="flag" size={13} />, defaultZone: 'bottom', render: wrap('noel', NoelWorkspace) });
  registerOptimizePanels(); // OPTIMIZE
  reg('ui', 'ws.ui', 'ui', UiWindow, 'closed');
  reg('preview', 'ws.preview', 'preview', PreviewWorkspace, 'closed');
  reg('publish', 'ws.publish', 'publish', PublishWorkspace, 'closed');
  reg('variants', 'ws.variants', 'variants', VariantsWorkspace, 'closed');
  reg('tutorial', 'ws.tutorial', 'flag', TutorialWorkspace, 'closed');
  if (IntroOutroWorkspace) reg('introoutro', 'ws.introoutro', 'film', IntroOutroWorkspace, 'closed');
}
const BOOT_WS = M.workspace; // a workspace persisted from an earlier session must not auto-open a window; one set after boot (even before this shell mounts) does
const fresh = !layout.get().seen.length;
registerAll();
// the last-registered bottom panel (Audio) would become active on a fresh layout: Gameplay opens first (runs after the registry's own reconcile microtask)
if (fresh) queueMicrotask(() => queueMicrotask(() => layout.set((s) => (model.locate(s, 'gameplay') ? model.setZone(s, 'bottom', { active: 'gameplay' }) : s))));

const floating = (id) => { const l = model.locate(layout.get(), id); return l && l.float ? l : null; };
function show(id) { if (!FLOATS.has(id) || floating(id)) openPanel(id); else openFloat(id, FLOAT[id]); }
function togglePip() { const l = floating('preview'); if (l && l.pip) openFloat('preview', FLOAT.preview); else openPip('preview', { w: 300, h: 460 }); }

// what the edits go to (the old tab bar showed this on its right): the base level or the active variant
function EditTarget() {
  const v = M.variant;
  return v ? (
    <div class="target var" style={{ '--vc': v.color }} data-target="variant"><span>{t('var.editingVariant', { name: v.name })}</span><button class="lnk" onClick={() => M.setVariant(null)}>{t('var.editBase')}</button></div>
  ) : <div class="target" data-target="base"><span>{t('var.editingBase')}</span></div>;
}

function TopBar() {
  const p = M.project;
  const pv = floating('preview');
  return (
    <header class="top">
      <button class="brand" onClick={() => M.closeProject()} title={t('cmd.home')}>
        <span class="brand-mark">TM</span><span class="brand-t">{t('app.name')}</span>
      </button>
      <span class="divider" />
      <input class="pname" value={p.name} aria-label={t('top.projectName')} title={t('top.projectName')}
        onChange={(e) => M.renameProject(e.currentTarget.value.trim() || p.name)} />
      <VariantSwitcher />
      <EditTarget />
      <span class="grow" />
      <div class="top-g">
        <button class="icb" disabled={!M.canUndo} onClick={() => M.undo()} title={`${t('top.undo')} (Ctrl+Z)`} aria-label={t('top.undo')}><Icon name="undo" /></button>
        <button class="icb" disabled={!M.canRedo} onClick={() => M.redo()} title={`${t('top.redo')} (Ctrl+Shift+Z)`} aria-label={t('top.redo')}><Icon name="redo" /></button>
      </div>
      <RoleSwitch />
      <span class={'save ' + M.saveState} data-save={M.saveState} title={t('save.hint')}><i />{t(SAVE_KEY[M.saveState])}</span>
      <button class="icb" onClick={() => M.setUi({ palette: true })} title={`${t('top.palette')} (Ctrl+K)`} aria-label={t('top.palette')}><Icon name="search" /></button>
      <button class="icb" onClick={() => M.setUi({ shortcuts: true })} title={`${t('cmd.shortcuts')} (?)`} aria-label={t('cmd.shortcuts')}><Icon name="keyboard" /></button>
      <LangSwitch />
      <button class="btn" onClick={exportProjectFile} title={t('cmd.exportProject')}><Icon name="download" /><span>{t('top.saveFile')}</span></button>
      <button class="btn" data-win="ui" onClick={() => show('ui')} title={t('ws.ui')}><Icon name="ui" /><span>{t('ws.ui')}</span></button>
      {IntroOutroWorkspace && <button class="btn" data-win="introoutro" onClick={() => show('introoutro')} title={t('ws.introoutro')}><Icon name="film" /><span>{t('ws.introoutro')}</span></button>}
      <button class="btn" data-win="tutorial" onClick={() => show('tutorial')} title={t('ws.tutorial')}><Icon name="flag" /><span>{t('ws.tutorial')}</span></button>
      <button class="btn" data-win="preview" onClick={() => show('preview')} title={`${t('top.preview')} (Ctrl+Enter)`} data-edit-play><Icon name="play" /><span>{t('top.preview')}</span></button>
      <button class={'icb' + (pv && pv.pip ? ' on' : '')} data-win="pip" onClick={togglePip} title="Picture-in-Picture" aria-label="Picture-in-Picture"><Icon name="preview" /></button>
      <button class="btn primary" data-win="publish" onClick={() => show('publish')} title="Ctrl+E"><Icon name="rocket" /><span>{t('top.exportAd')}</span></button>
    </header>
  );
}

export function DockShell() {
  useStore();
  const lang = getLang();
  useSceneSession(true); // exactly once: scene shortcuts + prefs
  const first = useRef(true);
  useEffect(() => { if (!first.current) registerAll(); }, [lang]); // titles follow the language
  useEffect(() => {
    const id = TARGET[M.workspace];
    if (M.workspace !== 'scene') { if (id && (!first.current || M.workspace !== BOOT_WS)) show(id); M.setWorkspace('scene'); } // the Scene is always the current workspace here
    first.current = false;
  });
  return (
    <div class="app app-dock">
      <TopBar />
      <main class="wsh">
        <DockHost centre={
          <div class="ws-scene sc-main dk-scene" data-workspace="scene" data-scene="workspace">
            <SceneToolbar />
            <Scene3DView active />
          </div>
        } />
      </main>
      <StatusBar />
    </div>
  );
}
