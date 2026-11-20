#!/usr/bin/env node
// FXAUDIO (docs/FX.md): level.fx resolution (presets, overrides, intensity, validation) and the variant merge-patch of level.fx.
import assert from 'node:assert/strict';
import { resolveFx, FX_MODULES, FX_PRESETS, FX_PRESET_IDS, FX_DEFAULT_PRESET, cleanValue } from '../../src/runtime/fx_airport/settings.js';
import { resolveVariant } from '../../src/shared/project.js';
import fs from 'node:fs';
import * as THREE from 'three';
import { attachAirportFx, PLANE_SCALE } from '../../src/runtime/fx_airport/attach.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// defaults: no level.fx = the default preset, every module on, every key present and in range
const d = resolveFx(undefined);
ok(d.preset === FX_DEFAULT_PRESET && d.intensity === 1 && d.size === 1, 'defaults');
for (const m of FX_MODULES) for (const [k, def] of Object.entries(m.defaults)) {
  const v = d.p[m.id][k];
  ok(v !== undefined && (typeof def.value !== 'number' || (v >= def.min && v <= def.max)), `${m.id}.${k} = ${v}`);
}
// every preset value is a known key with a valid value (a typo would be silently ignored)
for (const id of FX_PRESET_IDS) for (const [mid, vals] of Object.entries(FX_PRESETS[id])) {
  if (mid === 'label' || mid === 'tip') continue;
  if (mid === 'on') { for (const k of Object.keys(vals)) ok(FX_MODULES.some((m) => m.id === k), `${id}.on.${k}`); continue; }
  const m = FX_MODULES.find((x) => x.id === mid);
  ok(m, `${id}: unknown module ${mid}`);
  for (const [k, v] of Object.entries(vals)) ok(cleanValue(m.defaults[k], v) === v, `${id}.${mid}.${k} = ${v} invalid`);
}
// presets differ where they should
const gon = resolveFx({ preset: 'gon' }), sang = resolveFx({ preset: 'sang' });
ok(gon.p.extra.shake === 0 && gon.p.unlockReveal.confetti === 0 && gon.on.boardHop === false, 'Tối giản');
ok(sang.p.coinBurst.color === '#ffd76a' && sang.on.coinBurst, 'Sang trọng');
// own override beats the preset; garbage is ignored (trust boundary); numbers are clamped
const o = resolveFx({ preset: 'gon', coinBurst: { count: 99, color: 'red', sparkle: 'yes' }, on: { boardHop: true }, unknown: 1 });
ok(o.p.coinBurst.count === 30 && o.p.coinBurst.color === '#ffc83a' && o.p.coinBurst.sparkle === false && o.on.boardHop === true, JSON.stringify(o.p.coinBurst));
ok(resolveFx({ preset: 'nope' }).preset === FX_DEFAULT_PRESET, 'unknown preset');
// intensity scales counts (integers stay integers), 0 = effects off except the information carriers
const hi = resolveFx({ intensity: 2 });
ok(hi.p.coinBurst.count === 28 && Number.isInteger(hi.p.takeoff.dust), `intensity 2: ${hi.p.coinBurst.count}`);
const zero = resolveFx({ intensity: 0 });
ok(!zero.on.coinBurst && !zero.on.celebration && zero.on.fuelStream && zero.on.uiJuice, 'intensity 0');
// variant merge-patch (RFC 7386): a variant changes one key, null removes one
const project = { schema: 'lumbercity.project/2', base: { gameplay: 'airport', fx: { preset: 'sang', coinBurst: { count: 9 } } }, variants: [{ id: 'v', name: 'v', patch: { fx: { coinBurst: { count: null, spin: 20 }, extra: { shake: 0 } } } }] };
const lv = resolveVariant(project, 'v');
ok(lv.fx.preset === 'sang' && lv.fx.coinBurst.count === undefined && lv.fx.coinBurst.spin === 20 && lv.fx.extra.shake === 0, JSON.stringify(lv.fx));
const r = resolveFx(lv.fx);
ok(r.p.coinBurst.count === 8 && r.p.coinBurst.spin === 20, 'variant resolves on top of the preset');

// FX hook (FX R3, docs/VIEW.md §1): view.js imports attachAirportFx and attaches it with (fxHost, level); a rewrite that
// drops either line fails here instead of silently shipping an ad without effects
const viewSrc = fs.readFileSync(new URL('../../src/games/airport/view.js', import.meta.url), 'utf8');
ok(/import \{ attachAirportFx \} from '\.\.\/\.\.\/runtime\/fx_airport\/attach\.js'/.test(viewSrc), 'view.js imports attachAirportFx');
ok(/let fx = attachAirportFx\(fxHost, level\);/.test(viewSrc), 'view.js attaches the FX with (fxHost, level)');
ok(/fxCoins/.test(viewSrc) && /walletCash/.test(viewSrc), 'view.js passes fxCoins / walletCash (one coin-fly target)');
// the attached API (headless: no DOM, scene only)
const cam = new THREE.PerspectiveCamera(40, 1, 0.3, 4000); cam.position.set(0, 300, 300); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const fx = attachAirportFx({ scene: new THREE.Scene(), hud: null, root: null, THREE, camera: cam, plane: () => null, worker: () => null, screenToWorld: () => new THREE.Vector3() }, {});
for (const k of ['onSimEvents', 'update', 'dispose', 'walletCash', 'set']) ok(typeof fx[k] === 'function', 'fx.' + k);
fx.update(1 / 30, { cash: 500, planes: [], gates: [] });
ok(fx.walletCash({ cash: 500 }) === 500, 'wallet = sim cash at rest');
const camDist = 300 * Math.SQRT2; // camera 424 m from the ground point it looks at
ok(Math.abs(fx.stats().scale - camDist / (60 * PLANE_SCALE)) < 0.05, `fx scale follows the 1.7x planes: ${fx.stats().scale}`);
fx.dispose();
console.log(`fx_settings_test ok (${checks} checks)`);
