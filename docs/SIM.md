# SIM: airport gameplay (src/games/airport) - status and API

Owner: SIM agent. Files: `index.js` (registry entry `airport`), `level.js` (defaults, fallback layout, normalise,
routes, editor fields), `sim.js`, `bot.js`, `economy.js`, `validate.js`. Test: `node tools/tests/airport_sim_test.mjs`
(~20 checks). Rules: `RULES.md`; numbers + sources: `ECONOMY.md`. Pure ESM, no DOM, no THREE.

## API
```js
import { createSim, createBot, defaultAirportLevel, normalizeAirportLevel, validateAirportLevel,
         estimateAirportEconomy, AIRPORT_EVENTS } from './src/games/airport/index.js';
const sim = createSim(level, { seed: 1 });   // level may be {} -> Map4 defaults + fallback layout
sim.step();                 // fixed DT = 0.02 s only (throws otherwise); sim.run(seconds)
sim.cmd.tapPlane(id)        // Waiting -> dispatch to first free gate; ReadyToLeave -> collect + take off. -> bool
sim.cmd.tapGate(i)          // = tap that gate's servicing plane
sim.cmd.unlock('slot'|'gate', i)  // -> bool (locked, previous open, cash >= cost, phase 'play')
sim.drainEvents()           // [{t, type, ...}] since the last drain
sim.snapshot() / sim.digest() / sim.audit()   // digest = FNV-1a of the snapshot JSON
sim.t, sim.phase ('play'|'ending'|'ended'), sim.done, sim.result = {reason, cash, earned, planes, t}
```
Commands apply at once (call them between steps, as Unity reads taps in Update before Tick).
Registry descriptor (`airportGameplay`): id 'airport', createSim, createBot, validateLevel, estimateEconomy,
pacingReport, defaultLevel, normalizeLevel, schema {groups, fields}, tutorialSteps, inputMode 'tap',
endReasons ['Completed','Timeout'], events = AIRPORT_EVENTS.

## Launch boost (studio-only, spawn -> parking lot)
`params.entryBoostMul` (x, default 6, 1 = off, 1..8) and `params.entryBoostDecay` (ease-out power, default 0.5, 0.3..4). Unity has no
such field (its `entryTrunkBoostMultiplier` x2 applies only after Lane_3, which no slot route passes), so this is a studio addition.
On a SpawnPoint -> slot route the plane starts at `planeMoveSpeed * routeSpeed * mul` and the multiplier falls to 1 by the end of the
boost segment: `m(u) = 1 + (mul-1) * (1-u)^decay`, u = share of the segment length travelled (decay 1 linear, <1 holds the speed
longer, >1 drops sooner). Segment = SpawnPoint -> trunk point `min(entryBoostIndex, slot.entry.junction)` (the turn into the parking
area; `routeToSlot().launchTo`, an index in the route points). The branch into the slot runs at base speed. A bypass plane (no free slot) launches the same way: SpawnPoint -> the Emoji stop (`bypassRoute().stop`, launchTo = that index; no stop = whole bypass), then the emoji pause and the exit leg are unchanged (bug fix: it used to run at base speed).
u depends only on distance travelled, so it is deterministic; snapshot `speed` includes it. Validator: `airport.param.boost`
(mul < 1), `airport.param.positive` (decay <= 0). Intro check (seed 1, slot 0, 302 m route, 249 m to the junction): first park
10.08 s no boost, 7.38 s at x3/decay 2, 6.34 s at x3/linear, **3.90 s at the default x6/0.5**; intro ends 4.0 s (introTime 3 +
introMoveBack 1; the camera cut happens at park if earlier). x3 cannot arrive in time: the 53 m slot branch alone costs 1.8 s.

## Snapshot (what the view reads)
```
{ t, phase, cash, earned, planesServed, endReason, intro (bool: intro camera running, hand hidden),
  planes: [{id, seq, state, pos:[x,y,z], yaw, speed (m/s now, boost included, 0 when still), reversing, slot, gate, indicator:'ready'|'busy'|'collect'|null,
            tappable, emoji, progress (0..1 while refueling, else null)}],   // active planes only
  slots:  [{index, id, pos, yaw, unlocked, cost, canUnlock (= unlock button visible), plane}],
  gates:  [{index, id, pos, yaw, unlocked, cost, canUnlock, busy, plane, refueling, fuelDone, progress,
            worker: {pos, yaw, speed, moving, state:'idle'|'walking'|'refueling', anim:'Idle'|'Walking'|'Refueling' (MC_Worker clips),
                     at:'station'|'idle'|'fuel'|'walking', hose} | null (locked gate: the attendant is hidden)}],
  tutorial: {step:'dispatch'|'collect'|'unlock'|'done', target: {kind:'plane', id} | {kind:'gate_unlock'|'slot_unlock', index} | null, done},
  hud: {cash, goal: {unlocked, total}} }
```
Plane states = Unity PAPlaneState names: Entering, Waiting, MovingToGate, Servicing, ReadyToLeave, Leaving,
BypassingToEmoji, ShowingEmoji. Poses are final for the frame: the renderer copies pos/yaw (no own smoothing needed);
yaw already includes Unity's turn smoothing (PAWaypointMover: Slerp 1-exp(-14 dt), max planeTurnSpeed 360 deg/s for
planes, 540 deg/s for attendants; yaw only, lockYRotationOnly) and the gate/slot alignment at 360 deg/s. Plane ids are pool ids (1..8) and are **reused**: key visuals by `seq` (unique per flight),
or drop the visual on `plane_gone`. Positions/yaw are in the layout frame (Unity world, metres, yaw deg 0 = +z,
90 = +x); the view converts to three.js.

## Events (`AIRPORT_EVENTS`)
| type | payload | when |
|---|---|---|
| plane_spawn | plane, seq, slot (null if bypass), bypass | a plane leaves SpawnPoint |
| plane_park | plane, slot | arrives at its slot (Waiting) |
| plane_emoji | plane | no free slot: angry emoji stop (1 s) |
| plane_dispatch | plane, slot, gate | tap on a parked plane accepted |
| plane_at_gate | plane, gate | aligned at the gate (Servicing) |
| board_start | gate, plane | service window opens (= plane_at_gate; Map4 has no passengers) |
| worker_walk | gate, to: 'idle'/'fuel' | fuel attendant starts running |
| fuel_start / fuel_done | gate, plane | hose on / off (refuelDuration apart) |
| board_done | gate, plane | plane ReadyToLeave |
| cash_spawn | gate, plane, amount, pos | collect indicator ($) appears on the plane |
| cash_collect | gate, plane, amount, cash, pos | tap paid the reward (coin fly FX) |
| takeoff | plane, gate | plane leaves the gate |
| plane_timeout | plane, state | 15 s safety timeout fired (should not happen on Map4) |
| plane_gone | plane, seq | back in the pool |
| unlock | kind 'slot'/'gate', index, id, cost, cash | purchase done (unlock FX/sound) |
| tutorial.step | step | tutorial advanced |
| goal | reason 'Completed'/'Timeout', cash, earned, planes | Ending starts (world frozen, outro camera) |
| outro_reveal | - | outroMove elapsed: reveal effect, swap old/new building |
| end | reason, cta: true | outroHold elapsed: end card + CTA |

## Level shape
`{ gameplay:'airport', schema:'thomoc.airport/1', name, params:{...DEFAULT_PARAMS}, layout:{...}, tutorial:{enabled} }`.
All tunables are in `params` (table in ECONOMY.md); editor field paths are `params.<key>` (`AIRPORT_FIELDS`).
`normalizeAirportLevel` fills missing params, keeps unknown keys, and replaces a missing/unusable layout with
`AIRPORT_LAYOUT` = `data/airport_layout.json` (imported as JSON by level.js, `with {type:'json'}`; esbuild bundles it:
the minified airport module is 165 KB, mostly `routesSampled` + `points`). `FALLBACK_LAYOUT` (hand copy, straight legs)
remains only for tests that pass it explicitly. `defaultAirportLevel()` embeds a copy of the real layout.

## Layout schema `thomoc.airport_layout/1` (contract with the SCENE agent: data/airport_layout.json)
All points `[x, y, z]` in Unity world space (metres). Branch `junction` = an INDEX into the trunk named.
```
{ schema: 'thomoc.airport_layout/1',
  entryTrunk:   [[x,y,z], ...],   // PAPlaneRoadNetwork.entryTrunk; index 0 = SpawnPoint (planes start there)
  spawnYaw: 0,
  entryBoostIndex: 5,             // index of entryTrunkBoostPoint in entryTrunk, -1 = none
  emojiStopIndex: 1,              // index of PAPlaneManager.emojiStopPoint in entryTrunk, -1 = none
  finalExit: [x,y,z],             // PAPlaneManager.finalExitPoint (used only if entryTrunk is empty)
  serviceTrunk: [[x,y,z], ...],
  serviceBoostIndex: -1,          // index of serviceTrunkBoostPoint in serviceTrunk, -1 = not on it
  exit: [x,y,z],                  // roadNetwork.exitPoint (Exit Point 2)
  slots: [{ id, name, pos, yaw,   // pos/yaw = ParkingPoint world pose; list order = PAPlaneManager.parkingSlots
            entry: {junction /*entryTrunk idx*/, points: [[x,y,z]...]},   // slotEntryBranches
            join:  {junction /*serviceTrunk idx*/, points: [...]} }],     // slotJoinBranches
  gates: [{ id, name, pos, yaw,   // ServicePoint world pose; order = PAGateController.gates
            fuelPoint?: [x,y,z],  // omit/null = pos (Map4: empty)
            station: [x,y,z], idle: [x,y,z],   // fuelWorkerStation / fuelWorkerIdle
            hasWorker?: true,     // false = no attendant (ready at once)
            branch:     {junction /*serviceTrunk idx*/, points: [...]},   // gateBranches
            exitBranch: {junction /*serviceTrunk idx*/, points: [...]} }] } // gateExitBranches
```
Optional `routesSampled: {toSlot:{i}, slotToGate:{'i>j'}, gateToExit:{j}, bypass}` (polylines with the PAWaypointCurve
Bezier legs sampled 48 per curved leg, terminal included): when present and ending at the route's terminal, the sim moves
along it; the straight point lists then only locate the boost point, the emoji stop and the end of the first (reversed)
leg inside the samples (match within 2 mm). A sampled bypass is cut at the entry trunk's last point. Other extra keys
(curve handles, model refs, names, buttons, visuals) are ignored by the sim and kept by normalise. Usable = slots and gates
non-empty with valid `pos`, both trunks arrays (`layoutUsable`); otherwise the fallback is used and the validator
warns `airport.layout.fallback`.

## Validator codes (`validateAirportLevel`, Issue shape = reference validateRiverLevel)
errors: airport.param.positive, airport.param.negative, airport.param.max_planes, airport.param.reward,
airport.param.costs, airport.route.bad_point (spawnClearDistance / planeSpacing < 0 -> airport.param.negative). warnings: airport.layout.fallback, airport.param.time_short,
airport.route.no_exit, airport.route.slot_entry, airport.route.slot_gate, airport.route.gate_exit, airport.gate.no_idle.

## Spawn cadence and plane spacing (studio params)
**Spawn gaps (planeSpawnInterval 1.5, maxActivePlanes 8).** Measured over 60 s, tap-everything player: Unity semantics give a plane every ~3.9 s
(16 planes), not every 1.5 s. Causes, all faithful to `PAPlaneManager`: (1) `HasPlaneOnSpawnRoad` blocks a spawn while ANY plane is
Entering / BypassingToEmoji / ShowingEmoji, wherever it is, so the cadence is the whole spawn->slot trip (~3.9 s) plus the 0.25 s retry; (2) with no free
slot the next planes bypass and stop at the emoji point (~7 s + 1 s) and block the same way; (3) `maxActivePlanes` counts every plane until it returns to
the pool, Leaving planes included (gate->exit ~12 s), and the pool is capped at 8, so a burst of taps can leave 8 planes in flight and spawning waits
(gaps up to ~16 s). `maxActivePlanes` 1..8 is accepted by the panel, `validate` and the sim (a level with 8 reaches 8 planes in flight).
`params.spawnClearDistance` (m, default 0 = Unity): > 0 lets the next plane spawn once the blocking planes are that far from the SpawnPoint
(60 -> mean gap 3.88 -> 2.78 s, 16 -> 22 planes in 60 s; 12 s with free slots: a plane every ~1.5-2.3 s). Gap (3) stays (Unity rule).

**Plane spacing.** `params.planeSpacing` (m, default 14, 0 = off; plane_01 is 14.4 m long, panel: Planes). Unity has no plane-to-plane avoidance;
the studio adds a deterministic following distance on the slot->gate and gate->exit legs (`holdForSpacing` in sim.js, no RNG): a moving plane holds the
tick when another moving plane on those legs is within spacing (+ both steps) and inside the corridor (spacing either side) of the next spacing metres of ITS path.
The plane behind never passes. If each is in the other's corridor (merge, junction, head-on) the plane tapped later yields (dispatch/collect order, then plane id).
A plane that waited > 3 s on its leg is released (no deadlock). The speed profile (launch boost, boosts) is untouched; a held plane just does not advance.
Entry/bypass legs are not covered (spawn spacing = `spawnClearDistance`). Measured (4 planes parked, tapped in one step, then collected in one step): in-line
gaps slot->gate 11.8 -> 30 m, gate->exit 2.6 -> 15.8 m; closest any pair 2.6 -> 8.8 m; the run takes 21.1 -> 24.4 s. Stress (spawn 0.5 s, max 8, tap-everything,
90 s): in-line min 0.9 -> 14.6 m, planes collected 27 -> 26, no timeouts. Known limit: a lower-priority plane that stopped on a junction can still be touched
by a higher-priority plane merging through it (closest pair 0.1-0.5 m in that stress; different legs, not in line).

## Measured (tools/tests/airport_sim_test.mjs, default level, seed 1)
| layout / player | goal | end card | first park | dispatch -> at gate |
|---|---|---|---|---|
| pass 1: old hand fallback, straight, bot | 21.4 | 23.4 | 3.42 | - |
| real layout, straight legs, bot | 21.28 | 23.28 | 3.42 | 4.30 |
| **real layout, sampled curves + turning, bot (default)** | **21.7** | **23.7** | 3.48 | 4.48 |
| real layout, sampled, tap-everything player | 19.62 | 21.62 | 3.48 | 4.48 |
Leg times on the sampled routes (`estimateAirportEconomy`): spawn->slot 0 3.46 s, slot 0->gate 0 4.11 s, gate->exit 11.91 s.
- Bot: 2 planes, spent 930, earned 1200, cash 270; cash identity holds every step.
- Determinism: digest every 0.5 s and the full event stream equal across two runs.
- Refuel = 3.00 s between fuel_start and fuel_done; outro = 2.00 s goal -> end; timeLimit 20 -> Timeout end at 22 s.
- No input for 60 s: 1 plane parks, >= 3 bypass emojis, at most 4 planes active, phase stays 'play'.

## Gaps
- Facing uses the chord between samples, not Unity's lerped Bezier tangents (differs < 1 deg on 48-sample legs; on a
  straight leg it is exact). Pitch is never applied (Unity locks to yaw too).
- The arrival snap to the final rotation after a reversed last segment (PAWaypointMover end of Tick) is not modelled: no
  Map4 route ends reversed.
- Not compared against a Unity recording (no oracle trace available); timings are from the same geometry and rules.

## Requests to other owners
- R1 (VIEW owner, src/games/airport/view*.js / world*.js): add `createGameView`, `createInputController`, `assetModels`,
  `createAudioCues` to `airportGameplay` in index.js (or send me the export names and I wire them). Map a tap on a plane
  mesh -> `sim.cmd.tapPlane(id)`, on a gate -> `tapGate(i)`, on an unlock button -> `unlock(kind, i)`.
- R2 (STUDIO/CORE owner, src/games/loader.js): add `GAMEPLAY_LOADERS.airport = () => import('./airport/index.js');`
  (the loader currently only knows `river`).
- R3 (SCENE agent): done (data/airport_layout.json).
- R4 (SCENE agent): `routesSampled.bypass` ends with an extra leg Lane_5 -> BypassExit (finalExitPoint). Unity's bypass
  ends at the entry trunk's last point (PAPlaneManager.BypassExitPoint: finalExitPoint only when the trunk is empty), so
  that leg flies the plane from y 98.5 back down to the apron. The sim cuts it; please drop it at the source.

## PaintShop (Map_04, Map8.unity)

A gate with `layout.gates[i].paint = { liftNode, liftPos:[x,y,z], liftRise (m), liftDuration (s, default params.paintLiftTime 1.5), smoke:[{pos,scale}] (smokeNodes may be empty), materials:[[matA,matB] x3], paintDuration (s) }` paints instead of refuelling; gates without `paint` are unchanged (snapshots and digests identical). `fuelPoint` = Scissor_Up.

Flow: plane parks -> worker walks to `fuelPoint` -> `lift_up`, `liftT` 0..1 over `params.paintLiftTime` (default 1.5 s), worker y = pos.y + `liftRise*liftT` -> at the top `paint_start` (`refueling`/`timer` reused for the progress ring, `paintDuration` default `refuelDuration`, worker anim `Painting` (MC_Worker_Color.anim, baked in worker.glb), `hose` true = the Spray_color jar on Wrist_R) -> `paint_done {gate, plane, material}`: plane gets `paintMat` (type = `(plane.id-1) % 3`, alternating `materials[type][0|1]` per gate and type), `fuelDone`, ReadyToLeave/cash as before, lift lowers, then the worker walks to idle. A plane released from a gate while the worker is on the lift lowers it first, then the worker walks back; a new plane arriving while the worker is still on the lift reuses it. `paintMat` is cleared when the plane returns to the pool.

Snapshot (paint gates only): `gates[i].liftT`, `gates[i].painting`, `worker.state 'painting'`; planes: `paintMat` (material name, only when painted). Events: `lift_up`, `paint_start`, `paint_done`.

View: `view_paint.js` moves `liftNode` by `liftRise*liftT`, toggles `smokeNodes` and shows 6 sprite puffs per `smoke[]` entry (else above the lift) while painting, swaps plane mesh materials by name (`bank.unityMaterial`), restoring the originals when `paintMat` is gone. The idle scissor loop of `world_props.js` skips paint lift nodes. Tests: `tools/tests/paint_sim_test.mjs`, `paint_view_test.mjs`.
