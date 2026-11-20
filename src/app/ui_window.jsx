// UI window: the theme editor of the built-in HUD parts (src/app/ui_editor: wait hint, toasts, unlock / truck buttons, in-game CTA).
// The Map4 UI document editor (src/app/ui_doc, studio-ui/1: HUD, end card, world bubbles) is no longer reachable from the dock;
// its source, the doc data and the runtime that renders it stay (the game still draws them).
import { UIEditorWorkspace } from './v2.js';
import { BuiltinUI } from './ui_builtin.jsx';
import './ui_window.css';

const Editor = UIEditorWorkspace || BuiltinUI;

export function UiWindow() {
  return (
    <div class="uw-root" style={{ flexDirection: 'column' }}>
      <div class="uw-edit" style={{ flex: '1 1 auto' }}><Editor active /></div>
    </div>
  );
}
