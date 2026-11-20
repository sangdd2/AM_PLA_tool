// Tab "Tối ưu" (owner OPTIMIZE, docs/OPTIMIZE.md): one-click quality presets, texture / audio tiers, per-network size budget
// measured from REAL exports (exportPlayable / exportNetwork with the optimised sources), before -> after bytes and a live
// preview drawn with the optimised asset bank. Settings live in level.optimize, so each variant keeps its own.
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { exportPlayable } from '../../export/index.js';
import { exportNetwork, listNetworks } from '../../export/networks/index.js';
import { EXTRA_FONTS } from '../../ui/fonts_extra.js';
import { createPlayable } from '../../runtime/index.js';
import { assets } from '../assets.js';
import { previewOptions } from '../audio_lab/studio_audio.js';
import { PRESETS, PRESET_IDS, effectiveOpt, OPT_INDEX } from './opt_core.js';
import { previewBank, exportSources } from './preview_bank.js';
import { tx, fmtB, pct, Help, commitOpt } from './ui_util.jsx';
import { openFloat } from '../dock/index.js';
import './optimize.css';

export const LIMIT_5MB = 5000000;
const PRESET_TXT = {
  light: { vi: 'Nhẹ nhất', en: 'Lightest', dvi: 'Ảnh 256 px, model 50 %, âm thanh 16 kHz. Hợp mạng giới hạn 2 MB.', den: 'Textures 256 px, models 50 %, audio 16 kHz. For 2 MB networks.' },
  balanced: { vi: 'Cân bằng', en: 'Balanced', dvi: 'Ảnh 512 px, model 75 % (nhân viên giữ nguyên), âm thanh 22 kHz.', den: 'Textures 512 px, models 75 % (worker kept), audio 22 kHz.' },
  best: { vi: 'Đẹp nhất', en: 'Best', dvi: 'Giữ nguyên file gốc: đẹp nhất, nặng nhất.', den: 'Original files: best look, biggest file.' },
};
const TIER_TXT = { light: ['Nhẹ', 'Light'], balanced: ['Vừa', 'Medium'], orig: ['Gốc', 'Original'] };
const TEX_HINT = { light: '256 px · WebP 60', balanced: '512 px · WebP 80', orig: '1024 px' };
const AUD_HINT = { light: '16 kHz · 24 kbps', balanced: '22 kHz · 32 kbps', orig: '22 kHz · 40 kbps' };
export const CATS = [
  ['models', 'Model 3D', '3D models', '#46e6ff'], ['textures', 'Ảnh', 'Images', '#7c6bff'], ['audio', 'Âm thanh', 'Audio', '#ffb41f'],
  ['fonts', 'Phông chữ', 'Fonts', '#ff8ad8'], ['code', 'Mã + dữ liệu cảnh', 'Code + scene data', '#566380'],
];

/** Page bytes of a generic export split into the five budget categories. */
export function categoriesOf(report) {
  const sb = report.sizeBreakdown;
  const fonts = (report.uiFonts || []).reduce((a, id) => a + JSON.stringify(EXTRA_FONTS[id] || '').length, 0);
  return { models: sb.packModels, textures: sb.packTextures + Math.max(0, sb.ui - fonts), audio: sb.audio, fonts,
    code: sb.runtime + sb.boot + sb.shell + sb.env + sb.level + sb.packIndexAndMaterials, total: sb.total };
}
const withOpt = (level, opt) => ({ ...level, optimize: opt });

// one generic export -> categories (throws ExportError on refusal)
function measureGeneric(level) {
  const src = exportSources(level);
  const r = exportPlayable(M.project, { variantId: M.activeVariant || null, network: 'generic', force: true, ...src });
  return categoriesOf(r.report);
}

function useMeasure() {
  const [m, setM] = useState({ sig: '', presets: {}, cur: null, orig: null, nets: {}, busy: false, err: '' });
  const token = useRef(0);
  const level = M.level;
  const sig = JSON.stringify([M.activeVariant, effectiveOpt(level), level.audio || null, level.ui || null]);
  useEffect(() => {
    const my = ++token.current;
    const steps = [];
    const out = { sig, presets: {}, cur: null, orig: null, nets: {}, busy: true, err: '' };
    steps.push(() => { out.cur = measureGeneric(level); });
    steps.push(() => { out.orig = measureGeneric(withOpt(level, { preset: 'best' })); });
    for (const p of PRESET_IDS) steps.push(() => { out.presets[p] = p === 'best' ? out.orig : measureGeneric(withOpt(level, { preset: p })); });
    const src = exportSources(level);
    for (const n of listNetworks()) steps.push(() => {
      const x = exportNetwork(M.project, { variantId: M.activeVariant || null, network: n.id, force: true, ...src });
      out.nets[n.id] = { bytes: x.report.sizeBytes, limit: x.report.limitBytes, basis: x.report.limitBasis, advisory: n.advisoryBytes, name: n.name };
    });
    let i = 0;
    const run = () => {
      if (my !== token.current) return;
      try { steps[i](); } catch (e) { out.err = String((e && e.message) || e); }
      i++;
      setM({ ...out, busy: i < steps.length });
      if (i < steps.length) setTimeout(run, 0);
    };
    const t = setTimeout(run, 350); // debounce slider drags
    return () => clearTimeout(t);
  }, [sig]);
  return m;
}

function StackBar({ cats, scale, label, testid }) {
  return (
    <div class="op-sbar" data-testid={testid}>
      <span class="op-sbar-l">{label}</span>
      <div class="op-sbar-b">
        {cats && CATS.map(([k, , , c]) => <i key={k} style={{ width: (cats[k] / scale) * 100 + '%', background: c }} title={`${k}: ${fmtB(cats[k])}`} />)}
        <b class="op-lim" style={{ left: (2e6 / scale) * 100 + '%' }} title="2 MB" />
      </div>
      <span class="op-sbar-v mono">{cats ? fmtB(cats.total) : '…'}</span>
    </div>
  );
}

function Budget({ m }) {
  const scale = LIMIT_5MB;
  const nets = Object.entries(m.nets);
  return (
    <section class="op-card op-budget">
      <div class="op-card-h"><h3>{tx('Dung lượng', 'Size budget')}</h3>
        <Help vi="Số đo thật: Studio xuất thử quảng cáo với cài đặt hiện tại rồi đếm byte. Vạch dọc là giới hạn 2 MB (Meta HTML); thanh đầy = 5 MB." en="Real numbers: the studio runs an export with the current settings and counts bytes. The tick is the 2 MB (Meta HTML) limit; a full bar = 5 MB." />
        <span class="grow" />{m.busy && <span class="op-busy small">{tx('Đang đo…', 'Measuring…')}</span>}
      </div>
      <StackBar cats={m.orig} scale={scale} label={tx('Gốc', 'Original')} testid="op-bar-orig" />
      <StackBar cats={m.cur} scale={scale} label={tx('Hiện tại', 'Current')} testid="op-bar-cur" />
      <div class="op-legend">
        {CATS.map(([k, vi, en, c]) => (
          <span key={k} data-cat={k}><i style={{ background: c }} />{tx(vi, en)} <b class="mono">{m.cur ? fmtB(m.cur[k]) : '…'}</b>
            {m.orig && m.cur && m.orig[k] !== m.cur[k] && <em class="good mono"> −{fmtB(m.orig[k] - m.cur[k])}</em>}</span>
        ))}
      </div>
      {m.err && <p class="small bad">{m.err}</p>}
      <h4>{tx('Theo mạng quảng cáo', 'Per ad network')}</h4>
      <div class="op-nets" data-testid="op-nets">
        {nets.map(([id, n]) => {
          const p = pct(n.bytes, n.limit);
          return (
            <div key={id} class={'op-net' + (p > 100 ? ' over' : p > 85 ? ' warn' : '')} data-net={id} data-bytes={n.bytes}>
              <span class="op-net-n">{n.name}</span>
              <div class="op-net-b"><i style={{ width: Math.min(100, p) + '%' }} />{n.advisory && <b class="op-lim" style={{ left: pct(n.advisory, n.limit) + '%' }} title={tx('mức khuyên dùng', 'advisory')} />}</div>
              <span class="op-net-v mono">{fmtB(n.bytes)} / {fmtB(n.limit)} <em>{p}%</em></span>
              <span class="op-net-k small muted">{n.basis === 'zip' ? 'zip' : n.basis === 'unzipped' ? tx('giải nén', 'unzipped') : 'html'}</span>
            </div>
          );
        })}
        {!nets.length && <p class="small muted">{tx('Đang đo các mạng…', 'Measuring networks…')}</p>}
      </div>
    </section>
  );
}

function MiniPreview() {
  const host = useRef(null);
  const [orig, setOrig] = useState(false);
  const [run, setRun] = useState(0);
  const [err, setErr] = useState('');
  const level = M.level;
  const sig = JSON.stringify([effectiveOpt(level), orig, run, M.activeVariant]);
  useEffect(() => {
    let g = null, alive = true;
    const lv = orig ? withOpt(level, { preset: 'best' }) : level;
    previewBank(lv).then((bank) => {
      if (!alive || !host.current) return;
      try {
        g = createPlayable({ container: host.current, level: lv, bank, env: assets.env, options: { orientation: 'portrait', autoplayBot: true, seed: 1, ...previewOptions(lv), audio: false } });
        g.start(); setErr(''); window.__optPreview = g;
      } catch (e) { setErr(String((e && e.message) || e)); }
    }, (e) => setErr(String(e)));
    return () => { alive = false; if (g) g.destroy(); };
  }, [sig]);
  return (
    <section class="op-card op-pv">
      <div class="op-card-h"><h3>{tx('Xem thử', 'Preview')}</h3><Help vi="Bản chơi thử dùng đúng file sẽ xuất. Bấm Gốc để so sánh với bản chưa tối ưu." en="This playtest uses the exact files the export ships. Press Original to compare." /><span class="grow" />
        <div class="seg sm">
          <button class={!orig ? 'on' : ''} data-pv="opt" onClick={() => setOrig(false)}>{tx('Đã tối ưu', 'Optimised')}</button>
          <button class={orig ? 'on' : ''} data-pv="orig" onClick={() => setOrig(true)}>{tx('Gốc', 'Original')}</button>
        </div>
        <button class="icb" title={tx('Chơi lại', 'Restart')} onClick={() => setRun(run + 1)}><Icon name="restart" size={14} /></button>
      </div>
      <div class="op-pv-host" ref={host} />
      {err && <p class="small bad">{err}</p>}
    </section>
  );
}

export function OptimizeWorkspace() {
  useStore();
  const e = effectiveOpt(M.level);
  const m = useMeasure();
  const own = M.level.optimize && M.level.optimize.models ? Object.keys(M.level.optimize.models).length : 0;
  const setPreset = (p) => commitOpt(tx('Tối ưu: ', 'Optimise: ') + tx(PRESET_TXT[p].vi, PRESET_TXT[p].en), (o) => { for (const k of Object.keys(o)) delete o[k]; o.preset = p; });
  const setTier = (k, v) => commitOpt(tx('Tối ưu', 'Optimise'), (o) => { o.preset = o.preset || e.preset; if (v === PRESETS[o.preset].tex && k === 'tex') delete o.tex; else if (v === PRESETS[o.preset].audio && k === 'audio') delete o.audio; else o[k] = v; }, 'optimize:' + k);
  const v = M.variant;
  return (
    <div class="op" data-optimize>
      <div class="op-top">
        <div class="op-title"><Icon name="rocket" size={18} /><div><h2>{tx('Tối ưu dung lượng', 'Optimise size')}</h2>
          <p class="muted small">{v ? tx(`Đang chỉnh biến thể "${v.name}"`, `Editing variant "${v.name}"`) : tx('Đang chỉnh bản gốc (mọi biến thể kế thừa)', 'Editing the base (variants inherit)')}</p></div></div>
        <span class="grow" />
        <button class="btn" data-op="modellab" onClick={() => openFloat('modellab', { w: Math.round(Math.min(innerWidth * 0.92, 1280)), h: Math.round(Math.min(innerHeight * 0.85, 760)) })}
          title={tx('Xem từng model 3D, hoạt ảnh và chỉnh độ chi tiết', 'View each 3D model, its clips and its detail')}><Icon name="scene" size={14} />Model Lab</button>
      </div>
      <div class="op-body">
        <div class="op-main">
          <section class="op-presets" role="radiogroup" aria-label={tx('Mức chất lượng', 'Quality preset')}>
            {PRESET_IDS.map((p) => {
              const on = e.preset === p;
              const b = m.presets[p];
              return (
                <button key={p} role="radio" aria-checked={on} class={'op-preset' + (on ? ' on' : '')} data-preset={p} onClick={() => setPreset(p)}>
                  <span class="op-preset-n">{tx(PRESET_TXT[p].vi, PRESET_TXT[p].en)}{on && <em>{e.custom ? tx('đang dùng · đã chỉnh', 'in use · edited') : tx('đang dùng', 'in use')}</em>}</span>
                  <span class="op-preset-d small">{tx(PRESET_TXT[p].dvi, PRESET_TXT[p].den)}</span>
                  <span class="op-preset-b mono" data-preset-bytes={b ? b.total : ''}>{b ? fmtB(b.total) : '…'} <small>{b ? `${pct(b.total, LIMIT_5MB)}% / 5 MB` : ''}</small></span>
                </button>
              );
            })}
          </section>
          <section class="op-card op-fine">
            <div class="op-row">
              <span class="op-row-l">{tx('Ảnh bề mặt', 'Textures')}<Help vi="Kích thước tối đa và chất lượng nén WebP của ảnh phủ lên model (mặt đất, máy bay, nhân viên)." en="Max size and WebP quality of the model textures (ground, plane, worker)." /></span>
              <div class="seg sm">{['light', 'balanced', 'orig'].map((k) => <button key={k} class={e.tex === k ? 'on' : ''} data-tex={k} onClick={() => setTier('tex', k)} title={TEX_HINT[k]}>{tx(...TIER_TXT[k])}<small>{TEX_HINT[k]}</small></button>)}</div>
            </div>
            <div class="op-row">
              <span class="op-row-l">{tx('Âm thanh', 'Audio')}<Help vi="Tần số lấy mẫu và bitrate MP3 mono. Đã cắt khoảng lặng sẵn. Cắt từng clip trong tab Âm thanh." en="Sample rate and mono MP3 bitrate. Silence is already trimmed; trim each clip in the Audio tab." /></span>
              <div class="seg sm">{['light', 'balanced', 'orig'].map((k) => <button key={k} class={e.audio === k ? 'on' : ''} data-aud={k} onClick={() => setTier('audio', k)} title={AUD_HINT[k]}>{tx(...TIER_TXT[k])}<small>{AUD_HINT[k]}</small></button>)}</div>
            </div>
            <div class="op-row">
              <span class="op-row-l">{tx('Model 3D', '3D models')}<Help vi="Mỗi mức chất lượng đặt sẵn độ chi tiết cho từng model. Mở Model Lab để chỉnh riêng một model." en="Each preset sets a detail per model. Open the Model Lab to set one model." /></span>
              <span class="small">{tx('Theo mức', 'From preset')} <b>{tx(PRESET_TXT[e.preset].vi, PRESET_TXT[e.preset].en)}</b>{own ? tx(` · ${own} model chỉnh riêng`, ` · ${own} set by hand`) : ''} · {Object.values(e.models).filter((d) => d < 100).length}/{Object.keys(OPT_INDEX.models).length} {tx('model được giảm', 'models reduced')}</span>
            </div>
          </section>
          <Budget m={m} />
        </div>
        <MiniPreview />
      </div>
    </div>
  );
}
