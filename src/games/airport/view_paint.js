// PaintShop view (docs/SIM.md PaintShop): lift node rises liftRise*liftT, smoke while painting, plane material swap. Reads snapshots only.
// Smoke = CPU particle emitter (smoke_emitter.js), created when a gate first paints; smokeNodes of the layout are toggled too.
import { createSmokeEmitter } from './smoke_emitter.js';
export function createPaintShop({ layout, world, bank, scene, THREE, liftPlane }) {
  const gates = (layout.gates || []).map((g) => {
    const p = g.paint;
    if (!p) return null;
    const lift = p.liftNode ? world.getNodeObject(p.liftNode) : null;
    const smoke = (p.smokeNodes || []).map((id) => world.getNodeObject(id)).filter(Boolean);
    smoke.forEach((o) => { o.visible = false; });
    const spots = p.smoke?.length ? p.smoke.map((m) => ({ pos: m.pos, k: (m.scale?.[0] || 3) / 3 })) : [{ pos: [p.liftPos[0], p.liftPos[1] + p.liftRise + 1, p.liftPos[2]], k: 1 }]; // layout smoke[] positions, else above the lift
    return { p, spots, lift, home: lift ? lift.matrix.clone() : null, smoke, sessions: [], n: 0, on: false };
  });
  // VFX_Smoke_Washing.prefab -> smoke_emitter.js (3 draw calls for every gate). A gate keeps a few paint sessions {t0, t1}; particles of an ended
  // session die naturally. Everything is a function of the clock `t`, so a seek backwards just drops/reopens sessions.
  let emitter = null;
  const sources = [];
  const track = (G, on, t) => {
    const ss = G.sessions;
    while (ss.length && ss[ss.length - 1].t0 > t) ss.pop(); // seek back
    const l = ss[ss.length - 1];
    if (on) { if (!l || (l.t1 !== Infinity && t - l.t1 > 0.3)) ss.push({ t0: t, t1: Infinity, id: G.n++ }); else l.t1 = Infinity; } // t1 > t after a seek: reopen
    else if (l && l.t1 === Infinity) l.t1 = t;
    while (ss.length > 2 || (ss[0] && t - ss[0].t1 > 4)) ss.shift(); // longest Ball life 3 s + burst
  };
  const T = new THREE.Matrix4();
  const mats = new Map(); // name -> lifted material clone shared by all planes
  const matOf = (name) => {
    if (!mats.has(name)) {
      let m = null;
      try { m = (bank.unityMaterial ? bank.unityMaterial(name, { hasUv: true }) : bank.material(name, {}))?.clone() || null; } catch { m = null; }
      if (m && m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 0.4; }
      mats.set(name, m);
    }
    return mats.get(name);
  };
  return {
    // name null = restore the original materials (kept in userData.origMat)
    paintPlane(obj, name) {
      if ((obj.userData.paint || null) === name) return;
      const m = name ? matOf(name) : null;
      if (name && !m) return; // unknown material: skip the swap like Unity with an empty slot
      obj.userData.paint = name;
      obj.traverse((o) => {
        if (!o.isMesh || o.userData.trail) return;
        o.userData.origMat ??= o.material;
        o.material = m && !o.userData.origMat.transparent ? m : o.userData.origMat;
      });
    },
    update(snapGates, t) {
      for (const sg of snapGates) {
        const G = gates[sg.index];
        if (!G || sg.liftT === undefined) continue;
        if (G.lift) { G.lift.matrix.copy(T.makeTranslation(0, G.p.liftRise * sg.liftT, 0)).multiply(G.home); G.lift.matrixWorldNeedsUpdate = true; }
        if (G.on !== !!sg.painting) { G.on = !!sg.painting; G.smoke.forEach((o) => { o.visible = G.on; }); }
        track(G, G.on, t);
      }
      sources.length = 0;
      gates.forEach((G, gi) => G?.sessions.forEach((ss) => G.spots.forEach((sp, pi) => sources.push({ pos: [sp.pos[0], sp.pos[1], -sp.pos[2]], S: sp.k * 3, t0: ss.t0, t1: ss.t1, seed: gi * 13 + pi * 5 + ss.id * 29 + 1 }))));
      if (!emitter && sources.length) emitter = createSmokeEmitter({ THREE, scene, maxSources: gates.reduce((n, G) => n + (G ? G.spots.length * 2 : 0), 2) });
      emitter?.update(t, sources);
    },
    smokeStats: () => emitter?.stats() || { smoke: 0, ball: 0, burst: 0 },
    dispose() { emitter?.dispose(); mats.forEach((m) => m?.dispose()); },
  };
}
