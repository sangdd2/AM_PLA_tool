# CONTRACTS V7 — new gameplay "Lumber River" (drag-to-move, auto-interact), lead-owned

Earlier rules hold (V1 §0, V2–V6): Unity READ-ONLY (C:/prj/LumberCity_Tool; mesh sources C:/prj/LumberCity_Tool/Assets/_Game/Art/Mesh/Lumber), lane lock for browser
jobs (`node tools/lane.mjs -- <cmd>`), ESM, deterministic sim (fixed step 0.02 s, seeded RNG), look at every screenshot you cite, measured numbers only,
**max 4 agents at once, omit `model`**, others edit the repo concurrently (re-read before editing, small local edits, never revert others), no new npm deps,
status line after every long command, one full suite run only at the end (`--retry-failed`). Existing gameplay ("sawmill": forklifts, trucks, unlock pads…)
MUST keep behaving byte-identically: every digest/test of old levels and templates stays green.

## 0. Sources and honesty
- Spec source of truth: `C:/Users/Admin/Documents/Codex/2026-10-19/hay/outputs/Kich_ban_vong_choi_va_muc_tieu_cho_Claude.md` (read it fully; summary in §3).
- Reference gameplay: the HTML file the user gave is only a wrapper; the real build is the iframe `https://mraid-proxy.dmint.dev/b/ba/ba3/ba37/ba37b/ba37b8/ba37b88f-5d69-092f-fc6c-f7a100dc69fb/index.html` (title "Lumber Empire: Idle Tycoon").
  A text fetch returned only the title. REF agent tries a sandboxed headless browser; every claim in docs must say whether it was OBSERVED in the reference
  (frame/log evidence) or taken from the Markdown or is a Studio default (ASSUMPTION). Never claim to have checked the reference unless frames exist in data/_ref_river/.
- Unconfirmed numbers (reward per trip, worker count, effect of each 'Upgrade 250' pad, processing times, conversion ratios) are PARAMETERS with defaults, never hard-coded rules.

## 1. Architecture: gameplay registry (owner PLATFORM)
`level.gameplay` = `'sawmill'` (default when absent; read-time default, no serialisation change) | `'river'`. New file `src/shared/gameplay.js`:
```
registerGameplay({ id, label_vi, label_en,
  createSim(level, opts) -> Sim,          // same Sim contract as src/shared/sim.js (step, snapshot, digest, drainEvents, cmd, done, result, t)
  validateLevel(level) -> Issue[],  estimateEconomy(level)/pacingReport(level),  createBot(level) -> (sim)=>void,
  defaultLevel(), normalizeLevel(level), schema (field schema for the Gameplay editor), tutorialSteps(level),
  view: { module path/id for the runtime view factory }, editor: { panels registered for the Scene/Gameplay tabs },
  inputMode: 'buttons' | 'joystick', cameraMode: 'drag-pan' | 'follow', endReasons })
getGameplay(levelOrProject) -> descriptor   // by level.gameplay
```
Every caller of createSim/validateLevel/pacingReport/estimateEconomy/createBot/defaultLevel/normalizeLevel in src/shared, src/runtime, src/app, src/export, tools goes
through the registry. The old code becomes the 'sawmill' descriptor WITHOUT edits to its rules. Old levels and templates are untouched; `resolveVariant` etc. unchanged.
The new gameplay lives in `src/games/lumber_river/` (sim, level, validate, economy, bot), `src/runtime/river/` (view), `src/app/river/` (editor panels), `data/templates/lumber_river.project.json`.
Studio selection: choosing the project/template picks `level.gameplay`; Editor, Preview, Preflight and Export all use `getGameplay`. Scene editor tools that are sawmill-specific
(forklift routes, truck routes, unlock launchers) are hidden/disabled for 'river' levels; neutral tools (gizmo, hierarchy, cameras, UI editor, audio lab, intro/outro sequencer, networks) stay.

## 2. Level schema `lumbercity.river/1` (owner SIM-R; extends the common level keys: view, ui, audio, introOutro, goal, juice…)
```
gameplay:'river'
world: { bounds:[minX,minZ,maxX,maxZ], river:{ polygon:[[x,z]...], flow:{dir:[x,z], speed} }, spawnPoint:[x,z] }
worker: { speed:5.0 (m/s), turnSpeed, carryCapacity:12, stackSpacing, startPos:[x,z] }
logs:   { count:24, respawn:{enabled,interval,max}, pickupRadius:1.2, drift:{amplitude,speed}, spawn:[{pos|zone}] }      // floating logs in the river zone
machines:[ { id, kind:'conveyor_sawmill'|'cutter'|'packer'|'chipper'|..., model, pos, rot,
   input:{ zone:{center:[x,z],radius|rect}, accepts:'log'|'plank'|'cut'|'crate', capacity },
   output:{ pos, zone:{...}, produces:'plank'|'cut'|'crate', capacity },
   process:{ time_per_unit, yield (units out per unit in), batch },  auto:{ hasAutoFeed, beltTo?: machineId|'truck' } } ]
trucks: { slots:[{id,pos,rot,loadZone:{...},capacity:N crates, model}], arrival:{interval}, depart:{time}, pricePerCrate:25 (default so 12 crates=300, 24=600), moneyPile:{pos zone} }
money:  { pileMergeRadius, pickupRadius, startCash:0 }
pads:   [ { id, kind:'hire'|'grid'|'conveyor'|'upgrade'|'level2', pos, size, cost, payPerTick (money moved per tick), tickInterval,
            requires:[padIds|flags], effect:{ type:'grid'|'hireWorker'|'openBelt'|'boostMachine'|'multiplier'|'custom', params }, label }, ...,
          { id:'level2', kind:'level2', cost:2000, isGoal:true } ]
workers: { max, speed, carry, behaviour:'fetchLogsToMachine0', startCount:0 }          // hired NPC workers (auto)
belts:   [ { id, from:machineId|zoneId, to:machineId|'truck:<slotId>', path:[[x,z]...], speed, openedBy:padId } ]
tutorial:{ enabled, steps:[{ id, text, arrow:{target:zoneId|machineId|padId|'money'}, ring?:zoneId, complete:event }] }
goal:   { kind:'level2Paid' }         // end when pads.level2.remaining == 0
```
Money rules (hard): delivery NEVER adds cash; it spawns a money pile at `trucks.moneyPile` (amount = crates × pricePerCrate); cash increases ONLY when the worker walks into the pile (pickup radius). Pads take cash from the wallet in ticks while the worker stands on the pad: `moved = min(payPerTick, cash, remaining)`, progress persists across visits (`remaining` per pad kept in sim state, snapshot, save in project? sim state only).
Carrying: a typed stack on the worker's back (`carry:{kind, count}`; kind ∈ log|plank|cut|crate|money; a worker carries ONE kind at a time; money is carried as cash in the HUD wallet but also shown as a visual stack, per spec 'chồng tiền trên lưng cao lên' → visual only). Auto-interactions happen only inside the matching zone: pickup logs (river zone), feed machine input (input zone, only when carry.kind == accepts), collect output (output zone, only when hands empty or same kind), deliver crates (truck load zone), collect money (money pile), pay pad (pad zone, needs cash).

## 3. Gameplay flow (from the Markdown, to implement in order)
1 start (drag to move; joystick + yellow arrow) → 2 collect floating logs (auto; stack grows; text 'Chop the wood!') → 3 feed first conveyor machine (ring zone), planks appear at output (bright planks) → 4 take planks to cutter → cut pieces at output → 5 take cut pieces to packer → crate stack (round wooden crates look) at output → 6 deliver crates to the waiting truck (cargo moves onto truck bed; truck leaves when full; next truck waits) → money pile appears on the ground by the road; pick it up (HUD count rises) → 7 invest at riverbank pads (200 pads and 'Hire $50'): partial payments, remaining price decreases, progress kept → grid across the water appears + hired worker appears on the bank and auto-fetches logs → 8 automation: planks/crates accumulate, new conveyor opens between machine and truck area, products ride the belt, truck loads, new money pile; player still picks up products/money → 9 many 'Upgrade 250' pads and the big 'Level 2 / 2000' pad; payments partial (2000 → 1950 → 1300…) → 10 Level 2 paid → dim screen, end card 'LUMBER INC' logo + worker carrying logs + big green 'PLAY NOW'. Small 'Play Now' button visible during play.

## 4. Snapshot (owner SIM-R; RUNTIME-R renders ONLY from it)
`{ t, phase:'intro'|'play'|'ending'|'ended', cash, input:{move:[x,z]}, worker:{pos,yaw,speed,state:'idle'|'run', carry:{kind,count}}, npcs:[{id,pos,yaw,state,carry}],
logs:[{id,pos,state:'floating'|'picked'|'gone'}], machines:[{id,state:'idle'|'working'|'full'|'locked',inCount,outCount,progress,outKind,auto}],
trucks:[{id,pos,yaw,state:'waiting'|'loading'|'leaving'|'arriving',crates,capacity,slotId}], moneyPiles:[{id,pos,amount}], belts:[{id,open,items:[{kind,u}]}],
pads:[{id,kind,cost,remaining,paid,state:'locked'|'available'|'paying'|'done',pos,size,label,effect}], flights:[{id,kind,from,to,t0,dur,arc}],   // item flights like the sawmill gameplay
tutorial:{step,total,text,target:{kind,id,pos},done}, wait:{kind,text}, hud:{cashDisplay, goal:{id:'level2',remaining,cost}} }`
Commands: `sim.cmd.move(dx,dz)` (normalised vector, magnitude 0..1; (0,0) stops) is the ONLY player input. Events: move.start/stop, log.pickup, machine.feed/start/done, output.pickup, truck.load/leave, money.spawn/pickup, pad.pay/done, worker.hired, grid.open, belt.open, goal.reached, tutorial.step.
Item motion: every transfer is a `flights` entry (jump arc params from level.juice), counts change on landing (same principle as the sawmill gameplay).

## 5. Runtime / UI / editor contracts
- Input (owner RUNTIME-R): inputMode 'joystick': pointer down anywhere (outside UI buttons) starts a virtual joystick at the touch point; drag direction/magnitude → cmd.move; release → stop; the camera FOLLOWS the worker (no drag-pan, no tap-to-act). Mouse and touch via Pointer Events, first pointer only; DOM buttons (Play Now, mute) unaffected by joystick gestures; unit-tested pure module.
- View (owner RUNTIME-R): `src/runtime/river/` creates the three scene parts for the river gameplay on top of the neutral world/camera/lighting: river water surface, floating logs (bobbing), worker (reuse logger skinned model if suitable: clips idle/run/carry) with a typed back-stack whose shape changes with kind (logs → planks → cut pieces → round crates), NPC workers, machines (GLB models from the new meshes; machine kind → model mapping is data), belts with items, trucks (existing truck models) loading crates, money piles (green bundles), pads (flat markers with price label and fill progress), end card.
- HUD/UI (owner UI-R inside RUNTIME-R's scope or separate): wallet, goal pad progress, Drag to move hint, joystick visual, yellow arrow + ring, small Play Now, end card 'LUMBER INC / PLAY NOW'; themes via the existing UI system; texts in `level.ui.strings`.
- Editor (owner EDITOR-R, `src/app/river/`): Scene tab tools for 'river' levels: river polygon, floating-log spawn zone/points, pickup zones, machine input/output zones (draggable markers with named labels, gizmo + Inspector), truck slots/load zones, money pile spot, pads (position/size/cost/requires/effect), belts paths (reuse the route editor), spawn point; select object/zone → Inspector shows its properties; Gameplay tab sections generated from the schema (speeds, capacity, process times, yields, prices, pay per tick, unlock conditions, goal cost); tutorial step editor (arrow/ring target + text); validation panel with the river validator.
- Validation codes (owner SIM-R): missing step in the chain (a machine whose input kind is not produced by anyone / output unused), zone unreachable (outside bounds / blocked), pad cost unreachable (estimated total income < sum of required pads + level2), pad never unlockable (requires cycle/missing), no truck slot, no logs reachable, worker speed ≤ 0, money pile unreachable…; economy estimate with the real parameters.
- Variants: ordinary merge-patch variants of the river base level (schema keys keyed by id: machines/pads/trucks/belts patch by id like routes).
- Export: same pipeline (exportNetwork / exportPlayable); the river runtime view and sim must be tree-shaken into the ad bundle only when `level.gameplay==='river'` (old exports must not grow by more than the registry's few bytes; report sizes). Preflight additions via the registry (`descriptor.preflight`).

## 6. Ownership (wave plan; max 4 active)
| agent | owns | wave |
|---|---|---|
| REF | `data/_ref_river/` (frames, notes; not shipped), `docs/RIVER_REF.md` | 1 |
| PLATFORM | `src/shared/gameplay.js`, caller dispatch in src/shared/runtime/app/export/tools, `docs/GAMEPLAY_REGISTRY.md`, tests `platform_*` | 1 |
| SIM-R | `src/games/lumber_river/`, `data/templates/lumber_river.project.json` (base level), `tools/tests/river_sim_*`, `docs/RIVER_SIM.md` | 1 |
| ASSETS-R | `pipeline/assets/` additions, `data/models/` new GLBs (Machine_* from Assets/_Game/Art/Mesh/Lumber), `data/materials.json` additive, `docs/RIVER_ASSETS.md` | 1 |
| RUNTIME-R | `src/runtime/river/`, input/HUD/end card for river, `tools/tests/river_runtime_*`, `docs/RIVER_RUNTIME.md` | 2 |
| EDITOR-R | `src/app/river/`, `tools/tests/river_editor_*`, `docs/RIVER_EDITOR.md` | 2 |
| FX-R | juice/audio/intro-outro/end-card presets for river | 3 |
| FINAL | export/preflight/samples/QA/docs | 4 |
