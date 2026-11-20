// River round 11 (CONTRACTS_V17 §0): the sample objects the designer placed in Map1_River (logs / planks / Cargo_Box on the
// machine pads, on MC_Worker "Các vật phẩm", on the Truck, Money on "Ô nhận tiền"), read from data/scene_river_unity_all.json
// (RiverRef dump) and written as data/river_samples_r11.json in Studio frames:
//  pads: slot = [dx, y, dz] sim offset from the zone centre (x, -lz of the Asset_Map001-local frame), y = Unity world height;
//  q = three.js quaternion in the level frame (Unity world rot, minus the map yaw 34.42, x/y negated); scale = Unity lossyScale.
//  carry / truck: local to the actor root as Unity has it (local = in the parent's scaled space) plus the root's scale.
// Order = Unity name order (X, X (1), X (2) ...): the order a pad fills. Run: node pipeline/scene/river_samples_r11.mjs
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync('data/scene_river_unity_all.json', 'utf8'));
const TH = (34.42 * Math.PI) / 180, C = Math.cos(TH), S = Math.sin(TH);
const r = (v) => +(+v).toFixed(4);
const toSim = (w) => { const dx = w[0] + 7, dz = w[2] - 12; return [dx * C - dz * S, w[1], -(dx * S + dz * C)]; };
// Unity world quaternion -> level-local (pre-multiply Ry(-34.42)) -> three (-x, -y, z, w)
function qThree(q) {
  const [x, y, z, w] = q, h = -TH / 2, a = [0, Math.sin(h), 0, Math.cos(h)];
  const m = [a[3] * x + a[0] * w + a[1] * z - a[2] * y, a[3] * y - a[0] * z + a[1] * w + a[2] * x, a[3] * z + a[0] * y - a[1] * x + a[2] * w, a[3] * w - a[0] * x - a[1] * y - a[2] * z];
  return [-m[0], -m[1], m[2], m[3]].map(r);
}
const idx = (n) => { const m = n.match(/\((\d+)\)$/); return m ? +m[1] : 0; };
const kids = (parent, re) => D.objects.filter((o) => o.parentPath === parent && re.test(o.name)).sort((a, b) => idx(a.name) - idx(b.name));
const LIB = { LogRaw: 'log_raw', LogDebarked: 'log_debarked', Plank: 'log_plank', Cargo_Box: 'cargo_box', Money: 'money' };
const PADS = [
  ['m0.input', 'Asset_Map001/Vùng nạp máy 1'], ['m0.output', 'Asset_Map001/Vùng nhận thành phẩm 1'],
  ['m1.input', 'Asset_Map001/Vùng nạp máy 2'], ['m1.output', 'Asset_Map001/Vùng nhận thành phẩm 2'],
  ['m2.input', 'Asset_Map001/Vùng nạp máy 3'], ['m2.output', 'Asset_Map001/Vùng nhận thành phẩm 3'],
  ['money', 'Asset_Map001/Ô nhận tiền'],
];
const ITEM = /^(LogRaw|LogDebarked|Plank|Cargo_Box|Money)( \(\d+\))?$/;
const out = { source: 'Assets/Scenes/Map1_River.unity (RiverRef dump ' + fs.statSync('data/scene_river_unity_all.json').mtime.toISOString() + ')', pads: {}, carry: null, truck: null };
for (const [id, path] of PADS) {
  const p = D.objects.find((o) => o.path === path), pc = toSim(p.worldPosition), list = kids(path, ITEM);
  out.pads[id] = {
    unity: path, centerSim: [r(pc[0]), r(pc[2])], padY: r(pc[1]), node: list[0].name.replace(/ \(\d+\)$/, ''), item: LIB[list[0].name.replace(/ \(\d+\)$/, '')],
    scale: r(list[0].lossyScale[0]), q: qThree(list[0].worldRotation),
    slots: list.map((o) => { const s = toSim(o.worldPosition); return [r(s[0] - pc[0]), r(s[1]), r(s[2] - pc[2])]; }),
    names: list.map((o) => o.name),
  };
}
const wk = D.objects.find((o) => o.path === 'MC_Worker'), grp = D.objects.find((o) => o.path === 'MC_Worker/Các vật phẩm');
out.carry = {
  unity: 'MC_Worker/Các vật phẩm', workerScale: r(wk.lossyScale[0]), groupLocal: grp.localPosition.map(r),
  note: 'items as stacked on the Logger, bottom to top; local = in MC_Worker space (x worker scale = metres); worldScale = lossyScale',
  items: kids('MC_Worker/Các vật phẩm', ITEM).sort((a, b) => a.worldPosition[1] - b.worldPosition[1]).map((o) => ({
    name: o.name, item: LIB[o.name.replace(/ \(\d+\)$/, '')], local: o.localPosition.map(r), localEuler: o.localEulerAngles.map(r), localScale: r(o.localScale[0]), worldScale: r(o.lossyScale[0]),
    metres: [r(grp.localPosition[0] * 0 + (o.worldPosition[0] - wk.worldPosition[0])), r(o.worldPosition[1] - wk.worldPosition[1]), r(o.worldPosition[2] - wk.worldPosition[2])],
  })),
};
const tr = D.objects.find((o) => o.path === 'Asset_Map001/Truck');
out.truck = {
  unity: 'Asset_Map001/Truck', prefab: tr.prefabSource, model: 'truck_3', rootScale: r(tr.lossyScale[0]), rootEuler: tr.worldEulerAngles.map(r),
  note: 'local = Cargo_Box localPosition under the Truck root (root scale 2: metres = local x 2); worldScale 0.8',
  items: kids('Asset_Map001/Truck', /^Cargo_Box/).map((o) => ({ name: o.name, local: o.localPosition.map(r), localEuler: o.localEulerAngles.map(r), localScale: r(o.localScale[0]), worldScale: r(o.lossyScale[0]) })),
};
fs.writeFileSync('data/river_samples_r11.json', JSON.stringify(out, null, 1));
console.log(Object.entries(out.pads).map(([k, v]) => `${k}: ${v.node} x${v.slots.length} scale ${v.scale} q ${v.q}`).join('\n'));
console.log('carry', out.carry.items.map((i) => `${i.name} m=${i.metres} ws=${i.worldScale}`).join(' | '));
console.log('truck', out.truck.items.map((i) => `${i.local}`).join(' | '));
