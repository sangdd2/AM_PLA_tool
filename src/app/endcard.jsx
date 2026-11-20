// End card & CTA settings + network tracking viewer (owner EDITOR, docs/EDITOR.md). Shown in the Publish tab.
//   level.config.ad.endCard {afterSeconds, afterTaps, tap:'card'|'button'}  (src/runtime/sequence_rules.js endCardRules)
//   CTA text -> level.ui.strings.cta (+ config.ad.ctaText); colour / text colour / pulse -> level.ui.overrides.components.cta
//   (the theme's CTA, used by the in-game CTA and the end card button: src/ui theme cta / endcard cta part).
import { M } from './store.js';
import { t } from './ui.jsx';
import { Icon } from './icons.jsx';
import { endCardRules } from '../runtime/sequence_rules.js';

const ctaOv = (l) => (((l.ui || {}).overrides || {}).components || {}).cta || {};
// one undo step: the theme CTA (src/ui in-game CTA) + config.ad.endCard (the UI document's end card button, sequence layer)
function setCta(label, patch, ecPatch) {
  M.commit(label, (l) => {
    if (ecPatch) { l.config = { ...(l.config || {}) }; l.config.ad = { ...(l.config.ad || {}) }; l.config.ad.endCard = { ...(l.config.ad.endCard || {}), ...ecPatch }; }
    l.ui = { ...(l.ui || {}) };
    const ov = { ...(l.ui.overrides || {}) };
    const comps = { ...(ov.components || {}) };
    comps.cta = patch({ ...(comps.cta || {}) });
    ov.components = comps;
    l.ui.overrides = ov;
  }, { key: label });
}
const setEc = (k, v) => M.commit('ec.' + k, (l) => { l.config = { ...(l.config || {}) }; l.config.ad = { ...(l.config.ad || {}) }; l.config.ad.endCard = { ...(l.config.ad.endCard || {}), [k]: v }; }, { key: 'ec.' + k });
const setText = (v) => M.commit('ec.ctaText', (l) => { l.config = { ...(l.config || {}), ad: { ...((l.config || {}).ad || {}), ctaText: v } }; l.ui = { ...(l.ui || {}), strings: { ...((l.ui || {}).strings || {}), cta: v } }; }, { key: 'ec.ctaText' });

export function EndCardSection() {
  const l = M.level;
  const ec = endCardRules(l);
  const ov = ctaOv(l);
  const bg = ov.bg && ov.bg.type === 'color' ? ov.bg.color : '';
  const fg = (ov.font && ov.font.color) || '#ffffff';
  const pulse = !(ov.anim && ov.anim.idle === 'none');
  const text = (l.ui && l.ui.strings && l.ui.strings.cta) || (l.config && l.config.ad && l.config.ad.ctaText) || 'Chơi ngay';
  const tl = (l.params && +l.params.timeLimit) || 0;
  const name = (((l.config || {}).ad || {}).endCard || {}).name || '';
  return (
    <section class="card" data-endcard-card id="np-endcard">
      <h3><Icon name="flag" />{t('ec.title')}<span class="muted small"> · {M.variant ? t('pub.adForVariant', { name: M.variant.name }) : t('pub.adForBase')}</span></h3>
      <p class="muted small">{t('ec.when')}</p>
      <ul class="small ec-when">
        <li><Icon name="check" size={12} /> {t('ec.onGoal')}</li>
        <li><Icon name="check" size={12} /> {t('ec.onFail')} {tl > 0 ? <b>({tl} s)</b> : <em class="muted">({t('ec.noLimit')})</em>}</li>
      </ul>
      <div class="form2">
        <label class="fx"><span class="fx-l">{t('ec.timeLimit')}</span><input type="number" min="0" step="1" value={tl} data-ec="timeLimit" onChange={(e) => { const n = Math.max(0, Number(e.currentTarget.value) || 0); M.commit('ec.timeLimit', (lv) => { lv.params = { ...(lv.params || {}), timeLimit: n }; }, { key: 'ec.timeLimit' }); }} /><em class="fx-u">s · 0 = {t('ec.off')}</em></label>
        <label class="fx"><span class="fx-l">{t('ec.afterSeconds')}</span><input type="number" min="0" step="1" value={ec.afterSeconds} data-ec="afterSeconds" onChange={(e) => setEc('afterSeconds', Math.max(0, Number(e.currentTarget.value) || 0))} /><em class="fx-u">s · 0 = {t('ec.off')}</em></label>
        <label class="fx"><span class="fx-l">{t('ec.afterTaps')}</span><input type="number" min="0" step="1" value={ec.afterTaps} data-ec="afterTaps" onChange={(e) => setEc('afterTaps', Math.max(0, Math.round(Number(e.currentTarget.value) || 0)))} /><em class="fx-u">0 = {t('ec.off')}</em></label>
      </div>
      <h4 class="nav-h">{t('ec.tapMode')}</h4>
      <div class="seg full" role="group" aria-label={t('ec.tapMode')}>
        <button class={ec.tap === 'card' ? 'on' : ''} data-ec-tap="card" onClick={() => setEc('tap', 'card')}>{t('ec.tap.card')}</button>
        <button class={ec.tap === 'button' ? 'on' : ''} data-ec-tap="button" onClick={() => setEc('tap', 'button')}>{t('ec.tap.button')}</button>
      </div>
      <h4 class="nav-h">{t('ec.game')}</h4>
      <div class="form2">
        <label class="fx"><span class="fx-l">{t('ec.name')}</span><input type="text" value={name} placeholder="Airport Tycoon" data-ec="name" onChange={(e) => setEc('name', e.currentTarget.value.trim())} /></label>
      </div>
      <p class="muted small">{t('ec.imgHint')}</p>
      <h4 class="nav-h">{t('ec.button')}</h4>
      <div class="form2">
        <label class="fx"><span class="fx-l">{t('pub.cta')}</span><input type="text" value={text} data-ec="ctaText" onChange={(e) => setText(e.currentTarget.value)} /></label>
        <label class="fx"><span class="fx-l">{t('ec.color')}</span><input type="color" value={bg || '#34c759'} data-ec="color" onInput={(e) => { const v = e.currentTarget.value; setCta('ec.color', (c) => ({ ...c, bg: { type: 'color', color: v } }), { color: v }); }} />
          {bg && <button class="lnk small" onClick={() => setCta('ec.color', (c) => { const n = { ...c }; delete n.bg; return n; }, { color: null })}>{t('ec.useImage')}</button>}</label>
        <label class="fx"><span class="fx-l">{t('ec.textColor')}</span><input type="color" value={fg} data-ec="textColor" onInput={(e) => { const v = e.currentTarget.value; setCta('ec.textColor', (c) => ({ ...c, font: { ...(c.font || {}), color: v } }), { textColor: v }); }} /></label>
        <label class="fx fx-c"><input type="checkbox" checked={pulse} data-ec="pulse" onChange={(e) => { const on = e.currentTarget.checked; setCta('ec.pulse', (c) => ({ ...c, anim: { ...(c.anim || {}), idle: on ? 'pulse' : 'none' } }), { pulse: on }); }} /><span class="fx-l">{t('ec.pulse')}</span></label>
      </div>
      <div class="ec-prev"><span class="muted small">{t('ec.preview')}</span><button class={'ec-btn' + (pulse ? ' pulse' : '')} style={{ background: bg || 'linear-gradient(#6fdc4a,#2fa52a)', color: fg }} tabIndex={-1}>{text}</button></div>
    </section>
  );
}

// network -> what each tracking event calls in the exported ad (src/playable/adapters/*: track / end / open)
const AL = { game_start: 'DISPLAYED', first_interaction: 'CHALLENGE_STARTED', tutorial_step: 'CHALLENGE_PASS_25/50/75', goal: 'SOLVED / FAILED', endcard: 'ENDCARD_SHOWN', cta_click: 'CTA_CLICKED' };
export const TRACK_MAP = {
  generic: { cta: 'window.open(url)', events: {} },
  applovin: { cta: 'mraid.open(url)', events: Object.fromEntries(Object.entries(AL).map(([k, v]) => [k, 'ALPlayableAnalytics.trackEvent("' + v + '")'])) },
  unity: { cta: 'mraid.open(url)', events: {} },
  mintegral: { cta: 'window.install()', events: { endcard: 'window.gameEnd()', end: 'window.gameEnd()' } },
  google: { cta: 'ExitApi.exit()', events: {} },
  ironsource: { cta: 'dapi.openStoreUrl() / mraid.open(url)', events: {} },
  facebook: { cta: 'FbPlayableAd.onCTAClick()', events: {} },
  tiktok: { cta: 'window.openAppStore()', events: {} },
  vungle: { cta: "parent.postMessage('download','*')", events: { endcard: "parent.postMessage('complete','*')", end: "parent.postMessage('complete','*')" } },
};
export const TRACK_NAMES = ['game_start', 'first_interaction', 'tutorial_step', 'tutorial_done', 'unlock', 'goal', 'endcard', 'cta_click', 'end'];

export function TrackingSection({ net, log, onClear }) {
  const m = TRACK_MAP[net] || TRACK_MAP.generic;
  return (
    <section class="card" data-tracking-card>
      <h3><Icon name="history" />{t('tr.title')}<span class="grow" />{log.length > 0 && <button class="lnk small" onClick={onClear}>{t('np.clear')}</button>}</h3>
      <p class="muted small">{t('tr.sub', { net: net || 'generic' })}</p>
      <table class="trk-map" data-track-map>
        <thead><tr><th>{t('tr.event')}</th><th>{t('tr.call')}</th></tr></thead>
        <tbody>
          {TRACK_NAMES.map((n) => <tr key={n}><td>{t('tr.ev.' + n)}</td><td><code>{(n === 'cta_click' ? m.cta : m.events[n]) || t('tr.logOnly')}</code></td></tr>)}
        </tbody>
      </table>
      <h4 class="nav-h">{t('tr.live')}</h4>
      {log.length ? (
        <ol class="trk" data-track-live>{log.map((x, k) => <li key={k}><code>{x.name}</code><span class="muted">{x.sdk ? '✓ SDK · ' : ''}{x.arg}</span></li>)}</ol>
      ) : <p class="muted small">{t('tr.none')}</p>}
    </section>
  );
}
