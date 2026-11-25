// Fuel attendant view (owner VIEW, docs/VIEW.md §2): the baked Unity clips of Worker.controller (Idle / Walking / Refueling,
// data/models/worker.glb scene extras `lcClips`, pipeline/assets/worker_clips.mjs) on the skinned MC_Worker rig, driven by
// the sim snapshot gates[i].worker {pos, yaw, speed, anim, hose}. No foot slide: the Walking clip rate = ground speed /
// the clip's foot speed (meta footSpeed, GLB units per clip second, times the rig's world scale). Reads snapshots only.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const WORKER_SCALE = 5.5; // Map4 MC_Worker local scale (Worker > MC_Worker)
const BLEND = 0.2; // s, cross-fade (Worker.controller transitions 0.25 s)
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const decoded = new WeakMap(); // bank -> {clips, meta}
/** lcClips (scene extras) -> {clips: Map(name -> AnimationClip), meta: Map(name -> clip meta)}. MeshoptDecoder must be ready. */
export function decodeClips(lc) {
  const clips = new Map(), meta = new Map();
  if (!lc || lc.v !== 1 || !lc.data || !MeshoptDecoder.supported) return { clips, meta };
  const data = b64(lc.data);
  for (const c of lc.clips) {
    const times = Float32Array.from({ length: c.frames }, (_, i) => (i === c.frames - 1 ? c.duration : i / lc.fps));
    const tracks = [];
    if (c.rot.length) {
      const n = c.frames * c.rot.length, raw = new Uint8Array(n * 8);
      MeshoptDecoder.decodeVertexBuffer(raw, n, 8, data.subarray(c.r[0], c.r[0] + c.r[1]), 'QUATERNION');
      const i16 = new Int16Array(raw.buffer);
      c.rot.forEach((b, k) => {
        const v = new Float32Array(c.frames * 4);
        for (let j = 0; j < v.length; j += 4) {
          const o = k * c.frames * 4 + j;
          const x = i16[o] / 32767, y = i16[o + 1] / 32767, z = i16[o + 2] / 32767, w = i16[o + 3] / 32767, l = Math.hypot(x, y, z, w) || 1;
          v[j] = x / l; v[j + 1] = y / l; v[j + 2] = z / l; v[j + 3] = w / l;
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(`${lc.bones[b]}.quaternion`, times, v));
      });
    }
    if (c.pos.length) {
      const n = c.frames * c.pos.length, raw = new Uint8Array(n * 12);
      MeshoptDecoder.decodeVertexBuffer(raw, n, 12, data.subarray(c.p[0], c.p[0] + c.p[1]), 'EXPONENTIAL');
      const f32 = new Float32Array(raw.buffer);
      c.pos.forEach((b, k) => tracks.push(new THREE.VectorKeyframeTrack(`${lc.bones[b]}.position`, times, f32.slice(k * c.frames * 3, (k + 1) * c.frames * 3))));
    }
    clips.set(c.name, new THREE.AnimationClip(c.name, c.duration, tracks));
    meta.set(c.name, c);
  }
  return { clips, meta };
}

/** -> {obj (Group, matrixAutoUpdate false: the caller sets matrix = Unity pose), update(worker, dt), clip, rate, dispose} | null */
export function createWorkerView(bank) {
  const rig = bank && bank.cloneScene ? bank.cloneScene('worker') : null;
  if (!rig) return null;
  let lib = decoded.get(bank);
  if (!lib) { lib = decodeClips(rig.userData && rig.userData.lcClips); decoded.set(bank, lib); }
  const obj = new THREE.Group();
  obj.matrixAutoUpdate = false;
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false;
  holder.matrix.copy(FLIP).multiply(new THREE.Matrix4().makeScale(WORKER_SCALE, WORKER_SCALE, WORKER_SCALE));
  holder.add(rig);
  obj.add(holder);
  rig.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; }); // the bind box does not follow the clips
  const mixer = new THREE.AnimationMixer(rig);
  const actions = new Map([...lib.clips].map(([n, c]) => [n, mixer.clipAction(c)]));
  const rootBone = rig.getObjectByName('root');
  const tmpS = new THREE.Vector3();
  let cur = null, curName = null, speed = 0;
  function rigScale() { // world metres per GLB unit at the clip's root bone
    const p = (rootBone && rootBone.parent) || rig;
    p.updateWorldMatrix(true, false);
    return tmpS.setFromMatrixScale(p.matrixWorld).x;
  }
  function play(name) {
    const next = actions.get(name) || actions.get('Idle');
    if (!next || next === cur) return;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (cur) cur.crossFadeTo(next, BLEND, false); else next.fadeIn(0);
    cur = next; curName = name;
  }
  return {
    obj, rig,
    hand: rig.getObjectByName('Wrist_R'), // GeneratedRightHandEquipment follows this bone
    get clip() { return curName; },
    get rate() { return cur ? cur.getEffectiveTimeScale() : 0; },
    update(w, dt) {
      if (!actions.size || !w) return;
      play(w.anim || (w.moving ? 'Walking' : 'Idle'));
      const k = 1 - Math.exp(-Math.max(0, dt) / 0.08);
      speed += ((w.speed || 0) - speed) * k;
      if (curName === 'Walking') {
        const fs = ((lib.meta.get('Walking') || {}).footSpeed || 0) * rigScale();
        if (fs > 1e-4) cur.setEffectiveTimeScale(THREE.MathUtils.clamp(Math.max(speed, 0.5) / fs, 0.25, 4));
      }
      mixer.update(Math.max(0, dt));
    },
    dispose() { mixer.stopAllAction(); obj.removeFromParent(); },
  };
}
