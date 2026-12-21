// scratch GPA-1171: decoratePlane on stand-in plane meshes (fuselage+wing+tail boxes): count stripe/bow/snow children, and world pos at 2 poses.
import * as THREE from 'three';
import { decoratePlane, noelConfig } from '../../src/runtime/noel.js';
const actor = new THREE.Group();
const part = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.position.set(x, y, z); actor.add(m); };
part(2, 2, 14, 0, 0, 0); part(16, 0.3, 3, 0, 0.2, -1); part(6, 0.3, 1.5, 0, 0.4, 5);
actor.updateMatrixWorld(true);
decoratePlane(actor, noelCfg());
function noelCfg() { return noelConfig({ noel: { enabled: true } }); }
const kids = []; actor.traverse((o) => { if (o.userData.noelPattern) kids.push(o); });
const cnt = kids.reduce((a, o) => (a[o.userData.noelPattern] = (a[o.userData.noelPattern] || 0) + 1, a), {});
const wp = () => kids.map((o) => o.getWorldPosition(new THREE.Vector3()));
const rel = (p0) => p0.map((v) => v.clone().sub(actor.getWorldPosition(new THREE.Vector3())).length().toFixed(3));
const a = wp(); const d0 = rel(a);
actor.position.set(40, 3, -25); actor.rotation.y = 1.2; actor.updateMatrixWorld(true);
const b = wp(); const d1 = rel(b);
console.log(JSON.stringify({ counts: cnt, parentIsActor: kids.every((o) => o.parent === actor), t0_firstChildWorld: a[0].toArray().map((v) => +v.toFixed(2)), t1_firstChildWorld: b[0].toArray().map((v) => +v.toFixed(2)), distToActor_t0: d0.join(','), distToActor_t1: d1.join(','), sameDistances: d0.join() === d1.join() }));
