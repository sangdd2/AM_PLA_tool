// Dock panels of OPTIMIZE: "Tối ưu" (bottom tab) and "Model Lab" (floating window, opened from the Tối ưu tab / the tour).
// Called from src/app/shell_dock.jsx registerAll(), so titles follow the studio language.
import { registerPanel } from '../dock/index.js';
import { Icon } from '../icons.jsx';
import { OptimizeWorkspace } from './index.jsx';
import { ModelLabWorkspace } from '../model_lab/index.jsx';
import { tx } from './ui_util.jsx';
import './tour.jsx'; // onboarding tour root (self-mounted)

export function registerOptimizePanels() {
  registerPanel({ id: 'optimize', title: tx('Tối ưu', 'Optimise'), icon: <Icon name="rocket" size={13} />, defaultZone: 'bottom',
    render: () => <div class="dk-ws" data-workspace="optimize"><OptimizeWorkspace /></div> });
  registerPanel({ id: 'modellab', title: 'Model Lab', icon: <Icon name="scene" size={13} />, defaultZone: 'closed',
    render: () => <div class="dk-ws" data-workspace="modellab"><ModelLabWorkspace /></div> });
}
