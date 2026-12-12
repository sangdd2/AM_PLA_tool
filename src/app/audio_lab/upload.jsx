// Upload dialog of the Audio Lab (docs/AUDIO.md §14): file -> decode -> options -> converted MP3 (Luna format) with before / after
// numbers and A/B audition -> "Áp dụng" stores it in level.audioUploads (and assigns it to the event / BGM when opened from there).
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from '../store.js';
import { getLang } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { AUDIO_BUDGET_BYTES, AUDIO_EVENT } from '../../shared/audio.js';
import { LUNA_MP3, UPLOAD_MAX_INPUT_BYTES, UPLOAD_MAX_SECONDS, uploadIdFor } from '../../shared/audio_upload.js';
import { decodeInput, convertPcm } from './convert.js';
import { clipIds, exportAudioInfo } from './studio_audio.js';
import { addUpload } from './edit.js';

const tx = (vi, en) => (getLang() === 'en' ? en : vi);
const nf = () => new Intl.NumberFormat(getLang() === 'en' ? 'en-US' : 'vi-VN');
const fmtB = (n) => (n == null ? '–' : nf().format(Math.round(n)) + ' B');
const fmtS = (s) => (s == null ? '–' : (+s).toFixed(2) + ' s');
const fmtHz = (hz) => (hz ? (hz / 1000).toFixed(hz % 1000 ? 2 : 0) + ' kHz' : '–');
const chName = (n) => (n === 1 ? 'mono' : n === 2 ? 'stereo' : n + 'ch');

export const UPLOAD_ACCEPT = 'audio/*,.wav,.mp3,.ogg,.oga,.m4a,.aac,.flac,.webm,.opus';

function errText(e) {
  const m = (e && e.message) || String(e);
  switch (e && e.code) {
    case 'too_large': return tx(`File quá lớn (tối đa ${UPLOAD_MAX_INPUT_BYTES / 1048576} MB): ${m}`, `File too large (max ${UPLOAD_MAX_INPUT_BYTES / 1048576} MB): ${m}`);
    case 'too_long': return tx(`Âm thanh quá dài (tối đa ${UPLOAD_MAX_SECONDS} s): ${m}`, `Audio too long (max ${UPLOAD_MAX_SECONDS} s): ${m}`);
    case 'silent': return tx('Clip im lặng hoàn toàn, không có gì để nén.', 'The clip is completely silent, nothing to encode.');
    case 'empty': return tx('File rỗng hoặc bộ mã hoá không tạo ra dữ liệu.', 'Empty file or the encoder produced no data.');
    default: return tx('Không giải mã được file (hỏng hoặc định dạng trình duyệt không hỗ trợ): ', 'Cannot decode the file (corrupt, or a format this browser does not support): ') + m;
  }
}

// target: {type:'lib'} | {type:'event', id} | {type:'bgm'}
export function UploadDialog({ file, target, onClose }) {
  const [st, setSt] = useState({ phase: 'loading', err: '' }); // loading | ready | error
  const [src, setSrc] = useState(null);                         // {pcm, info}
  const [name, setName] = useState(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
  const [kind, setKind] = useState(target.type === 'bgm' ? 'music' : 'sfx');
  const [o, setO] = useState({ ...LUNA_MP3.defaults[target.type === 'bgm' ? 'music' : 'sfx'], trimSilence: true, normalize: true, t0: '', t1: '' });
  const [res, setRes] = useState(null);                         // converted result
  const [busy, setBusy] = useState(false);
  const [cerr, setCerr] = useState('');
  const [play, setPlay] = useState(null);                       // 'src' | 'out' | null
  const ctxRef = useRef(null), srcNode = useRef(null), run = useRef(0);
  const [measured, setMeasured] = useState(null);               // duration of the converted MP3 as the browser decodes it

  // decode once
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const d = await decodeInput(bytes);
        if (!alive) return;
        setSrc(d);
        const k = target.type === 'bgm' ? 'music' : target.type === 'event' ? 'sfx' : d.info.duration > 8 ? 'music' : 'sfx';
        setKind(k);
        setO((x) => ({ ...x, ...LUNA_MP3.defaults[k] }));
        setSt({ phase: 'ready', err: '' });
      } catch (e) { if (alive) setSt({ phase: 'error', err: errText(e) }); }
    })();
    return () => { alive = false; };
  }, [file]);

  // convert (debounced) whenever the options change
  useEffect(() => {
    if (!src) return undefined;
    const id = ++run.current;
    setBusy(true); setCerr('');
    const t = setTimeout(async () => {
      try {
        const t0 = parseFloat(o.t0), t1 = parseFloat(o.t1);
        const r = await convertPcm(src.pcm, src.info, kind, {
          kbps: o.kbps, channels: o.channels, sampleRate: o.sampleRate, trimSilence: o.trimSilence, normalize: o.normalize,
          trim: Number.isFinite(t0) || Number.isFinite(t1) ? [Number.isFinite(t0) ? t0 : 0, Number.isFinite(t1) ? t1 : null] : null,
        });
        if (id !== run.current) return;
        setRes(r); setBusy(false);
        // decode it the way the playable will (decodeAudioData), proves the file is valid and gives the real length
        try {
          const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          const buf = await new OAC(1, 1, 44100).decodeAudioData(r.bytes.slice().buffer);
          if (id === run.current) setMeasured(buf.duration);
        } catch { if (id === run.current) setMeasured(null); }
      } catch (e) { if (id === run.current) { setRes(null); setBusy(false); setCerr(errText(e)); } }
    }, 220);
    return () => clearTimeout(t);
  }, [src, kind, o]);

  const stop = () => { try { if (srcNode.current) { srcNode.current.onended = null; srcNode.current.stop(); } } catch { /* already stopped */ } srcNode.current = null; setPlay(null); };
  useEffect(() => () => { stop(); try { if (ctxRef.current) ctxRef.current.close(); } catch { /* closed */ } }, []);
  const ctx = () => {
    if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();
    return ctxRef.current;
  };
  const startBuf = (c, buf, which) => {
    const s = c.createBufferSource();
    s.buffer = buf; s.connect(c.destination);
    s.onended = () => { if (srcNode.current === s) { srcNode.current = null; setPlay(null); } };
    srcNode.current = s; setPlay(which); s.start();
  };
  const playSrc = () => {
    if (play === 'src') { stop(); return; }
    stop();
    const c = ctx(), p = src.pcm;
    const buf = c.createBuffer(p.channels.length, p.channels[0].length, p.sampleRate);
    p.channels.forEach((d, i) => buf.copyToChannel(d, i));
    startBuf(c, buf, 'src');
  };
  const playOut = async () => {
    if (play === 'out') { stop(); return; }
    stop();
    if (!res) return;
    const c = ctx();
    const buf = await c.decodeAudioData(res.bytes.slice().buffer);
    startBuf(c, buf, 'out');
  };

  const pickKind = (k) => { setKind(k); setO((x) => ({ ...x, ...LUNA_MP3.defaults[k] })); };
  const set = (patch) => setO((x) => ({ ...x, ...patch }));
  const info = src && src.info;
  const tgtLabel = target.type === 'bgm' ? tx('thành nhạc nền', 'as the background music')
    : target.type === 'event' ? tx('cho sự kiện', 'for event') + ' ' + ((AUDIO_EVENT[target.id] && (getLang() === 'en' ? AUDIO_EVENT[target.id].label.en : AUDIO_EVENT[target.id].label.vi)) || target.id)
      : tx('vào thư viện', 'into the library');
  const cur = exportAudioInfo(M.level).total;
  const after = res ? cur + res.meta.bytes : cur;
  const over = after > AUDIO_BUDGET_BYTES;
  const delta = res && info ? Math.round(((res.meta.bytes - info.bytes) / info.bytes) * 100) : 0;
  const apply = () => {
    if (!res) return;
    const id = uploadIdFor(name, clipIds());
    const entry = { mime: LUNA_MP3.mime, b64: res.b64, meta: { ...res.meta, name: name.trim() || id, srcName: file.name } };
    stop();
    addUpload(id, entry, target.type === 'event' ? { event: target.id } : target.type === 'bgm' ? { bgm: true } : {});
    onClose(id);
  };
  const close = () => { stop(); onClose(null); };

  return (
    <div class="al-modal" data-al="up-dialog" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="al-dlg" role="dialog" aria-label={tx('Tải âm thanh lên', 'Upload audio')}>
        <div class="al-dlg-h"><Icon name="upload" size={16} /><h3>{tx('Tải âm thanh lên', 'Upload audio')}</h3><span class="muted small">{tgtLabel}</span><span class="grow" />
          <button class="al-ib" data-al="up-cancel-x" onClick={close} title={tx('Đóng', 'Close')}><Icon name="x" size={14} /></button></div>
        <p class="small muted al-dlg-std">{tx('Chuẩn Luna: MP3 (MPEG-1 Layer III, CBR), mono, giữ tần số gốc 44,1/48 kHz; hiệu ứng 128 kb/s, nhạc nền 64 kb/s.', 'Luna standard: MP3 (MPEG-1 Layer III, CBR), mono, source rate kept (44.1/48 kHz); SFX 128 kb/s, music 64 kb/s.')}</p>
        {st.phase === 'loading' && <p class="small muted" data-al="up-state">{tx('Đang giải mã…', 'Decoding…')}</p>}
        {st.phase === 'error' && <p class="bad" data-al="up-error">{st.err}</p>}
        {st.phase === 'ready' && info && (
          <>
            <div class="al-dlg-f">
              <label>{tx('Tên', 'Name')}<input type="text" data-al="up-name" value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></label>
              <label>{tx('Loại', 'Type')}<select data-al="up-kind" value={kind} onChange={(e) => pickKind(e.currentTarget.value)}>
                <option value="sfx">{tx('Hiệu ứng (SFX)', 'Sound effect (SFX)')}</option><option value="music">{tx('Nhạc nền', 'Music')}</option></select></label>
              <label>{tx('Kênh', 'Channels')}<select data-al="up-ch" value={o.channels} onChange={(e) => set({ channels: e.currentTarget.value })}>
                <option value="mono">mono</option><option value="stereo">stereo</option></select></label>
              <label>{tx('Tần số', 'Rate')}<select data-al="up-rate" value={o.sampleRate || ''} onChange={(e) => set({ sampleRate: e.currentTarget.value ? +e.currentTarget.value : null })}>
                <option value="">{tx('Giữ gốc', 'Keep source')}</option>{LUNA_MP3.sampleRates.map((r) => <option key={r} value={r}>{fmtHz(r)}</option>)}</select></label>
              <label>{tx('Bitrate', 'Bitrate')}<select data-al="up-kbps" value={o.kbps} onChange={(e) => set({ kbps: +e.currentTarget.value })}>
                {LUNA_MP3.bitrates.map((k) => <option key={k} value={k}>{k} kb/s</option>)}</select></label>
              <label class="al-chk"><input type="checkbox" data-al="up-silence" checked={o.trimSilence} onChange={(e) => set({ trimSilence: e.currentTarget.checked })} />{tx('Cắt im lặng đầu/cuối', 'Trim silence')}</label>
              <label class="al-chk"><input type="checkbox" data-al="up-norm" checked={o.normalize} onChange={(e) => set({ normalize: e.currentTarget.checked })} />{tx('Chuẩn hoá âm lượng (-1 dBFS)', 'Normalize (-1 dBFS)')}</label>
              <label>{tx('Cắt từ', 'From')}<input type="number" step="0.01" min="0" data-al="up-trim0" value={o.t0} placeholder="0" onInput={(e) => set({ t0: e.currentTarget.value })} /><em>s</em></label>
              <label>{tx('đến', 'to')}<input type="number" step="0.01" min="0" data-al="up-trim1" value={o.t1} placeholder={info.duration.toFixed(2)} onInput={(e) => set({ t1: e.currentTarget.value })} /><em>s</em></label>
            </div>
            <div class="al-ba" data-al="up-ba">
              <div data-al="up-before"><span class="muted small">{tx('Trước', 'Before')}</span><b class="mono">{(info.codec || '?').toUpperCase()} · {fmtB(info.bytes)} · {fmtS(info.duration)} · {fmtHz(info.sampleRate)} · {chName(info.channels)}</b></div>
              <Icon name="chevron" size={14} class="al-ba-arrow" />
              <div data-al="up-after">
                <span class="muted small">{tx('Sau (Luna)', 'After (Luna)')}</span>
                {busy && !res && <b class="mono warmtx">{tx('Đang nén…', 'Encoding…')}</b>}
                {res && (
                  <b class="mono" data-after-bytes={res.meta.bytes} data-after-rate={res.meta.sampleRate} data-after-ch={res.meta.channels} data-after-kbps={res.meta.kbps}>
                    MP3 · {fmtB(res.meta.bytes)} · {fmtS(res.meta.duration)} · {fmtHz(res.meta.sampleRate)} · {chName(res.meta.channels)} · {res.meta.kbps} kb/s
                    <span class={delta > 0 ? 'bad' : 'good'}> ({delta > 0 ? '+' : ''}{delta}%)</span>
                  </b>
                )}
              </div>
              {res && <span class="small muted" data-al="up-stats">{tx('đỉnh', 'peak')} {res.stats.peak.toFixed(3)} · RMS {res.stats.rms.toFixed(3)} · gain ×{res.stats.gain}{res.stats.clipped ? <span class="bad"> · {tx('méo', 'clipped')} {res.stats.clipped}</span> : null}{measured != null ? <span> · {tx('giải mã thử', 'decoded')} {fmtS(measured)}</span> : null}</span>}
            </div>
            {res && res.meta.sampleRate !== (o.sampleRate || res.meta.src.sampleRate) && <p class="small warmtx al-note" data-al="up-rate-note">{tx('Bộ mã hoá MP3 tự hạ tần số ở bitrate thấp (stereo < 128 kb/s, mono < 64 kb/s); trình duyệt tự nâng lại khi phát.', 'The MP3 encoder lowers the sample rate by itself at low bitrates (stereo < 128 kb/s, mono < 64 kb/s); the browser resamples on playback.')}</p>}
            {cerr && <p class="bad small" data-al="up-error">{cerr}</p>}
            <p class={'small al-note ' + (over ? 'warmtx' : 'muted')} data-al="up-budget">{tx('Âm thanh của bản xuất nếu áp dụng', 'Export audio if applied')}: <b class="mono">{fmtB(after)}</b> / {fmtB(AUDIO_BUDGET_BYTES)}{over ? ' · ' + tx('vượt ngân sách', 'over budget') : ''}</p>
          </>
        )}
        <div class="al-dlg-b">
          <button class={'btn' + (play === 'src' ? ' on' : '')} data-al="up-play-src" disabled={!src} onClick={playSrc}><Icon name={play === 'src' ? 'pause' : 'play'} size={14} />{tx('Nghe bản gốc', 'Play original')}</button>
          <button class={'btn' + (play === 'out' ? ' on' : '')} data-al="up-play-out" disabled={!res} onClick={playOut}><Icon name={play === 'out' ? 'pause' : 'play'} size={14} />{tx('Nghe bản đã nén', 'Play converted')}</button>
          <span class="grow" />
          <button class="btn" data-al="up-cancel" onClick={close}>{tx('Huỷ', 'Cancel')}</button>
          <button class="btn primary" data-al="up-apply" disabled={!res || busy || !name.trim()} onClick={apply}>{tx('Áp dụng', 'Apply')}</button>
        </div>
      </div>
    </div>
  );
}

