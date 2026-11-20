// Preview record button: red dot + mm:ss while recording; saves lumber-preview-<timestamp>.webm on stop.
// Stops by itself on unmount and whenever restartKey changes (preview restart / playable rebuild).
import { useEffect, useRef, useState } from 'preact/hooks';
import { M } from './store.js';
import { t } from './ui.jsx';
import { downloadBlob } from './commands.js';
import { createRecorder, isRecordingSupported } from './recording.js';

const pad2 = (n) => String(n).padStart(2, '0');

// finish a take: stop the recorder and save what it captured (partial takes are kept too)
function finish(cur) {
  clearInterval(cur.timer);
  cur.r.stop().then((blob) => {
    if (!blob || !blob.size) return;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    downloadBlob(`lumber-preview-${stamp}.webm`, blob);
  }).catch(() => M.toast('err', 'rec.failed'));
}

export function RecordButton({ getCanvas, restartKey }) {
  const ref = useRef(null); // { r, t0, timer } while recording
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const supported = isRecordingSupported();

  const stopNow = () => {
    const cur = ref.current;
    if (!cur) return;
    ref.current = null;
    setRecording(false);
    finish(cur);
  };

  const start = () => {
    const canvas = getCanvas && getCanvas();
    const r = createRecorder(canvas);
    if (!r.supported) return;
    try { r.start(); } catch { M.toast('err', 'rec.failed'); return; }
    const cur = { r, t0: Date.now(), timer: null };
    cur.timer = setInterval(() => {
      if (cur.r.state === 'idle') { stopNow(); return; } // MediaRecorder ended by itself
      setSecs(Math.floor((Date.now() - cur.t0) / 1000));
    }, 250);
    ref.current = cur;
    setSecs(0);
    setRecording(true);
  };

  // preview restarted or playable rebuilt: the take belongs to the old run
  useEffect(() => { stopNow(); }, [restartKey]);
  // unmount: save what was captured, without touching state
  useEffect(() => () => { const cur = ref.current; ref.current = null; if (cur) finish(cur); }, []);

  const label = recording ? t('rec.stop') : (supported ? t('rec.start') : t('rec.unsupported'));
  return (
    <button class={'icb rec' + (recording ? ' on' : '')} disabled={!supported} aria-pressed={recording}
      title={label} aria-label={label} data-pv="rec" onClick={() => (recording ? stopNow() : start())}>
      <span aria-hidden="true" style={{ display: 'inline-block', width: '9px', height: '9px', borderRadius: '50%', border: '2px solid #e5484d', background: recording ? '#e5484d' : 'transparent', verticalAlign: 'middle' }} />
      {recording && <span class="mono" style={{ marginLeft: '4px' }}>{pad2(Math.floor(secs / 60))}:{pad2(secs % 60)}</span>}
    </button>
  );
}
