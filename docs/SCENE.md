# SCENE: Assets/Scenes/Map4.unity (airport) -> Map_1 of ThoMoc Studio

Owner: SCENE/ASSETS agent. Files: `pipeline/scene`, `pipeline/assets`, `pipeline/motion`, `pipeline/template`, `data/models`,
`data/textures`, `data/maps`, `data/env.json`, `data/scene*.json`, `data/materials.json`, `data/airport_layout.json`.
The Unity project (`/home/sangdd/Game/Tho Moc/Assets`, `Library/`) is read only. All values are in Unity space:
left-handed, metres, y up, quaternions `[x,y,z,w]`; three.js = `(x, y, -z)`, `q = (-x, -y, z, w)`.

## Re-run (from ROOT, about 20 s, headless Chrome at /usr/bin/google-chrome)
```
node pipeline/assets/convert_models.mjs      # FBX -> data/models/*.glb (raw) + pipeline/assets/convert_info.json
node pipeline/assets/build_index.mjs         # data/models/index.json (needed by the graph)
node pipeline/scene/build_scene_graph.mjs    # pass 1: report.usedNodes / materialPaths
node pipeline/assets/optimize_glb.mjs        # drop unused FBX nodes, weld, quantize, meshopt (run on fresh step-1 output only)
node pipeline/assets/build_index.mjs
node pipeline/assets/worker_clips.mjs        # bake Worker.controller clips into worker.glb
node pipeline/assets/scan_materials.mjs && node pipeline/assets/convert_textures.mjs && node pipeline/assets/material_shading.mjs
node pipeline/scene/build_scene_graph.mjs    # pass 2: meshMatrices on optimized GLBs, sprite materials
node pipeline/runtime/build_env.mjs          # data/env.json (compact graph the runtime + exports read)
node pipeline/assets/embed_textures.mjs      # plane_01 / worker: Unity texture into the GLB materials (cloned actors)
node pipeline/scene/airport_layout.mjs       # data/airport_layout.json
node pipeline/scene/airport_shot.mjs         # data/_shots/scene_map4*.png
```
Env: `UNITY_ROOT` (default `/home/sangdd/Game/Tho Moc`), `SCENE` (default `Assets/Scenes/Map4.unity`),
`EXCLUDE_ROOTS` (regex, default `^Map_3(/|$)`: the inactive old Map_3 root left in the scene is not part of the graph),
`LUNA=1` (Luna oracle; off: `LunaTemp/` is a Map3 build).

## Scene graph / env
`data/scene_graph.json` = schema `lumbercity.scenegraph/1` (same as the reference runtime reads; docs/FIDELITY.md):
1412 nodes, 1041 renderers (817 visible at start), 73 sprites, 145 mesh matrices, 23 models. FBX ids: 1636 refs,
1635 resolved from `Library/Artifacts`, 1 stale, 0 unresolved. `data/env.json` (`lumbercity.env/2`, 179 KB) ships 19 models.
Layers: `gameplay` = `Bot_1` (plane template), `ParkingSlot*`, `Asset_Map4/BuildingManager/Gas/body/Slot/*` (the 4 gates
with their workers), `Map4Flow`; `ground`/`road` = TestMap4/Road/RoadTest; `buildings` = `bld_*`; `trees`; else `props`.
No level entities (`entity`) are set: airport gameplay anchors live in `data/airport_layout.json` (node ids match the graph).

Environment (graph.environment): colour space linear, 1 directional light (white, intensity 1, no shadows), ambient
Trilight (sky 0,0.64,1 / equator 0.68,0.87,1 / ground 1,1,1) -> hemisphere, fog off, camera clear = default procedural
Skybox (not reproduced; a flat sky colour is used in the shot). Scene camera (start pose) FOV 15 at (-148.9, 362.4, -144.9).

## data/airport_layout.json — schema `thomoc.airport_layout/1`
Top-level keys are the SIM contract of docs/SIM.md ("Layout schema"): `entryTrunk`, `spawnYaw`, `entryBoostIndex`,
`emojiStopIndex`, `finalExit`, `serviceTrunk`, `serviceBoostIndex`, `exit`, `slots[]` (`id, name, pos, yaw, entry{junction,
points}, join{...}`), `gates[]` (`id, name, pos, yaw, fuelPoint, station, idle, hasWorker, branch, exitBranch`). Points
`[x,y,z]`, yaw degrees (0 = +z, 90 = +x), junction = index into the named trunk. Extra keys (sim ignores them):

| key | content |
|---|---|
| `slots[i]`/`gates[i]` extras | `index` (runtime index = list position: `Initialize(i)` overwrites the serialized index; unlock order and cost follow it), `unlockedByDefault`, `unlockCost`, `node` (graph node id), `lockedVisual`/`unlockedVisual` (graph node ids + `*Path`), `unlockButton`/`showUnlockButton` (world-space canvas buttons: name, path, pos), `slotPos/slotRot` or `gatePos/gateRot`, branch `junctionName/pointNames`; gates: `serializedGateIndex`, `fuelWorker {node, path, pos, rot, model:'worker', clips}`, `fuelWorkerStation`, `fuelWorkerIdle`, `fuelHose` (Gas_Can path) |
| `config` | Map4AirportConfig.asset: startingCash 0, rewardPerPlane 600, parkingSlotUnlockCosts [0,15,150,300], gateUnlockCosts [0,15,200,250], maxActivePlanes 4, spawn 1.5 s, planeMoveSpeed 30, turn 360, fuelWorkerMoveSpeed 8, moveTimeout 15 |
| `camera` | `start` (scene pose, intro FOV 11), `gameplay` (PA_CameraGameplayPoint (-250,323,-110), FOV 40), `intro` (3 s follow first plane, 1 s cosine return), `outro` (PA_CameraOutroPoint, FOV 15, move 1 s, hold 1 s), `portrait`/`landscape` (= gameplay pose; Unity keeps the vertical FOV, no aspect script) |
| `planes` | prefab Bot_1, `template.node` (inactive Bot_1 node to clone, model `plane_01`), pool 4, spawn/finalExit/emojiStop point names, controller/mover fields |
| `gateController` | refuelDuration 3, `gateOrder` |
| `extraParkingSlots` | ParkingSlot (4..7): in the scene but not in PAPlaneManager.parkingSlots (never used) |
| `points` | every waypoint by name: `pos, rot, path`, and for PAWaypointCurve points `curve {strength, incomingHandle, outgoingHandle (local), inControl, outControl (world)}` |
| `roadNetwork`, `routes` | the network and the composed routes as point-NAME lists (`toSlot[i]`, `slotToGate["s>g"]`, `gateToExit[g]`, `bypass`) |
| `routesSampled` | the same routes as world polylines with the Bezier legs sampled exactly like PAWaypointCurve (48 samples per curved leg; c1 = from.outControl else lerp 1/3, c2 = to.inControl else lerp 2/3), terminal point appended |
| `money` | reward/start cash; cash is UI (MoneyFlyAnimation) anchored on the plane |

Checked: `node tools/tests/airport_sim_test.mjs` 11/11 pass; the sim with `level.layout` = this file validates with no
issues and finishes like the fallback (bot: goal 21.28 s, end 23.28 s vs 21.4 / 23.4 on FALLBACK_LAYOUT).
For SIM: to follow the Unity curves, use `routesSampled` (or `points[*].curve`) instead of the straight trunk legs.

## Fidelity
`data/_shots/scene_map4.png` (886x1920 portrait, gameplay camera), `scene_map4_landscape.png`, `scene_map4_intro.png`
(start pose, FOV 11), rendered by the studio runtime (`createWorld`, edit mode = scene as authored: locked and unlocked
visuals of the slots both drawn). 1093 meshes, 214k triangles drawn. No Unity screenshot of Map4 exists in the project
(only UI art; LunaTemp is Map3), so the comparison is by eye: layout, palette colours, gas station, parking pads,
buildings, beach decor and boats look right. Known differences: water is a flat lambert blue (Unity: custom
StylizedWater shader), sky is a flat colour (Unity: default procedural skybox, barely visible), toon shading of the
worker approximated by lambert, particle VFX not drawn, 24 `Transfer` builtin spheres (no material) are hidden.

## Pass 2 (2026-11-19): planes / worker colours, plane scale, Transfer spheres
- Planes and the attendant are spawned with `bank.cloneScene()`, which keeps the GLB materials (they were untextured white).
  `embed_textures.mjs` now writes the Unity texture (EXT_texture_webp, image flipped for the GLB UVs) and colour into the
  GLB materials: plane_01 <- M_Plane_01 (T_Plane_01), worker <- M_Character (T_MC_Worker_2k). No runtime change needed.
- Plane scale: Plane_01.fbx.meta `globalScale: 1.7` was ignored by convert_models (Unity applies it); now applied, plane =
  15.7 x 4.6 x 14.4 m (was 9.3 m). Bot_1, Plane_01 and plane_01 transforms are all scale 1, so 1.7 is the whole Unity
  scale. At the gameplay camera (FOV 40, about 440 m away, 390x844) that is about 2.6 px/m, i.e. 30-40 px per plane: the
  planes really are that small in Unity Map4; the old pack was 1.7x too small.
- The 24 `Transfer` builtin spheres (all material slots empty) are now `rendererEnabled:false` + `noMaterial:true`.
- Export `data/templates/thomoc_map1.project.json --network generic`: 2,191,224 B (before: 2,065,980 B, earlier export of
  the same template), 43.8 % of 5 MB. Shots: `data/_shots/scene_fix_portrait_{9,16,20}s.png` (1080x1920,
  `pipeline/scene/export_shot.mjs`, run under tools/lane.mjs).

## Requests
(none yet)
