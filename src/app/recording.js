// Preview recording: MediaRecorder over canvas.captureStream. Video only (the preview audio runs through WebAudio,
// not a MediaStream, so there is no track to add without touching the runtime).
// Nothing here starts timers or touches the DOM; the caller owns the button, elapsed clock and download.
const MIME_TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const FPS = 30;

// true when the environment can record at all (MediaRecorder + canvas captureStream)
export function isRecordingSupported() {
  return typeof globalThis.MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

// first MIME type the browser accepts, or null
export function pickMimeType(isTypeSupported = (m) => globalThis.MediaRecorder.isTypeSupported(m)) {
  return MIME_TYPES.find((m) => { try { return isTypeSupported(m); } catch { return false; } }) || null;
}

// createRecorder(canvas) -> { state: 'idle' | 'recording' | 'stopping', supported, mimeType, start(), stop() }
// stop() resolves with the Blob of the take (null if nothing was recorded). If MediaRecorder stops by itself,
// state returns to 'idle' and the Blob is still available from stop().
export function createRecorder(canvas) {
  const mimeType = isRecordingSupported() && canvas && typeof canvas.captureStream === 'function' ? pickMimeType() : null;
  const rec = { state: 'idle', supported: !!mimeType, mimeType, start, stop };
  let mr = null;
  let stream = null;
  let chunks = [];
  let finished = null; // Promise<Blob> of the current take

  function release() {
    rec.state = 'idle';
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    stream = null;
  }

  function start() {
    if (!rec.supported) throw new Error('recording unsupported');
    if (rec.state !== 'idle') return;
    stream = canvas.captureStream(FPS);
    chunks = [];
    mr = new globalThis.MediaRecorder(stream, { mimeType });
    finished = new Promise((resolve, reject) => {
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = () => { const blob = new Blob(chunks, { type: mimeType }); release(); resolve(blob); };
      mr.onerror = (e) => { release(); reject((e && e.error) || new Error('recording error')); };
    });
    mr.start(1000);
    rec.state = 'recording';
  }

  function stop() {
    if (rec.state === 'recording') { rec.state = 'stopping'; mr.stop(); }
    return finished || Promise.resolve(null);
  }

  return rec;
}
