# CONTRACTS V17: Lumber River round 11 — Scene samples, chop juice, item scales, machine paths, Money (lead-owned)

Scope: Lumber River only; LumberCity (sawmill) and other variants unchanged (sawmill byte baseline
tools/tests/fixtures/river_r7_baseline.json must not move unless a shared file changes, then attribute it). One source of truth per
concept, read by the Editor, the Preview and the export alike.

## 0. Reference: the designer's samples in Map1_River (saved 2026-10-27 09:09)
`data/river_samples_r11.json` (written by `node pipeline/scene/river_samples_r11.mjs` from the RiverRef dump
data/scene_river_unity_all.json) is the reference. Read it, do not re-derive. Summary:

| context | Unity parent | node (library id) | n | world scale | layout |
|---|---|---|---|---|---|
| m0 input pad (DROP) | Vùng nạp máy 1 | LogRaw (log_raw) | 18 | 1.0 | 2 × 9, y 1.47 |
| m0 output pad (OUT) | Vùng nhận thành phẩm 1 | LogDebarked (log_debarked) | 18 | 1.0 | 2 × 9, y 1.47 |
| m1 input | Vùng nạp máy 2 | LogDebarked | 18 | 1.0 | 2 × 9, y 1.46 |
| m1 output | Vùng nhận thành phẩm 2 | Plank (log_plank) | 18 | 1.0 | 2 × 9, y 1.17 |
| m2 input | Vùng nạp máy 3 | Plank | 18 | 1.0 | 2 × 9 (rotated 90°), y 1.14 |
| m2 output | Vùng nhận thành phẩm 3 | Cargo_Box (cargo_box, NEW) | 6 | 0.8 | 3 × 2, y 2.044 |
| truck cargo | Asset_Map001/Truck (Bot1.prefab = truck_3) | Cargo_Box | 6 | 0.8 | 2 × 3 (local, root scale 2) |
| Logger back | MC_Worker/Các vật phẩm (MC_Worker scale 5) | LogRaw, LogDebarked, Cargo_Box, Plank | 4 | 1.0 / **Cargo_Box 0.6** | one mixed column behind the back, bottom LogRaw 3.245 m up, 1.46 m behind |
| money pad | Ô nhận tiền | Money (money, NEW) | 10 | 100 (FBX cm) | 2 × 5, y 1.18 |

Pad slots: `[dx, y, dz]` sim offsets from the zone centre (zone centres equal the pad centres), `y` = world height of the item
pivot; `q` = three.js quaternion in the level frame; Unity name order = fill order. Items above the sample count stack upward
(layer step = the item's own height at its scale) in the same slot order.

**Kind → model chain** (template defaults, still editable): river chop yields `log` = LogRaw → m0 → `plank` = LogDebarked → m1 →
`cut` = Plank → m2 → `crate` = Cargo_Box. Kind ids stay (sim, ledger, tests). The floating river log types (`logs.types`) keep
the user's choice; the chopped pieces are kind `log` with m0's input look.

## 1. Chop & pickup (CHOP-R11)
- Hits and yield stay `logs.chop.hits` / `yieldPerLog`. On the last hit the floating log disappears (a short transformation:
  squash, burst of chips, splash, pop), and `yieldPerLog` pieces spawn **at the log's position**:
  - main Logger (worker): each piece jumps on its own arc (fanned direction, stagger) onto the Logger's back, landing on its stack
    slot; the visible back stack grows on landing; sim `carry.count` = pieces landed (inventory = visuals at every frame).
  - helper bots: each piece flies from the log position to m0's DROP (not from the bot, not to the worker).
- Juice: chop rhythm (hit k of N readable: anticipation, impact squash/shake, chip burst growing with k, rising pitch), the
  transformation moment (cue + burst), landing pops. Audio rows in src/games/lumber_river/audio.js (filtered by effectiveAudio),
  cues in src/runtime/river/audio_cues.js; Preview and export play the same.
- Ledger conservation and the R8 rules (no bot piece to the worker, no duplicates/losses) keep passing.

## 2. Item looks and scales per state (ITEMS-R11)
- New library models `cargo_box` (Assets/Creative/Cargo_Box.fbx) and `money` (Assets/Creative/Money.fbx, material M_Money)
  converted to GLB (pipeline/assets/convert_models.mjs job, real Unity size in metres verified against the dump: Cargo_Box at
  world scale 0.8, Money at lossy 100), added to the model bank / export and to data/river_library.json (patch the JSON; NEVER
  run river_library_build.mjs) with thumbnails.
- One look per kind, a scale per **state**: `items.kinds[kind] = { model, node, rot?, scale: { pad, carry, truck, belt, machine } }`
  (defaults from §0: logs/planks 1.0 everywhere; crate pad 0.8, truck 0.8, belt 0.8, **carry 0.6**). The machine looks
  (`machines[i].inputItem / workItem / product`) and the carry/truck/pad visuals resolve through one helper
  `itemLook(level, kind, state)` in level.js; existing per-machine overrides still win where set. Old levels migrate.
- Logger / bot back: the stack column of §0 (anchor and rotation from MC_Worker/Các vật phẩm, item step = item height at its carry
  scale) — not the on-machine scale. Bots use the same layout scaled by their height ratio.
- Truck cargo: `trucks.looks.truck_3.cargo` from the Truck samples (2 × 3 per layer, scale 0.8, rotation as placed); the other
  truck models keep their layout unless their bed fits the same grid (document what you did).
- Transitions: an item flying between two states interpolates scale and rotation over the flight (no snap at either end);
  only deliberate effects (pop/squash) deviate, and they end at the target scale.
- Editor: per-kind scale per state (Inspector section "Vật phẩm theo trạng thái"), saved/reloaded, used by Preview/export.

## 3. Machine spin (MACHINE-R11)
Only máy cưa 1 (m0, Machine_Sawmill_M1_lv3) spins: Dao.008 (the saw disc, about its thin local axis = x) and ConveyorRoll.006/7/8
(about their long axis = x), only while the sim machine state is 'working'. m1 (Dao.003–005) and m2 (xoay.002) never spin. The
spin list is data: `machines[i].spin = [{ node, axis }]` (template: m0 only), shown read-only (or editable) in the machine
Inspector. Never rotate the whole machine or any product.

## 4. Machine item paths (MACHINE-R11 runtime, PATHS-R11 editor)
Schema per machine: `machines[i].paths = { before: Path, after: Path }`,
`Path = { points: [{ pos: [x, y, z], jump: bool, transform: bool }] }` — `x, z` in the sim plane (same frame as
input.dropPoint / output.spawnPoint), `y` = height (m). Exactly one point has `transform: true` (the "Biến đổi" point).
- State: `before` while the machine's output belt (belts[] with from = machine id) is closed; `after` once it is open
  (snapshot belts[].open). A machine without an output belt uses `before` only (the editor shows the after tab disabled).
- The first point is where the input item leaves the DROP pad; `before` ends at the OUT pad, `after` ends at the belt's start
  (snapshot belt entry / beltPath3 start). Defaults = the current pathOf() route (DROP → processing point → OUT), with jump on
  the entry into the machine and on the drop onto OUT.
- Up to the transform point the item is the machine's input look (input-item object); from it on, the product look (output-item
  object). Separate objects; never both visible at the same place; no overlap.
- Timing stays the sim's: machine.start → the input part of the path (≤ 90 % of the batch time), hold at the transform point
  until machine.done, then the product flight (t0..dur) runs the rest of the path. Segment speed by length.
- Jump on point k: the segment arriving at k is an arc (height ∝ segment length, min 0.6 m) with a land squash; no jump = slide
  (belt). The pad stacks (input queue at DROP, OUT pile) use the §0 slots.
- Editor (PATHS-R11): machine Inspector "Đường đi vật phẩm" with tabs Trước / Sau nâng cấp: list of points with X/Y/Z inputs,
  Jump checkbox, "Biến đổi" radio, add / insert / remove / reorder, reset to default; Scene overlay: the exact path polyline as the
  runtime samples it (incl. jump arcs), draggable points on 3 axes (the existing gizmo), input/product ghost at the transform
  point; warnings (no transform point, < 2 points, point far from DROP/OUT). Each edit = one M.commit; save/reload keeps it.
- The path sampler is one pure function shared by runtime and editor: `samplePath(path, u)` + `pathLength(path)` in
  src/games/lumber_river/paths.js (new file, MACHINE-R11 owns it, PATHS-R11 imports it).

## 5. Money (MONEY-R11)
The money pad shows Money objects at the §0 slots (scale and rotation as placed), count = f(amount) (one object per
`money.perObject` cash, default so that the first truck order shows ≥ 4 objects; extra layers stack up). Objects appear when the
sim adds money (money.spawn: pop-in), and stay until the Logger collects (sim money.pickup when the worker is in the zone). On
pickup every object leaves visibly (staggered jump to the Logger, then the coin fly to the HUD); the HUD cash rises as objects
arrive (the existing inAir mechanism), ending exactly at the sim cash. Never cash without objects leaving, never objects vanishing
before the pickup. Audio: a pickup tick per object (pitch up), a final cash cue. The money zone visual stays.

## Ownership (round 11)
| agent | owns |
|---|---|
| CHOP-R11 | sim.js chop/pickup section (finishChop, sendLog, carryLog), view.js chop section (chopHit, dying logs, log flights), new src/runtime/river/fx_chop_r11.js, audio_cues.js, src/games/lumber_river/audio.js rows |
| ITEMS-R11 | GLB conversion + library + thumbs for cargo_box / money, `items.kinds` schema + `itemLook` + migration in level.js (own section), carry layout (carryConfig defaults, view.js carry section: attachCarry/placeCarry/productStackOpts), trucks cargo, flight scale/rot interpolation in view.js flights, new src/app/river/r11_items_panels.jsx, template defaults |
| MACHINE-R11 | src/runtime/river/machine_flow.js, new src/games/lumber_river/paths.js, `machines[i].paths` / `spin` schema + defaults + migration in level.js (own section), pad stacks (DROP queue, OUT pile in view.js machine section) with the §0 slots, validate.js path checks |
| PATHS-R11 | new src/app/river/r11_paths_ops.js + r11_paths_panels.jsx, overlay drawing/drag of path points (new src/app/river/r11_paths_overlay.js, hooked into overlay.js/panel.jsx with targeted edits), i18n keys |
| MONEY-R11 | money pile visual (new src/runtime/river/money_r11.js), view.js money section, sim money only if needed (money section), hud.js cash count-up if needed |
| E2E-R11 | verification afterwards |

Shared files (view.js, level.js, panel.jsx, overlay.js, i18n.js, sim.js, data/templates/*): targeted Edit only, Read right before
each edit, never rewrite whole files, never git checkout/reset/stash. Template rebuild: `node data/templates/build.mjs` (sawmill
templates must stay byte-identical: `--check`). Browser jobs only through `node tools/lane.mjs -- <cmd>`.
