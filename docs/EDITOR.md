# EDITOR (wave 2): tutorial, end card / CTA, tracking, UI document, intro/outro of the airport ad

Owner: EDITOR. Files: `src/app/**` (except audio_lab, model/optimize/home panels, fx_style), `src/export/**`, `src/playable/**`,
`src/runtime/sequence*.js`, `src/shared/introoutro*.js`, `src/shared/project*`, `data/templates/**`, this file, tests
`tools/tests/editor_*`, `tutorial_*`. (V1 notes of this file: docs/CONTRACTS.md §5, docs/SHELL.md.)

## 1. One sequence layer for Preview and export
`src/runtime/sequence_play.js` `installSequence(descriptor)` wraps `descriptor.createGameView` once. It is installed by the
studio boot (`src/app/store.js`, every studio game view: Preview, Hướng dẫn, Mở đầu & Kết) and by the exported playable
(`src/playable/main.js`). Before each `view.update(snap)` it poses `view.camera` (intro/outro) and passes the view a snapshot
copy with `intro`, `phase` (`'ended'` = end card now) and `tutorial` (built-in hand off). After it, it draws its overlay:
the Map4 UI document (§4), the tutorial hand/text/mask (§2), intro/outro captions (§5). `ctx.command` is wrapped (taps feed
the rules), `options.onCta` filtered (end card "button only"), `options.onTrack(name, data)` receives tracking (§3).
Pure rules: `src/runtime/sequence_rules.js` (node-tested on the real sim). Restart / seek (time goes back) = fresh layer.

## 2. Tutorial (tab "Hướng dẫn", `src/app/tutorial/`)
- `level.tutorial = {enabled, steps}`; the template ships Map4's 5 steps (`DEFAULT_STEPS`: gate 0 unlock → dispatch →
  collect → next gate → next slot, RULES.md §8). Empty steps = the same defaults.
- Step: `text`, `textPos` (auto/top/bottom), `target` (`auto` = the sim's own target | `plane` waiting/ready/any |
  `gate`/`slot` index or `next` | `ui` id | `none`), `hand` {style tap/point/none, anim tap/bounce/pulse/none, offset px,
  scale, rot}, `mask` none/dim/spot, `trigger` start/after/delay s/event, `done` tapPlane/collect/tapGate/unlock(kind,
  index)/cash ≥ N/anyTap/time/event (+ count), `skipIfDone`, `waitAffordable`.
- UI: step list (drag or ↑↓ to reorder, duplicate, delete, add, restore Map4), inspector, the live game in a phone frame
  (same sequence layer). "Chọn trên màn hình" then a click on the game picks a plane / gate / slot / unlock button / HUD
  element (HUD rects first, then the nearest projected actor within 70 px). Every edit = one undo step (`M.commit`).
- The hand uses the UI document's `tutHand` (image, size, 0.3 s flip-book) placed on the target rect: world bubble /
  unlock button `[data-btn]` rects (VIEW's world layer), else the projected actor.

## 3. End card, CTA, tracking (Publish tab, `src/app/endcard.jsx`)
- `level.config.ad.endCard = {afterSeconds, afterTaps, tap: 'card'|'button', color, textColor, pulse}`. The end card
  always shows at the end of the game (goal = everything bought; fail = `params.timeLimit`, editable here) and earlier
  after N s / N taps (earliest wins). A goal end card waits for the outro preset's `endcard` block.
- CTA text = `level.ui.strings.cta` (+ `config.ad.ctaText`); colour / text colour / pulse go to the doc end card button
  and the theme CTA (one undo step). Store links: the existing Store section; empty by default, preflight warns
  (`ad.no_store_url`), wrong host warns, non-https errors (`src/export/preflight_editor.js`).
- Tracking names: game_start, first_interaction, tutorial_step, tutorial_done, unlock, goal, endcard, cta_click, end.
  Ad: `window.__PLAYABLE__.events`, `lc:track` window event, `adapter.track()` (ring buffer `track` entries). AppLovin:
  `ALPlayableAnalytics.trackEvent` DISPLAYED / CHALLENGE_STARTED / CHALLENGE_PASS_25/50/75 / SOLVED / FAILED /
  ENDCARD_SHOWN / CTA_CLICKED (each once). `endcard` also calls `adapter.end()` (Mintegral gameEnd, Vungle complete).
  Viewer: Publish tab "Theo dõi sự kiện" (per-network call table + live events from the preview frame via the spy) and
  the Preview tab card (tutorial step, end card reason, events).

## 4. UI document (UI window, tab "Giao diện Map4", `src/app/ui_doc/`)
- `level.ui.doc` (studio-ui/1), default `data/ui/map4.studio-ui.json`; `src/playable/ui/` = the studio-ui-editor skill
  scripts (doc, ops, stage, runtime) + `frames`, `wrap`, `tint`, `data-ui="doc.<id>"`, `data-fx`, `data-btn="cta"`.
  The sequence layer draws `hud` (money bar with counting cash, gem bar, tutorial hand + text), `win`/`lose` (end card;
  card tap → CTA source `endcard`, button → `tap`); the built-in src/ui money / end card / hand / text stay hidden
  (`visibility:hidden`). `level.ui.docOff` = old HUD. World templates are edited as screens `world:plane|slot`.
- Editor: stage (same runtime, editable): click/drag move (1 undo step), 8 handles, rotate knob, layers (drag reorder /
  reparent, eye, ↑↓), inspector (name, id, visible, lock, opacity, action, when, anchor 3×3, pivot, x/y, w/h, scale,
  rotation, scale mode, layer order, image asset/colour/upload WebP, text, font, size, colour, stroke, wrap, animation),
  keys Delete / Ctrl+D / arrows / Esc, Dọc/Ngang **fully independent** (`ops.patchIndependent` freezes landscape).
- Vietnamese: doc fonts fall back `"TM Lilita One", "LC Liberation Sans", …` (per glyph); the export ships
  liberation_sans whenever a shown text needs it (`needsVietnameseFont`).

## 5. Intro / outro (tab "Mở đầu & Kết")
- Built-in preset `airport` (`src/runtime/sequence_presets.js`): follow the first entering plane (fov 11, x/z offset =
  layout.camera.start − followReference, cut when it parks, ≤ 3 s), 1 s cosine back to gameplay (fov 40), handover 4 s,
  caption; outro: 1 s cosine to PA_CameraOutroPoint (fov 15), caption, end card at 2 s. An airport level never plays a
  sawmill preset (`resolvePreset` falls back to `airport`; the preset list shows airport presets only).
- Camera blocks played: `follow` {fov, untilPark}, `pose` {pos, rot (Unity quat or euler), fov}, `gameplay`; text
  `caption`. Inspector: airport pose fields + capture from the Scene / preview camera. Preview of outros: startingCash
  100000 (completed) / timeLimit 8 (timeout).

## 6. Tests and measured (this machine, 2026-11-19)
- node: `tutorial_rules` 20 checks, `editor_doc` 25 checks, `editor_i18n` OK; `npm run test:fast` 27/27.
- `editor_tutorial` 8/8: intro fov 11 at 0.7 s → 40 at 4.5 s; hand on gate 0 at 4.5 s; 5 real clicks finish the 5 Map4 steps
  (gate0 5.6 s, dispatch 6.2 s, collect 14.3 s, done 15.2 s); add/reorder/delete + undo; pick target = gate 0 via unlock.1.
- `editor_uidoc` 7/7: 12 requested elements listed (HUD, tutorial, end card, logo, CTA, world plane/slot); stage drag = 1 undo
  step with landscape frozen; landscape y −300 keeps portrait; colour / eye edits reach the Preview.
- `editor_export` 10/10 (generic + applovin HTML, 390×844 touch): intro 11 → 40, doc money bar (built-in hidden), tutorial done
  by 6 touch taps at 17.5 s, tracking game_start/first_interaction/unlock/tutorial_step/tutorial_done (11 ring entries), goal:
  outro fov 15, Map4 end card, CTA 180×76 px opens the Android link; after-3-taps + button-only: card tap refused, CTA opens,
  AppLovin DISPLAYED, CHALLENGE_STARTED, CHALLENGE_PASS_25/50, ENDCARD_SHOWN, CTA_CLICKED; 0 console errors.
- Also passing: editor_boot 4/4, shell_flow 10/10, introoutro_multiselect 4/4, netui_flow 9/9.
- Sizes: generic 2,191,224 B; facebook (light tier default) 1,655,214 B of 2,000,000.
- **Failing (not EDITOR code, R6)**: export_mobile ("only 1 player taps reached the game") and net_e2e 0/26: VIEW's world tap
  buttons carry no `data-state` / `data-guided`, which both suites pick on (state is on the visual box).
- Shots: data/_shots/editor_tutorial*.png, editor_ui_doc*.png, editor_export_*.png.

## Requests (R2-R4, R6 closed by INTEGRATE, docs/INTEGRATE.md)
- R1 (VIEW, src/games/airport/view.js): the sequence layer poses `view.camera` before each `update()`: keep the `camera`
  getter and never re-apply the gameplay pose inside `update()`/`resize()`; it passes a snapshot copy with `intro`,
  `phase` ('ended' = end card) and `tutorial.target` = the editor tutorial's current target (guided states; built-in `[data-ui=hand|tutorialText]` hidden by class `sq-on`); it reads `[data-btn="unlock.0|unlock.1|truck.<id>"]`
  rects for the hand (your world layer's buttons work).
- R2 (VIEW): `createWorldDoc` reads the bundled `UI_DOC`; please use `docOf(level)` from `src/playable/ui/airport_doc.js`
  (level.ui.doc or the same default) so the UI tab's `world:plane|slot` edits reach the bubbles.
- R3 (VIEW): `hudTarget('coin')` searches only the HUD div; the doc money bar's coin (`[data-fx="coin"]`) is in the
  sequence overlay (sibling of the view root). Search `container` (root.parentNode) first.
- R4 (VIEW, src/ui/fonts.js): `familyFor` returns the system stack for Vietnamese words; return
  `"${first}", "LC Liberation Sans", FALLBACK_STACK` instead (per-glyph fallback) and the export already ships
  liberation_sans when needed.
- OPTIMIZE requests done: R1 kept and folded (`SMALL_CAP_TIER`: the facebook html profile, 2 MB cap, exports with the
  "Nhẹ nhất" tier unless the level sets `optimize`: 1,648,701 B, net_static 516/516); R2 Preview draws `previewBank(level)`;
  R3 `prepareExportAudio` prepares each level with its tier's clip library (a facebook export of an Audio-Lab-edited
  clip under the light tier still needs that tier prepared: shortcut).
- VIEW R1 done (export ships every world-template image incl. bubble_speech + emoji_angry, even with the doc HUD off); VIEW R3
  done (UI tab "Giao diện Map4": bubble layer on/off = `level.ui.worldBubbles`, size = `level.ui.worldScale`).
- R6 (VIEW, src/ui/world_doc.js): put `data-state` (ready/busy/collect/pin/tag) and `data-guided="1"` on the hit `<button data-btn>`
  (not only on the visual box): export_mobile / net_e2e pick tap targets by those attributes.
