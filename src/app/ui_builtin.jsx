// Built-in UI workspace: HUD layout in a phone frame (drag elements, scale, hide) per orientation, plus the ad texts.
// Used until UI's src/app/ui_editor/index.js (UIEditorWorkspace: themes, components, states) exists.
import { M } from './store.js';
import { useStore, t, TextField } from './ui.jsx';
import { Icon } from './icons.jsx';
import { HudFrame, HudEl, hudLabel } from './panels.jsx';
import { HUD_ELEMENTS, ORIENTATIONS } from './ops.js';
import { defaultLevel } from '../shared/index.js';

export function BuiltinUI() {
  useStore();
  const o = M.orientation;
  const lay = M.level.view.layouts[o];
  const sel = M.ui.hudSel;
  return (
    <div class="ws-3 ws-ui">
      <nav class="side-nav">
        <h4 class="nav-h">{t('ui.elements')}</h4>
        {HUD_ELEMENTS.filter((id) => lay.hud[id]).map((id) => (
          <button key={id} class={'nav-i' + (sel === id ? ' on' : '') + (lay.hud[id].visible === false ? ' dim' : '')} onClick={() => M.setUi({ hudSel: id })}>
            <Icon name={lay.hud[id].visible === false ? 'x' : 'ui'} /><span>{hudLabel(id)}</span>
          </button>
        ))}
      </nav>
      <div class="ws-center ui-stage">
        <div class="ui-bar">
          <div class="seg" role="group" aria-label={t('view.orientation')}>
            {ORIENTATIONS.map((x) => <button key={x} class={o === x ? 'on' : ''} onClick={() => M.setOrientation(x)}>{t('view.' + x)}</button>)}
          </div>
          <span class="grow" />
          <button class="btn" onClick={() => M.commit('view.reset', (l) => { l.view.layouts[o].hud = defaultLevel().view.layouts[o].hud; })}><Icon name="reset" /><span>{t('view.reset')}</span></button>
        </div>
        <div class={'ui-frame ' + o}><HudFrame o={o} hud={lay.hud} /></div>
        <p class="muted small center">{t('view.hudHint')}</p>
      </div>
      <aside class="ws-right scroll">
        <div class="note"><Icon name="info" size={14} /><span>{t('ui.builtinNote')}</span></div>
        {sel && lay.hud[sel] ? <HudEl o={o} id={sel} el={lay.hud[sel]} /> : <div class="empty small"><Icon name="ui" size={22} /><p>{t('ui.pick')}</p></div>}
        <section class="card">
          <h3><Icon name="edit" />{t('ui.texts')}</h3>
          <TextField path="config.ad.ctaText" label={t('pub.cta')} />
        </section>
      </aside>
    </div>
  );
}
