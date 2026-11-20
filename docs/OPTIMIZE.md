# OPTIMIZE (wave 2): Tối ưu tab, Model Lab, Audio Lab tier, Start page + tour

Owner: OPTIMIZE. Files: `src/app/optimize/**`, `src/app/model_lab/**`, `src/app/audio_lab/**`, `src/app/start.jsx`, `pipeline/**`,
`data/opt/**`, this file, tests `tools/tests/optimize_*_test.mjs`. Shared edits (registration only): `src/app/shell_dock.jsx`
(1 import + `registerOptimizePanels()` in `registerAll`).

## 1. How it works
- **Tiers are baked offline** (`node pipeline/assets/build_opt_tiers.mjs [--no-audio]`, about 4 s) into `data/opt/tiers.json`
  (zlib + base64, 3.04 MB) and `data/opt/index.json` (bytes / tris / dims per tier). No simplifier or encoder runs in the studio
  or the ad, so Preview, the studio export and the node CLI swap in the **same bytes**.
  - models: detail 75 / 50 / 25 % (gltf-transform weld + meshopt simplify error 0.02 + meshopt re-encode). Only triangles and
    unused vertices are dropped: kept vertices keep JOINTS/WEIGHTS, the 49 joints and the `lcClips` extras (skinning-safe,
    tested). `worker` / `plane_01` lock part borders. A level is stored only if smaller than the original.
  - textures (material WebP): `light` max 256 px q60, `balanced` max 512 px q80 (palette: nearest + q>=90). Source = the shipped
    1024 px WebP (lossy on lossy).
  - audio: Unity `Assets/SFX` re-encoded by the same Chrome + lamejs path as `pipeline/audio/convert_audio.mjs`
    (`processInPage` now exported): `light` 16 kHz SFX/BGM 24 kbps, `balanced` 22.05 kHz 32 kbps (BGM = original, already 32).
    Mono and silence trim as before; per-clip trim/gain stays in the Audio Lab (applied on top of the tier).
- **Settings** = `level.optimize = {preset:'light'|'balanced'|'best', tex?, audio?, models?:{id:25|50|75|100}}`. A level field,
  so the base and each variant have their own (variant patch = merge-patch). Absent = `best` = originals (exports unchanged).
- `src/app/optimize/opt_core.js` (pure): `PRESETS`, `effectiveOpt(level)`, `optimizeSources({assets, audio}, level)` (idempotent
  swap, inputs untouched), `modelLevelInfo`, `modelTierB64`, `tiers()`.
- `export_hook.js optimizeExportOpts(opts, level)` = the exporter hook (R1). `preview_bank.js previewBank(level)` = optimised asset
  bank for a Preview (R2); `exportSources(level)` for the Tối ưu tab.
- Presets: **Nhẹ nhất** tex light, audio light, models 50 % (worker 75, m4_ground 75, m4_road_text 100); **Cân bằng** tex/audio
  balanced, models 75 % (worker, m4_ground 100); **Đẹp nhất** originals.

## 2. UI
- **Tối ưu** (bottom dock tab): 3 preset cards with the measured generic bytes of each preset, texture / audio tier switches,
  stacked bar Gốc vs Hiện tại (Model 3D / Ảnh / Âm thanh / Phông chữ / Mã + dữ liệu cảnh, 2 MB tick), 13 network bars measured with
  `exportNetwork` on each network's own basis (file / zip / unzipped, advisory tick), mini Preview drawn with the optimised bank
  (Đã tối ưu / Gốc toggle). Every number is a real export of the current project/variant; re-measured 350 ms after a change.
- **Model Lab** (floating window, button in Tối ưu): 23 models, orbit viewer, wireframe, worker clips (Idle / Walking / Refueling /
  Painting, decoder `model_lab/clips.js`), tris shown (counted from the loaded mesh), bytes before -> after, detail slider
  100/75/50/25 (writes `level.optimize.models[id]`, one undo step per model), "So với gốc", texture tier shown.
- **Audio Lab**: unchanged features (listen, waveform trim, gain, loop, event→clip table) on the airport catalog; the library is now
  `libraryFor(level)` (tier swapped) for audition, Preview options, the export-size readout and the background warmer.
- **Start page**: "Mở mẫu Map_1", "Mở kèm hướng dẫn 3 bước", 3 plain steps, help bubbles. Tour (`optimize/tour.jsx`, own root on
  `<body>`): 1 scene, 2 bottom tabs, 3 Preview + Export buttons; auto-runs once on the first project of the browser.
- Help bubbles (`Help`, hover/focus) on every control of Tối ưu and Model Lab.

## 3. Measured (2026-11-19, template Map_1 base, real exports)
Node export CLI (`build/export-cli.mjs`, level.optimize honoured through R1):
| preset | generic html | facebook html (limit 2 MB) | google zip |
|---|---|---|---|
| Đẹp nhất (default) | 2,065,079 | 2,065,080 (103.3 %, over) | 1,658,899 |
| Nhẹ nhất | 1,648,023 | 1,648,024 (82.4 %) | 1,328,553 |

Studio Tối ưu tab (browser, optimize_ui_test): generic best 2,307,953 / balanced 2,061,892 / light 1,890,878; with light every
network is measured (html 1,890,898-1,891,154, zips 1,522,672-1,522,786; facebook 95 %). Earlier node run before other owners'
runtime growth: best 1,916,853 / balanced 1,670,794 / light 1,499,776. The light export plays in headless Chrome (canvas non-blank,
0 errors, `data/_shots/opt_export_light.png`).

Model tiers (tris / bytes): worker 2,030 / 132,436 -> 50 %: 1,014 / 122,344 (clips = most bytes); plane_01 4,116 / 46,936 ->
50 %: 2,058 / 29,964; m4_decor 26,855 / 422,996 -> 50 %: 16,584 / 346,360 (many tiny parts, cannot reach the ratio). Textures
light: t_mc_worker 56,462 -> 6,738; audio light: 74,317 -> 50,652 B. Studio file 5.0 -> 8.55 MB (tiers 3.04 MB + other owners).

## 4. SCENE R4 (done)
`pipeline/scene/airport_layout.mjs`: `routesSampled.bypass = sample(R.entryTrunk)` (no leg Lane_5 -> finalExitPoint);
`data/airport_layout.json` regenerated (bypass 385 -> 337 points, ends at the trunk end [-282.2, 98.5, 64.9]); template regenerated
(`node data/templates/build.mjs`, `--check` OK); `node tools/tests/airport_sim_test.mjs` 14 passed.

## 5. Tests
- `tools/tests/optimize_core_test.mjs` (node): originals by default, light < balanced < best real bytes, idempotent swap, 66 tier
  GLBs parse + worker skin data, per-variant settings.
- `tools/tests/optimize_ui_test.mjs` (@browser, `node tools/lane.mjs -- node tools/tests/optimize_ui_test.mjs`): start page, tour,
  Tối ưu presets + 13 networks, variant, Model Lab, Audio Lab; screenshots `data/_shots/opt_*.png`.

## 6. Requests
- **R1 (EDITOR, src/export/index.js)**: DONE BY OPTIMIZE after asking (not in docs/EDITOR.md at the end of the wave): two marked
  lines (`// OPTIMIZE`, import + call) apply `level.optimize` in every export (studio Publish, CLI, samples). In `exportPlayable`,
  right after `const level = shipIntroOutro(...)`: `opts = { ...opts, ...optimizeExportOpts(opts, level, EMBEDDED_PACK, EMBEDDED_MEDIA) }; // OPTIMIZE` with
  `import { optimizeExportOpts } from '../app/optimize/export_hook.js';`.
- **R2 (EDITOR, src/app/preview.jsx)**: draw the Preview with the optimised bank: `loadAssetsOnce().then(() => previewBank(M.level))
  .then((bank) => ... createPlayable({ bank, ... }))` (`import { previewBank } from './optimize/preview_bank.js'`).
- **R3 (EDITOR, prepareExportAudio)**: prepare each level with its tier library:
  `Promise.all(levels.map((l) => prepareAudio([l], optimizeSources({ audio: src }, l).audio)))`. Without it an Audio-Lab-edited
  clip under a non-original audio tier is refused by the CLI (`audio.not_prepared`, never shipped wrong); the studio warmer already
  prepares the tiered clips.

- Answer to EDITOR R5 (facebook over 2 MB): choose **Nhẹ nhất** (or Cân bằng) in the Tối ưu tab for a Meta variant: 1,648,024 B
  by the CLI (82.4 %). The default stays the original files.

## 7. Not done / not checked
- No continuous detail (4 baked steps); no per-texture or per-clip tier; nothing listened to by ear; tiers not viewed on devices.
- The mini preview runs with audio off.
