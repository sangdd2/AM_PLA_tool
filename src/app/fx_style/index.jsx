// "Hiệu ứng" (owner FXAUDIO, docs/FX.md): Effects panel of the airport for non-devs. Edits level.fx (preset, intensity, size,
// on.<module>, <module>.<key>) through M.commit (undo/redo, variant merge-patch, autosave). The live preview is the real
// playable (createPlayable = the exported ad's code path, bot plays); a change is applied to the running preview at once
// through its fx instance (root.__fx.set), without restarting the sim. "Xem thử" buttons fire one effect (view only).
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore, VariantChip } from '../ui.jsx';
import { getLang } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { assets, loadAssetsOnce } from '../assets.js';
import { previewAudioOptions } from '../v2.js';
import { createPlayable } from '../../runtime/index.js';
import { FX_MODULES, FX_PRESETS, FX_PRESET_IDS, FX_DEFAULT_PRESET, FX_TOP, HIDDEN_KEYS, resolveFx } from '../../runtime/fx_airport/settings.js';
import './fx_style.css';

const tx = (vi, en) => (getLang() === 'en' ? en : vi);
const lx = (o) => (o ? (getLang() === 'en' ? o.en : o.vi) || o.vi || '' : '');
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

// path: 'preset' | 'intensity' | 'size' | 'on.<module>' | '<module>.<key>'; value undefined = reset (remove the override)
export function setFxField(path, value, detail = path) {
  return M.commit(value === undefined ? 'fx2.reset' : 'fx2.set', (l) => {
    l.fx = isObj(l.fx) ? JSON.parse(JSON.stringify(l.fx)) : {};
    const keys = path.split('.');
    let o = l.fx;
    for (let i = 0; i < keys.length - 1; i++) { if (!isObj(o[keys[i]])) o[keys[i]] = {}; o = o[keys[i]]; }
    const last = keys[keys.length - 1];
    if (value === undefined) delete o[last]; else o[last] = value;
    for (const k of Object.keys(l.fx)) if (isObj(l.fx[k]) && !Object.keys(l.fx[k]).length) delete l.fx[k];
    if (!Object.keys(l.fx).length) delete l.fx;
    return l;
  }, { key: (value === undefined ? 'fxr:' : 'fx:') + path + ':' + M.editTarget, detail });
}
// a preset replaces the per-effect overrides (that is what "choose a style" means to a non-dev); intensity / size stay
function choosePreset(id) {
  return M.commit('fx2.set', (l) => {
    const f = isObj(l.fx) ? l.fx : {};
    l.fx = { preset: id, ...(f.intensity != null ? { intensity: f.intensity } : {}), ...(f.size != null ? { size: f.size } : {}) };
    return l;
  }, { key: 'fxp:' + M.editTarget, detail: lx(FX_PRESETS[id].label) });
}

// ---- live preview -----------------------------------------------------------------------------------------------------
const PV = { p: null, host: null };
const fxOf = () => (PV.host && PV.host.firstChild && PV.host.firstChild.__fx) || null;
export const fxPanelApi = { get playable() { return PV.p; }, get fx() { return fxOf(); }, fire: (kind) => (fxOf() ? fxOf().preview(kind) : false) };
if (typeof window !== 'undefined') window.__fxPanel = fxPanelApi;

function Preview({ orient }) {
  const host = useRef(null);
  const W = orient === 'landscape' ? 844 : 390, H = orient === 'landscape' ? 390 : 844, k = orient === 'landscape' ? 0.38 : 0.44;
  useEffect(() => {
    let alive = true, unsub = null, last = null;
    loadAssetsOnce().then(() => {
      if (!alive || !host.current) return;
      const p = createPlayable({ container: host.current, level: M.level, bank: assets.bank, env: assets.env,
        options: { orientation: orient, autoplayBot: true, seed: 1, width: W, height: H, ...previewAudioOptions(M.level) } });
      PV.p = p; PV.host = host.current; last = M.level;
      p.start();
      unsub = M.subscribe(() => {
        if (M.level === last) return;
        const prevFx = last && last.fx;
        last = M.level;
        if (JSON.stringify(prevFx) !== JSON.stringify(M.level.fx) && fxOf()) fxOf().set(M.level.fx); // live: no sim restart
      });
    });
    return () => { alive = false; if (unsub) unsub(); if (PV.p) { PV.p.destroy(); PV.p = null; PV.host = null; } };
  }, [orient]);
  return (
    <div class="fx-phone" style={{ width: W * k + 'px', height: H * k + 'px' }}>
      <div ref={host} class="fx-phone-in" data-fx-preview style={{ width: W + 'px', height: H + 'px', transform: `scale(${k})` }} />
    </div>
  );
}
const TRY = [
  ['coins', 'Xu bay về ví', 'Coins to wallet', 'coinBurst'], ['combo', 'Combo x3', 'Combo x3', 'extra'], ['fuel', 'Đổ xăng', 'Refuel', 'fuelStream'],
  ['unlock', 'Mở khóa', 'Unlock', 'unlockReveal'], ['takeoff', 'Cất cánh', 'Take-off', 'takeoff'], ['park', 'Máy bay đỗ', 'Plane parks', 'extra'],
  ['board', 'Khách lên', 'Boarding', 'boardHop'], ['goal', 'Ăn mừng', 'Celebrate', 'celebration'],
];

// ---- rows -------------------------------------------------------------------------------------------------------------
function Marks({ path, level, base }) {
  const ov = !!M.activeVariant && JSON.stringify(get(level, path)) !== JSON.stringify(get(base, path));
  return ov ? <span class="fx-ov" title={tx('Ghi đè trong biến thể', 'Overridden in this variant')}><VariantChip v={M.variant} size={8} /></span> : null;
}
const ResetBtn = ({ path, set, detail }) => (
  <button class="chipbtn" disabled={!set} data-fx-reset={path} title={tx('Về giá trị của kiểu', 'Back to the preset value')}
    onClick={() => setFxField(path, undefined, detail)}><Icon name="reset" size={12} /></button>
);
function Row({ path, def, value, set, level, base }) {
  const label = lx(def.label), d = def.value;
  let input;
  if (typeof d === 'boolean') input = <label class="switch"><input type="checkbox" checked={!!value} data-fx-bool={path} aria-label={label} onChange={(e) => setFxField(path, e.currentTarget.checked, label)} /><i /></label>;
  else if (typeof d === 'string') input = <input type="color" value={value} data-fx-color={path} aria-label={label} onInput={(e) => setFxField(path, e.currentTarget.value, label)} />;
  else input = (
    <span class="fx-num">
      <input type="range" min={def.min} max={def.max} step={def.step} value={value} aria-label={label} data-fx-range={path} onInput={(e) => setFxField(path, Number(e.currentTarget.value), label)} />
      <input type="number" min={def.min} max={def.max} step={def.step} value={value} aria-label={label} data-fx-num={path}
        onChange={(e) => { const n = Number(e.currentTarget.value); if (e.currentTarget.value !== '' && Number.isFinite(n)) setFxField(path, Math.min(def.max, Math.max(def.min, n)), label); }} />
    </span>
  );
  return (
    <div class={'fx-row' + (set ? ' set' : '')} data-fx={path}>
      <label class="fx-l" title={label}>{label}<Marks path={'fx.' + path} level={level} base={base} /></label>
      {input}
      <ResetBtn path={path} set={set} detail={label} />
    </div>
  );
}

export function FxStyleWorkspace() {
  useStore();
  const [open, setOpen] = useState('coinBurst');
  const [orient, setOrient] = useState('portrait');
  const level = M.level, base = M.baseLevel;
  if (!level) return null;
  const fx = isObj(level.fx) ? level.fx : {};
  const R = resolveFx(fx);
  return (
    <div class="fxp" data-fx-panel>
      <div class="fxp-main scroll">
        <div class="ws-head"><div>
          <h2>{tx('Hiệu ứng', 'Effects')}</h2>
          <p class="muted">{tx('Chỉ đổi hình ảnh, không đổi luật chơi hay nhịp độ. Lưu trong level, quảng cáo xuất ra chạy y hệt bản xem trước.',
            'Visuals only: rules and timing stay the same. Saved in the level; the exported ad plays exactly the preview.')}
          {M.activeVariant ? ' ' + tx('Đang sửa biến thể', 'Editing variant') + ' ' + M.variant.name + '.' : ''}</p>
        </div></div>
        <section class="card" data-fx-card="preset">
          <h3><Icon name="preview" />{tx('Phong cách', 'Style')}<Marks path={`fx.${'preset'}`} level={level} base={base} /></h3>
          <div class="fx-presets">
            {FX_PRESET_IDS.map((id) => (
              <button key={id} class={'fx-preset' + (R.preset === id ? ' sel' : '')} data-fx-preset={id} onClick={() => choosePreset(id)}>
                <b>{lx(FX_PRESETS[id].label)}</b>{id === FX_DEFAULT_PRESET && <em>{tx('mặc định', 'default')}</em>}
                <small>{lx(FX_PRESETS[id].tip)}</small>
              </button>
            ))}
          </div>
          {Object.entries(FX_TOP).map(([k, def]) => (
            <Row key={k} path={k} def={{ ...def }} value={R[k]} set={fx[k] != null} level={level} base={base} />
          ))}
        </section>
        {FX_MODULES.map((m) => {
          const isOpen = open === m.id, own = isObj(fx[m.id]) ? fx[m.id] : {};
          const hidden = HIDDEN_KEYS[m.id] || [];
          return (
            <section class={'card fx-group' + (isOpen ? ' open' : '')} key={m.id} data-fx-card={m.id}>
              <h3 class="fx-gh">
                <span class={'fx-chev' + (isOpen ? ' open' : '')} onClick={() => setOpen(isOpen ? null : m.id)}><Icon name="chevron" size={14} /></span>
                <span class="fx-gt" onClick={() => setOpen(isOpen ? null : m.id)}>{lx(m.label)}</span>
                <span class="muted small">{Object.keys(own).length || ''}</span>
                <label class="switch" title={tx('Bật / tắt', 'On / off')}><input type="checkbox" checked={R.on[m.id]} data-fx-on={m.id}
                  onChange={(e) => setFxField('on.' + m.id, e.currentTarget.checked, lx(m.label))} /><i /></label>
              </h3>
              {isOpen && Object.entries(m.defaults).filter(([k]) => !hidden.includes(k)).map(([k, def]) => (
                <Row key={k} path={m.id + '.' + k} def={def} value={R.p[m.id][k]} set={own[k] !== undefined} level={level} base={base} />
              ))}
            </section>
          );
        })}
      </div>
      <aside class="fxp-side scroll">
        <div class="fx-orient">
          <button class={'btn sm' + (orient === 'portrait' ? ' on' : '')} onClick={() => setOrient('portrait')}>{tx('Dọc', 'Portrait')}</button>
          <button class={'btn sm' + (orient === 'landscape' ? ' on' : '')} onClick={() => setOrient('landscape')}>{tx('Ngang', 'Landscape')}</button>
        </div>
        <Preview orient={orient} key={orient} />
        <div class="fx-try">
          {TRY.map(([kind, vi, en, mod]) => (
            <button key={kind} class="btn sm" data-fx-try={kind} disabled={!R.on[mod]} onClick={() => fxPanelApi.fire(kind)}><Icon name="play" size={12} />{tx(vi, en)}</button>
          ))}
        </div>
        <p class="muted small">{tx('Xem trước chạy đúng mã của quảng cáo (bot tự chơi). Bấm vào khung một lần để bật âm thanh.',
          'The preview runs the ad\'s own code (the bot plays). Click it once to enable sound.')}</p>
      </aside>
    </div>
  );
}
