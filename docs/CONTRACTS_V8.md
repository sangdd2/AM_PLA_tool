# CONTRACTS V8: Lumber River round 2 (lead-owned)

Scope: river gameplay only (`level.gameplay === 'river'`, schema `lumbercity.river/1`, still additive: no schema bump).
Sawmill variants (rush / builder) must stay byte-identical in sim output (`tools/tests/platform_golden_test.mjs`) and in
their exports except shared runtime bytes. Do not edit `src/shared/sim.js`, `src/ui/**` (sawmill UI) or sawmill presets.

Rule for new keys: `normalizeRiverLevel` fills only object keys, NOT array items. Every reader of a new per-item key
(machines[i].*, pads[i].*, trucks.*) must default it in code (`m.scale ?? 1`), via the helpers in
`src/games/lumber_river/level.js` (`machineScale(m)`, `machinePoints(m)`, `carryConfig(level, actorKind)`,
`yardOf(level)`, `truckLine(level)`). Old saved river levels must load and play unchanged in meaning.

## 1. Floating logs (bug: one log item rendered as a cluster of 4 logs)
- One `logs` item = one log mesh, one pickup. The view uses a single-log geometry (one sub-mesh of the `log_wood` GLB, or
  a dedicated single-log model, never the 4-log GLB as a whole).
- `logs.spawn` points / random spawn keep `logs.minSpacing` (new, default 1.6 m) between floating logs.
- Sim: picked log id is removed on pickup and can never be picked again (respawn creates a new id).

## 2. Machine model scale vs work zone
- `machines[i].scale` number, default 1 (model only). `machines[i].scale3?` optional [x,y,z] overriding it.
- Interaction zones (`input.zone`, `output.zone`) are world-space and independent of scale and of other machines.
  Changing m0.scale must not change any zone (test).
- Yard (work area): `level.yard = { shape:'rect', center:[x,z], size:[w,d], rot:0,
  fence: { edges: { left:false, right:true, top:true, bottom:true }, gates:[{ edge:'bottom', at:0.5, width:3 }], height:1 } }`.
  Edge names in yard-local axes: left = -x (river side), right = +x, top = +z, bottom = -z. `at` is 0..1 along the edge.
  Default: yard bounds the three machines, left edge open (river). Fence segments = edges minus gates.
  Sim: fence segments are solid for worker and bots (circle vs segment, worker.radius); the open left edge and gates
  are walkable. Validator: `river.fence_blocks_route` if any required zone (inputs, outputs, truck load, pads, money)
  is unreachable from the river by the grid path search (`geom.js`).

## 3. Per-machine drop / output points
`machines[i].input = { zone, accepts, capacity, dropPoint:[x,y,z] }`, `machines[i].output = { pos, zone, produces,
capacity, spawnPoint:[x,y,z] }`. Defaults: dropPoint = [m.pos.x, 1.0, m.pos.z]; spawnPoint = [output.pos.x, 0.6, output.pos.z].
- Feed flight: from the CARRIER's attach point (§4) to `dropPoint`. Produced items: from `dropPoint` (inside) to `spawnPoint`.
  Pickup: from `spawnPoint` to the carrier's attach point. All three used by sim snapshot flights (`from`/`to` 3-vectors
  allowed: `[x,y,z]`; 2-vectors stay valid = y 0) and by the view.
- Zones: `zone.shape` 'circle' {center,radius} or 'rect' {center,size,rot}; both editable per machine.
- Editor markers (always visible in Edit mode, hidden in gameplay/Preview/export unless `view.debugMarkers`):
  input zone = blue fill ring "IN", dropPoint = blue diamond "DROP", spawnPoint = orange diamond "OUT", output zone =
  orange ring "PICK". Tutorial rings stay runtime-only and follow tutorial steps.

## 4. Carry attach (worker and bots) and ownership
`level.carry = { base: { anchor:[0,1.1,-0.35], rot:[0,0,0], scale:1, spacing:0.12, layout:'column', cols:1, maxVisible:12,
  kinds: { log:{}, plank:{}, cut:{}, crate:{} } }, worker: {}, bot: {} }`
Resolution: `carryConfig(level, 'worker'|'bot', kind)` = deep merge base -> base.kinds[kind] -> actor -> actor.kinds[kind].
`anchor` is in the actor's LOCAL frame (x right, y up, z forward; negative z = on the back). `layout`: 'column' (stack up)
| 'grid' (cols across, then up). The current "behind the worker" offset is the bug: the default anchor is on the back
(touching), measured from the rig.
- Ownership: every carry flight has `dest:{kind:'carry', id:<actorId>}` and every outgoing flight `src:{kind:'carry', id}`.
  Actor ids: 'worker' and the bot ids (`npc1`...). The view resolves the target/origin transform from THAT actor; if the
  actor is missing it drops the visual (never falls back to the worker).
- Bots spawned after unlock read `carryConfig(level,'bot',kind)` at spawn and every frame (no cached defaults).

## 5. River UI (`level.ui.river`)
Owned by the river variant only (never `level.ui` keys used by sawmill). Elements (each { visible, pos:{anchor,x,y}, size,
colors, icon, text{vi,en}, fx }): `hint` (tutorial text bubble), `carry` (icon of carried kind + count/capacity), `cash`,
`goal` (Level 2 progress bar with remaining), `unlockProgress` (n of m pads done), `logo`, `cta`. Pads (world-space):
`ui.river.pad = { states: { locked, ready, paying, partial, done }: {color, icon, opacity}, label, ring, fx }`.
States: locked = requires not met; ready = can pay (cash > 0) ; paying = player standing on it and paying; partial =
paid > 0 and not done (not standing); done. Remaining price updates on every tick of payment (no lag > 1 frame).

## 6. FX
`juice.river.*` keeps owning intensity/duration. New moments each have { enabled, intensity, duration }: pickup pop,
feed whoosh, machine done puff, truck leave, money pile spawn bounce + sparkle beacon, pad tick coin, pad done burst,
bot hired confetti, Level 2 milestone. FX never covers a zone or the worker; pointer-events none; particle cap respected.

## 7. Truck line
`trucks.line = { count:3, spacing:7, interval:2, model:['truck_1','truck_2','truck_3'], seed:0 }` and
`trucks.route = { enter:[[x,z],...], queue:[[x,z],...](one wait point per waiting truck, front first), load:[x,z] + rot,
  exit:[[x,z],...] }` with per-segment smoothing (Catmull-Rom/Bezier like sawmill route tools).
Behaviour: truck 1 drives enter -> load point; others wait at queue[i]; when the loading truck is full (or depart.time)
it plays leave -> exit; the queue advances one place (no overlap: min gap = spacing); new trucks spawn every `interval`
until `count` are present. Money pile: spawned at `trucks.moneyPile.pos` when the truck LEAVES the load point
(`trucks.money.spawnDelay`, default 0.3 s), cash added ONLY on pickup (unchanged rule). Road: a road strip asset
generated from the route polylines (view), editable via waypoints; trucks follow the smoothed path, yaw = path tangent.
Old levels without `line`/`route` = 1 slot behaviour derived from `slots[0]` (helper `truckLine(level)`).

## Ownership (round 2)
| agent | owns |
|---|---|
| SIM-R2 | src/games/lumber_river/** (sim, level helpers, validate, economy, bot, geom), data/templates riverTemplate (build.mjs river part), docs/RIVER_SIM.md |
| VIEW-R2 | src/runtime/river/{view,static,props,outro,trucks*.js new}, docs/RIVER_RUNTIME.md |
| EDITOR-R2 | src/app/river/** except ui_*.jsx, docs/RIVER_EDITOR.md |
| UI-R2 | src/runtime/river/{hud,fx_params,pads.js new,fx_*.js new}, src/app/river/ui_*.jsx (new, registered via one line by EDITOR-R2 in panel.jsx/gp.jsx), data/presets/river_*.json, docs/RIVER_UI.md |
Cross-owner needs: write `R<n>` in your doc and send a short message; small glue edits in another owner's file are
allowed only with a `// <AGENT>:` comment and after re-reading the file.
