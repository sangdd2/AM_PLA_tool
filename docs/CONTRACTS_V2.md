# CONTRACTS V2 — LumberCity Playable Studio (read first; the lead owns this file)

V1 (`docs/CONTRACTS.md`) still holds for ground rules §0 (read-only Unity, lane lock, ESM, no new deps without asking, determinism,
2 cores, local Edge/Chrome only, one doc per agent, final message ≤ 300 words, report only measured numbers). This file
replaces V1 §1-§6 where they conflict. ROOT = `C:/prj/LumberCity_Tool/Tools/LumberCityStudio/`. Unity = `C:/prj/LumberCity_Tool/`
(READ-ONLY; never write under it). Today 2026-10-19.

Goal: a professional, no-code 3D playable-ad studio. Workflow the whole product serves:
**Template → edit scene & UI → playtest → create variant → preflight → export.** UI language Vietnamese first, English fallback.

## 0. Facts already established (do not re-discover)
- Unity uses **Linear color space** (`ProjectSettings.asset m_ActiveColorSpace: 1`). Material colours in `.mat` are serialized
  in gamma (sRGB) space; textures are sRGB unless the importer says otherwise. three: `renderer.outputColorSpace = SRGBColorSpace`,
  colour textures `colorSpace = SRGBColorSpace`, material colours set via `Color.setStyle/convertSRGBToLinear` (i.e. treat
  `.mat` colours as sRGB). Lights: read the scene's directional light(s) + `RenderSettings` ambient from `Map1_Long.unity`.
- FBX `.meta` files have `internalIDToNameTable: []`: Unity 2022 derives FBX-internal fileIDs from a HASH of the object
  (type + name/path) instead of a stored table. This is why 309 FBX-internal renderers were "unplaced". Root fix = reproduce
  that hash (candidates: xxHash64 / MD4 / Hash128 of strings like `"Type:Name"`, `"GameObject:<path>"`, with collision suffixes;
  oracle = every fileID referenced in the scene/prefabs resolves to exactly one FBX node) and take node transforms from the
  FBX hierarchy itself. FBX import settings: `globalScale 1, useFileScale 1, bakeAxisConversion 0, preserveHierarchy 0`.
- Handedness: Unity left-handed (x right, y up, z forward). three right-handed. Mapping for a TRS: `p' = (x, y, -z)`,
  quaternion `q' = (-qx, -qy, qz, qw)`, scale unchanged. Never negate euler angles by hand.
- Main camera: orthographic, size 60, pos [-22.8,150.5,-178.3], rot [40,0,0] (plus intro/outro, drag limits; see docs/SCENE.md).
- Gameplay rules: `docs/RULES.md`, `docs/ECONOMY.md`, `docs/SIM.md`. Logs jump with DOTween-like jumps
  (`PATreeController.jumpPower 1.6`, `jumpDuration`, `jumpInterval`, `jumpEase`; `PAMoneyWalletUI.jumpPower 70`); read the C# for
  the other transfers (StackSlot.cs, PAWoodStorage, PAMachineView, PATruckController) and reproduce them.
- Audio: `Assets/SFX/*` (chop, chipping_machine, cash fly, unlock slot/building, truck_move, click, barrier open, takeoff,
  DropCard, BGM Countryside). UI sprites: `Assets/Texture/UI/*` (Button, Clicked_Hand, Normal_Hand, Icn_Cash, Lumber_Logo,
  Bubble Progress, Iconlumber, New Parking Slot, Reaction, ...). Font: TMP SDF asset `MUSEOSANSROUNDED-1000 SDF` (atlas texture
  inside the .asset; look for the source TTF/OTF in the project; if none, document and use a bundled fallback from the SDF atlas or
  a system rounded font stack — no CDN). These are the project's own assets (the user owns the game): usable in the export.

## 1. Data model (owner: GAMEPLAY for the schema + pure functions in `src/shared/`)
### 1.1 Project file `lumbercity.project/2` (what the studio saves/opens; one JSON file, also the IndexedDB record)
```
{ schema:"lumbercity.project/2", id, name, createdAt, updatedAt, template:"<templateId>",
  base: <level>,                        // lumbercity.level/2 (below)
  themes: { <themeId>: <UITheme> },     // UI themes (owner UI); base.ui.theme refers to one
  variants: [ { id, name, description, color, patch:<merge-patch on base>, locked?:bool } ],
  activeVariant: "<id>|null", meta:{ notes } }
```
`resolveVariant(project, variantId|null) -> level` = RFC 7386 JSON merge-patch of `variant.patch` onto a deep copy of `base`
(arrays replaced wholesale; `null` deletes). Pure, in `src/shared/project.js`. Exports, preview and validation always run on the
RESOLVED level. Variant edits in the studio write into `variant.patch` (diff vs base), base edits into `base`.
`diffPatch(base, edited) -> patch` (minimal merge-patch) and `projectFromLevel(level, template)` also live there.
Templates: `data/templates/*.project.json` (owner GAMEPLAY, with BUILD for packaging): at least `unity_original`
(Unity-faithful values) and `lumbercity_default` (tuned pacing, 2+ variants already defined).
### 1.2 Level `lumbercity.level/2` = level/1 (docs/LEVEL_SCHEMA.md, data/level_studio_default.json) plus:
```
sceneOverrides: { <nodeId>: { pos?:[x,y,z], rot?:[x,y,z,w] (Unity quaternion), scale?:[x,y,z], hidden?:bool, locked?:bool } }
addedNodes: [ { id, name, model, parentId|null, pos, rot, scale } ]          // objects added from the asset library
pacing: { ...timing knobs (GAMEPLAY defines, all seconds/counts, each with min/max/unit/label in a schema) }
juice:  { logJump:{height, duration, spin, stagger, landSquash, ease}, productJump:{...}, cashBurst:{count, spread, duration},
          unlockBuild:{duration, dropHeight, dust}, camera:{guide:bool, punch:number}, audio:{master, sfx, music} }
goal:   { kind:'timer'|'allUnlocks'|'cash'|'orders'|'unlockCount', value, endCardDelay, ctaAfter?:seconds }
tutorial: { enabled, steps:[{ id, kind:'unlock'|'dispatch'|'collect'|'custom', target:buttonId|null, text, handOffset:[x,y] }] }
ui: { theme:"<themeId>", strings:{ <key>: text } }      // texts shown in the ad (CTA, tutorial, end card title...)
view.layouts (unchanged contract) + view.camera (editable: gameplay pos/rot/orthoSize, intro, outro, drag limits)
```
Unity coordinates everywhere in data (left-handed, metres). `normalizeLevel` upgrades level/1 → level/2 with defaults
(must keep loading old files and autosaves).
### 1.3 Scene graph (owner FIDELITY) — `data/scene_graph.json` (generated, NOT part of the level)
```
{ schema:"lumbercity.scenegraph/1", nodes:[ { id:"#<fileID or path hash>", name, parentId|null, kind:'env'|'entity',
   entity?:{kind:'tree'|'machine'|'storage'|'forklift'|'truckSlot'|'logger'|'truckSpawn'|'exit'|'logSource'|'building'|..., id},
   model?:"<glb id>", node?:"<node name inside glb>", world:{pos,rot(quat),scale} (Unity space), local:{pos,rot,scale},
   layer:'ground'|'road'|'props'|'trees'|'buildings'|'gameplay'|'fx', bounds?:{min,max} } ], stats:{...}, unresolved:[...] }
```
EVERY renderer of Map1_Long that Unity shows must be a node with a correct world transform (oracle: resolved count == Unity
renderer count; no "unplaced"). Entities (trees, machines, storage, forklifts, truck slots, logger, spawn/exit markers) are
nodes with `entity` so moving the node moves gameplay.
### 1.4 Anchors and moving things (owner GAMEPLAY, pure): `src/shared/scene_ops.js`
`moveNode(level, graph, nodeId, {pos?,rot?,scale?}) -> {level, changed:[{kind,id,field}], warnings:[Issue]}`: writes
`sceneOverrides`, and for entity nodes moves the attached gameplay anchors rigidly (tree standPoint, machine
forkliftUnloadPoint, slot pos, logSource points, forklift home...) and the route endpoints that were attached (within 2 m of the
anchor before the move); interior route points are NOT moved; any route that becomes disconnected is returned in `warnings`
(and validateLevel reports `route.disconnected`). `resetNode(level, nodeId)` deletes the override (+ restores anchors).
One studio undo step per move.

## 2. Simulation and snapshot (owner GAMEPLAY) — additive to docs/SIM.md
- Items are discrete: `snapshot.items:[{id, kind:'log'|'plank'|'cash', state:'stack'|'carried'|'flying', at:{kind,id,slot}|null,
  from:[x,y,z], to:[x,y,z], t0, dur, arc:{height, spin}}]` (Unity coords). Every transfer between stages (tree→ground→logger,
  logger→source pile, pile→forklift, forklift→machine input, input→saw, saw→plank(s) (outputPerLog planks each a separate item),
  planks→truck, truck→cash) is a `flying` item with jump parameters from `level.juice`; counts change when the item LANDS.
  Events `item.launch`, `item.land`, `cash.gain`, `unlock`, `tutorial.step`, `order.ready`, `order.collected`, `machine.start/stop`.
- `snapshot.buttons[]` gains `state:'hidden'|'locked'|'affordable'|'guided'|'unlocked'` derived from real gameplay
  (`locked` = visible but cash < cost; `affordable`; `guided` = tutorial target; `unlocked` = just bought, shown briefly).
- `snapshot.wait:{ kind:'none'|'truck_loading'|'machine_input'|'no_logs'|'need_tap'|..., targetId, eta }` = what the player is
  waiting for (drives UI hints: "Truck loading 7/12").
- `pacingReport(level) -> {steps:[{name, t, dt}], firstCash, firstUnlock, firstCta, bottleneck}` (headless; used by Timeline and
  preflight). Default template: first cash ≤ 15 s of play after the first tap and no idle gap > 3 s with nothing changing
  on screen while the truck is parked; measured, not assumed.

## 3. Runtime (owner FX = playable/actors/FX/audio; FIDELITY = world/assets/materials/lights)
`createWorld` / `createPlayable` keep their V1 signatures (+ options `{project?, variantId?, theme, audio:true|false, speed}`),
plus `createPlayable(...).controls = { pause(), resume(), restart(), setSpeed(n), step(dt), seek(t) (re-sim from start),
getEvents(), onEvent(fn) }` for the Preview. The ad and the studio preview run the SAME code path (src/runtime + src/ui).
Input rule from V1 §3 stays (drag beyond threshold never taps).

## 4. UI system (owner UI) — `src/ui/` (pure DOM, no Preact, used by runtime AND by the UI editor preview)
- `UITheme` schema `lumbercity.uitheme/1`: `{ id, name, tokens:{colors, fontFamily, radii, shadows, outline}, components:{
  'hud.money','hud.timer','hud.wait','button.unlock':{states:{locked,affordable,guided,unlocked}}, 'button.dispatch',
  'tooltip','hand','popup.reward','cta','endcard':{title,logo,cta,retry,background}, 'toast' } }` each component =
  `{ size:[w,h], bg:{type:'color'|'gradient'|'image', ...}, border, radius, shadow, font:{family,size,weight,color,stroke},
  icon:{image,size,pos}, padding, anim:{idle:'none'|'pulse'|'bob'|'shine', enter:'pop'|'slide'|'fade', press:'squash'} }`.
  Images refer to ids in `data/ui/` (converted from Assets/Texture/UI). Themes in `data/themes/*.json` (≥ 2: `lumber_classic`,
  `lumber_bold`).
- `createUI({root, theme, layout, strings, assets, orientation}) -> { update(snapshot, events), setTheme, setLayout,
  setOrientation, measure() -> [{elementId, rect, minTouchPx, overflow:bool, occludedBy:[ids]}], destroy }`.
  `measure()` feeds the UI editor checks and the preflight (text overflow, touch target < 44 px, overlaps, outside safe area).
- UI Editor (Preact panel `src/app/ui_editor/`): pick element in a phone frame (portrait/landscape, safe area, device presets
  iPhone SE/14/Pro Max, Pixel 7, iPad, 16:9), edit position/size/colour/font/icon/bg/border/shadow/anim with no-code controls,
  state preview switcher for unlock buttons (locked/affordable/guided/unlocked) driven by real snapshots, save as theme / apply
  theme to level/variant.

## 5. Studio (owners SHELL and SCENE) — Preact, existing look & feel tokens (docs/TEMPLATE.md)
- SHELL owns `src/app/` except `src/app/scene/` and `src/app/ui_editor/`: start page (new from template, recent projects, duplicate,
  import/export project file), workspace tabs **Scene · Gameplay · UI · Timeline · Preview · Variants · Publish**, project/variant
  switcher in the top bar, store (single `commit(label, mutate)`; undo/redo/history; autosave IndexedDB; project persistence),
  Gameplay editor (grouped friendly controls with units, presets, economy chart), Timeline (pacing report + recorded preview
  events on a time axis with markers: tap, feedback, cash, unlock, CTA; editable pacing knobs inline), Preview dock (play, pause,
  restart, step, 0.5/1/2/4x, seek, state checkpoints, event log, device frames, bot toggle, screenshot), Variants manager
  (create from base / duplicate / diff view "what this variant changes" / rename / colour / delete), Preflight + Publish
  (variant picker, network, run checks, size breakdown, export one or all variants as zip).
- SCENE owns `src/app/scene/` + `src/app/viewport.js`: viewport with three `TransformControls` gizmo (move/rotate/scale,
  local/world, snap grid/angle/scale, keyboard W/E/R, F focus), views (perspective, top, front, side, game camera), Hierarchy
  (tree of scene_graph nodes + added nodes, search, visibility/lock toggles), Asset Library (models from data/models with
  thumbnails; drag into the scene → addedNodes), Inspector (transform fields, reset to original, entity gameplay fields link),
  Bézier waypoint editor (points + in/out handles, insert/delete, snap to entity anchors, per-route colour/arrows/length; data
  stays flattened `points[]` for the sim plus optional `handles` per point), Camera editor (gameplay/intro/outro pose,
  ortho size, frame overlay per orientation, preview through camera), Layers panel (toggle ground/road/props/trees/buildings/
  gameplay/routes/fx/frames). Uses `moveNode` for moves. Exposes `src/app/scene/index.js`: `{ SceneWorkspace }` (a Preact
  component SHELL mounts in the Scene tab) — and SHELL exposes the store API documented in `docs/SHELL.md` (pass 1, early).

## 6. Build, export, QA (owner BUILD)
`exportPlayable(project|level, {variantId, network, ...})` includes the resolved level, theme, used UI images, font, used audio
(compressed, mono, low bitrate; size budget reported), only used models/textures. No external requests (assert by scanning the
HTML and by a request-blocking browser run). Preflight engine `src/export/preflight.js`:
`preflight(project, variantId, {measure?}) -> [{severity, code, message_vi, message_en, ref}]` covering: missing assets,
waypoint/route errors (validateLevel), gameplay objects outside the camera frame (portrait & landscape), UI occluded/overflow/
small touch targets (UI measure), unreachable unlocks, first reward later than `pacing.maxFirstRewardSec` (default 20 s),
external resource references, size over network budget, mobile checks (touch events, viewport meta, DPR cap). Tests via
`tools/test_all.mjs`. Samples: ≥ 2 complete variants exported + screenshots + short videos (playwright `recordVideo`, webm) in
`samples/`. Docs: README.md (short Vietnamese guide), NOTES.md, TEST_REPORT.md.

## 7. Ownership (edit only your dirs; need something elsewhere → `R<n>` in your doc + message the lead in your final report;
tiny obvious fixes in others' files allowed only if they block you, noted in your doc)
| owner | dirs/files |
|---|---|
| FIDELITY | `pipeline/scene/`, `pipeline/assets/`, `pipeline/runtime/`, `data/models/`, `data/textures/`, `data/materials.json`, `data/scene_graph.json`, `data/env.json`, `src/runtime/world.js`, `src/runtime/assets.js`, `src/runtime/colors.js`, `src/runtime/lighting.js`, `docs/FIDELITY.md` |
| GAMEPLAY | `src/shared/`, `data/level_studio_default.json`, `data/templates/`, `tools/tests/sim_*`, `tools/tests/project_*`, `docs/SIM.md`, `docs/PACING.md` |
| FX | `src/runtime/` except FIDELITY's files, `pipeline/audio/`, `data/audio/`, `tools/tests/runtime_*`, `docs/RUNTIME.md` |
| UI | `src/ui/`, `src/app/ui_editor/`, `pipeline/ui/`, `data/ui/`, `data/themes/`, `data/fonts/`, `tools/tests/ui_*`, `docs/UI.md` |
| SCENE | `src/app/scene/`, `src/app/viewport.js`, `tools/tests/scene_*`, `docs/SCENE_EDITOR.md` |
| SHELL | `src/app/` except scene/ and ui_editor/, `app.css`, i18n, `tools/tests/editor_*`, `tools/tests/shell_*`, `docs/SHELL.md`, `docs/EDITOR.md` |
| BUILD | `build/`, `src/export/`, `src/playable/`, `tools/` (except tests above), `package.json`, `dist/`, `samples/`, `README.md`, `NOTES.md`, `MANIFEST.json`, `TEST_REPORT.md`, `source/` |
| lead | `docs/CONTRACTS*.md` |

Schedule (user rule: at most 4 agents active at once): wave 1 = FIDELITY, GAMEPLAY, UI, SHELL. As slots free: FX (needs
GAMEPLAY items/events), SCENE (needs scene graph + SHELL store), then BUILD (integration, preflight, variants export, samples,
docs). Roles that have not started yet do not exist: code against this contract and leave their dirs alone.

Markers: each owner creates `<dir>/READY_V2.txt` (one line: what is usable) when its pass-1 API is usable by others:
`src/shared/READY_V2.txt`, `data/READY_SCENEGRAPH.txt`, `src/ui/READY_V2.txt`, `src/app/READY_SHELL.txt`. Until a marker exists,
code against this contract with tiny local stubs and switch when it appears (wait for markers only when you have nothing else).
Every agent: keep `tools/test_all.mjs --fast --jobs 2` green for your suites; browser jobs only through `node tools/lane.mjs -- ...`;
look at your screenshots with the Read tool; "done" = your acceptance list passes.
