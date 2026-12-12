# MAP_TAB: Inspector tab "Map" (Map_01 / Map_02 / Map_03)

- Registry `src/shared/maps.js` (`MAPS = [{id,label,load()}]`). `map1` = "Map_01" = Map4.unity = current data (`data/env.json` + `data/airport_layout.json` + template level), default.
  `map2` = "Map_02" = Map5.unity = `data/maps/map2/map2.json`, embedded + registered by `build/build.mjs` only when the file exists (else the Map_02 button is disabled; the build never fails).
  `map3` = "Map_03" = Map6.unity = `data/maps/map3/map3.json`, same contract and same rule (build.mjs loops over `['map2','map3']`; export-cli loads `data/maps/<id>/<id>.json` from `project.map`). Map_03 uses the default level (mapBaseLevel, no levelDefault unless the bundle has one).
- Bundle contract (`thomoc.map/1`, produced by the PIPE agent):
  `{schema, id:"map2", label:"Map_02", sceneGraph:<compact graph like env.json v2 graph>, models:[{id}], materials:["name"], layout:<thomoc.airport_layout/1>, sourceScene}`.
  `layout` carries routes/waypoints, slots/gates/worker points and `camera` (gameplay pos/rot quaternion/fov).
- Everything except data is shared with Map_01 (sim, HUD, UI, intro/outro, export). Data per map: scene graph (Hierarchy), `level.layout` (routes, worker spots, camera source), gameplay camera.
- `project.map` (missing = `map1`: old projects and Map_01 exports are byte-identical) and `project.mapStash[id] = {base, variants, activeVariant}`.
- `M.setMap(id)` (store.js) = one undoable `commitProject`. The map you leave is stashed; a map visited first time starts from
  `mapBaseLevel(templateBase, id)`: template base with `layout := bundle.layout`, `view.camera.gameplay` (pos, euler from the layout quaternion, fov), drag box and `view.layouts.*.focus` derived from `layout.camera.gameplay`, `sceneOverrides/addedNodes` cleared (they are keyed by Map_01 node ids), `name := label`. Themes/meta are shared.
- `src/app/map_sync.js` follows `project.map` on every store change (open, switch, undo, redo): swaps `assets.env` and calls `Viewport.setEnv` (rebuilds the world, fits). Preview/Audio/etc. read `assets.env` at creation.
- Layout consumers read `level.layout` (per level, so per map). The route tab's "Reset"/"Sync from Scene" use `mapLayout(M.mapId) || AIRPORT_LAYOUT`. `AIRPORT_LAYOUT` (data/airport_layout.json) remains only the default for a level with no usable layout (Map_01).
- Export + preflight: `mapEnv(EMBEDDED_ENV, mapIdOf(project))` unless `opts.env` is given. CLI: `node build/export-cli.mjs p.json --map data/maps/map2/map2.json` (or `--env env.json`); without either, a project with `map: map2` loads `data/maps/map2/map2.json`, and fails clearly if missing.
- `build/pack.mjs` adds model/material/texture additions of bundles (object entries with `file` / `name`; plain names are ignored, they must already be in the pack).
- Tests: `tools/tests/map_tab_test.mjs` (node, fake bundle, store + undo), `tools/tests/map_tab_ui_test.mjs` (built studio, registers a fake bundle via `window.__maps`). `tools/tests/map_hooks.mjs` = node loader hook for the store's build-time specifiers.

## Đặt làm mặc định (2026-12-12)
Tab Map có mục "Đặt làm mặc định": `M.setMapDefault()` lưu base + variants của map đang sửa vào `localStorage["tms.mapDefault.<id>"]` và tải tệp dự án (để đưa vào mã nguồn). Khi chuyển sang map chưa có trong dự án, `M.setMap` nạp bản mặc định đó thay vì bản dựng sẵn; `M.clearMapDefault()` xoá. Chỉ có tác dụng trong trình duyệt đã đặt.
