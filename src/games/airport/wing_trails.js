// The two TrailRenderers under Trail_Smoke in Assets/Prefab/Bot_{1,2,3}.
// Offsets are in the plane root's Three coordinates (Unity Z reflected; Bot_1's trail parent also turns 180°).
import * as THREE from 'three';

const WINGS = {
  plane_01: { x: 5.39, z: 1, widths: [0.59905624, 0.59905624] },
  plane_02: { x: 5.4, z: 0, widths: [0.59905624, 0.59905624] },
  plane_05b: { x: 6.3, z: 2.3, widths: [1, 0.9962959] },
};
const LIFETIME = 0.2, MIN_DISTANCE = 0.1, CAPACITY = 48;

function wing(root, anchor, width, material) {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array(6 * CAPACITY), 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Float32BufferAttribute(new Float32Array(8 * CAPACITY).fill(1), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const indices = [];
  for (let i = 0; i < 2 * (CAPACITY - 1); i += 2) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = anchor.x < 0 ? 'Trail_Smoke.Left' : 'Trail_Smoke.Right';
  mesh.frustumCulled = false;
  mesh.visible = false;
  root.add(mesh);

  const points = Array.from({ length: CAPACITY }, () => new THREE.Vector3());
  const times = new Float64Array(CAPACITY);
  const tip = new THREE.Vector3(), side = new THREE.Vector3();
  let first = 0, count = 0;
  const index = (i) => (first + i) % CAPACITY;
  function update(plane, facing, t, reset) {
    if (reset) count = 0;
    const cutoff = t - LIFETIME;
    while (count > 1 && times[index(1)] <= cutoff) { first = index(1); count--; }
    tip.copy(anchor).applyMatrix4(plane.matrixWorld);
    if (!count || tip.distanceToSquared(points[index(count - 1)]) >= MIN_DISTANCE * MIN_DISTANCE) {
      if (count === CAPACITY) { first = index(1); count--; }
      const i = index(count++);
      points[i].copy(tip);
      times[i] = t;
    }
    // Clip the oldest segment at the lifetime boundary. A slow render frame or
    // sped-up preview can move farther than a full trail between two samples.
    if (count > 1 && times[first] < cutoff) {
      const next = index(1);
      points[first].lerp(points[next], (cutoff - times[first]) / (times[next] - times[first]));
      times[first] = cutoff;
    }
    if (count === 1) times[first] = t;
    mesh.visible = count > 1;
    if (!mesh.visible) return;
    for (let i = 0; i < count; i++) {
      const k = index(i), point = points[k];
      const age = Math.min(1, Math.max(0, (t - times[k]) / LIFETIME));
      // Cubic Hermite width curve in the prefab, with endpoint tangents 0 and -1.2251499.
      const w = width * (1 - 3 * age * age + 2 * age ** 3) + 1.2251499 * age * age * (1 - age);
      side.subVectors(points[index(Math.min(count - 1, i + 1))], points[index(Math.max(0, i - 1))]).cross(facing).setLength(w / 2);
      position.setXYZ(2 * i, point.x - side.x, point.y - side.y, point.z - side.z);
      position.setXYZ(2 * i + 1, point.x + side.x, point.y + side.y, point.z + side.z);
      const alpha = 1 - (1 - 0.46666667) * Math.min(1, age / (49344 / 65535));
      color.setW(2 * i, alpha);
      color.setW(2 * i + 1, alpha);
    }
    geometry.setDrawRange(0, 6 * (count - 1));
    position.needsUpdate = color.needsUpdate = true;
  }
  return { update, dispose() { mesh.removeFromParent(); geometry.dispose(); } };
}

export function createWingTrails(scene, plane) {
  const { x, z, widths } = WINGS[plane.userData.model] || WINGS.plane_01;
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
  const wings = [-x, x].map((offset, i) => wing(scene, new THREE.Vector3(offset, 1.79, z), widths[i], material));
  const facing = new THREE.Vector3();
  let lastTime = -Infinity;
  return {
    update(camera, t, dt) {
      const reset = t < lastTime || (dt === 0 && t !== lastTime);
      plane.updateWorldMatrix(true, false);
      camera.getWorldDirection(facing);
      for (const trail of wings) trail.update(plane, facing, t, reset);
      lastTime = t;
    },
    dispose() { for (const trail of wings) trail.dispose(); material.dispose(); },
  };
}
