// Command registry: palette (Ctrl+K), shortcut sheet (?) and the global key handler use the same list.
import { M } from './store.js';
import { getLang, setLang } from './i18n.js';

export function downloadBlob(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const safeName = (s) => String(s || 'project').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'project';

export function exportProjectFile() {
  if (!M.project) return;
  downloadBlob(`${safeName(M.project.name)}.lcproj.json`, M.exportProjectText(), 'application/json');
  M.toast('ok', 'io.projectExported');
}
export function openFilePicker() { const el = document.getElementById('lcs-open-file'); if (el) el.click(); }
export function setLangTo(next) {
  setLang(next);
  document.documentElement.lang = getLang();
  M.emit();
}
export function toggleLang() { setLangTo(getLang() === 'vi' ? 'en' : 'vi'); }

const inProject = () => !!M.project && M.screen !== 'start';
const ws = (id) => () => M.setWorkspace(id);
// keys: display string; match(e) for the global handler (null = palette only)
export const COMMANDS = [
  { id: 'ws.scene', label: 'ws.scene', group: 'ws', keys: 'Alt+1', run: ws('scene'), when: inProject },
  { id: 'ws.gameplay', label: 'ws.gameplay', group: 'ws', keys: 'Alt+2', run: ws('gameplay'), when: inProject },
  { id: 'ws.ui', label: 'ws.ui', group: 'ws', keys: 'Alt+3', run: ws('ui'), when: inProject },
  { id: 'ws.timeline', label: 'ws.timeline', group: 'ws', keys: 'Alt+4', run: ws('timeline'), when: inProject },
  { id: 'ws.preview', label: 'ws.preview', group: 'ws', keys: 'Alt+5', run: ws('preview'), when: inProject },
  { id: 'ws.variants', label: 'ws.variants', group: 'ws', keys: 'Alt+6', run: ws('variants'), when: inProject },
  { id: 'ws.publish', label: 'ws.publish', group: 'ws', keys: 'Alt+7', run: ws('publish'), when: inProject },
  { id: 'edit.undo', label: 'top.undo', group: 'edit', keys: 'Ctrl+Z', run: () => M.undo(), when: () => M.canUndo },
  { id: 'edit.redo', label: 'top.redo', group: 'edit', keys: 'Ctrl+Shift+Z / Ctrl+Y', run: () => M.redo(), when: () => M.canRedo },
  { id: 'file.save', label: 'cmd.save', group: 'file', keys: 'Ctrl+S', run: () => M.flush().then(() => M.toast('ok', 'save.saved')), when: inProject },
  { id: 'file.exportProject', label: 'cmd.exportProject', group: 'file', keys: 'Ctrl+Shift+S', run: exportProjectFile, when: inProject },
  { id: 'file.open', label: 'cmd.openFile', group: 'file', keys: 'Ctrl+O', run: openFilePicker },
  { id: 'file.home', label: 'cmd.home', group: 'file', keys: '', run: () => M.closeProject(), when: inProject },
  { id: 'file.new', label: 'cmd.newProject', group: 'file', keys: '', run: () => M.closeProject() },
  { id: 'variant.new', label: 'var.new', group: 'variant', keys: '', run: () => M.createVariant(), when: inProject },
  { id: 'variant.base', label: 'var.editBase', group: 'variant', keys: '', run: () => M.setVariant(null), when: () => !!M.activeVariant },
  { id: 'preview.play', label: 'cmd.preview', group: 'ws', keys: 'Ctrl+Enter', run: ws('preview'), when: inProject },
  { id: 'publish.export', label: 'cmd.export', group: 'ws', keys: 'Ctrl+E', run: ws('publish'), when: inProject },
  { id: 'tool.select', label: 'tool.select', group: 'scene', keys: '1', run: () => M.setTool('select'), when: () => inProject() && M.workspace === 'scene' },
  { id: 'tool.route', label: 'tool.route', group: 'scene', keys: '2', run: () => M.setTool('route'), when: () => inProject() && M.workspace === 'scene' },
  { id: 'tool.move', label: 'tool.move', group: 'scene', keys: '3', run: () => M.setTool('move'), when: () => inProject() && M.workspace === 'scene' },
  { id: 'vp.fit', label: 'vp.fit', group: 'scene', keys: '', run: () => window.__vp && window.__vp.fit(), when: () => !!window.__vp },
  { id: 'vp.topdown', label: 'vp.topdown', group: 'scene', keys: '', run: () => window.__vp && window.__vp.topDown(), when: () => !!window.__vp },
  { id: 'vp.persp', label: 'vp.persp', group: 'scene', keys: '', run: () => window.__vp && window.__vp.perspective(), when: () => !!window.__vp },
  { id: 'vp.frame', label: 'vp.frame', group: 'scene', keys: '', run: () => M.setUi({ frame: !M.ui.frame }), when: inProject },
  { id: 'ui.lang', label: 'top.lang', group: 'app', keys: '', run: toggleLang },
  { id: 'ui.shortcuts', label: 'cmd.shortcuts', group: 'app', keys: '?', run: () => M.setUi({ shortcuts: true }) },
  { id: 'ui.palette', label: 'top.palette', group: 'app', keys: 'Ctrl+K', run: () => M.setUi({ palette: true }) },
];

export const GROUP_KEY = { ws: 'cmdg.ws', edit: 'cmdg.edit', file: 'cmdg.file', variant: 'cmdg.variant', scene: 'cmdg.scene', app: 'cmdg.app' };

export function runCommand(id) {
  const c = COMMANDS.find((x) => x.id === id);
  if (c && (!c.when || c.when())) { c.run(); return true; }
  return false;
}

// Global keyboard handler. Returns true when handled.
export function handleKey(e) {
  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  const typing = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
  const go = (id) => { e.preventDefault(); runCommand(id); return true; };
  if (mod && k === 'k') { e.preventDefault(); M.setUi({ palette: !M.ui.palette }); return true; }
  if (mod && k === 's') return go(e.shiftKey ? 'file.exportProject' : 'file.save');
  if (mod && k === 'o') return go('file.open');
  if (mod && k === 'e') return go('publish.export');
  if (mod && k === 'enter') return go('preview.play');
  if (mod && k === 'z' && !typing) return go(e.shiftKey ? 'edit.redo' : 'edit.undo');
  if (mod && k === 'y' && !typing) return go('edit.redo');
  if (e.altKey && /^[1-7]$/.test(e.key) && M.project) { e.preventDefault(); M.setWorkspace(M.workspaces[Number(e.key) - 1]); return true; }
  if (typing || mod || e.altKey) return false;
  if (e.key === '?') { M.setUi({ shortcuts: !M.ui.shortcuts }); return true; }
  if (k === 'escape') {
    if (M.ui.palette || M.ui.shortcuts || M.ui.menu) { M.setUi({ palette: false, shortcuts: false, menu: null }); return true; }
    M.setSel(null);
    return true;
  }
  return false;
}
