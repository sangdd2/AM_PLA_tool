# CONTRACTS V9: Lumber River round 3 (lead-owned)

Scope: river gameplay only. Same rules as V8: sawmill variants untouched (platform_golden must stay ok; do not edit
src/shared/sim.js, src/ui/**, src/app/scene/** behaviour, sawmill presets). New per-item keys are defaulted in code via
level.js helpers. Old river levels (no new keys) keep their meaning where stated.

## 1. Chop before collect
`logs.chop = { hits:3, hitTime:0.35, yieldPerLog:1, standOffset:1.1, faceTolerance:20, cancelOnMove:true,
  audio:'river.chop.hit', fx:{ chips:true, shake:0.08, splash:true } }` (defaults; old levels without `chop` get
  hits 0 = legacy instant pickup).
Actor state machine (worker and every bot, in the sim): `free -> approach(logId) -> chopping(logId, hit k) -> collect -> free`.
- A log is claimed by one actor (`log.claimedBy`); others skip it. Claim released on cancel.
- Worker: enters chop when inside `logs.pickupRadius` of an unclaimed log and NOT carrying a different kind (carrying logs is
  fine up to capacity); the sim moves it to the stand point (log pos + standOffset toward the worker, on the bank side if
  reachable) and turns it to face the log; while chopping, `cmd.move` is ignored except: a drag held > 0.25 s away from the
  log with cancelOnMove cancels (no partial yield, log stays, claim released).
- Each hit emits `river.chop.hit {actor, logId, k}`; after `hits` the log is removed (id never reused), `yieldPerLog`
  log items launch as flights to that actor (dest carry id) and count toward capacity; then `free`.
- Invariant (test): sum(logs collected) = sum(yieldPerLog of chopped logs); carry count = landed log flights; machine
  input counts = feed flights landed. No double yield on cancel, on capacity full, or when two actors reach one log.
Snapshot per actor: `{ state:'run'|'idle'|'approach'|'chop', chop:{logId, k, hits, t} | null, axe:boolean }`.
Axe rule: `axe = state==='chop'`; never true while carry.count>0 except a worker chopping while already carrying logs
(then the stack stays, axe in hand). View hides the hand axe whenever axe is false (worker and bots).

## 2. Truck line orientation
`trucks.route` points become `{ pos:[x,z], rot:deg }` objects (old `[x,z]` arrays still accepted; rot derived from the
path tangent). `route.queue[i].rot`, `route.load.rot`, `route.exitRot` (heading when leaving the load point).
Model heading offset per truck model: `data/river_truck_models.json` `{ truck_1:{ yawOffset, pivotOffset:[x,z] }, ...}`
measured from the GLBs so that rot 0 = model front along +z for all three. Trucks parked/queued/loading use the point
rot exactly; moving trucks blend from path tangent to the target point rot over the last `trucks.line.alignDist` (2 m).
Editor op `alignQueueToFirst()`: every queue point rot = load rot, positions placed along the load heading at `spacing`.

## 3. River Layer Library
`level.layers = { order:[...ids], items:{ [id]:{ name, visible:true, locked:false, editorOnly:false } } }` with fixed ids:
ground, river, bank, road, fence, scenery, machines, zones, waypoints, belts, vfx, ui. editorOnly default true for zones,
waypoints. Export/Preview hide editorOnly layers but keep gameplay data. `level.decor = [{ id, asset, layer, pos:[x,y,z],
rot:[x,y,z], scale:[x,y,z], props:{} }]` placed instances from the asset library (scenery GLBs from data/models plus
the new Creative assets). Duplicate/delete/order via ops with undo; saved in the level.

## 4. Belts per upgrade
`belts[i] = { id, from:<machineId>, to:<machineId>|'truck', openedBy:<padId>, auto:true, fromPoint?:[x,y,z], toPoint?:[x,y,z],
  via?:[[x,z]...], speed, spacing, material:'conveyor_glow', appear:{ delay:0.2, duration:0.8, style:'assemble' } }`.
- Initially NO belt exists in the scene (not drawn, not simulated) until its pad is done.
- auto: endpoints from machinePoints: from = spawnPoint of `from`, to = dropPoint of `to` (or truck load point); recomputed
  when machines move/scale. Validator: `river.belt_invalid` (endpoint missing, path crosses a fence/machine, length < 0.5 m).
- When open: products of `from` no longer go to its output pile; each produced item is placed on the belt (one item = one
  belt item id), moves at speed, and lands in `to`'s input (or the truck). Worker does not need to carry on that link.
  Items already in the output pile when the belt opens are fed onto the belt (no loss, no duplicate).
- Default chain: pads `belt_saw` (m0->m1), `belt_cut` (m1->m2), `belt_truck` (m2->truck), each 'Upgrade 250'-style pads;
  manual loop stays for links not yet opened. One belt per link: opening twice is impossible (pad done once).
Invariant (test): every item id is processed exactly once by each machine on its route; belt item count conserved.

## 5. Upgrade moment
Sequence on pad done (view, all skippable, total <= 2.5 s, controls never locked > 0.3 s):
pad burst -> machine wake (squash + light) -> belt assemble (segments pop in along the path) -> first item rides the belt
(highlighted) -> caption "Auto!" / "Tự động!" -> tutorial arrow moves to the next target. `juice.river.moments.upgrade =
{ enabled, intensity, duration, caption:{vi,en}, camera:{enabled, zoom} }`. Never covers zones or the worker.

## 6. Conveyor material (web)
Port of `Assets/Creative/Conveyo.shader` (Custom/Lit_ConveyorArrowGlow): a three.js ShaderMaterial / onBeforeCompile on
MeshStandardMaterial reproducing: albedo texture (bangchuyen.png) tint, UV scroll (_ScrollSpeed along v), arrow mask
glow pulses (_GlowSpeed, _GlowPulseCount, _GlowDutyCycle, fixed 5% fade, _GlowColor, _GlowIntensity) taken from
bangchuyen3.mat values. Parameters editable per belt. Never ship the .shader file.

## Ownership (round 3)
| agent | owns |
|---|---|
| SIM-R3 | src/games/lumber_river/** , river template, docs/RIVER_SIM.md |
| VIEW-R3 | src/runtime/river/{view,static,props,outro,pads,trucks*,road*}.js, docs/RIVER_RUNTIME.md |
| EDITOR-R3 | src/app/river/** , docs/RIVER_EDITOR.md |
| ASSET-R3 | pipeline/** (new importers), data/models (new entries only), data/river_truck_models.json, src/runtime/river/{conveyor.js, fx_upgrade.js} (new), docs/RIVER_ASSETS.md |
Cross-owner glue: `// <AGENT>:` comment, re-read first, small edits.
