# TEST REPORT (FINAL, 2026-11-19)

Box: Linux, 2 cores, headless Chrome + SwiftShader. Browser suites run one at a time through `tools/lane.mjs`.

## 1. Full run (once): `node tools/test_all.mjs --jobs 2 --retry-failed`
**46/53 pass, 7 fail, 0 FLAKY** (27 node suites, 26 browser suites, 1676 s). Every failure also failed its retry
(net_e2e was not retried: first run 697 s >= 600 s).

| suite | first run | root cause | action | after (targeted rerun) |
|---|---|---|---|---|
| shell_shots | FAIL | top bar at 1440 px: the Giao diện / Mở đầu & Kết / Hướng dẫn buttons pushed "Xuất quảng cáo" 82 px off-screen | `src/app/app.css`: labels of the top-bar buttons hide below 1600 px (were 1360), titles added (`src/app/shell_dock.jsx`) | pass |
| netui_shots | FAIL | (a) the Publish window opened at 760x620 and clipped the network cards; (b) the "errors" step broke `base.routes` (sawmill field, the airport has none) | (a) `shell_dock.jsx` FLOAT.publish = min(96 % of the window, 1360) x min(90 %, 860); (b) the test breaks `params.rewardPerPlane = 0` (the airport's blocking error), same assertions | pass 15/15 |
| shell_export | FAIL | EDITOR moved the Publish CTA field to the end-card section (`input[data-ec="ctaText"]`, also writes `config.ad.ctaText`) | selector updated | pass 5/5 |
| ui_axis_arrows | FAIL | the UI window opens on the Map4 doc tab; the built-in HUD editor is the "Nút & thông báo (theme)" tab | test clicks `[data-uw-tab="theme"]` first | pass 4/4 |
| net_e2e | FAIL 22/26 | base has no session timer (`timeLimit 0`); when 30 s of taps under load did not reach the goal, the tap-less `fastForward` never ends the round (checked in node: bot stopped at 20 s -> not done at 1200 s) and the end-card wait timed out | test sets `timeLimit = 90` like export_mobile | pass 26/26 |
| ui_inspector | FAIL | LumberCity fixture never ported: reads legacy `ui.overrides` (editor writes `ui.overridesBy.portrait`; fixed), then picks image `icon_lumber` (renamed `icon_runner`) and expects `ui.touch_small` for a 20x12 truck pin (now reports `ui.outside_safe`) | **open**: phase A/B need a port to the airport HUD | FAIL |
| export_studio | FAIL | asserts that Publish preflight shows some `ui.*`/`size.*`/`mobile.*`/`asset.*` code; the Map4 HUD now measures clean, so only `ad.no_store_url` is left (which is BUILD preflight's own code). Changing the assertion was blocked by the permission check, so it is left for the owner | **open** (test premise; the export itself was not reached) | FAIL |

Other suites changed by FINAL code and rerun: shell_flow, editor_uidoc, editor_boot, optimize_ui, ui_editor (pass).
`npm run test:fast` after all fixes: **27/27**.

**Current state: 51/53** (open: ui_inspector, export_studio). No flaky suite in this run.

## 2. Samples played by real taps (`node tools/lane.mjs -- node tools/play_samples.mjs`)
Every sample of `samples/` (base + nhanh x generic, applovin, unity, mintegral, google), portrait 360x640 and landscape
640x360 at DPR 3 (shots 1080x1920 / 1920x1080), mobile + touch, host mocks (mraid for applovin/unity, Mintegral
gameReady/install, Google ExitApi). Every non-file request is blocked and counted. Report: `samples/play_report.json`.
**20/20 rounds reach Completed by taps, end card shown, CTA tapped; 0 console errors on non-Google samples.**

| sample | orient | load ms | sim s | end | player taps | end card | CTA reached host | non-file requests | errors |
|---|---|---:|---:|---|---:|---|---|---|---:|
| thomoc_map1_base.applovin.html | landscape | 2142 | 36.1 | Completed | 13 | yes | mraid: | 0 | 0 |
| thomoc_map1_base.applovin.html | portrait | 2578 | 35.4 | Completed | 12 | yes | mraid: | 0 | 0 |
| thomoc_map1_base.generic.html | landscape | 2775 | 37.0 | Completed | 13 | yes |  | 0 | 0 |
| thomoc_map1_base.generic.html | portrait | 2220 | 35.3 | Completed | 12 | yes |  | 0 | 0 |
| thomoc_map1_base.google.zip | landscape | 2153 | 37.4 | Completed | 12 | yes | google:ExitApi.exit | 1 (exitapi.js) | 1 |
| thomoc_map1_base.google.zip | portrait | 1833 | 37.2 | Completed | 13 | yes | google:ExitApi.exit | 1 (exitapi.js) | 1 |
| thomoc_map1_base.mintegral.html | landscape | 1979 | 36.8 | Completed | 12 | yes | mintegral:install | 0 | 0 |
| thomoc_map1_base.mintegral.html | portrait | 1558 | 36.1 | Completed | 12 | yes | mintegral:install | 0 | 0 |
| thomoc_map1_base.unity.html | landscape | 2555 | 37.0 | Completed | 12 | yes | mraid: | 0 | 0 |
| thomoc_map1_base.unity.html | portrait | 1844 | 36.3 | Completed | 12 | yes | mraid: | 0 | 0 |
| thomoc_map1_nhanh.applovin.html | landscape | 2211 | 35.9 | Completed | 13 | yes | mraid: | 0 | 0 |
| thomoc_map1_nhanh.applovin.html | portrait | 1773 | 35.1 | Completed | 13 | yes | mraid: | 0 | 0 |
| thomoc_map1_nhanh.generic.html | landscape | 2165 | 35.1 | Completed | 13 | yes |  | 0 | 0 |
| thomoc_map1_nhanh.generic.html | portrait | 1798 | 34.9 | Completed | 13 | yes |  | 0 | 0 |
| thomoc_map1_nhanh.google.zip | landscape | 2041 | 35.0 | Completed | 13 | yes | google:ExitApi.exit | 1 (exitapi.js) | 1 |
| thomoc_map1_nhanh.google.zip | portrait | 2488 | 35.9 | Completed | 12 | yes | google:ExitApi.exit | 1 (exitapi.js) | 1 |
| thomoc_map1_nhanh.mintegral.html | landscape | 2087 | 36.1 | Completed | 13 | yes | mintegral:install | 0 | 0 |
| thomoc_map1_nhanh.mintegral.html | portrait | 1569 | 35.9 | Completed | 12 | yes | mintegral:install | 0 | 0 |
| thomoc_map1_nhanh.unity.html | landscape | 2094 | 26.0 | Completed | 12 | yes | mraid: | 0 | 0 |
| thomoc_map1_nhanh.unity.html | portrait | 1812 | 35.4 | Completed | 14 | yes | mraid: | 0 | 0 |

Non-file requests: **0** for generic, applovin, unity, mintegral. Google Ads: **1**, the literal
`<script src=".../exitapi.js">` tag the Google spec requires (served by the Google host; blocked here, the console error
is that blocked load; CTA then uses the mocked `ExitApi.exit`). Store URLs are empty in the template, so generic opens
nothing and mraid.open gets an empty URL (preflight warns `ad.no_store_url`).
A CTA count of 2 in some runs is the last gameplay tap landing on the end card as it appeared (`tap: card` = install).

## 3. Screenshots looked at
`samples/shots/<variant>.<network>_<portrait|landscape>_{0_0ms,1_loaded,2_mid,3_cash,4_unlock,5_endcard}.png` (120) and
`samples/shots/studio_{home,canh,giaodien,huongdan,hieuung,toiuu,xuat}.png`. First frame: dark loading screen with a spinner,
then the intro shot ("Sân bay của bạn!"); no unstyled HUD or sprites before the first rendered frame.
Defects fixed: top-bar overflow, Publish window too narrow, start-page template card (empty thumbnail -> Map4 logo; English
gameplay badge -> Vietnamese, readable contrast), UI doc editor drew the HUD in Arial instead of Lilita (text clipped by the
phone frame) and its screen picker was ~145 px tall.
Not fixed (gaps): landscape HUD / end card use the portrait 1080x1920 design fitted to the height (0.56x of portrait;
CTA ~29 CSS px high at 640x360); a fit-to-1920x1080 unit was tried and reverted (end card logo and CTA went off-screen):
needs a landscape layout (UI tab "Ngang"). Vietnamese HUD text mixes Lilita and Liberation Sans per glyph (Lilita subset
has no Vietnamese marks, docs/SHELL.md R1). Tutorial text "Chạm máy bay để đưa vào cổng" spans ~96 % of the portrait width.

## 4. Suite list (full run; "now" = after the targeted reruns)

| suite | full run | time | now |
|---|---|---:|---|
| airport_sim | pass | 0.2s | pass |
| airport_view | pass | 194.0s | pass |
| audio_budget | pass | 1.1s | pass |
| audio_catalog | pass | 0.1s | pass |
| audio_decode | pass | 193.6s | pass |
| audio_engine | pass | 0.6s | pass |
| build | pass | 1.8s | pass |
| check_tree | pass | 0.1s | pass |
| dock_core | pass | 0.1s | pass |
| dock_layout_popup | pass | 5.8s | pass |
| editor_boot | pass | 8.2s | pass |
| editor_doc | pass | 0.0s | pass |
| editor_export | pass | 57.4s | pass |
| editor_i18n | pass | 0.1s | pass |
| editor_tutorial | pass | 84.6s | pass |
| editor_uidoc | pass | 40.2s | pass |
| export | pass | 4.4s | pass |
| export_mobile | pass | 104.6s | pass |
| export_smoke | pass | 102.3s | pass |
| export_studio | FAIL | 2.5s | FAIL |
| film_timeline | pass | 0.1s | pass |
| fx_live | pass | 74.3s | pass |
| fx_panel | pass | 80.5s | pass |
| fx_settings | pass | 0.1s | pass |
| introoutro_multiselect | pass | 16.5s | pass |
| isolation | pass | 0.1s | pass |
| net_adapter | pass | 18.4s | pass |
| net_determinism | pass | 3.1s | pass |
| net_e2e | FAIL | 697.1s | pass |
| net_static | pass | 11.4s | pass |
| netui_flow | pass | 739.1s | pass |
| netui_logic | pass | 3.6s | pass |
| netui_shots | FAIL | 49.6s | pass |
| optimize_core | pass | 0.9s | pass |
| optimize_ui | pass | 102.6s | pass |
| orientation_independent | pass | 0.2s | pass |
| platform_registry | pass | 0.2s | pass |
| preflight | pass | 5.1s | pass |
| project_merge | pass | 1.3s | pass |
| recording | pass | 0.1s | pass |
| role | pass | 0.1s | pass |
| scene_airport | pass | 49.8s | pass |
| shell_export | FAIL | 43.1s | pass |
| shell_flow | pass | 54.0s | pass |
| shell_shots | FAIL | 27.4s | pass |
| tutorial_rules | pass | 0.1s | pass |
| ui_axis_arrows | FAIL | 33.1s | pass |
| ui_editor | pass | 40.8s | pass |
| ui_inspector | FAIL | 3.5s | FAIL |
| ui_parts | pass | 0.1s | pass |
| ui_render | pass | 8.9s | pass |
| ui_runtime | pass | 28.2s | pass |
| ui_theme | pass | 0.1s | pass |
