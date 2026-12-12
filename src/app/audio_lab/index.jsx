// Audio Lab, studio tab "Âm thanh" (owner AUDIO, docs/AUDIO.md §7). SHELL mounts <AudioLabWorkspace active /> through
// lc-optional:audio_lab (docs/SHELL.md). Vietnamese first, English when the studio language is en (tx(vi, en)).
//  - Library: search + category, used-by chips, codec / bytes / duration (data/audio/catalog.json).
//  - Clip editor: waveform (decoded with OfflineAudioContext, no gesture needed), trim handles, gain / mono / rate / bits,
//    before -> after bytes and duration from the SAME engine the export uses; play / pause / loop audition.
//  - Event table: clip, on/off, volume, loop, cooldown, delay, max distance, pitch jitter, "Nghe thử đúng lúc", reset.
//  - Mixer + export size; live preview (bot) with the event monitor (controls.onEvent + the runtime play log).
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { getLang } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { assets, loadAssetsOnce } from '../assets.js';
import { createPlayable } from '../../runtime/index.js';
import { AUDIO_EVENTS, AUDIO_EVENT, AUDIO_BUDGET_BYTES, SAMPLE_RATES, effectiveAudio, sanitizeClipPrefs, usedClips, audioEventOf } from '../../shared/audio.js';
import { sourceInfo, needsProcessing, getProcessed, processClip, processError, isPending, previewAssets, browserDecode, b64ToBytes } from '../../runtime/audio_engine.js';
import { catalog, CLIP_INFO, clipMeta, library, libraryFor, clipIds, startWarmer, onAudioChange, labAudio, exportAudioInfo, previewOptions, warmStatus } from './studio_audio.js';
import { setAudio, patchAudio, resetAudio, sourceOf, removeUpload } from './edit.js';
import { UploadDialog, UPLOAD_ACCEPT } from './upload.jsx';
import { uploadsOf } from '../../shared/audio_upload.js';
import { withUploads } from '../../runtime/audio_engine.js';
import './audio_lab.css';

export { previewOptions };
export const studioAudio = { previewOptions, startWarmer };
// after every module of the cycle (store <-> v2 <-> audio_lab) has evaluated
if (typeof window !== 'undefined') setTimeout(startWarmer, 0);

const tx = (vi, en) => (getLang() === 'en' ? en : vi);
const nf = () => new Intl.NumberFormat(getLang() === 'en' ? 'en-US' : 'vi-VN');
const fmtB = (n) => (n == null ? '–' : nf().format(Math.round(n)) + ' B');
const fmtS = (s, d = 3) => (s == null ? '–' : (+s).toFixed(d) + ' s');
const fmtHz = (hz) => (hz ? (hz / 1000).toFixed(hz % 1000 ? 2 : 0) + ' kHz' : '–');
const dB = (g) => (g > 0 ? 20 * Math.log10(g) : -Infinity);
const clipName = (id) => { const c = clipMeta(id); return c ? (getLang() === 'en' ? c.name.en : c.name.vi) : id; };
const evLabel = (e) => (getLang() === 'en' ? e.label.en : e.label.vi);

function useAudioTick() {
  const [, set] = useState(0);
  useEffect(() => onAudioChange(() => set((n) => n + 1)), []);
}
function Mark({ path }) {
  const s = sourceOf(path);
  if (s === 'default') return null;
  return <span class={'al-mark ' + s} title={s === 'variant' ? tx('Ghi đè trong biến thể', 'Overridden in this variant') : tx('Đã chỉnh trong bản gốc', 'Changed in the base')} />;
}
function ResetBtn({ path, title }) {
  const s = sourceOf(path);
  const can = M.editTarget === 'variant' ? s === 'variant' : s !== 'default';
  return (
    <button class="al-ib" disabled={!can} data-reset={path.join('/')} title={title || tx('Đặt lại', 'Reset')}
      onClick={() => resetAudio(path, { detail: path.join(' / ') })}><Icon name="reset" size={13} /></button>
  );
}

// ---------------------------------------------------------------------------------------------------- mixer + size
function Mixer({ pv, setPv, onUpload }) {
  const a = effectiveAudio(M.level);
  const info = exportAudioInfo(M.level);
  const pct = Math.min(100, (info.total / AUDIO_BUDGET_BYTES) * 100);
  const slider = (k, label) => (
    <label class="al-mix" data-mix={k}>
      <span>{label}<Mark path={[k]} /></span>
      <input type="range" min="0" max="1" step="0.05" value={a[k]} onInput={(e) => setAudio([k], +e.currentTarget.value, { label: tx('Âm lượng', 'Volume'), detail: k })} />
      <b class="mono">{Math.round(a[k] * 100)}%</b>
    </label>
  );
  const bgmClip = a.bgm.clip;
  return (
    <div class="al-top">
      <div class="al-title"><Icon name="sound" size={18} /><div><h2>{tx('Âm thanh', 'Audio')}</h2><p class="muted small">{tx('Âm thanh theo sự kiện, đúng như bản Unity', 'Sounds per gameplay event, mapped from Unity')}</p></div></div>
      {slider('master', tx('Tổng', 'Master'))}
      {slider('sfx', tx('Hiệu ứng', 'SFX'))}
      {slider('music', tx('Nhạc', 'Music'))}
      <label class="al-chk" title={tx('Quảng cáo bắt đầu ở trạng thái tắt tiếng (mạng quảng cáo có thể bật lại)', 'The ad starts muted (the host may unmute)')}>
        <input type="checkbox" data-mix="mute" checked={a.mute} onChange={(e) => setAudio(['mute'], e.currentTarget.checked, { label: tx('Tắt tiếng', 'Mute') })} />{tx('Tắt tiếng', 'Mute')}<Mark path={['mute']} />
      </label>
      <div class="al-bgm">
        <label class="al-chk"><input type="checkbox" data-bgm="enabled" checked={a.bgm.enabled} onChange={(e) => setAudio(['bgm', 'enabled'], e.currentTarget.checked, { label: tx('Nhạc nền', 'Music') })} />{tx('Nhạc nền', 'BGM')}</label>
        <select data-bgm="clip" value={bgmClip || ''} onChange={(e) => setAudio(['bgm', 'clip'], e.currentTarget.value || null, { label: tx('Nhạc nền', 'Music') })}>
          {clipIds().map((id) => <option key={id} value={id}>{clipName(id)}</option>)}
        </select>
        <input type="range" min="0" max="1" step="0.05" value={a.bgm.volume} data-bgm="volume" title={tx('Âm lượng nhạc nền', 'BGM volume')} onInput={(e) => setAudio(['bgm', 'volume'], +e.currentTarget.value, { label: tx('Nhạc nền', 'Music') })} />
        <b class="mono">{Math.round(a.bgm.volume * 100)}%</b>
        <label class="al-chk" title={tx('Lặp nhạc (giữ đoạn lặp đã biên tập)', 'Loop (keeps the authored loop)')}><input type="checkbox" data-bgm="loop" checked={a.bgm.loop} onChange={(e) => setAudio(['bgm', 'loop'], e.currentTarget.checked, { label: tx('Nhạc nền', 'Music') })} />{tx('Lặp', 'Loop')}</label>
        <button class="al-ib" data-al="up-bgm" aria-label={tx('Tải nhạc nền lên', 'Upload music')} title={tx('Tải nhạc nền của bạn lên (tự nén sang MP3 chuẩn Luna)', 'Upload your own music (converted to Luna-standard MP3)')} onClick={() => onUpload({ type: 'bgm' })}><Icon name="upload" size={13} /></button>
        <Mark path={['bgm']} />
      </div>
      <button class={'btn' + (pv ? ' on' : '')} data-al="pv" onClick={() => setPv(!pv)}><Icon name="preview" size={14} />{pv ? tx('Ẩn xem thử', 'Hide preview') : tx('Xem thử + theo dõi', 'Preview + monitor')}</button>
      <div class="al-size" data-audio-bytes={info.total} title={tx('Byte nhị phân của âm thanh được nhúng vào bản xuất (biến thể đang chọn)', 'Binary audio bytes the export of this variant embeds')}>
        <div class="al-size-t"><b>{info.ids.length + info.notPrepared.length}</b> {tx('clip', 'clips')} · <b class="mono">{fmtB(info.total)}</b> / {fmtB(AUDIO_BUDGET_BYTES)}</div>
        <div class={'al-bar' + (info.total > AUDIO_BUDGET_BYTES ? ' over' : '')}><i style={{ width: pct + '%' }} /></div>
        <div class="al-size-s small muted">
          {info.ogg.length ? <span class="warmtx" title={tx('OGG im lặng trên iOS Safari cũ', 'OGG is silent on older iOS Safari')}>OGG {info.ogg.length} · </span> : null}
          {info.processed.length ? <span>{tx('đã xử lý', 'processed')} {info.processed.length} · </span> : null}
          {info.notPrepared.length ? <span class="warmtx">{tx('đang xử lý', 'processing')} {info.notPrepared.length} · </span> : null}
          {info.missing.length ? <span class="bad">{tx('thiếu', 'missing')} {info.missing.map((m) => m.clip).join(', ')}</span> : null}
          {!info.ogg.length && !info.processed.length && !info.notPrepared.length && !info.missing.length ? tx('nguyên bản', 'original files') : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- library
function Library({ sel, setSel, onUpload }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const used = usedClips(M.level);
  const ids = clipIds().filter((id) => {
    const c = clipMeta(id);
    if (cat !== 'all' && c && c.category !== cat) return false;
    const s = q.trim().toLowerCase();
    return !s || id.includes(s) || (c && (c.name.vi.toLowerCase().includes(s) || c.name.en.toLowerCase().includes(s) || (c.role || '').toLowerCase().includes(s)));
  });
  const prefs = effectiveAudio(M.level).clips || {};
  return (
    <aside class="al-lib">
      <div class="al-lib-top">
  <div class="search"><Icon name="search" size={14} /><input placeholder={tx('Tìm âm thanh…', 'Search sounds…')} value={q} onInput={(e) => setQ(e.currentTarget.value)} data-al="search" /></div>
        <button class="btn" data-al="up-lib" title={tx('Thêm clip của bạn vào thư viện (tự nén sang MP3 chuẩn Luna)', 'Add your own clip to the library (converted to Luna-standard MP3)')} onClick={() => onUpload({ type: 'lib' })}><Icon name="upload" size={14} />{tx('Tải lên', 'Upload')}</button>
      </div>
      <div class="seg full sm al-cat">
        {[['all', tx('Tất cả', 'All')], ['sfx', tx('Hiệu ứng', 'SFX')], ['music', tx('Nhạc', 'Music')]].map(([k, l]) => <button key={k} class={cat === k ? 'on' : ''} data-cat={k} onClick={() => setCat(k)}>{l}</button>)}
      </div>
      <div class="al-libl scroll">
        {ids.map((id) => {
          const c = clipMeta(id);
          const users = used.byClip[id] || [];
          const edited = prefs[id] && Object.keys(prefs[id]).length > 0;
          return (
            <button key={id} class={'al-clip' + (sel === id ? ' on' : '') + (users.length ? '' : ' unused')} data-clip={id} onClick={() => setSel(id)}>
              <span class="al-clip-n">{clipName(id)}{c && c.upload && <span class="pill" style={{ '--vc': 'var(--acc-2)' }}>{tx('tải lên', 'uploaded')}</span>}{edited && <span class="pill" style={{ '--vc': 'var(--warm)' }}>{tx('đã chỉnh', 'edited')}</span>}</span>
              <span class="al-clip-m mono">{id} · {c ? c.codec : '?'} · {c ? fmtS(c.duration, 2) : ''} · {c ? fmtB(c.bytes) : ''}</span>
              <span class="al-clip-u">{users.length ? users.map((u) => <i key={u}>{u}</i>) : <em>{tx('không dùng (không xuất)', 'unused (not exported)')}</em>}</span>
            </button>
          );
        })}
        {!ids.length && <p class="muted small">{tx('Không có kết quả', 'No match')}</p>}
      </div>
      <p class="al-foot small muted">{tx('Thư viện', 'Library')}: {catalog.clips.length} {tx('clip', 'clips')}, {fmtB(catalog.totals.bytes)}{Object.keys(uploadsOf(M.level)).length ? ` + ${Object.keys(uploadsOf(M.level)).length} ${tx('tải lên', 'uploaded')}` : ''}</p>
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------------- waveform
const peaksCache = new Map(); // clipId|hash -> {peaks, duration}
async function peaksOf(id, src) {
  const info = sourceInfo(src);
  const k = id + '|' + (info && info.hash);
  if (peaksCache.has(k)) return peaksCache.get(k);
  const pcm = await browserDecode(b64ToBytes(src.b64), info);
  const N = 800, d = pcm.channels[0], len = d.length, out = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    let lo = 0, hi = 0;
    const a = Math.floor((i / N) * len), b = Math.max(a + 1, Math.floor(((i + 1) / N) * len));
    for (let j = a; j < b; j++) for (const ch of pcm.channels) { const v = ch[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[i * 2] = lo; out[i * 2 + 1] = hi;
  }
  const r = { peaks: out, duration: len / pcm.sampleRate, sampleRate: pcm.sampleRate, channels: pcm.channels.length };
  peaksCache.set(k, r);
  return r;
}
function Waveform({ id, src, trim, gain, onTrim, playhead }) {
  const cv = useRef(null);
  const [wf, setWf] = useState(null);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(null); // {which, t:[s,e]}
  useEffect(() => {
    let alive = true;
    setWf(null); setErr('');
    if (src) peaksOf(id, src).then((r) => { if (alive) setWf(r); }, (e) => { if (alive) setErr(String((e && e.message) || e)); });
    return () => { alive = false; };
  }, [id, src]);
  const dur = wf ? wf.duration : (CLIP_INFO[id] && CLIP_INFO[id].duration) || 1;
  const tr = drag ? drag.t : trim || [0, dur];
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const w = c.clientWidth || 600, h = c.clientHeight || 110, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#090c13'; g.fillRect(0, 0, w, h);
    const x0 = (tr[0] / dur) * w, x1 = ((tr[1] ?? dur) / dur) * w;
    g.fillStyle = 'rgba(70,230,255,.07)'; g.fillRect(x0, 0, x1 - x0, h);
    g.strokeStyle = '#1c2434'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    if (wf) {
      const N = wf.peaks.length / 2;
      for (let x = 0; x < w; x++) {
        const i = Math.min(N - 1, Math.floor((x / w) * N));
        const inside = x >= x0 && x <= x1;
        const k = inside ? gain : 1;
        const lo = Math.max(-1, wf.peaks[i * 2] * k), hi = Math.min(1, wf.peaks[i * 2 + 1] * k);
        g.fillStyle = inside ? (Math.max(-lo, hi) >= 0.999 && gain > 1 ? '#ff5470' : '#46e6ff') : '#3a4868';
        g.fillRect(x, h / 2 - hi * (h / 2 - 4), 1, Math.max(1, (hi - lo) * (h / 2 - 4)));
      }
    }
    for (const [x, col] of [[x0, '#ffb41f'], [x1, '#ffb41f']]) { g.fillStyle = col; g.fillRect(Math.round(x) - 1, 0, 2, h); g.fillRect(Math.round(x) - 5, 0, 10, 8); }
    if (playhead != null) { g.fillStyle = '#fff'; g.fillRect(Math.round(x0 + (playhead / Math.max(1e-6, (tr[1] ?? dur) - tr[0])) * (x1 - x0)), 0, 1, h); }
  });
  const toT = (e) => { const r = cv.current.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur)); };
  const down = (e) => {
    const t = toT(e), r = cv.current.getBoundingClientRect(), px = (dur / r.width) * 8;
    const which = Math.abs(t - tr[0]) <= px ? 0 : Math.abs(t - (tr[1] ?? dur)) <= px ? 1 : (t < (tr[0] + (tr[1] ?? dur)) / 2 ? 0 : 1);
    cv.current.setPointerCapture(e.pointerId);
    const nt = [tr[0], tr[1] ?? dur]; nt[which] = t;
    if (nt[1] - nt[0] < 0.01) return;
    setDrag({ which, t: nt });
  };
  const move = (e) => { if (!drag) return; const nt = drag.t.slice(); nt[drag.which] = toT(e); if (nt[1] - nt[0] >= 0.01) setDrag({ ...drag, t: nt }); };
  const up = () => { if (!drag) return; const t = drag.t; setDrag(null); onTrim([+t[0].toFixed(3), +t[1].toFixed(3)]); };
  return (
    <div class="al-wave">
      <canvas ref={cv} data-al="wave" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
        title={tx('Kéo hai vạch vàng để cắt đầu/cuối', 'Drag the yellow handles to trim')} />
      {!wf && !err && <span class="al-wave-s small muted">{tx('Đang giải mã…', 'Decoding…')}</span>}
      {err && <span class="al-wave-s small bad">{err}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- clip editor
function ClipEditor({ id, onUpload }) {
  const src = withUploads(M.level, libraryFor(M.level)).sounds[id]; // OPTIMIZE: the quality tier of this variant
  const info = src ? sourceInfo(src) : null;
  const cat = clipMeta(id);
  const up = !!(cat && cat.upload);
  const prefsRaw = (effectiveAudio(M.level).clips || {})[id] || {};
  const p = sanitizeClipPrefs(prefsRaw, info && info.duration);
  const needs = src ? needsProcessing(src, prefsRaw) : false;
  const res = needs ? getProcessed(src, prefsRaw) : null;
  const perr = needs ? processError(src, prefsRaw) : null;
  const pending = needs && !res && !perr;
  const [playing, setPlaying] = useState(null); // {stop, t0, dur, loop}
  const [loop, setLoop] = useState(false);
  const [ph, setPh] = useState(null);
  useEffect(() => { if (needs && !res && !perr && !isPending(src, prefsRaw)) processClip(src, prefsRaw).catch(() => {}); });
  useEffect(() => () => { if (playing) playing.stop(); }, [id]);
  useEffect(() => {
    if (!playing) { setPh(null); return undefined; }
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const e = (performance.now() - playing.t0) / 1000;
      if (!playing.loop && e > playing.dur) { setPlaying(null); return; }
      setPh(playing.loop ? e % playing.dur : e);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  if (!src) return <div class="al-ed empty">{tx('Clip không có trong thư viện', 'Clip not in the library')}: {id}</div>;
  const outDur = res ? res.processed.duration : p.trim ? (p.trim[1] ?? info.duration) - p.trim[0] : info.duration;
  const stop = () => { if (playing) playing.stop(); setPlaying(null); };
  const play = () => {
    stop();
    const a = labAudio();
    let tries = 0;
    const go = () => {
      if (!a.hasClip(id)) { if (tries++ < 60) setTimeout(go, 50); return; }
      const s = a.playClip(id, { loop, volume: 1, bus: cat && cat.category === 'music' ? 'music' : 'sfx' });
      if (s) setPlaying({ stop: s, t0: performance.now(), dur: outDur, loop });
    };
    go();
  };
  const set = (fields, key) => patchAudio(['clips', id], fields, { label: tx('Chỉnh clip', 'Edit clip'), detail: id, key: 'audio:clip:' + id + ':' + key });
  const gainDb = dB(p.gain);
  const delta = res ? res.processed.bytes - info.bytes : 0;
  return (
    <section class="al-ed" data-editor={id}>
      <div class="al-ed-h">
        <div>
          <h3>{clipName(id)} <span class="mono muted small">{id}</span></h3>
          <p class="small muted">{cat ? cat.role : ''}{cat && cat.source ? ' · Unity: ' + cat.source.unity : ''}</p>
        </div>
        <span class="grow" />
        <button class={'btn' + (playing ? ' on' : '')} data-al="play" onClick={() => (playing ? stop() : play())}><Icon name={playing ? 'pause' : 'play'} size={14} />{playing ? tx('Dừng', 'Stop') : tx('Nghe', 'Play')}</button>
        <label class="al-chk"><input type="checkbox" data-al="loop" checked={loop} onChange={(e) => setLoop(e.currentTarget.checked)} />{tx('Lặp', 'Loop')}</label>
        {up && <button class="btn" data-al="up-replace" onClick={() => onUpload({ type: 'lib' })} title={tx('Tải clip khác lên (thêm mới vào thư viện)', 'Upload another clip (added to the library)')}><Icon name="upload" size={14} />{tx('Tải thêm', 'Upload more')}</button>}
        {up && <button class="btn" data-al="up-del" onClick={() => { stop(); removeUpload(id); }} title={tx('Xoá clip đã tải (các sự kiện dùng nó về clip mặc định)', 'Delete the uploaded clip (events using it go back to their default clip)')}><Icon name="trash" size={14} />{tx('Xoá', 'Delete')}</button>}
        {!up && <button class="btn" data-al="reset-clip" disabled={!Object.keys(prefsRaw).length} onClick={() => { stop(); resetAudio(['clips', id], { detail: id }); }}><Icon name="reset" size={14} />{tx('Về bản gốc', 'Original')}</button>}
      </div>
      <Waveform id={id} src={src} trim={p.trim} gain={p.gain} playhead={ph} onTrim={(t) => { if (!up) set({ trim: t }, 'trim'); }} />
      {up ? (
        <div class="al-ba" data-al="up-info">
          <div><span class="muted small">{tx('Đã tải lên (MP3 chuẩn Luna)', 'Uploaded (Luna-standard MP3)')}</span>
            <b class="mono">MP3 · {fmtB(info.bytes)} · {fmtS(info.duration)} · {fmtHz(info.sampleRate)} · {info.channels === 1 ? 'mono' : info.channels + 'ch'} · {info.bitrate} kb/s</b></div>
          {(() => { const m = (uploadsOf(M.level)[id] || {}).meta || {}; const s0 = m.src; return s0 ? <span class="small muted">{tx('gốc', 'source')}: {m.srcName || ''} {(s0.codec || '').toUpperCase()} {fmtB(s0.bytes)} → {Math.round(((info.bytes - s0.bytes) / s0.bytes) * 100)}%</span> : null; })()}
        </div>
      ) : null}
      {!up && <div class="al-ed-f">
        <label>{tx('Cắt đầu', 'Start')}<input type="number" step="0.01" min="0" data-al="trim0" value={(p.trim ? p.trim[0] : 0).toFixed(3)} onChange={(e) => set({ trim: [Math.max(0, +e.currentTarget.value || 0), p.trim ? p.trim[1] ?? info.duration : info.duration] }, 'trim')} /><em>s</em></label>
        <label>{tx('Cắt cuối', 'End')}<input type="number" step="0.01" min="0" data-al="trim1" value={(p.trim ? p.trim[1] ?? info.duration : info.duration).toFixed(3)} onChange={(e) => set({ trim: [p.trim ? p.trim[0] : 0, +e.currentTarget.value || info.duration] }, 'trim')} /><em>s</em></label>
        <label class="wide">{tx('Gain', 'Gain')}<input type="range" min="-24" max="12" step="0.5" data-al="gain" value={Number.isFinite(gainDb) ? gainDb : -24} onInput={(e) => set({ gain: +Math.pow(10, +e.currentTarget.value / 20).toFixed(4) }, 'gain')} /><b class="mono">{Number.isFinite(gainDb) ? (gainDb > 0 ? '+' : '') + gainDb.toFixed(1) : '-∞'} dB</b></label>
        <label class="al-chk" title={info.channels > 1 ? tx('Trộn các kênh thành 1 (kiểm tra triệt pha)', 'Mix channels to one (phase cancellation is measured)') : tx('Nguồn đã là mono', 'The source is mono')}>
          <input type="checkbox" data-al="mono" disabled={info.channels < 2} checked={p.mono} onChange={(e) => set({ mono: e.currentTarget.checked || undefined }, 'mono')} />Mono</label>
        <label>{tx('Tần số', 'Rate')}<select data-al="rate" value={p.sampleRate || ''} onChange={(e) => set({ sampleRate: e.currentTarget.value ? +e.currentTarget.value : undefined }, 'rate')}>
          <option value="">{tx('Gốc', 'Source')} ({fmtHz(info.sampleRate)})</option>
          {SAMPLE_RATES.filter((r) => r < (info.sampleRate || 48000)).map((r) => <option key={r} value={r}>{fmtHz(r)}</option>)}
        </select></label>
        <label>{tx('Độ sâu', 'Bits')}<select data-al="bits" value={p.bitDepth} onChange={(e) => set({ bitDepth: +e.currentTarget.value === 8 ? 8 : undefined }, 'bits')}>
          <option value="16">16-bit</option><option value="8">8-bit</option>
        </select></label>
      </div>}
      {!up && <div class="al-ba" data-al="before-after">
        <div><span class="muted small">{tx('Trước', 'Before')}</span><b class="mono">{(info.codec || '?').toUpperCase()} · {fmtB(info.bytes)} · {fmtS(info.duration)} · {fmtHz(info.sampleRate)} · {info.channels === 1 ? 'mono' : info.channels + 'ch'}</b></div>
        <Icon name="chevron" size={14} class="al-ba-arrow" />
        <div data-al="after">
          <span class="muted small">{tx('Sau', 'After')}</span>
          {!needs && <b class="mono">{tx('Bản gốc: giữ nguyên byte nguồn', 'Original: source bytes kept')}</b>}
          {pending && <b class="mono warmtx">{tx('Đang xử lý…', 'Processing…')}</b>}
          {perr && <b class="mono bad">{tx('Lỗi xử lý', 'Processing failed')}: {perr}</b>}
          {res && (
            <b class="mono" data-after-bytes={res.processed.bytes}>
              WAV {res.processed.bitDepth}-bit · {fmtB(res.processed.bytes)} · {fmtS(res.processed.duration)} · {fmtHz(res.processed.sampleRate)} · {res.processed.channels === 1 ? 'mono' : res.processed.channels + 'ch'}
              <span class={delta > 0 ? 'bad' : 'good'}> ({delta > 0 ? '+' : ''}{Math.round((delta / info.bytes) * 100)}%)</span>
            </b>
          )}
        </div>
        {res && <span class="small muted" data-al="peak">peak {res.processed.peak.toFixed(3)} · RMS {res.processed.rms.toFixed(3)}{res.processed.clipped ? <span class="bad"> · {tx('méo', 'clipped')} {res.processed.clipped}</span> : null}</span>}
      </div>}
      {res && delta > 0 && <p class="small warmtx al-note">{tx('WAV PCM thường lớn hơn MP3/OGG gốc. Nếu chỉ cần to/nhỏ hơn, hãy dùng âm lượng sự kiện (không tốn thêm byte).', 'PCM WAV is usually larger than the MP3/OGG source. To change loudness only, use the event volume (no extra bytes).')}</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------- event table
function NumCell({ id, field, v, step, min = 0, max, unit }) {
  return (
    <td class="al-num"><span><input type="number" step={step} min={min} max={max} value={v} data-ev-field={field}
      onChange={(e) => { const n = +e.currentTarget.value; if (Number.isFinite(n)) setAudio(['events', id, field], n, { label: tx('Sự kiện âm thanh', 'Sound event'), detail: id }); }} />{unit && <em>{unit}</em>}<Mark path={['events', id, field]} /></span></td>
  );
}
function EventTable({ onUpload }) {
  const a = effectiveAudio(M.level);
  const ids = clipIds();
  const audition = (id) => { const x = labAudio(); x.trigger(id, { hold: 1.6 }); };
  return (
    <section class="al-evs">
      <div class="al-evs-h"><h3>{tx('Sự kiện → âm thanh', 'Events → sounds')}</h3><span class="small muted">{tx('Mặc định lấy từ Unity (SoundManager, PALoggerController, PAMoneyWalletUI). "Studio" = Unity không phát, tắt sẵn.', 'Defaults from Unity (SoundManager, PALoggerController, PAMoneyWalletUI). "Studio" = silent in Unity, off by default.')}</span></div>
      <div class="al-tblw scroll">
        <table class="al-tbl">
          <thead><tr>
            <th>{tx('Bật', 'On')}</th><th>{tx('Sự kiện', 'Event')}</th><th>Clip</th><th>{tx('Âm lượng', 'Volume')}</th><th title={tx('Lặp khi giữ (máy chạy)', 'Loop while sustained')}>{tx('Lặp', 'Loop')}</th>
            <th title={tx('Khoảng cách tối thiểu giữa hai lần phát (giây mô phỏng)', 'Minimum gap between two plays (sim seconds)')}>{tx('Hồi', 'Cooldown')}</th>
            <th title={tx('Phát trễ sau sự kiện (giây mô phỏng)', 'Delay after the event (sim seconds)')}>{tx('Trễ', 'Delay')}</th>
            <th title={tx('Xa hơn khoảng này tính từ tâm camera thì im lặng (0 = không giảm)', 'Silent beyond this distance from the camera focus (0 = off)')}>{tx('Xa tối đa', 'Max dist.')}</th>
            <th title={tx('Lệch cao độ ngẫu nhiên', 'Random pitch jitter')}>{tx('Lệch', 'Jitter')}</th><th /><th />
          </tr></thead>
          <tbody>
            {AUDIO_EVENTS.map((e) => {
              const c = a.events[e.id];
              const u = e.unity;
              return (
                <tr key={e.id} data-ev={e.id} class={c.enabled ? '' : 'off'}>
                  <td><label class="switch"><input type="checkbox" data-ev-field="enabled" checked={c.enabled} onChange={(ev) => setAudio(['events', e.id, 'enabled'], ev.currentTarget.checked, { label: tx('Sự kiện âm thanh', 'Sound event'), detail: e.id })} /><i /></label></td>
                  <td class="al-evn" title={`Unity: ${u.clipName} · ${u.script} · ${u.field}${u.note ? '\n' + u.note : ''}`}>
                    <span>{evLabel(e)}{e.studio && <span class="pill" style={{ '--vc': 'var(--acc-2)' }}>Studio</span>}{e.kind === 'sustain' && <span class="pill">{tx('giữ', 'sustain')}</span>}<Mark path={['events', e.id, 'enabled']} /></span>
                    <em class="mono">{e.id}</em>
                  </td>
                  <td><span class="al-cl"><select data-ev-field="clip" value={c.clip || ''} onChange={(ev) => setAudio(['events', e.id, 'clip'], ev.currentTarget.value || null, { label: tx('Đổi clip', 'Change clip'), detail: e.id })}>
                    <option value="">{tx('(không)', '(none)')}</option>
                    {ids.map((id) => <option key={id} value={id}>{clipName(id)}</option>)}
                  </select><button class="al-ib" data-upload-ev={e.id} title={tx('Tải âm thanh của bạn cho sự kiện này', 'Upload your own sound for this event')} onClick={() => onUpload({ type: 'event', id: e.id })}><Icon name="upload" size={12} /></button><Mark path={['events', e.id, 'clip']} /></span></td>
                  <td class="al-vol"><span><input type="range" min="0" max="1.5" step="0.05" value={c.volume} data-ev-field="volume" onInput={(ev) => setAudio(['events', e.id, 'volume'], +ev.currentTarget.value, { label: tx('Âm lượng sự kiện', 'Event volume'), detail: e.id })} /><b class="mono">{c.volume.toFixed(2)}</b><Mark path={['events', e.id, 'volume']} /></span></td>
                  <td><input type="checkbox" data-ev-field="loop" checked={c.loop} onChange={(ev) => setAudio(['events', e.id, 'loop'], ev.currentTarget.checked, { label: tx('Sự kiện âm thanh', 'Sound event'), detail: e.id })} /></td>
                  <NumCell id={e.id} field="cooldown" v={c.cooldown} step="0.01" max="10" unit="s" />
                  <NumCell id={e.id} field="delay" v={c.delay} step="0.05" max="10" unit="s" />
                  <NumCell id={e.id} field="maxDistance" v={c.maxDistance} step="5" max="2000" unit="m" />
                  <NumCell id={e.id} field="pitchJitter" v={c.pitchJitter} step="0.01" max="0.5" />
                  <td><button class="al-ib play" data-audition={e.id} disabled={!c.clip} title={tx('Nghe thử đúng lúc: phát như trong game (âm lượng, trễ, giữ)', 'Audition in time: plays as in the game (volume, delay, sustain)')} onClick={() => audition(e.id)}><Icon name="play" size={12} /></button></td>
                  <td><ResetBtn path={['events', e.id]} title={tx('Đặt lại sự kiện', 'Reset event')} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------- live preview + monitor
const PW = 216, PH = 384;
function LivePreview() {
  const host = useRef(null);
  const g = useRef(null);
  const rows = useRef([]);
  const counts = useRef({});
  const [, bump] = useState(0);
  const [rebuild, setRebuild] = useState(0); // AUDIO-R8: river hosts have no setLevel: a non-audio edit rebuilds the preview
  const [state, setState] = useState({ t: 0, running: true, err: '' });
  const [filter, setFilter] = useState('');
  useEffect(() => {
    let alive = true, raf = 0, last = 0, lvTimer = null, lastLevel = M.level;
    const offs = [];
    const push = (r) => {
      rows.current.push(r);
      if (rows.current.length > 300) rows.current.splice(0, rows.current.length - 300);
      if (r.id && (r.action === 'play' || r.action === 'start')) counts.current[r.id] = (counts.current[r.id] || 0) + 1;
    };
    loadAssetsOnce().then(() => {
      if (!alive || !host.current) return;
      try {
        const p = createPlayable({ container: host.current, level: M.level, bank: assets.bank, env: assets.env,
          options: { orientation: 'portrait', autoplayBot: true, seed: 1, width: PW, height: PH, ...previewOptions(M.level) } });
        g.current = p;
        window.__audioLabPreview = p;
        offs.push(p.audio.onPlay((x) => push({ kind: 'audio', ...x })));
        offs.push(p.controls.onEvent((ev, { replay }) => {
          if (replay) return;
          const m = audioEventOf(ev);
          if (!m || m.action === 'stop') return;
          const c = effectiveAudio(M.level).events[m.id];
          if (c && !c.enabled) push({ kind: 'sim', t: ev.t, id: m.id, action: 'off', src: ev.type, clip: c.clip });
        }));
        p.start();
        p.audio.unlock();
      } catch (e) { setState((s) => ({ ...s, err: String((e && e.message) || e) })); }
      const tick = (now) => {
        raf = requestAnimationFrame(tick);
        if (now - last < 200) return;
        last = now;
        const pl = g.current;
        if (!pl) return;
        if (M.level !== lastLevel) {
          const prev = lastLevel; lastLevel = M.level;
          clearTimeout(lvTimer);
          lvTimer = setTimeout(() => {
            const pl2 = g.current; if (!pl2) return;
            const strip = (l) => JSON.stringify({ ...l, audio: null, audioUploads: null });
            if (strip(prev) === strip(M.level)) pl2.audio.setLevel(M.level);
            else if (pl2.setLevel) { pl2.setLevel(M.level); rows.current = []; counts.current = {}; }
            else { setRebuild((k) => k + 1); rows.current = []; counts.current = {}; }
          }, 300);
        }
        setState((s) => ({ ...s, t: pl.controls.t, running: pl.controls.running }));
        bump((n) => n + 1);
      };
      raf = requestAnimationFrame(tick);
    });
    offs.push(onAudioChange(() => { const pl = g.current; if (pl) pl.audio.setAssets(previewAssets(M.level, libraryFor(M.level))); }));
    return () => {
      alive = false; cancelAnimationFrame(raf); clearTimeout(lvTimer);
      for (const f of offs) { try { f(); } catch { /* gone */ } }
      if (g.current) { g.current.destroy(); g.current = null; }
      if (window.__audioLabPreview) window.__audioLabPreview = null;
    };
  }, [rebuild]);
  const pl = g.current;
  const st = pl ? pl.audio.state() : null;
  const list = rows.current.filter((r) => !filter || r.id === filter).slice(-60).reverse();
  return (
    <aside class="al-pv">
      <div class="al-pv-h"><h3>{tx('Xem thử + theo dõi', 'Preview + monitor')}</h3><span class="grow" />
        <span class={'pill' + (st && st.ctxState === 'running' ? '' : ' warm')} style={st && st.ctxState === 'running' ? { '--vc': 'var(--ok)' } : { '--vc': 'var(--warm)' }} data-al="ctx">
          {st ? (st.ctxState === 'running' ? tx('đang phát', 'audio on') : st.ctxState === 'none' ? tx('chạm để bật tiếng', 'tap to enable audio') : st.ctxState) : '…'}</span>
      </div>
      <div class="al-pv-stage"><div ref={host} class="al-pv-host" style={{ width: PW + 'px', height: PH + 'px' }} /></div>
      {state.err && <p class="bad small">{state.err}</p>}
      <div class="al-pv-c">
        <button class="btn" data-al="pv-toggle" onClick={() => { if (!pl) return; if (pl.controls.running) pl.controls.pause(); else pl.controls.resume(); }}><Icon name={state.running ? 'pause' : 'play'} size={14} /></button>
        <button class="btn" data-al="pv-restart" onClick={() => { if (pl) { pl.controls.restart(); rows.current = []; counts.current = {}; } }} title={tx('Chơi lại', 'Restart')}><Icon name="restart" size={14} /></button>
        <input type="range" min="0" max="90" step="0.5" value={Math.min(90, state.t)} data-al="pv-seek" title={tx('Tua (mô phỏng lại)', 'Seek (re-simulates)')}
          onChange={(e) => { if (pl) { pl.controls.seek(+e.currentTarget.value); rows.current.push({ kind: 'mark', t: +e.currentTarget.value, action: 'seek' }); } }} />
        <b class="mono small">{state.t.toFixed(1)} s</b>
      </div>
      <div class="al-mon-h">
        <select value={filter} onChange={(e) => setFilter(e.currentTarget.value)} data-al="mon-filter">
          <option value="">{tx('Mọi sự kiện', 'All events')}</option>
          {AUDIO_EVENTS.map((e) => <option key={e.id} value={e.id}>{evLabel(e)} ({counts.current[e.id] || 0})</option>)}
        </select>
        <span class="small muted">{st ? `${st.played} ${tx('lần phát', 'plays')} · ${st.sustained} ${tx('đang giữ', 'held')}` : ''}</span>
      </div>
      <div class="al-mon scroll" data-al="monitor">
        {list.map((r, i) => (
          <div key={i} class={'al-mr ' + (r.action || '')} data-mon={r.id || ''} data-act={r.action || ''}>
            <span class="mono">{r.t != null ? (+r.t).toFixed(2) : '–'}</span>
            <span class="al-mr-e">{r.action === 'seek' ? tx('tua', 'seek') : AUDIO_EVENT[r.id] ? evLabel(AUDIO_EVENT[r.id]) : r.id}</span>
            <span class="al-mr-a">{r.action === 'skip' ? `${tx('bỏ', 'skip')}: ${r.reason}` : r.action === 'off' ? tx('đang tắt', 'off') : r.action}</span>
            <span class="mono al-mr-c">{r.clip || ''}{r.gain != null ? ` ${(+r.gain).toFixed(2)}` : ''}{r.d != null ? ` ${Math.round(r.d)}m` : ''}</span>
          </div>
        ))}
        {!list.length && <p class="small muted">{tx('Chưa có âm thanh. Chạm vào khung xem thử để bật tiếng.', 'No sound yet. Tap the preview to enable audio.')}</p>}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------------- workspace
export function AudioLabWorkspace({ active }) {
  useStore();
  useAudioTick();
  const [sel, setSel] = useState('chop');
  const [dlg, setDlg] = useState(null); // {file, target} while the upload dialog is open
  const fileIn = useRef(null), want = useRef(null);
  const [pv, setPv] = useState(false);
  const w = warmStatus();
  const onUpload = (target) => { want.current = target; if (fileIn.current) fileIn.current.click(); };
  if (!M.project) return null;
  return (
    <div class={'al' + (pv ? ' with-pv' : '')} data-audio-lab>
      <input type="file" hidden ref={fileIn} accept={UPLOAD_ACCEPT} data-al="up-file"
        onChange={(e) => { const f = e.currentTarget.files && e.currentTarget.files[0]; e.currentTarget.value = ''; if (f && want.current) setDlg({ file: f, target: want.current }); }} />
      <Mixer pv={pv} setPv={setPv} onUpload={onUpload} />
      <div class="al-body">
        <Library sel={sel} setSel={setSel} onUpload={onUpload} />
        <main class="al-main scroll">
          <ClipEditor id={sel} key={sel} onUpload={onUpload} />
          <EventTable onUpload={onUpload} />
          {w.errors && w.errors.length ? <p class="small bad">{tx('Lỗi xử lý', 'Processing errors')}: {w.errors.map((e) => `${e.clip || ''} ${e.error}`).join('; ')}</p> : null}
        </main>
        {pv && active ? <LivePreview /> : null}
      </div>
      {dlg && <UploadDialog file={dlg.file} target={dlg.target} onClose={(id) => { setDlg(null); if (id) setSel(id); }} />}
    </div>
  );
}
