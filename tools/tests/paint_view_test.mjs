// PaintShop view parts without a browser: lift node rises, smoke nodes toggle, plane material swap and restore.
//   node tools/tests/paint_view_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPaintShop } from '../../src/games/airport/view_paint.js';
import { liftPlane } from '../../src/games/airport/plane_models.js';

const lift = new THREE.Object3D(); lift.matrixAutoUpdate = false; lift.matrix.makeTranslation(1, 2, 3);
const smoke = new THREE.Object3D();
const world = { getNodeObject: (id) => ({ L: lift, S: smoke }[id] || null) };
const base = new THREE.MeshBasicMaterial(), paint = new THREE.MeshBasicMaterial();
const bank = { material: () => paint };
const scene = new THREE.Scene();
const layout = { gates: [{}, { paint: { liftNode: 'L', liftPos: [1, 2, 3], liftRise: 4, smokeNodes: ['S'], smoke: [{ pos: [0, 5, 0], scale: [3, 3, 3] }], materials: [], paintDuration: 1 } }] };
const ps = createPaintShop({ layout, world, bank, scene, THREE, liftPlane });
assert.equal(smoke.visible, false);
ps.update([{ index: 1, liftT: 0.5, painting: true }], 0);
assert.equal(lift.matrix.elements[13], 4); // 2 + 4*0.5
assert.equal(smoke.visible, true);
ps.update([{ index: 1, liftT: 0, painting: false }], 1);
assert.equal(lift.matrix.elements[13], 2);
assert.equal(smoke.visible, false);
const plane = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), base); plane.add(mesh);
ps.paintPlane(plane, 'Paint_A'); assert.notEqual(mesh.material, base);
ps.paintPlane(plane, null); assert.equal(mesh.material, base);
ps.dispose();
console.log('paint_view_test ok');
