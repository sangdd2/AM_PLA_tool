import * as THREE from 'three';
import fs from 'fs';
const l = JSON.parse(fs.readFileSync('data/maps/map2/map2.json')).layout;
const pts = []; const walk = (v) => { if (Array.isArray(v)) { if (v.length >= 3 && v.every((x) => typeof x === 'number')) pts.push([v[0], v[2]]); else v.forEach(walk); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
['routesSampled', 'points', 'slots', 'gates'].forEach((k) => walk(l[k]));
const g = l.camera.gameplay, cam = new THREE.PerspectiveCamera(g.fov, 390 / 844, 0.3, 1000);
cam.position.set(g.pos[0], g.pos[1], -g.pos[2]); cam.quaternion.set(-g.rot[0], -g.rot[1], g.rot[2], g.rot[3]); cam.updateMatrixWorld(true);
const out = [];
for (let x = 20; x <= 130; x += 6) for (let z = -120; z <= 40; z += 6) {
  const p = new THREE.Vector3(x, 0, -z).project(cam);
  const d = Math.min(...pts.map((q) => Math.hypot(q[0] - x, q[1] - z)));
  if (Math.abs(p.x) < 0.8 && p.y > -0.7 && p.y < 0.7 && d > 24) out.push(`${x},${z} px(${Math.round((p.x + 1) * 195)},${Math.round((1 - p.y) * 422)}) d${Math.round(d)}`);
}
console.log(out.join('\n'));
