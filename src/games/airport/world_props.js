// Cheap animated scene props of Map4 (owner VIEW, docs/VIEW.md §4): sky gradient background, water shimmer (shader patch on
// the 'Warter' material), the 4 scissor lifts going up and down, the fish flag swaying. Works on the createWorld node API;
// every missing node is skipped. update(t) is allocation free.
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

export function createProps(world, scene) {
  const sky = skyTexture();
  if (sky) scene.background = sky;
  const uni = { uTime: { value: 0 } };
  const lifts = new Map(); // x key -> [{obj, home, h}]
  const flags = [];
  for (const id of world.nodeIds()) {
    const info = world.nodeInfo(id);
    if (!info) continue;
    const obj = world.getNodeObject(id);
    if (info.model === SCISSOR) {
      const k = Math.round(info.world.pos[0]);
      if (!lifts.has(k)) lifts.set(k, []);
      lifts.get(k).push({ obj, home: obj.matrix.clone(), y: info.world.pos[1] });
    } else if (info.model === FLAG) flags.push({ obj, home: obj.matrix.clone() });
    else if (info.node === 'Water' || /water/i.test(info.name)) obj.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.shimmer) o.material = shimmer(o.material, uni); });
  }
  const tmp = new THREE.Matrix4(), tmp2 = new THREE.Matrix4();
  const liftList = [...lifts.values()].map((parts, i) => {
    const y0 = Math.min(...parts.map((p) => p.y)), y1 = Math.max(...parts.map((p) => p.y));
    return { parts: parts.map((p) => ({ ...p, f: y1 > y0 ? (p.y - y0) / (y1 - y0) : 0 })), phase: i * 1.7 };
  });
  return {
    lifts: liftList.length, flags: flags.length,
    update(t) {
      uni.uTime.value = t;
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

// water: moving light bands + sparkles added to the diffuse colour (no texture read, two sines)
function shimmer(mat, uni) {
  const m = mat.clone();
  m.userData.shimmer = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uTime;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  float wv = sin(vWPos.x * 0.09 + uTime * 1.3) * sin(vWPos.z * 0.11 - uTime * 1.1) + 0.5 * sin((vWPos.x + vWPos.z) * 0.23 + uTime * 2.1);
  gl_FragColor.rgb += vec3(0.10, 0.13, 0.15) * smoothstep(0.75, 1.4, wv);`);
  };
  m.customProgramCacheKey = () => 'tm-water-shimmer';
  return m;
}
