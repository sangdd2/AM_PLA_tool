// Bakes the Map_4 penguin's Unity clip (Penguin.controller -> Penguin_Idle.anim) into data/models/m4_penguin.glb
// (scene extras lcClips, same format / decoder as the logger: pipeline/assets/logger_clips.mjs, src/runtime/logger_view.js decodeLoggerClips).
// Run after convert_models.mjs + optimize_glb.mjs (m4_penguin). Re-runnable: only the GLB JSON chunk changes.
//   node pipeline/assets/penguin_clips.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeClips, readGlb, writeGlb } from './logger_clips.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GLB = path.join(ROOT, 'data/models/m4_penguin.glb');
const CLIPS = [{ name: 'Idle', anim: 'Assets/_Game/Animations/Penguin/Penguin_Idle.anim', state: 'Idle' }];
process.env.UNITY_ROOT ||= path.resolve(ROOT, '../..');
const { json, rest } = readGlb(fs.readFileSync(GLB));
const scene = json.scenes[json.scene || 0];
scene.extras = { ...(scene.extras || {}) }; delete scene.extras.lcClips;
scene.extras.lcClips = await bakeClips(json, CLIPS);
fs.writeFileSync(GLB, writeGlb(json, rest));
const c = scene.extras.lcClips;
console.log('m4_penguin clips', c.clips.map((x) => `${x.name} ${x.duration}s ${x.frames}f rot${x.rot.length} pos${x.pos.length} unbound:${x.unbound.join(',')}`), 'bones', c.bones.length, fs.statSync(GLB).size, 'bytes');
