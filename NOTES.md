# ThoMoc Studio: read this first

Goal: a no-code 3D playable-ad studio for **Thợ Mộc** (Unity project `/home/sangdd/Game/Tho Moc`, READ-ONLY) in ONE offline
HTML file: `dist/ThoMocStudio.html`. Flow: template → edit scene, UI, audio, intro/outro → playtest → variant → preflight →
export one HTML per ad network.

One variant per Studio: the only gameplay is **`airport`** (Map_1 = the airport of `Assets/Scenes/Map4.unity`): planes taxi to
parking slots, the player sends them to a gate, the fuel attendant refuels, passengers board, cash is collected, unlock
buttons buy more slots/gates. It re-themes the LumberCity sawmill gameplay (logger → fuel attendant, trucks → planes, no
forklift, no river). The LumberCity sawmill / river / cutting gameplays are NOT in this Studio.

## Owners and docs
| area | owner | doc |
|---|---|---|
| shell, store, tabs, build, export, tests, templates, themes, view of the airport | SHELL | `docs/SHELL.md` (API, gaps, requests) |
| airport rules / sim / economy (`src/games/airport/` except view*/world*) | SIM | `docs/SIM.md`, `docs/RULES.md`, `docs/ECONOMY.md` |
| Map4 scene graph, models, textures, layout (`data/scene_graph.json`, `data/airport_layout.json`, `pipeline/scene`...) | SCENE | `docs/SCENE.md`, `docs/ASSETS.md` |
| UI images, fonts, audio, fx_airport | UIAUDIO | `docs/UI.md`, `docs/UI_ASSETS.md`, `docs/AUDIO.md`, `docs/FX_PLAN.md` |

History of the LumberCity Studio this was copied from: `docs/CONTRACTS*.md`, `docs/GAMEPLAY_REGISTRY.md` (headed with the
ThoMoc note), `docs/EDITOR.md`, `docs/RUNTIME.md`, `docs/INTROOUTRO.md`, `docs/NETWORKS*.md`.

## Commands
- `npm ci`; `npm run build` (full studio, < 1 s); `npm run test:fast` (node suites); `npm test` (all, browser suites via
  `tools/lane.mjs`). Browser suites rebuild `dist/` with `--fast`: run `npm run build` again before delivering.
- Template: `node data/templates/build.mjs` (rewrite) / `--check`.
- Export: `node build/export-cli.mjs data/templates/thomoc_map1.project.json --network generic|applovin|unity|mintegral|google -o out/`
  (`--variant nhanh`, `--all` = every paid network, `--all-variants`, `--preflight`).
- Samples: `node tools/make_samples.mjs` (base + nhanh × generic/mraid/luna into samples/).

## Removed test suites (LumberCity-only, 2026-11-19)
115 river suites (`river_*`, `e2e_river*`) and: audio_config audio_runtime auto_cta camera_drag_* (3) cargo* (4)
collect_all_load cta_hide_text e2e_designer e2e_round3 e2e_round4 emoji_stop_edit forklift_* (3) intro_cam_smooth
intro_hides_ui introoutro_core introoutro_export introoutro_runtime level_lists logger_clips logger_shots map1..map5_* (13)
map_tab motion_* (3) outrofx_* (4) outrologic_* (4) outro_upgrade parking_yaw_offset pinfix_* (2) platform_export
platform_golden project_scene_ops reverse_drawn routepts_* (6) runtime_* (4) sawmill_* (3) scene_bezier scene_legacy sim_* (9)
slot_prefab sprite_slice taskbar taskbar_ui truck_* (5) truckbtn_* (3) trucks3_* (7) trunk_* (2) uibtn_* (4) unlock_* (4)
ws3d_* (5) wsbtn_tip. Each tested sawmill/river rules, the sawmill runtime or its sequencer.
Rewritten for the airport: platform_registry, project_merge, export, preflight, netui_logic, net_*, audio_catalog,
audio_engine, ui_theme, ui_parts, editor_i18n, orientation_independent (+ the tests that only switched template).

## Status (FINAL, 2026-11-19, measured on this box)
| item | value |
|---|---|
| `npm run build` | dist/ThoMocStudio.html 9,098,241 B (8.68 MB), sha256 in MANIFEST.json |
| full suite (once, `--retry-failed`) | 46/53 pass, 7 fail, 0 flaky; after targeted fixes 51/53 (open: ui_inspector, export_studio, see TEST_REPORT.md) |
| `npm run test:fast` | 27/27 |
| samples (`node tools/make_samples.mjs`) | base + nhanh: generic / applovin / unity / mintegral 2,191,4xx-2,191,665 B HTML (43.8 % of 5 MB); google 1,762,052 / 1,762,085 B zip (35.2 %) |
| samples played by taps (`tools/play_samples.mjs`) | 20/20 rounds Completed -> end card -> CTA (portrait + landscape); non-file requests 0 (Google: 1 = required exitapi.js tag) |
| shots | samples/shots/ (120 ad shots, 7 studio shots) |
| gaps | landscape HUD/end card at 0.56x of portrait (needs a "Ngang" layout); docs/SHELL.md §6; not verified on real ad hosts or devices |

Tools added by FINAL: `tools/play_samples.mjs` (real-tap rounds + shots of every sample), `tools/studio_shots.mjs`;
`tools/make_samples.mjs` now exports through `exportNetwork` (generic, applovin, unity, mintegral, google) with one
`PREFLIGHT_<variant>.<network>.md` per artifact. Preflight no longer flags a network's required host script
(Google exitapi.js) as `external.ref` (`src/export/preflight.js`, profile `rules.allowHosts`).
