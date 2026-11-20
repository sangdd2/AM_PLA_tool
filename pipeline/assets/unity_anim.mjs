// Minimal reader for Unity text AnimationClip (.anim, YAML, generic rig, uncompressed curves).
// parseAnim(text) -> { name, sampleRate, stopTime, loop, rotation:[{path, keys:[{t,v:[x,y,z,w],i:[..],o:[..]}]}],
//                      position:[...v:[x,y,z]], scale:[...], euler:[...] }
// evalCurve(keys, t): Unity Hermite (non-weighted: weightedMode 0 only; asserts), clamped at the ends.
const NUM = '(-?[0-9.eE+-]+|-?Infinity|NaN)';
const vecRe = (n) => new RegExp(String.raw`\{x: ${NUM}, y: ${NUM}, z: ${NUM}${n === 4 ? `, w: ${NUM}` : ''}\}`);

function section(text, name) {
  const start = text.indexOf(`\n  ${name}:`);
  if (start < 0) return '';
  const rest = text.slice(start + 1);
  const m = /\n  m_[A-Za-z]+:/.exec(rest.slice(3));
  return m ? rest.slice(0, m.index + 3) : rest;
}

function parseCurves(sec, dim) {
  const out = [];
  if (!sec || /: \[\]\s*$/.test(sec.split('\n')[0])) return out;
  const vr = vecRe(dim);
  for (const block of sec.split('\n  - curve:').slice(1)) {
    const path = (/\n    path: ?(.*)/.exec(block) || [])[1] ?? '';
    const keys = [];
    for (const kb of block.split('\n      - serializedVersion: 3').slice(1)) {
      const t = parseFloat(/time: ([^\n]+)/.exec(kb)[1]);
      const g = (k) => { const m = new RegExp(String.raw`\n\s+${k}: (\{[^\n]*\})`).exec(kb); const r = m && vr.exec(m[1]); return r ? r.slice(1, dim + 1).map(Number) : null; };
      const wm = /weightedMode: (\d+)/.exec(kb);
      keys.push({ t, v: g('value'), i: g('inSlope'), o: g('outSlope'), w: wm ? +wm[1] : 0 });
    }
    out.push({ path: path.trim(), keys });
  }
  return out;
}

export function parseAnim(text) {
  const name = (/\n  m_Name: (.*)/.exec(text) || [])[1];
  const sampleRate = +(/\n  m_SampleRate: ([^\n]+)/.exec(text) || [0, 30])[1];
  const stopTime = +(/\n    m_StopTime: ([^\n]+)/.exec(text) || [0, 0])[1];
  const startTime = +(/\n    m_StartTime: ([^\n]+)/.exec(text) || [0, 0])[1];
  const loop = /\n    m_LoopTime: 1/.test(text);
  return {
    name, sampleRate, startTime, stopTime, loop,
    rotation: parseCurves(section(text, 'm_RotationCurves'), 4),
    position: parseCurves(section(text, 'm_PositionCurves'), 3),
    scale: parseCurves(section(text, 'm_ScaleCurves'), 3),
    euler: parseCurves(section(text, 'm_EulerCurves'), 3),
    hasRootMotion: /\n  m_HasGenericRootTransform: 1/.test(text),
    events: /\n  m_Events: \[\]/.test(text) ? 0 : 1,
  };
}

// Unity AnimationCurve evaluation per component (Hermite, slopes in value/s). Infinite slope = step.
export function evalCurve(keys, t, out = []) {
  const n = keys.length, dim = keys[0].v.length;
  if (t <= keys[0].t || n === 1) { for (let c = 0; c < dim; c++) out[c] = keys[0].v[c]; return out; }
  if (t >= keys[n - 1].t) { for (let c = 0; c < dim; c++) out[c] = keys[n - 1].v[c]; return out; }
  let a = 0;
  while (a < n - 2 && keys[a + 1].t <= t) a++;
  const k0 = keys[a], k1 = keys[a + 1], dt = k1.t - k0.t, s = (t - k0.t) / dt;
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  for (let c = 0; c < dim; c++) {
    const m0 = k0.o[c], m1 = k1.i[c];
    if (!Number.isFinite(m0) || !Number.isFinite(m1)) { out[c] = k0.v[c]; continue; }
    out[c] = h00 * k0.v[c] + h10 * dt * m0 + h01 * k1.v[c] + h11 * dt * m1;
  }
  return out;
}
