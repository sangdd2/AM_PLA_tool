// Small pure helpers for the preflight (BUILD): shared sim re-exports + entity world positions from env.graph.
export { validateLevel, pacingReport, createSim, createBot } from '../shared/index.js';

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
function qrot(q, v) {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [p[0], p[1], p[2]];
}

/**
 * Unity world positions of entity nodes in a compact env graph: Map(entity id -> [x,y,z]) (also keyed by node id).
 * TRS chain per node (pos = parent.pos + parent.rot * (parent.scale * local.pos)); exact for the uniform scales the
 * scene uses, good to centimetres otherwise (framing checks only).
 */
export function collectEntityPositions(env) {
  const out = new Map();
  const g = env && env.graph;
  if (!g || !Array.isArray(g.nodes)) return out;
  const W = [];
  g.nodes.forEach((n, i) => {
    const t = n.t || [0, 0, 0];
    const lp = t.slice(0, 3), lr = t.length >= 7 ? t.slice(3, 7) : [0, 0, 0, 1], ls = t.length >= 10 ? t.slice(7, 10) : [1, 1, 1];
    const P = n.p >= 0 ? W[n.p] : null;
    let w;
    if (!P) w = { pos: lp, rot: lr, scale: ls };
    else {
      const sp = [lp[0] * P.scale[0], lp[1] * P.scale[1], lp[2] * P.scale[2]];
      const r = qrot(P.rot, sp);
      w = { pos: [P.pos[0] + r[0], P.pos[1] + r[1], P.pos[2] + r[2]], rot: qmul(P.rot, lr), scale: [P.scale[0] * ls[0], P.scale[1] * ls[1], P.scale[2] * ls[2]] };
    }
    W[i] = w;
    if (n.e) {
      if (n.e.id) out.set(n.e.id, w.pos);
      out.set(n.i, w.pos);
    }
  });
  return out;
}
