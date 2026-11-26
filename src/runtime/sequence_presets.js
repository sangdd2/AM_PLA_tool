// Built-in intro/outro presets (owner INTROOUTRO, docs/INTROOUTRO.md): data/presets/*.json, registered for the studio,
// the exporter (which materialises the active preset into the shipped level) and tests. The ad runtime does not import this.
import wake from '../../data/presets/wake.json' with { type: 'json' };
import race from '../../data/presets/race.json' with { type: 'json' };
import unity from '../../data/presets/unity.json' with { type: 'json' };
import celebration from '../../data/presets/celebration.json' with { type: 'json' }; // OUTROFX (parametric outro)
import playful from '../../data/presets/playful.json' with { type: 'json' }; // OUTROFX (parametric outro)
import fun from '../../data/presets/fun.json' with { type: 'json' }; // FUN (parametric intro + outro, airport)
import fun3 from '../../data/presets/fun3.json' with { type: 'json' }; // FUN3 (Vui nhộn 3 – Toàn cảnh: whole-map overview outro, airport)
import fun2 from '../../data/presets/fun2.json' with { type: 'json' }; // FUN2 (Vui nhộn 2: PAOutroCamera outro, airport)
import { registerPresets } from '../shared/introoutro.js';

// EDITOR: the airport (Map4) preset: PAIntroCamera (follow the first entering plane <= 3 s, cut when it parks, 1 s cosine
// back to the gameplay pose) + PAOutroCamera (1 s to PA_CameraOutroPoint, fov 15, hold 1 s) + end card. Played by
// src/runtime/sequence_play.js; follow offsets come from level.layout.camera (start, intro.followReference).
export const AIRPORT_PRESET = {
  schema: 'lumbercity.iopreset/1', id: 'airport', airport: true,
  name: { vi: 'Sân bay (Unity Map4)', en: 'Airport (Unity Map4)' },
  desc: { vi: 'Camera bám máy bay đầu tiên tới khi nó đỗ (tối đa 3 s), về camera chơi 1 s; kết: camera lùi tới điểm outro 1 s, giữ 1 s rồi hiện màn kết.',
    en: 'Camera follows the first plane until it parks (max 3 s), 1 s back to gameplay; outro: 1 s to the outro point, 1 s hold, then the end card.' },
  look: { bg: 'linear-gradient(160deg,#103a5c 0%,#2f7fb8 100%)', accent: '#ffd23f', icon: 'unity' },
  intro: { handover: 4, skippable: false, scenes: [
    { id: 'a_follow', track: 'camera', kind: 'follow', at: 0, dur: 3, target: 'firstPlane', fov: 11, untilPark: true },
    { id: 'a_back', track: 'camera', kind: 'gameplay', at: 3, dur: 1, ease: 'cos' },
    { id: 'a_cap', track: 'text', kind: 'caption', at: 0.3, dur: 2.4, text: { vi: 'Sân bay của bạn!', en: 'Your airport!' }, pos: 'top', size: 34 },
    { id: 'a_hand', track: 'control', kind: 'handover', at: 4 },
  ] },
  outro: { scenes: [
    { id: 'a_out', track: 'camera', kind: 'pose', at: 0, dur: 1, ease: 'cos', pos: [-190, 374, -84.2], rot: [0.3904, 0.3468, -0.1617, 0.8373], fov: 15 },
    { id: 'a_win', track: 'text', kind: 'caption', at: 0.2, dur: 1.7, text: { vi: 'Tuyệt vời!', en: 'Awesome!' }, pos: 'center', size: 44, when: 'completed' },
    { id: 'a_end', track: 'endcard', kind: 'endcard', at: 2 },
  ] },
  strings: {},
};

export const BUILTIN_PRESETS = { airport: AIRPORT_PRESET, fun, fun2, fun3, wake, race, unity, celebration, playful };
registerPresets(BUILTIN_PRESETS);
