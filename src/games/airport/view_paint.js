// PaintShop view (docs/SIM.md PaintShop): lift node rises liftRise*liftT, smoke while painting, plane material swap. Reads snapshots only.
// Smoke = 8 shared-texture sprites per spot, built when a gate first paints (1 draw call each, no particle system); smokeNodes of the layout are toggled too.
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
  // VFX_Smoke_Washing.prefab (scale 3): "VFX_Smoke_Washing" = pink-white mist (life 1-2 s, rate 2-3/s, size 4-6 x scale growing 0.5->1,
  // alpha 0 -> 0.6 -> 0, rise 0.2-0.5 x scale), "Ball" = white puffs (life 1-3 s, rate 1-3/s, size 1-2.5 x scale, speed 1-3, gravity -0.2).
  const KINDS = [{ n: 5, color: 0xfbcadc, life: [1, 2], size: [4, 6], g0: 0.5, rise: 0.35, a: 0.6 }, { n: 3, color: 0xffffff, life: [1, 3], size: [1, 2.5], g0: 1, rise: 2, a: 0.4 }];
  const hash = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const mk = (G) => {
    const map = puffTex();
    G.puffs = G.spots.flatMap((sp) => KINDS.flatMap((K, ki) => Array.from({ length: K.n }, (_, i) => ({ sp, K, i, r: hash(ki * 31 + i + 1), r2: hash(ki * 17 + i * 3 + 7) })))).map((u) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, color: u.K.color })); s.userData = u; s.visible = false; scene.add(s); return s; });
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
          const { sp, K, i, r, r2 } = s.userData, [x, y, z] = sp.pos, k = sp.k * 3;
          const life = K.life[0] + r * (K.life[1] - K.life[0]), u = (t / life + i / K.n) % 1; // staggered loop
          const ang = r2 * 6.283, rad = 0.6 * k * Math.sqrt(r);
          s.visible = G.on;
          s.position.set(x + Math.cos(ang) * rad, y + u * life * K.rise * k, -z + Math.sin(ang) * rad);
          s.scale.setScalar((K.size[0] + r2 * (K.size[1] - K.size[0])) * k * 1.25 * (K.g0 + (1 - K.g0) * u));
          s.material.opacity = K.a * Math.min(u / 0.3, 1) * (1 - Math.max((u - 0.6) / 0.4, 0)); // 0 -> a -> 0
        });
      }
    },
    dispose() { for (const G of gates) G?.puffs?.forEach((s) => { s.removeFromParent(); s.material.dispose(); }); mats.forEach((m) => m?.dispose()); tex?.dispose(); },
  };
}
