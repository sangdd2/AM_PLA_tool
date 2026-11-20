# ThoMoc Studio: asset pack for Map4 (airport)

Source: `/home/sangdd/Game/Tho Moc/Assets` (read only). Outputs: `data/models/*.glb` + `index.json`, `data/textures/*.webp`
+ `index.json`, `data/materials.json`. Re-run order: docs/SCENE.md. Scripts: `pipeline/assets/`.

## Totals (measured 2026-11-19)
| set | bytes |
|---|---|
| models shipped by env.json (19 GLB) | 1,314,760 |
| models hidden-only (4 `*_break` buildings, kept for the asset library) | 82,160 |
| textures (26 WebP: 8 material, 5 world sprites, 13 UI) | 215,610 |
| env.json | 178,770 |
| shipped total (raw; base64 x4/3 -> about 2.3 MB) | about 1.71 MB |

Raw FBX->GLB was 13.0 MB; `optimize_glb.mjs` drops FBX nodes no Map4 renderer uses (keep-list from the graph report
`usedNodes`; `worker` and `plane_01` stay whole), welds, quantizes and meshopt-compresses (needs `MeshoptDecoder` +
`KHR_mesh_quantization` at load). No decimation applied (`RATIO` env, e.g. `RATIO='{"m4_decor":0.6}'`, if a budget needs it).

## Models
| id | Unity source | bytes | tris | use |
|---|---|---|---|---|
| m4_ground | _Game/Art/Mesh/TestMap4.fbx | 80,936 | 5,562 | ground, runway, terrain, water |
| m4_road | _Game/Art/Mesh/Road.fbx | 4,636 | 6 | road strips |
| m4_road_text | _Game/Art/Mesh/RoadTest.fbx | 3,320 | 74 | runway lettering |
| m4_decor | _Game/Art/Mesh/Assets_Map4.fbx | 422,996 | 26,855 | M4_* decor (palms, rocks, fences, umbrellas, boats, lighthouses...) |
| m4_pack | _Game/Art/Mesh/Assets_pack.fbx | 56,728 | 2,346 | slot lock rubble, worker hand props (Gas_Can = fuel hose) |
| m4_slot | _Game/Art/Mesh/Asset_Slot.fbx | 3,296 | 26 | parking / gas slot pad |
| plane_01 | Art/3d/Plane_01.fbx (globalScale 1.7 applied) | 85,964 | 4,116 | plane (Bot_1 prefab), nodes `plane_01` + `fan`; T_Plane_01 embedded |
| worker | _Game/Animations/MC_Worker/MC_Worker.fbx | 188,556 | 2,030 | fuel attendant, skinned, 50 bones, clips baked, T_MC_Worker_2k embedded |
| scissor_up | _Game/Animations/MC_Worker/Scissor_Up.fbx | 24,300 | 506 | scissor lifts at building slots |
| flag_fish | _Game/Animations/FlagFish/FlagFishWind.fbx | 32,912 | 1,350 | wind-sock (static) |
| bld_gas / bld_gas_break | Building_GasStation_M3(_Break).fbx | 113,108 / 23,780 | 9,480 / 908 | gas station (gates) |
| bld_wash / bld_wash_building / bld_wash_break | Building_AircraftWash_M3*.fbx | 33,168 / 42,260 / 18,516 | | aircraft wash |
| bld_post / bld_post_break | Building_PostOffice_M3(_Break).fbx | 48,612 / 24,040 | | post office |
| bld_paint / bld_paint_break | Building_PaintShop_M3(_Break).fbx | 63,156 / 20,924 | | paint shop |
| bld_food / bld_food_break | Building_FoodStore_M3(_Break).fbx | 86,240 / 27,848 | | food store |
| bld_cargo / bld_cargo_break | Building_CargoTerminal_M3(_Break).fbx | 71,900 / 14,872 | | cargo terminal |

Worker clips (`pipeline/assets/worker_clips.mjs`, `scene.extras.lcClips`, decoder `src/runtime/logger_view.js
decodeLoggerClips`, 30 fps, all 50 bones bound): Idle 2.0 s (MC_Worker_Idle.anim, also Sleeping), Walking 1.03 s
(MC_Worker_Walk.anim), Refueling 2.0 s (MC_Worker_GasStation.anim), Painting 2.0 s (MC_Worker_Color.anim) = Worker.controller.
PAFuelWorkerController uses the bool `IsRun` (Walking) and the gate plays Refueling.

## Materials / textures
`materials.json` (11 Unity materials + Default-Material + 5 sprites + 1 alias): palette `M_Color 3` (T_color_palettes_3,
909 renderers), `M_Plane_01`, `M_Character` (toon -> lambert), ground/road (`M_ground_1/3`, `M_road_4`, `M_roadPlane`,
`M_Roadline_4`), `M_Terrain_4` (Horus terrain baked to `t_terrain_lumber1_baked.webp`), `Warter` (stylized water ->
flat lambert), `Grey` (slot pad). `Building_PostOffice_M3_Break.fbx` is an alias of `M_Color 3` (embedded FBX material,
same palette texture). `glbMaterialMap['*']` = the material the scene uses most per model.
UI/world-canvas sprites (unlock button, buy panel, cash icons, plane bubbles, refuel progress ring, fuel icon, angry
emoji, tutorial hand, money bar) -> `data/textures/ui_*.webp`; names and Unity sources in `convert_textures.mjs`.

## Not converted
Map_3 root (inactive) models; Cargo_Box/Cart (no visible renderer); particle VFX (VFX_Cash_Splash, smoke, runway);
FBX animation takes of Scissor_Up / FlagFishWind / AircraftWash (drawn static); procedural skybox.
