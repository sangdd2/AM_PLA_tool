# INTEGRATE (wave 3, 2026-11-19): open requests of EDITOR / FX / VIEW closed

Edits in other owners' files are marked `// INTEGRATE` where they are not obvious. Checks: `node tools/lane.mjs -- node tools/int_shots.mjs`
(exported ad, real touch taps, portrait 1080x1920 + landscape 1920x1080, exits 1 on a failed check).

| # | request | root cause | fix (files) | evidence |
|---|---|---|---|---|
| 1 | EDITOR R6: export_mobile / net_e2e 0/26 | world_doc's hit `<button data-btn>` had no `data-state` / `data-guided` (only the visual box had `data-state`). The old createUI contract is still what every network suite picks on, so the attributes were restored rather than the suites changed | `src/ui/world_doc.js` (hit button gets `data-state` = `item.btnState` or the bubble state, `data-guided="1"`), `src/games/airport/view.js` (unlock btnState = `guided` / `affordable` / `locked`, like createUI) | export_mobile 4/4 devices; net_e2e 26/26 (25/26 in the full run: facebook/base timed out once waiting for the end card under load; re-run `--profiles facebook` 2/2) |
| 1b | (found by 1) end card never showed after `fastForward` past a goal | `fastForward` re-creates the sequence layer (seek), the fresh rules never saw the `end` event, so `endCard` stayed false | `src/runtime/sequence_rules.js`: `snap.phase === 'ended'` also counts as ended | pixel7 / ipad (nhanh, goal) pass |
| 2 | EDITOR R2: bubbles follow UI-tab edits | view.js used the bundled `UI_DOC` | view.js: `createWorldDoc({ doc: docOf(level) })`. The Preview rebuilds on every level edit (preview.jsx) | int_shots: an edit of `world.plane` `plane_Done_1_Text_TMP` to `+{reward\|int}` shows `+600` in the exported ad |
| 3 | EDITOR R3 + FX R1/R2: one coin-fly target | FX looked only inside the view's HUD (the hidden built-in money), hid `.lcui-coin` with CSS and overwrote the hidden amount text | view.js: `fxHost.hudEl/hudTarget` = first VISIBLE `[data-fx=coin]` in the container (doc overlay) then the src/ui money; `ui.update` gets `fxCoins`, `coinTarget`, `cashDisplay`; `view.walletCash(snap)`. `attach.js`: CSS hack and amount overwrite removed, `walletCash(snap)` = cash − coins in flight, coin target = `host.hudEl('coin')`. `src/ui/index.js`: DOM coins fly to `ctx.coinTarget`. `sequence_play.js`: doc money bar counts to `view.walletCash`. `airport_doc.js docOf`: `cashIcon.fx = 'coin'` also on saved docs | int_shots: coin target visible (portrait x272 y41), 0 `.lcui-coin`, wallet `0` while 600 in flight, `600` = sim cash at rest |
| 4 | EDITOR R4: Vietnamese glyphs | `familyFor` swapped the whole word to the system stack | `src/ui/fonts.js`: `"<first>", "LC Liberation Sans", FALLBACK_STACK` (per glyph); `src/export/index.js needsVietnameseFont`: true for `ui.lang === 'vi'` (built-in vi strings such as "Chạm để thu tiền!" are not in level.ui.strings). `ui_parts_test` updated to the new contract (the requested change itself) | int_shots: Liberation loaded, families `"TM Lilita One", "LC Liberation Sans", …`; shots: "Mở thêm cổng", "Xây đế chế sân bay của bạn!" drawn with Lilita + Liberation marks |
| 5 | FX R3: robust FX hook | one unguarded line in view.js | `tools/tests/fx_settings_test.mjs` (test:fast) asserts the import, `let fx = attachAirportFx(fxHost, level);`, the coin wiring, and runs attachAirportFx headless (API, walletCash at rest, scale); documented in docs/VIEW.md §1 | fx_settings 156 checks |
| 6 | FX scale / 1.7x planes | S = camDist / 60 | `attach.js`: `PLANE_SCALE = 1.7`, S = camDist / (60 × 1.7) × size | S 4.13 in the ad (was 7.0-8.14); fx_live green, shots data/_shots/fx_live_*.png |
| 7 | Map4 HUD / end card rendered | already done by EDITOR: the sequence layer draws the doc `hud` / `win` / `lose`, built-in money / end card `visibility:hidden` (`.sq-doc`) | verified only | int_shots: end card = doc `lose` screen, built-in end card hidden; doc money bar is the wallet |

## Suites (this box, 2026-11-19)
test:fast 27/27. Browser (lane): export_mobile 4/4 devices, net_e2e 26/26 (see 1), airport_view 22/22, ui_render 129/129,
ui_runtime 33/33, fx_live OK (+16 draws at peak, export 2,191,420 B), editor_tutorial 8/8, editor_uidoc 7/7, editor_export 10/10,
int_shots all checks. `npm run build` re-run after the browser suites.

Shots: `data/_shots/int_{portrait,landscape}_{mid,cash_collect,end}.png` (1080x1920 / 1920x1080).

## Limits
- A doc without a `cashIcon` (deleted in the UI tab) has no `data-fx="coin"`: coins then fly to the screen centre (the built-in
  money is hidden). The built-in `bumpMoney` still bumps the hidden src/ui money; the doc coin is bumped by FX `uiJuice`.
- The facebook/base end-card timeout was seen once under load and not reproduced.
- Headless Chrome + SwiftShader only.
