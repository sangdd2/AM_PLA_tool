// PaintShop view (docs/SIM.md PaintShop): lift node rises liftRise*liftT, smoke while painting, plane material swap. Reads snapshots only.
// Smoke = a few shared-texture sprites per painting gate (1 draw call each, no particle system); smokeNodes of the layout are toggled too.
export function createPaintShop({ layout, world, bank, scene, THREE, liftPlane }) {
  const gates = (layout.gates || []).map((g) => {
    const p = g.paint;
    if (!p) return null;
    const lift = p.liftNode ? world.getNodeObject(p.liftNode) : null;
    const smoke = (p.smokeNodes || []).map((id) => world.getNodeObject(id)).filter(Boolean);
    smoke.forEach((o) => { o.visible = false; });
    const spots = p.smoke?.length ? p.smoke.map((m) => ({ pos: m.pos, k: (m.scale?.[0] || 3) / 3 })) : [{ pos: [p.liftPos[0], p.liftPos[1] + p.liftRise + 1, p.liftPos[2]], k: 1 }]; // layout smoke[] positions, else above the lift
    return { p, spots, lift, home: lift ? lift.matrix.clone() : null, smoke, puffs: null, on: false };
  });
  let tex = null;
  const puffTex = () => {
    if (tex) return tex;
    const c = globalThis.document?.createElement?.('canvas');
    const g = c && c.getContext('2d');
    if (!g) return null;
    c.width = c.height = 64;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (tex = new THREE.CanvasTexture(c));
  };
  const mk = (G) => {
    const map = puffTex();
    G.puffs = G.spots.flatMap((sp) => Array.from({ length: 6 }, (_, i) => ({ sp, i }))).map(({ sp, i }) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, color: 0xdddddd })); s.userData = { sp, i }; s.visible = false; scene.add(s); return s; });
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
        if (G.on && !G.puffs) mk(G);
        if (!G.puffs) continue;
        G.puffs.forEach((s) => {
          const { sp, i } = s.userData, [x, y, z] = sp.pos;
          const u = (t * 0.6 + i / 6) % 1; // 0..1 life, staggered
          s.visible = G.on;
          s.position.set(x + Math.sin(i * 2.1) * 1.2 * sp.k, y + u * 4 * sp.k, -z + Math.cos(i * 2.1) * 1.2 * sp.k);
          s.scale.setScalar((2 + u * 4) * sp.k); s.material.opacity = 0.7 * (1 - u);
        });
      }
    },
    dispose() { for (const G of gates) G?.puffs?.forEach((s) => { s.removeFromParent(); s.material.dispose(); }); mats.forEach((m) => m?.dispose()); tex?.dispose(); },
  };
}
