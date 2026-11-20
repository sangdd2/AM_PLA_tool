# CONTRACTS V6 (addendum; lead owns this file)

Earlier rules hold (V1 §0, V2–V5): Unity READ-ONLY (C:/prj/LumberCity_Tool; model sources in D:/model/Truck are also READ-ONLY inputs: never modify them),
lane lock for browser jobs (`node tools/lane.mjs -- <cmd>`), ESM, deterministic output, look at every screenshot you cite, measured numbers only, max 4
agents at once, others edit the repo concurrently (re-read right before editing, small local edits, never revert others), no new npm deps, Python 3.13
available, ffmpeg not. Keep everything that works (gameplay, tutorial, variants, audio, fx styles, per-truck buttons, two-step unlock, dimmed unaffordable
unlock, world-space CSS3D truck pins, network export + Publish UI). Progress discipline for agents: work in short verifiable steps, append status lines to
your docs/<AGENT>.md as you go, and hand back ONLY when your acceptance list passes or you are blocked (state the blocker precisely).

## Keys introduced this round (each has one owner; defaults at READ time — a level that never had the key must serialise byte-identically)
| key | owner | meaning |
|---|---|---|
| `routes[].points[i].bind` = {kind:'anchor', entity:{kind,id}, field} (optional) | ROUTEPTS | ties a route point to a gameplay transform/anchor (forkliftUnloadPoint, truckStopPoint, slot pos, spawn/exit, tree standPoint, ...) so moving it moves the anchor and every route bound to the same anchor; unbound points are free |
| `routes[].points[i].handles` (exists: Bézier in/out) | ROUTEPTS | every control point editable too |
| `trucks.models` = { variants:[{id, model, enabled, weight}], seed: number\|null } | TRUCKS3 | enabled models, spawn weights, seed for reproducible spawn picks (default: all three enabled, equal weights, seed null = sim seed) |
| `view.camera.outro` extended: {point, rot, orthographicSize, fov, moveDuration, ease, anchorKind:'parking', lookAtSlots?} | OUTROLOGIC | dedicated Outro camera anchor (editable in the Scene camera editor), independent of any truck |
| `introOutro.outro` options: {freezeTrucks:true, ctaDelay, ...} + presets 'celebration' and 'playful' | OUTROLOGIC (mechanics) / OUTROFX (presets) | |

## Ownership this round
| owner | files |
|---|---|
| ROUTEPTS | `src/app/scene/` route tools + inspector parts for route points, `src/shared/route.js`/`scene_ops.js`/`layout.js` route-binding logic, `tools/tests/routepts_*`, `docs/ROUTEPTS.md` |
| TRUCKS3 | `pipeline/assets/` (truck import), `data/models/`, `data/materials.json` (only if a shared-material fix is proven necessary), `src/runtime/world.js` + `vehicle_pose.js` truck model selection, `src/shared/sim.js` truck spawn variant picking (small), Studio Gameplay section 'Mẫu xe tải' (`src/app/…` new small file), `tools/tests/trucks3_*`, `docs/TRUCKS3.md` |
| OUTROLOGIC | outro mechanics in `src/shared/sim.js` (ending phase: spawn stop, truck freeze), `src/runtime/playable.js` + `sequence*.js` (camera, restore on restart), Scene camera editor outro anchor, `tools/tests/outrologic_*`, `docs/OUTROLOGIC.md` |
| OUTROFX (wave 2) | `data/presets/` outro presets, `src/runtime/sequence*` effects, Intro/Outro editor additions, `tools/tests/outrofx_*`, `docs/OUTROFX.md` |
| FINAL (wave 3) | QA, samples, docs, packaging |
