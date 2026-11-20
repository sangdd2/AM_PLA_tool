# CONTRACTS V14: Lumber River round 8 (lead-owned)

Scope: the Lumber River variant. LumberCity (sawmill) must keep working unchanged (its templates, exports, editor).
Rule for every item: a value editable in the Studio is stored in the river level, used by the Editor viewport, the gameplay
Preview AND the exported playable through the same code path, and survives save/reload. No Inspector-only controls.

## 1. Data (SIM-R8 owns schema, defaults, normalisation, migration, validation; others read it)
| field | meaning |
|---|---|
| `machines[i].input.dropY` | height (m) of the DROP point (input.dropPoint [x,z] stays) |
| `machines[i].output.outY` | height (m) of the OUT point (output.pos [x,z] stays) |
| `machines[i].product` | output item look: `{ model, node?, scale, pos:[x,y,z] offset, rot:[x,y,z] deg }` (R7 + pos/rot) |
| `machines[i].inputItem` | input item look, same shape (default = the producer's product / log look) |
| `trucks.looks[modelId]` | per truck model: `{ pos, rot, scale, cargo: { origin:[x,y,z], spacing:[x,y,z], cols, rows, layers } }` |
| `trucks.road` | `{ model?, material?, width, curbs? }`; segment lengths follow the route points |
| `trucks.route` | enter/queue/load/exit points stay editable; the exit END point included |
| `logs.look` | `{ model, node?, scale }` for floating logs; `logs.spawn` editable points/area; `logs.chop.yieldPerLog` |
| `world.river.surfaceY` | water surface height; `world.river.wade = { depthFrac: 1/3, bankWidth }` |
| `worker.moveZone` | `{ polygon:[[x,z],...] }` walkable yard area (the river polygon is walkable too, with wading) |
Validation (warnings shown in the Studio, never silent snapping): route end outside bounds / crossing the fence / degenerate
segment; zone/pad/log spawn/drop/out/load point outside the reachable area (moveZone ∪ river).

## 2. Gameplay (SIM-R8)
- USER CHANGE (2026-10-26): the MAIN Logger (worker) keeps his logs ON HIS BACK (carry stack) and delivers them by walking into
  m0's input zone, as before. The rule below applies to the Logger BOTS only.
- Logs: every finished chop gives `yieldPerLog` items; EACH item, as soon as the chopper (a Logger Bot) picks it,
  is sent to machine m0's input (a flight from THAT chopper to m0's DROP point, `dropY`), entering m0's queue on landing.
  No carry-until-full for logs; m0 processes as soon as it has input. Conservation invariant (no duplicates/loss with
  several choppers). Machine unlock/upgrade rules unchanged; delivery never pays a pad.
- Unlock order: (1) the first truck order completed → (2) pad `hire` appears → (3) after `hire` is done the next upgrade pads
  appear (their own `requires` chains still apply) → level2 per its requires. A locked/hidden pad has NO visual and NO
  trigger (no payment possible). Appear moment = short reveal effect. This REPLACES the round-7 "locked pads shown" rule.
  Must hold after reset, replay, save/reload and in the export.
- Movement: worker and bots are constrained to moveZone ∪ river; dragging into a boundary slides along it smoothly; bots path
  inside the area (no fence crossing, no stuck at the bank). The sim outputs per actor `wade` (0..1 of the 1/3-body depth,
  smoothed across `bankWidth`) so all hosts draw the same submersion.

## 3. Rendering (VIEW-R8 owns src/runtime/river/** except audio files)
Draw everything of §1 from the level: DROP/OUT heights drive item flights and pick/drop spots; product/inputItem/truck
looks/cargo/road/log looks; wading = the actor sinks by wade × height/3 with the water drawn over the submerged part (no
fixed offset; back on land = 0); flights start at the chopper; pad reveal effect. Editor viewport and Preview/export draw the
SAME transforms (find and remove the cause of today's Editor ≠ Preview differences; only gizmos/helpers are edit-only).

## 4. Studio (EDIT-R8 owns src/app/river/**, the river UI editor and preview/edit switch)
Gizmo + numeric X/Y/Z for DROP/OUT; model/pos/rot/scale pickers for product, inputItem, truck looks + cargo, road model/width,
log look/spawn/yield; route point editing incl. the exit end with warnings; moveZone polygon editing (add/move/delete vertex,
visible in edit, hidden in play); UI editor live preview of the selected element in states normal / not enough money /
interactable / tutorial / done, portrait, landscape and phone sizes; one-click "Chỉnh sửa ⇄ Chơi thử" keeping the camera pose.

## 5. Audio (AUDIO-R8)
Unity SFX mapping for: chop, log pickup, item into machine, machine running, belt running, truck load/leave, money pickup,
pad payment tick, hire, upgrade done, end card. Studio: audition, clip choice, volume, enable per event (river project data,
`base.audio`), Preview and export identical; play after the first user gesture; mute and pause supported; audio embedded in
the export (no file/CDN reference). Sawmill audio unchanged.

## Ownership (round 8)
| agent | owns |
|---|---|
| SIM-R8 | src/games/lumber_river/**, template build + data/templates/lumber_river.project.json, docs/RIVER_SIM.md R8 |
| VIEW-R8 | src/runtime/river/** except audio_cues.js, docs/RIVER_RUNTIME.md R8 |
| EDIT-R8 | src/app/river/**, river parts of src/app/ui_editor and the preview/edit switch, docs/RIVER_EDITOR.md R8 |
| AUDIO-R8 | src/runtime/river/audio_cues.js, river audio data/catalog, Audio Lab river paths, export audio collection, docs/AUDIO.md R8 |
| E2E-R8 / FINAL-R8 | verification, targeted fixes, delivery |
Changes elsewhere = `R8:` request lines in your doc; the lead forwards them.
