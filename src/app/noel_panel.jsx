// "Chủ đề Noel" panel: Noel theme (map2noel) + Intro / Outro / CTA. Reads/writes the existing level fields through M.commit
// (undo, variants, live Preview) with the pure edits of src/shared/noel_ops.js. Layout follows the Gameplay tab (.card + .fr rows).
import { M } from './store.js';
import { useStore } from './ui.jsx';
import { tx } from './optimize/ui_util.jsx';
import { presetRegistry, resolvePreset, handoverOf, textOf } from '../shared/introoutro.js';
import { setNoel, hasSign, setSign, setCta, setActivePreset, setIntroTitle } from '../shared/noel_ops.js';
import { NOEL_ID } from '../shared/map2_noel.js';

const PRESETS = ['fun', 'fun2', 'fun3', 'airport'];
const commit = (label, fn) => M.commit(label, (l) => fn(l), { key: label, detail: label });
function Row({ label, tip, children }) {
  return <div class="fr" title={tip}><label class="fr-l">{label}</label><div style="display:flex;gap:8px;align-items:center;grid-column:2/5">{children}</div></div>;
}
const Switch = ({ on, set, id }) => <label class="switch"><input type="checkbox" data-noel={id} checked={!!on} onChange={(e) => set(e.currentTarget.checked)} /><i /></label>;

export function NoelWorkspace() {
  useStore();
  const l = M.level;
  if (!l) return null;
  const n = l.noel || null, on = !!n && n.enabled !== false, part = (k) => !!n && !!n[k] && n[k].enabled !== false;
  const isNoel = M.mapId === NOEL_ID;
  const pid = (l.introOutro && l.introOutro.active) || 'fun3', pr = resolvePreset(l, presetRegistry());
  const ad = (l.config && l.config.ad) || {};
  const title = pr && pr.fx && pr.fx.params && pr.fx.params.texts ? textOf(pr.fx.params.texts.title, 'en') : '';
  const introScenes = pr ? pr.intro.scenes.length : 0, outroScenes = pr ? pr.outro.scenes.length : 0;
  return (
    <div class="gp-wrap" style="padding:12px 16px" data-panel="noel">
      <section class="card" data-group="noel">
        <h3>{tx('Chủ đề Noel', 'Noel theme')}{!isNoel && <small style="font-weight:400;opacity:.7"> {tx('(chọn Inspector > Map > Map_02_Noel để thấy trên map)', '(pick Inspector > Map > Map_02_Noel to see it on the map)')}</small>}</h3>
        <Row label={tx('Bật Noel', 'Noel on')}><Switch id="noel" on={on} set={(v) => commit('noel.on', (x) => setNoel(x, null, 'enabled', v))} /></Row>
        <Row label={tx('Số hạt tuyết', 'Snow particles')} tip="level.noel.snow.count">
          <input type="range" data-noel="snow.count" min="0" max="2000" step="50" value={n && n.snow ? n.snow.count ?? 900 : 900} disabled={!on}
            onInput={(e) => commit('noel.snow', (x) => setNoel(x, 'snow', 'count', +e.currentTarget.value))} />
          <b>{n && n.snow ? n.snow.count ?? 900 : 900}</b>
        </Row>
        <Row label={tx('Ánh sáng ấm', 'Warm light')} tip="level.noel.warm.enabled"><Switch id="warm" on={part('warm')} set={(v) => commit('noel.warm', (x) => setNoel(x, 'warm', 'enabled', v))} /></Row>
        <Row label={tx('Mũ + họa tiết máy bay', 'Plane hat + pattern')} tip="level.noel.planes.enabled (decoratePlane / planePattern)"><Switch id="planes" on={part('planes')} set={(v) => commit('noel.planes', (x) => setNoel(x, 'planes', 'enabled', v))} /></Row>
        <Row label={tx('Biển Merry Christmas', 'Merry Christmas sign')} tip="level.addedNodes noel_sign_1"><Switch id="sign" on={hasSign(l)} set={(v) => commit('noel.sign', (x) => setSign(x, v))} /></Row>
        <Row label={tx('Cây / nhà / nhân viên', 'Trees / houses / workers')}>
          {['trees', 'buildings', 'workers'].map((k) => <label key={k} class="fx fx-c"><input type="checkbox" data-noel={k} checked={part(k)} onChange={(e) => commit('noel.' + k, (x) => setNoel(x, k, 'enabled', e.currentTarget.checked))} /><span class="fx-l" style="min-width:0">{k}</span></label>)}
        </Row>
      </section>
      <section class="card" data-group="intro">
        <h3>{tx('Intro / Outro', 'Intro / Outro')}</h3>
        <Row label={tx('Preset', 'Preset')} tip="level.introOutro.active">
          <select data-noel="preset" value={pid} onChange={(e) => commit('io.active', (x) => setActivePreset(x, e.currentTarget.value))}>
            {PRESETS.map((id) => <option key={id} value={id}>{textOf((presetRegistry()[id] || {}).name, 'vi') || id}</option>)}
          </select>
        </Row>
        <Row label={tx('Tiêu đề Intro', 'Intro title')} tip="preset.fx.params.texts.title">
          <input type="text" data-noel="introTitle" value={title} placeholder="Merry Christmas!" disabled={!(pr && pr.fx)}
            onChange={(e) => commit('io.title', (x) => setIntroTitle(x, e.currentTarget.value))} />
        </Row>
        <Row label={tx('Intro', 'Intro')}><span data-noel="introInfo">{introScenes} {tx('cảnh', 'scenes')} · {tx('vào chơi lúc', 'handover at')} {pr ? handoverOf(pr) : '–'} s</span></Row>
        <Row label={tx('Outro', 'Outro')}><span data-noel="outroInfo">{outroScenes} {tx('cảnh', 'scenes')} · {tx('kết thúc bằng end card + CTA', 'ends with end card + CTA')}</span></Row>
        <Row label=""><button class="btn" onClick={() => M.setWorkspace('introoutro')}>{tx('Mở trình sửa Intro/Outro chi tiết', 'Open the full Intro/Outro editor')}</button></Row>
      </section>
      <section class="card" data-group="cta">
        <h3>CTA</h3>
        <Row label={tx('Văn bản nút', 'Button text')} tip="level.config.ad.ctaText"><input type="text" data-noel="ctaText" value={ad.ctaText || ''} onChange={(e) => commit('cta.text', (x) => setCta(x, 'ctaText', e.currentTarget.value))} /></Row>
        <Row label="URL Android" tip="level.config.ad.storeUrlAndroid"><input type="text" data-noel="storeUrlAndroid" style="width:100%" value={ad.storeUrlAndroid || ''} onChange={(e) => commit('cta.android', (x) => setCta(x, 'storeUrlAndroid', e.currentTarget.value))} /></Row>
        <Row label="URL iOS" tip="level.config.ad.storeUrlIos"><input type="text" data-noel="storeUrlIos" style="width:100%" value={ad.storeUrlIos || ''} onChange={(e) => commit('cta.ios', (x) => setCta(x, 'storeUrlIos', e.currentTarget.value))} /></Row>
        <p class="small" style="opacity:.7">{tx('Thay đổi áp dụng ngay cho Preview và file xuất.', 'Changes apply at once to the Preview and the export.')}</p>
      </section>
    </div>
  );
}
