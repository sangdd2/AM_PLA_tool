// App frame: Start page or project frame (top bar, workspace tabs, workspace host, status bar), palette, shortcut
// sheet, toasts, file drop. Workspaces: Scene · Gameplay · UI · Timeline · Preview · Variants · Publish.
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t, VariantChip, countLeaves } from './ui.jsx';
import { Icon } from './icons.jsx';
import { COMMANDS, GROUP_KEY, handleKey, exportProjectFile, openFilePicker } from './commands.js';
import { LangSwitch } from './lang_switch.jsx';
import { SceneWorkspace, UIEditorWorkspace, AudioLabWorkspace, IntroOutroWorkspace, real } from './v2.js';
import { BuiltinScene } from './scene_builtin.jsx';
import { BuiltinUI } from './ui_builtin.jsx';
import { StartPage } from './start.jsx';
import { GameplayWorkspace } from './gameplay.jsx';
import { TimelineWorkspace } from './timeline.jsx';
import { PreviewWorkspace } from './preview.jsx';
import { VariantsWorkspace } from './variants.jsx';
import { PublishWorkspace } from './publish.jsx';
import { fmtS } from './fmt.js';
import { DockShell } from './shell_dock.jsx'; // LumberWorking docking shell (river keeps Frame)

const WS = [
  { id: 'scene', icon: 'scene', key: 'ws.scene', keep: true, C: SceneWorkspace || BuiltinScene },
  { id: 'gameplay', icon: 'sliders', key: 'ws.gameplay', C: GameplayWorkspace },
  { id: 'ui', icon: 'ui', key: 'ws.ui', keep: true, C: UIEditorWorkspace || BuiltinUI },
  { id: 'timeline', icon: 'timeline', key: 'ws.timeline', C: TimelineWorkspace },
  { id: 'preview', icon: 'preview', key: 'ws.preview', C: PreviewWorkspace },
  { id: 'variants', icon: 'variants', key: 'ws.variants', C: VariantsWorkspace },
  { id: 'publish', icon: 'publish', key: 'ws.publish', C: PublishWorkspace },
  ...(AudioLabWorkspace ? [{ id: 'audio', icon: 'sound', key: 'ws.audio', C: AudioLabWorkspace }] : []), // AUDIO (CONTRACTS_V3)
  ...(IntroOutroWorkspace ? [{ id: 'introoutro', icon: 'film', key: 'ws.introoutro', C: IntroOutroWorkspace }] : []), // INTROOUTRO (CONTRACTS_V3)
];
export const SAVE_KEY = { saved: 'save.saved', unsaved: 'save.unsaved', saving: 'save.saving', error: 'save.error' };

function Toasts() {
  useStore();
  return (
    <div class="toasts" aria-live="polite">
      {M.ui.toasts.map((x) => (
        <div key={x.id} class={'toast ' + x.kind + (x.action ? ' has-a' : '')} role={x.kind === 'err' ? 'alert' : 'status'}>
          <Icon name={x.kind === 'err' ? 'warn' : x.kind === 'ok' ? 'check' : 'info'} />
          <span>{t(x.msg, x.params)}</span>
          {x.n > 1 && <span class="toast-n">×{x.n}</span>}
          {x.action && (
            <button class="toast-a" data-toast-action onClick={() => { M.dismissToast(x.id); try { x.action.onClick && x.action.onClick(); } catch (e) { console.warn('toast action', e); } }}>
              {t(x.action.label)}
            </button>
          )}
          {x.action && <button class="toast-x" aria-label={t('common.close')} onClick={() => M.dismissToast(x.id)}><Icon name="x" size={12} /></button>}
        </div>
      ))}
    </div>
  );
}

function Palette() {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const close = () => M.setUi({ palette: false });
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = COMMANDS.filter((c) => !c.when || c.when()).filter((c) => {
    const hay = `${t(c.label)} ${c.id} ${t(GROUP_KEY[c.group])}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const run = (c) => { close(); c.run(); };
  const sel = Math.min(i, list.length - 1);
  return (
    <div class="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="pal" role="dialog" aria-label={t('top.palette')}>
        <div class="pal-in"><Icon name="search" />
          <input ref={(el) => el && setTimeout(() => el.focus(), 0)} value={q} placeholder={t('pal.placeholder')}
            onInput={(e) => { setQ(e.currentTarget.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(list.length - 1, sel + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, sel - 1)); }
              if (e.key === 'Enter' && list[sel]) run(list[sel]);
              if (e.key === 'Escape') close();
            }} />
        </div>
        <ul>
          {list.map((c, k) => (
            <li key={c.id}><button class={k === sel ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => run(c)}>
              <span class="pal-g">{t(GROUP_KEY[c.group])}</span><span class="pal-l">{t(c.label)}</span>{c.keys && <kbd>{c.keys}</kbd>}
            </button></li>
          ))}
        </ul>
        {!list.length && <p class="empty-s">{t('pal.none')}</p>}
      </div>
    </div>
  );
}

function Shortcuts() {
  const groups = [...new Set(COMMANDS.filter((c) => c.keys).map((c) => c.group))];
  const close = () => M.setUi({ shortcuts: false });
  return (
    <div class="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="dialog" aria-label={t('cmd.shortcuts')}>
        <header><h3>{t('cmd.shortcuts')}</h3><button class="icb" onClick={close} aria-label={t('common.close')}><Icon name="x" /></button></header>
        <div class="sheet-grid">
          {groups.map((g) => (
            <section key={g}>
              <h4>{t(GROUP_KEY[g])}</h4>
              {COMMANDS.filter((c) => c.group === g && c.keys).map((c) => (
                <div class="sk" key={c.id}><span>{t(c.label)}</span><kbd>{c.keys}</kbd></div>
              ))}
            </section>
          ))}
          <section>
            <h4>{t('cmdg.scene')}</h4>
            <div class="sk"><span>{t('sk.delete')}</span><kbd>Delete</kbd></div>
            <div class="sk"><span>{t('sk.nudge')}</span><kbd>← ↑ → ↓</kbd></div>
            <div class="sk"><span>{t('sk.esc')}</span><kbd>Esc</kbd></div>
          </section>
          <section>
            <h4>{t('ws.preview')}</h4>
            <div class="sk"><span>{t('pv.playPause')}</span><kbd>Space</kbd></div>
            <div class="sk"><span>{t('pv.step')}</span><kbd>.</kbd></div>
            <div class="sk"><span>{t('pv.restart')}</span><kbd>R</kbd></div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function VariantSwitcher() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [open]);
  const p = M.project;
  const cur = M.variant;
  const pickV = (id) => { M.setVariant(id); setOpen(false); };
  return (
    <div class="vsw" ref={ref}>
      <button class={'vsw-btn' + (cur ? ' var' : '')} style={cur ? { '--vc': cur.color } : null} onClick={() => setOpen(!open)}
        aria-haspopup="menu" aria-expanded={open} data-testid="variant-switcher" title={t('var.switch')}>
        <VariantChip v={cur} />
        <span class="vsw-n">{cur ? cur.name : t('var.base')}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div class="menu" role="menu">
          <button role="menuitem" class={!cur ? 'on' : ''} onClick={() => pickV(null)}>
            <VariantChip v={null} /><span class="menu-l">{t('var.base')}</span><em>{t('var.baseHint')}</em>
          </button>
          {p.variants.map((v) => (
            <button role="menuitem" key={v.id} class={cur && cur.id === v.id ? 'on' : ''} onClick={() => pickV(v.id)} data-variant={v.id}>
              <VariantChip v={v} /><span class="menu-l">{v.name}</span><em>{t('var.nChanges', { n: countLeaves(v.patch) })}</em>
            </button>
          ))}
          <hr />
          <button role="menuitem" onClick={() => { setOpen(false); M.createVariant(); M.toast('ok', 'var.created'); }}><Icon name="plus" /><span class="menu-l">{t('var.new')}</span></button>
          <button role="menuitem" onClick={() => { setOpen(false); M.setWorkspace('variants'); }}><Icon name="variants" /><span class="menu-l">{t('var.manage')}</span></button>
        </div>
      )}
    </div>
  );
}

function TopBar() {
  const p = M.project;
  return (
    <header class="top">
      <button class="brand" onClick={() => M.closeProject()} title={t('cmd.home')}>
        <span class="brand-mark">TM</span><span class="brand-t">{t('app.name')}</span>
      </button>
      <span class="divider" />
      <input class="pname" value={p.name} aria-label={t('top.projectName')} title={t('top.projectName')}
        onChange={(e) => M.renameProject(e.currentTarget.value.trim() || p.name)} />
      <VariantSwitcher />
      <span class="grow" />
      <div class="top-g">
        <button class="icb" disabled={!M.canUndo} onClick={() => M.undo()} title={`${t('top.undo')} (Ctrl+Z)`} aria-label={t('top.undo')}><Icon name="undo" /></button>
        <button class="icb" disabled={!M.canRedo} onClick={() => M.redo()} title={`${t('top.redo')} (Ctrl+Shift+Z)`} aria-label={t('top.redo')}><Icon name="redo" /></button>
      </div>
      <span class={'save ' + M.saveState} data-save={M.saveState} title={t('save.hint')}><i />{t(SAVE_KEY[M.saveState])}</span>
      <button class="icb" onClick={() => M.setUi({ palette: true })} title={`${t('top.palette')} (Ctrl+K)`} aria-label={t('top.palette')}><Icon name="search" /></button>
      <button class="icb" onClick={() => M.setUi({ shortcuts: true })} title={`${t('cmd.shortcuts')} (?)`} aria-label={t('cmd.shortcuts')}><Icon name="keyboard" /></button>
      <LangSwitch />
      <button class="btn" onClick={exportProjectFile} title={t('cmd.exportProject')}><Icon name="download" /><span>{t('top.saveFile')}</span></button>
      <button class={'btn' + (M.workspace === 'preview' ? ' on' : '')} onClick={() => M.setWorkspace('preview')} title="Ctrl+Enter" data-edit-play><Icon name="play" /><span>{t('top.preview')}</span></button>
      <button class="btn primary" onClick={() => M.setWorkspace('publish')} title="Ctrl+E"><Icon name="rocket" /><span>{t('top.exportAd')}</span></button>
    </header>
  );
}

function Tabs() {
  const v = M.variant;
  return (
    <nav class="wtabs" role="tablist" aria-label={t('ws.label')}>
      {WS.map((w, i) => (
        <button key={w.id} role="tab" aria-selected={M.workspace === w.id} class={'wtab' + (M.workspace === w.id ? ' on' : '')}
          data-ws={w.id} title={`${t(w.key)} (Alt+${i + 1})`} onClick={() => M.setWorkspace(w.id)}>
          <Icon name={w.icon} /><span>{t(w.key)}</span>
        </button>
      ))}
      <span class="grow" />
      {v ? (
        <div class="target var" style={{ '--vc': v.color }} data-target="variant">
          <VariantChip v={v} /><span>{t('var.editingVariant', { name: v.name })}</span>
          <button class="lnk" onClick={() => M.setVariant(null)}>{t('var.editBase')}</button>
        </div>
      ) : (
        <div class="target" data-target="base"><VariantChip v={null} /><span>{t('var.editingBase')}</span></div>
      )}
    </nav>
  );
}

export function StatusBar() {
  const issues = M.issues;
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warns = issues.filter((i) => i.severity === 'warn').length;
  const pc = M.pacing;
  const cur = M.ui.cursor;
  return (
    <footer class="status">
      {M.workspace === 'scene' && <span class="sb">{t('status.cursor')} <b class="mono">{cur ? `${cur[0].toFixed(1)}, ${cur[2].toFixed(1)}` : '–'}</b></span>}
      <button class={'sb sb-btn' + (errors ? ' bad' : warns ? ' warm' : ' good')} onClick={() => M.setWorkspace('publish')} title={t('status.checks')}>
        <Icon name={errors ? 'warn' : 'check'} size={13} />{errors} {t('val.errors')} · {warns} {t('val.warnings')}
      </button>
      <span class="sb">{t('pace.firstCash')} <b>{fmtS(pc.firstCash)}</b></span>
      <span class="sb">{t('pace.firstUnlock')} <b>{fmtS(pc.firstUnlock)}</b></span>
      <span class="sb">{t('pace.cta')} <b>{fmtS(pc.firstCta)}</b></span>
      <span class="grow" />
      <span class="sb muted">{M.project.variants.length} {t('var.count')}</span>
      <span class="sb muted">{t('status.history', { n: M.past.length })}</span>
    </footer>
  );
}

function Frame() {
  const [seen, setSeen] = useState({ [M.workspace]: true });
  useEffect(() => { if (!seen[M.workspace]) setSeen({ ...seen, [M.workspace]: true }); });
  return (
    <div class="app">
      <TopBar />
      <Tabs />
      <main class="wsh">
        {WS.map((w) => {
          const on = M.workspace === w.id;
          if (!on && !(w.keep && seen[w.id])) return null;
          const C = w.C;
          return (
            <section key={w.id} class={'ws' + (on ? ' on' : '')} data-workspace={w.id} hidden={!on} aria-hidden={!on}>
              <C active={on} />
            </section>
          );
        })}
      </main>
      <StatusBar />
    </div>
  );
}

export function App() {
  useStore();
  const [drop, setDrop] = useState(false);
  useEffect(() => {
    const onKey = (e) => handleKey(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const onDrop = (e) => {
    e.preventDefault();
    setDrop(false);
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) f.text().then((txt) => M.importFileText(txt, f.name));
  };
  const inProject = !!M.project && M.screen !== 'start'; // Home (closeProject) sets screen=start, keeps M.project (BUILD fix)
  return (
    <div class="root" data-screen={inProject ? 'project' : 'start'} data-real={Object.keys(real).filter((k) => real[k]).join(' ')}
      onDragOver={(e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (e.target === e.currentTarget || !e.relatedTarget) setDrop(false); }}
      onDrop={onDrop}>
      {inProject ? <DockShell /> : <StartPage />}
      <input id="lcs-open-file" type="file" accept=".json,.lcproj.json,application/json" hidden
        onChange={(e) => {
          const f = e.currentTarget.files[0];
          if (f) f.text().then((txt) => M.importFileText(txt, f.name));
          e.currentTarget.value = '';
        }} />
      <Toasts />
      {M.ui.palette && <Palette />}
      {M.ui.shortcuts && <Shortcuts />}
      {drop && <div class="dropzone"><div><Icon name="upload" size={36} /><p>{t('status.dropHint')}</p></div></div>}
    </div>
  );
}

export { openFilePicker };
