// Uploaded audio clips (docs/AUDIO.md §14). level.audioUploads = { "up_<slug>": { mime:'audio/mpeg', b64, meta } }.
// The Studio converts every upload to the Luna sound format (MP3, see LUNA_MP3) before it is stored, so the export just ships the
// bytes. Top-level key on purpose: src/shared/audio.js (read by the playable runtime) knows nothing about it, and the export strips it
// from the level it embeds (the bytes travel in the audio bank). Pure, no imports.
export const UPLOAD_PREFIX = 'up_';
export const UPLOAD_MAX_INPUT_BYTES = 10 * 1024 * 1024; // input file cap (before conversion)
export const UPLOAD_MAX_SECONDS = 180;                  // decoded length cap (a 3 min track = ~1.4 MB at 64 kb/s mono)

// Measured from the real Luna build /Downloads/AM_PLA_HighPrice_CTA_build.html (7 clips, docs/AUDIO.md §14): every clip is
// MP3, MPEG-1 Layer III, CBR, mono, 44.1 kHz (one 48 kHz = its source rate), ID3v2 + Xing "Info" frame + LAME tag (ffmpeg libmp3lame,
// "Lavc58.35"). SFX = 128 kb/s, the 30 s music clip = 64 kb/s.
export const LUNA_MP3 = {
  mime: 'audio/mpeg',
  codec: 'mp3',
  bitrates: [32, 48, 64, 96, 128, 160],
  sampleRates: [22050, 32000, 44100, 48000],
  defaults: {
    sfx: { kbps: 128, channels: 'mono', sampleRate: null },   // null = keep the source rate when it is 32/44.1/48 kHz, else 44.1 kHz
    music: { kbps: 64, channels: 'mono', sampleRate: null },
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const ID_RE = /^up_[a-z0-9_]{1,40}$/;

export const isUploadId = (id) => typeof id === 'string' && ID_RE.test(id);

// valid uploads of a level: {id: {mime, b64, meta}} (the entries themselves, no copies); {} when none
export function uploadsOf(level) {
  const u = level && level.audioUploads;
  if (!isObj(u)) return {};
  const out = {};
  for (const [id, e] of Object.entries(u)) if (isUploadId(id) && isObj(e) && typeof e.b64 === 'string' && e.b64 && typeof e.mime === 'string') out[id] = e;
  return out;
}

// export: the level without audioUploads (same object when it has none, so untouched exports stay byte-identical)
export function stripUploads(level) {
  if (!level || !('audioUploads' in level)) return level;
  const { audioUploads, ...rest } = level; // eslint-disable-line no-unused-vars
  return rest;
}

// "Kêu to.wav" -> "up_keu_to"; unique against `taken` (ids already in use)
export function uploadIdFor(name, taken = []) {
  const slug = String(name || 'clip').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'clip';
  let id = UPLOAD_PREFIX + slug, n = 2;
  while (taken.includes(id)) id = `${UPLOAD_PREFIX}${slug}_${n++}`;
  return id;
}
