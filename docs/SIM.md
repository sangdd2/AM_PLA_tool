# SIM: airport gameplay (src/games/airport) - status and API

Owner: SIM agent. Files: `index.js` (registry entry `airport`), `level.js` (defaults, fallback layout, normalise,
routes, editor fields), `sim.js`, `bot.js`, `economy.js`, `validate.js`. Test: `node tools/tests/airport_sim_test.mjs`
(17 checks, ~0.3 s). Rules: `RULES.md`; numbers + sources: `ECONOMY.md`. Pure ESM, no DOM, no THREE.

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
area; `routeToSlot().launchTo`, an index in the route points). The branch into the slot and bypass/emoji planes run at base speed.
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
airport.param.costs, airport.route.bad_point. warnings: airport.layout.fallback, airport.param.time_short,
airport.route.no_exit, airport.route.slot_entry, airport.route.slot_gate, airport.route.gate_exit, airport.gate.no_idle.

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
