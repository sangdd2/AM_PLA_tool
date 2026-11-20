// Airport world helpers (owner SHELL): Unity pose -> three matrix for the actors, placeholder meshes, and the editor
// overlay data (slots, gates, trunks of level.layout) the Scene tab draws. No DOM.
import * as THREE from 'three';
import { unityMatrix } from '../../runtime/world.js';

// Unity world position + yaw (deg, 0 = +z) -> three matrix (z flipped by unityMatrix)
export const worldPose = (pos, yaw = 0) => unityMatrix(pos, [0, yaw, 0]);

// box placeholder standing on the ground (size [x, y, z] metres)
export function placeholder(size, color) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshLambertMaterial({ color }));
  m.position.y = size[1] / 2;
  return m;
}

// Editor overlay of level.layout: polylines (Unity points) and labelled anchors. -> THREE.Group
export function layoutOverlay(layout) {
  const g = new THREE.Group();
  g.name = 'airport-layout';
  if (!layout) return g;
  const line = (pts, color) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], (p[1] || 0) + 0.4, -p[2])));
    g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })));
  };
  line(layout.entryTrunk, 0x46e6ff);
  line(layout.serviceTrunk, 0xffb41f);
  const dot = (p, color, r = 1.6) => {
    if (!Array.isArray(p)) return;
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
    m.position.set(p[0], (p[1] || 0) + 0.5, -p[2]);
    m.renderOrder = 5;
    g.add(m);
  };
  for (const s of layout.slots || []) dot(s.pos, 0x38e58f, 2.2);
  for (const gt of layout.gates || []) { dot(gt.pos, 0x7c6bff, 2.2); dot(gt.station, 0xff5470, 1); dot(gt.idle, 0xf27bd6, 1); }
  dot(layout.exit, 0xffffff);
  return g;
}
