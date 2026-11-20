// Worker clip decoder (owner OPTIMIZE): scene.extras.lcClips written by pipeline/assets/worker_clips.mjs (v1, meshopt
// vertex codec: rotations QUATERNION 16-bit, positions EXPONENTIAL). Same format as the reference studio's logger clips.
import * as THREE from 'three';

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** lcClips -> Map(name -> THREE.AnimationClip). decoder = three's MeshoptDecoder (ready). */
export function decodeClips(lc, decoder) {
  const clips = new Map();
  if (!lc || lc.v !== 1 || !lc.data) return clips;
  const data = b64(lc.data);
  for (const c of lc.clips) {
    const times = Float32Array.from({ length: c.frames }, (_, i) => (i === c.frames - 1 ? c.duration : i / lc.fps));
    const tracks = [];
    if (c.rot.length) {
      const n = c.frames * c.rot.length, raw = new Uint8Array(n * 8);
      decoder.decodeVertexBuffer(raw, n, 8, data.subarray(c.r[0], c.r[0] + c.r[1]), 'QUATERNION');
      const i16 = new Int16Array(raw.buffer);
      c.rot.forEach((b, k) => {
        const v = new Float32Array(c.frames * 4);
        for (let j = 0; j < v.length; j += 4) {
          const o = k * c.frames * 4 + j;
          const x = i16[o] / 32767, y = i16[o + 1] / 32767, z = i16[o + 2] / 32767, w = i16[o + 3] / 32767;
          const l = Math.hypot(x, y, z, w) || 1;
          v[j] = x / l; v[j + 1] = y / l; v[j + 2] = z / l; v[j + 3] = w / l;
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(`${lc.bones[b]}.quaternion`, times, v));
      });
    }
    if (c.pos.length) {
      const n = c.frames * c.pos.length, raw = new Uint8Array(n * 12);
      decoder.decodeVertexBuffer(raw, n, 12, data.subarray(c.p[0], c.p[0] + c.p[1]), 'EXPONENTIAL');
      const f32 = new Float32Array(raw.buffer);
      c.pos.forEach((b, k) => tracks.push(new THREE.VectorKeyframeTrack(`${lc.bones[b]}.position`, times, f32.slice(k * c.frames * 3, (k + 1) * c.frames * 3))));
    }
    clips.set(c.name, new THREE.AnimationClip(c.name, c.duration, tracks));
  }
  return clips;
}
