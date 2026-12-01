// Map4 sky, animated scissor lifts, fish flags and water clock.
import * as THREE from 'three';

const SCISSOR = 'scissor_up', FLAG = 'flag_fish';

export function skyTexture(top = '#5fb7ff', mid = '#bfe6ff', bottom = '#e9f7ff') {
  const c = (globalThis.document || {}).createElement ? document.createElement('canvas') : null;
  if (!c) return null;
  c.width = 2; c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(0.55, mid); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createProps(world, scene, skip = new Set()) {
  const skipped = (id) => { for (let i = 0; id && i < 32; i++) { if (skip.has(id)) return true; id = world.nodeInfo(id)?.parentId; } return false; };
  const sky = skyTexture();
  if (sky) scene.background = sky;
  const lifts = new Map(); // x key -> [{obj, home, h}]
  const flags = [];
  for (const id of world.nodeIds()) {
    const info = world.nodeInfo(id);
    if (!info) continue;
    const obj = world.getNodeObject(id);
    if (info.model === SCISSOR && !skipped(id)) {
      const k = Math.round(info.world.pos[0]);
      if (!lifts.has(k)) lifts.set(k, []);
      lifts.get(k).push({ obj, home: obj.matrix.clone(), y: info.world.pos[1] });
    } else if (info.model === FLAG) flags.push({ obj, home: obj.matrix.clone() });
  }
  const tmp = new THREE.Matrix4(), tmp2 = new THREE.Matrix4();
  const liftList = [...lifts.values()].map((parts, i) => {
    const y0 = Math.min(...parts.map((p) => p.y)), y1 = Math.max(...parts.map((p) => p.y));
    return { parts: parts.map((p) => ({ ...p, f: y1 > y0 ? (p.y - y0) / (y1 - y0) : 0 })), phase: i * 1.7 };
  });
  return {
    lifts: liftList.length, flags: flags.length,
    update(t) {
      world.update(t);
      // scissor lift: each stage rises in proportion to its height in the stack (top platform +2.4 m), 6 s cycle
      for (const L of liftList) {
        const s = 0.5 - 0.5 * Math.cos((t + L.phase) * (Math.PI * 2 / 6));
        for (const p of L.parts) {
          p.obj.matrix.copy(tmp.makeTranslation(0, p.f * 2.4 * s, 0)).multiply(p.home);
          p.obj.matrixWorldNeedsUpdate = true;
        }
      }
      for (const [i, F] of flags.entries()) {
        F.obj.matrix.copy(F.home).multiply(tmp2.makeRotationY(Math.sin(t * 2.3 + i) * 0.12));
        F.obj.matrixWorldNeedsUpdate = true;
      }
    },
  };
}
