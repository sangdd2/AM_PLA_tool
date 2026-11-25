// UI tab of the studio (owner UI). SHELL mounts <UIEditorWorkspace active={bool} /> (docs/SHELL.md); explicit props
// {level, themes, commit, saveTheme, applyTheme, lang, undo, redo, canUndo, canRedo} override the store wiring (tests, other hosts).
import { getLang } from '../i18n.js';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { UIEditorPanel } from './editor.jsx';
import { registerThemeSource } from '../../ui/theme.js';

// project themes ('Lưu thành theme') resolve by id in every createUI of the studio (Studio Preview included)
registerThemeSource(() => (M.project && M.project.themes) || null);

export function UIEditorWorkspace(props) {
  useStore();
  const level = props.level || M.level;
  const themes = props.themes || (M.project && M.project.themes) || {};
  const commit = props.commit || ((label, mutate, opts) => M.commit(label, mutate, opts));
  const saveTheme = props.saveTheme || ((theme) => M.commitProject('ui.saveTheme', (p) => { p.themes = { ...(p.themes || {}), [theme.id]: theme }; return p; }));
  const applyTheme = props.applyTheme || ((id) => M.commit('ui.applyTheme', (l) => { l.ui = { ...(l.ui || {}), theme: id }; delete l.ui.overrides; delete l.ui.overridesBy; return l; }));
  // undo / redo: the store history (Ctrl+Z / Ctrl+Shift+Z are handled by the shell's command keys)
  const undo = props.undo || (() => M.undo());
  const redo = props.redo || (() => M.redo());
  const canUndo = props.canUndo ?? M.canUndo;
  const canRedo = props.canRedo ?? M.canRedo;
  return <UIEditorPanel lang={props.lang || getLang()} active={props.active !== false} level={level} themes={themes} commit={commit} saveTheme={saveTheme} applyTheme={applyTheme} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo} />;
}

export { UIEditorPanel };
