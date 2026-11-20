// Bakes the fuel attendant's Unity clips (Worker.controller: Idle, Walking, Refueling, Painting) into data/models/worker.glb
// (scene extras lcClips, same format / decoder as the logger: pipeline/assets/logger_clips.mjs, src/runtime/logger_view.js decodeLoggerClips).
// Run after convert_models.mjs + optimize_glb.mjs (worker). Re-runnable: only the GLB JSON chunk changes.
//   node pipeline/assets/worker_clips.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeClips, readGlb, writeGlb } from './logger_clips.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GLB = path.join(ROOT, 'data/models/worker.glb');
const CLIPS = [ // Worker.controller states (Sleeping reuses the Idle clip)
  { name: 'Idle', anim: 'Assets/_Game/Animations/MC_Worker/MC_Worker_Idle.anim', state: 'Idle' },
  { name: 'Walking', anim: 'Assets/_Game/Animations/MC_Worker/MC_Worker_Walk.anim', state: 'Walking' },
  { name: 'Refueling', anim: 'Assets/_Game/Animations/MC_Worker/MC_Worker_GasStation.anim', state: 'Refueling' },
  { name: 'Painting', anim: 'Assets/_Game/Animations/MC_Worker/MC_Worker_Color.anim', state: 'Painting' },
];
process.env.UNITY_ROOT ||= path.resolve(ROOT, '../..');
const { json, rest } = readGlb(fs.readFileSync(GLB));
const scene = json.scenes[json.scene || 0];
scene.extras = { ...(scene.extras || {}) }; delete scene.extras.lcClips;
scene.extras.lcClips = await bakeClips(json, CLIPS);
fs.writeFileSync(GLB, writeGlb(json, rest));
const c = scene.extras.lcClips;
console.log('worker clips', c.clips.map((x) => `${x.name} ${x.duration}s ${x.frames}f rot${x.rot.length} pos${x.pos.length} unbound:${x.unbound.join(',')}`), 'bones', c.bones.length, fs.statSync(GLB).size, 'bytes');
// index.json: the baked clip table (build_index.mjs only knows the FBX takes)
const INDEX = path.join(ROOT, 'data/models/index.json');
const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const m = idx.models.find((x) => x.id === 'worker');
if (m) { m.clips = c.clips.map((x) => ({ name: x.name, state: x.state, duration: x.duration, source: x.source, baked: 'scene.extras.lcClips' })); m.bytes = fs.statSync(GLB).size; fs.writeFileSync(INDEX, JSON.stringify(idx, null, 1)); }
