# UI: in-game UI system, themes, UI editor (owner UI)

Contract: docs/CONTRACTS_V2.md §4. Owned: `src/ui/`, `src/app/ui_editor/`, `pipeline/ui/`, `data/ui/`, `data/themes/`,
`data/fonts/`, `tools/tests/ui_*` (+ `tools/tests/fixtures/ui_*`), this file. Marker: `src/ui/READY_V2.txt`.

## 1. Assets (`node pipeline/ui/convert_ui.mjs`, reads Unity READ-ONLY)
- 22 sprites from `Assets/Texture/UI` -> `data/ui/<id>.webp` (downscaled, WebP q86), 119,380 bytes total.
  `data/ui/index.json` = `{id, unity, file, width, height, srcSize, bytes, slice, sliceSource}`. 9-slice: `slice` in
  output px, CSS order top/right/bottom/left. Only `Rectangle 86` (MoneyBar) has a Unity `spriteBorder` (50,12,50,12);
  `button_green` and `bubble_white` carry a documented heuristic slice.
- `data/ui/embedded.json` (all, studio editor) and `data/ui/embedded_core.json` (86,402 B base64: the 9 images the
  built-in themes use; bundled into the runtime by `src/ui/assets.js`).
- Font: TMP asset `MUSEOSANSROUNDED-1000 SDF` -> `m_SourceFontFileGUID` -> `Assets/_FindNMerge/Font/MUSEOSANSROUNDED-1000.TTF`.
  Subset (Basic Latin, Latin-1, Latin Ext-A, punctuation, €™−; 343/460 glyphs, glyph ids kept, GSUB/FFTM dropped,
  post 3.0) written as WOFF2 by our own writer (null glyf/loca transform, Brotli from node:zlib): 21,404 bytes
  (TTF 75,428). Loads in Edge (`ui_render_test` checks `document.fonts`). Embedded as base64 in `data/fonts/index.json`.
  LICENCE: (c) 2011 Jos Buivenga (exljbris), commercial font shipped in the game project; verify the project licence covers
  web/app embedding before publishing ads. The font has no Vietnamese stacked diacritics (ạ ả ầ ơ ư ...): any text with an
  uncovered character is drawn entirely in the fallback stack (`"Segoe UI Black","Segoe UI",Roboto,...`), never mixed.
- Optional font `LC Liberation Sans` (full Vietnamese, OFL, 38,048 B) in `data/fonts/fonts_extra.json`: §9.

## 2. Themes (`src/ui/theme.js`, `data/themes/*.json`, schema `lumbercity.uitheme/1`)
`{id, name, tokens:{colors, fontFamily, radii, shadows, outline}, components:{...}}`. Components: `hud.money`, `hud.timer`
(`showBelow` 300 s, `warnBelow`), `hud.wait` (+`progress`), `button.unlock` (states locked/affordable/guided/unlocked;
`icon` = pin above the cost pill, `subIcon` = currency icon), `button.edge` (off-screen chip), `button.truck` (§11: states
ready/busy/collect/loading; `button.dispatch` is no longer drawn, kept as a known id), `tooltip` (tutorial text), `hand` (`icon.image`/`icon.pressed`, `icon.tip` fingertip fraction),
`popup.reward` (+`coins`), `toast`, `cta`, `endcard:{background, panel, logo, title, cash, cta, retry}` (`endcard.cta`
inherits `cta`). Spec fields per contract (`size, bg{color|gradient|image}, border, radius, shadow, font{family,size,
weight,color,stroke}, icon, padding, anim{idle,enter,press}`) + `gap, opacity, filter, scale, maxWidth`. Colours/shadows
may be tokens (`"@gold"`). Anim: idle none|pulse|bob|shine|tap|glow|wiggle, enter none|pop|slide|fade, press none|squash.
API: `validateTheme(theme,{images})`, `mergeTheme`/`mergePatch`/`diffPatch` (RFC 7386), `resolveTheme` (missing parts
from classic), `componentSpec(theme, id, state)`, `specCss`, `SPEC_FIELDS` (editor controls).
- `lumber_classic`: Unity look (black 83 % money bar, Icn_Cash, red Group 127 pin, green Button.png, white Museo).
- `lumber_bold`: wood/gold gradients, 3-4 px dark outlines, bigger type, shine, sunburst end card.

## 3. createUI (`src/ui/index.js`, pure DOM)
`createUI({root, theme, layout, strings, lang, assets, orientation, project, worldAnchor, safeArea, editMode})` ->
`{update(snapshot, events, ctx), measure(), setTheme, setLayout, setOrientation, setStrings(s, lang), setAssets,
setSafeArea, setProjector, setVisible, sizeOf(id), element(id), positions(), destroy, orientation, theme}`.
- Positions: `layout.hud[id]` (anchor/offset/scale/visible); `wait` and `toast` get defaults when missing. World-anchored
  unlock buttons: `project(worldAnchor(targetId))`, pin tip above the target; off screen -> edge chip `[data-ind]`
  (`data-btn="pan:<id>"`). Buttons/pills/tooltip are nudged apart (below/above/left/right), all clamped into the safe rect.
- Button state: `snapshot.buttons[].state`, fallback from visible/hint/enabled. `unlocked` is shown only for 0.9 s after an
  `unlock` event (ghost + toast). The global dispatch button is gone (§11): every truck has its own world button.
- Wait hint: `snapshot.wait` (`n`,`m`), fallback (servicing truck) when kind is missing/`none`. `need_tap` is shown only
  for a ready truck (collect); `intro` never.
- ctx: `{t, instant, ended, endCard:{show,t,reason,cash}, ctaVisible}`. Money counts up (exp ease), bumps when coins land.
  Rewards: `cash` events -> "+$N" at the truck + coins flying to the money pill.
- End card: Unity PAEndCardAnimation (0.65 -> overshoot 1.3 in 0.5 s, alpha 1-(1-t)^2); landscape puts the logo beside
  the text column; the panel is scaled to fit the safe rect. Order: logo, game icon (`endcard.icon`, theme part
  `components.endcard.icon` = `icon.image` (default `icon_lumber`), `size`, `visible`, `anim`), text, CTA. The text is
  `level.ui.strings['endcard.title']` (UI tab, Tiêu đề); per-reason `endcard.title.completed|timer` still win when set.
  The outro never sets the end card text (INTROOUTRO §3). Landscape: the panel box follows the row (no maxWidth) so the fit sees it.
- Strings (`src/ui/strings.js`, en + vi): keys of GAMEPLAY's `UI_STRING_DEFAULTS` plus ours (`endcard.title.completed|timer`,
  `unlock.free|done`, `dispatch.*`, `toast.unlock`, `reward`, `currency`). Values equal to GAMEPLAY's auto-filled English
  defaults are ignored when `level.ui.lang !== 'en'`. Tutorial: custom step text wins, else `tutorial.<kind>`.
- `measure()` -> `[{elementId, component, state, rect, interactive, minTouchPx, overflow, occludedBy, outsideSafe,
  tooSmall, text}]` (rects in UI px, corrected for a CSS-scaled host). `checksFromMeasure(list)` -> issues
  `ui.overflow | ui.touch_small (<44 px) | ui.overlap | ui.outside_safe` with `message_vi/message_en/ref` (preflight-ready).

## 4. Runtime switch (Pass 2a): exact changes in `src/runtime/playable.js` (FX please keep)
1. Import `createUI, uiAssetsFromBank, uiAssetsFrom, chainAssets, mergeTheme, resolveTheme` from `../ui/index.js`.
2. Removed `injectCss()` (lc-float/lc-pulse/lc-bump/lc-cta) and its call; added module helpers `uiThemeFor(level, options)`
   (options.theme object|id > level.ui.theme; `options.themes` = project themes; `level.ui.overrides` merged on top) and
   `uiStringsFor(level)` (level.ui.strings; `config.ad.ctaText` as English CTA).
3. DOM block: the hand-made HUD (money/timer pills, unlock buttons, edge chips, tutorial text, hand, end card, CTA, retry)
   replaced by `const ui = createUI({...})` inside the `hud` div; `safeProbe`/`safeTop` kept (outro framing).
   New option `options.uiAssets` (`{meta, data}` like `data/ui/embedded_core.json`), else builtins + bank aliases.
4. `measureEnd()` uses `ui.sizeOf('endcard')`. `shownCash`, `prevCash`, `placeAt`, `screenOf`, `screenOfV`, `btnPos`,
   `floatText`, `anchorFromEvents`, `feedback()` removed. New `worldAnchorOf(id)` (entity -> +3 m, else
   `world.truckAnchor/anchorOf`) and `projectPx(p)`; `updateHud(snap, events)` now calls `ui.update` with the outro/end
   card timing that was there before (moveDuration + holdDuration) and `goal.ctaAfter`.
5. `render()`: `const events = pendingEvents.splice(0)` replaces `feedback(snap)`; `updateHud(snap, events)`.
6. `resize()`: `ui.setOrientation` when the orientation changes. `setLevel`: `ui.setLayout/setTheme/setStrings`.
   `destroy`: `ui.destroy()`. `fastForward`: sets `instantHud` (no popups for the skipped span, money jumps).
7. Returned object: `setTheme(t)` and `get ui()` added. Gesture code untouched (drag never taps; buttons use data-btn).

## 5. UI editor (`src/app/ui_editor/`)
`index.jsx` exports `UIEditorWorkspace({active})` wired to the SHELL store (`M.level`, `M.commit(label, fn, {key})`,
`M.commitProject` for themes, `M.undo/redo/canUndo/canRedo`); explicit props `{level, themes, commit, saveTheme,
applyTheme, lang, undo, redo, canUndo, canRedo}` win (tests). It also registers `() => M.project.themes` as a theme source
(`registerThemeSource`, §9). `editor.jsx` = `UIEditorPanel` (tree, phone frame, checks); `inspector.jsx` = property
inspector; `preview.js` = devices (iPhone SE 375x667, 14 390x844, Pro Max 430x932, Pixel 7 412x915, iPad 820x1180,
landscape 844x390, 16:9 640x360, with safe insets), element tree, real-sim preview frames (playing/collect/reward/end)
and the unlock state switcher (forces `state` on the real snapshot, `prereq:false` for khóa).
- Element tree (left column): every element of §3 plus its children (`<id>/<part>` = theme parts, §7) and the end card
  panel with logo / title / cash line (coin + amount) / CTA / retry / background. Children show under the selected
  element; the inspector header lists them as chips and shows a breadcrumb back to the parent.
- Frame: click selects an element; a second click inside the selected element selects the child under the pointer
  (dashed box). Drag moves (one undo step), corner handle scales (layout of the parent for a child).
- Inspector (right column, 340 px): sticky header (breadcrumb, ↶ Hoàn tác / ↷ Làm lại = store history, also Ctrl+Z /
  Ctrl+Shift+Z in the shell, "Đặt lại tất cả" = drop every override of the element in all states, children included for
  a container, and its layout entry). Collapsible sections (open state per section in localStorage `lcs.ue.closed`):
  **Nội dung** (texts of `level.ui.strings` with friendly names), **Chữ** (Phông chữ: bundled fonts only, Cỡ chữ px, Độ
  đậm, Màu chữ = colour picker + alpha slider + text, Căn lề trái/giữa/phải, Viền chữ px + Màu viền chữ, Giãn chữ px, Giãn
  dòng ×), **Hình / biểu tượng** (sprite thumbnails of data/ui, Cỡ ảnh px, Lệch ngang/dọc px, Màu phủ = multiply tint,
  Độ mờ đục %, Hiện), **Khung & nền** (Kiểu nền không/màu/chuyển màu/ảnh, colours, Hướng chuyển °, Ảnh nền, Viền px +
  colour, Bo góc px, Đổ bóng preset Không/Mềm/Nổi/Phát sáng or Tùy chỉnh X/Y/Nhòe px + colour, Độ mờ đục %), **Bố cục**
  (Neo 9 điểm = anchor + pivot + 8 px inset, Neo X/Y %, Lệch px, Tỉ lệ ×, Hiện per orientation, Rộng/Cao + Đơn vị px /
  % màn hình + Kiểu cỡ tối thiểu/cố định, Lớp (z), Hiện ở trạng thái …), **Hiệu ứng** (Khi nhấn không/nén/sáng lên/nảy,
  Khi chờ không/nhịp đập/nhấp nhô/ánh sáng lướt/chạm/sáng lên/lắc, Khi xuất hiện không/bật ra/trượt xuống/hiện dần),
  **Thanh tiến độ** (wait bar child). Every row shows the RESOLVED value of the previewed state; an overridden row has a
  dot + bold label and a ↺ button (reset this property = delete that key of the override, empty parents pruned). Number
  and text fields keep the typed draft until Enter/blur (the preview re-renders after each commit); sliders and colour
  pickers commit live, coalesced into one undo step per property (store key `ui.style:<path>`, 900 ms).
- Unlock button (and its children): state card Khóa / Chưa đủ tiền / Đủ tiền / Đang hướng dẫn / Đã mở with the definition
  of each (§8), and "Sửa cho: Mọi trạng thái | Chỉ "<state>"" (picking a state switches to that scope).
- Checks list under the frame (overflow, touch < 44 px, overlap, outside safe area) is recomputed from `measure()` after
  every edit; the selected element's issues are repeated in the inspector.
- "Lưu thành theme" opens an inline name field ("Lưu & áp dụng"): the merged theme goes to `project.themes`, the level
  gets `ui.theme = <new id>` and loses its overrides; "Bỏ chỉnh sửa" drops `level.ui.overrides`.
Data written: positions `level.view.layouts[o].hud[id]` (`anchor`, `offset`, `scale`, `visible`, new `pivot`); styles
`level.ui.overrides` (RFC 7386 merge patch over the theme; paths are arrays because ids contain dots, e.g.
`components["button.unlock"].states.guided.parts.label.font.color`; arrays such as `size`/`offset` are written whole);
texts `level.ui.strings`; `level.ui.lang`; theme `level.ui.theme`; themes `project.themes`. All are level keys, so they go
to the edit target (base or the active variant patch) like every other edit. `level.ui.inspector` is NOT used (editor
state stays in the browser), so nothing editor-only is exported. CSS prefixes: `.ue-` (editor), `.lcui-` (in-game).

## 6. Tests (measured 2026-10-20)
- `node tools/tests/ui_theme_test.mjs`: 10 ok. `node tools/tests/ui_parts_test.mjs` (new, node): 8 ok (part folding and
  precedence, poor = locked for old themes, new fields -> CSS, validation, fonts used/fallback, registries).
- `node tools/lane.mjs -- node tools/tests/ui_inspector_test.mjs` (new, @browser, ~3 min incl. studio build): 43 checks ok.
  A) fixture editor: CTA text/colour/size/radius/custom shadow/Liberation font, reset one property (Bo góc), checks react
  (CTA 96 px -> ui.overflow; fixed 60x30 dispatch -> ui.touch_small), undo/redo, reset all, money pill children (click on
  the coin inside the selected pill selects it; icon_lumber 32 px; amount 28 px), unlock per-state (guided bg #2fd06a +
  label #0b3d12, poor bg + label #ff2d55; affordable/locked unchanged), phone frames 390x844 + 844x390 (+ end card), no
  clipping / horizontal overflow at 1280/1440/1920. B) built studio: same edits on a variant (base untouched, overrides
  deep-equal the fixture run), undo/redo with the shell and inspector buttons, save -> reload -> reopen deep-equal, UI tab
  renders them, Studio Preview computed styles == editor (money, guided unlock, end card CTA), save as theme + apply ==
  same preview; exportPlayable(project, {variantId}): ships icon_lumber + liberation_sans only for the variant (+67,164 B
  vs base 1,790,046 B), exported HTML at 390x844 and 844x390: computed styles == editor preview for money (amount, coin
  src/size), guided unlock (bg, radius, label colour/size), end card CTA (radius, shadow, colour, size, weight, family),
  font loaded; money pill pixel compare 14.9/255 mean abs diff (editor frame is zoomed). 0 console errors.
  Shots `data/_shots/ui_inspector_{sections,child_selection,state_<5 states>,portrait,landscape,*_end,w1280,w1440,w1920,
  studio_reopened,studio_preview,export_portrait,export_landscape,*_end}.png`.
- ui_render_test 129 ok (adds the poor scenario), ui_runtime_test 33 ok, ui_editor_test 17 ok, runtime_play_test ok,
  shell_flow 10/10, shell_export 5/5, shell_shots ok, e2e_designer 11/11, preflight_test 31 ok.

## 7. Sub-elements (theme parts, additive schema)
`COMPONENT_PARTS` (src/ui/theme.js): `hud.money` coin (legacy `icon`) + amount (`font`); `hud.wait` icon, label, bar
(`progress`); `button.unlock` pin (`icon`), lock (new), coin (`subIcon`), label (`font`; the cost pill itself is the
element's box); `button.dispatch` label, coin; `popup.reward` icon, label; `endcard.cash` icon, label. A part spec lives in
`components[id].parts[part]` and `components[id].states[st].parts[part]`: image `{image, size, offset:[x,y], tint,
opacity, visible}`, text `{font, offset, visible}`, bar `{color, track, height, visible}`. `componentSpec` folds each
layer's legacy field under its part (part wins) BEFORE merging layers, so the precedence is base legacy < base parts <
state legacy < state parts (an all-states pin edit never hides the theme's lock icon of the locked state). Themes
without parts resolve to the same values as before (ui_parts_test). New spec fields: `shadow` object `{x,y,blur,spread,
color}`, `font.align`, `font.lineHeight`, `sizeUnit` (`px`|`%` of the screen), `sizeMode` (`min`|`fixed`), `z` (layer,
integer -50..50, `.lcui-root` is `isolation:isolate`), `visible` (false hides the element, per state allowed),
`anim.press` + `glow|bounce`; layout `hud[id].pivot`. createUI renders parts on nodes tagged `data-part` and
`measure()` returns `parts:{part: rect}` per element (+ `endcard.cash`). `validateTheme` checks parts, tint/shadow
colours, align, sizeUnit, z, visible.
Unity references of the children: money pill = `Canvas/MoneyBar` (Rectangle 86 bar, Icn_Cash coin, TMP amount =
`PAMoneyWalletUI.balanceText`, coins fly to `coinTarget`); unlock button = world-space `Canvas (n)/ShowButton` (Group 127
pin, cost pill with Icn_Cash, shown by `PAUnlockButtonPresenter`); end card = `Canvas/EndCard (1)/EndCard` (logo,
title, CTA, scaled by `PAEndCardAnimation`). Unity has no lock badge on the button (it hides it): the `lock` part is a
studio addition, empty in the built-in themes.

## 8. Unlock button states (reference: Unity `PAUnlockButtonPresenter.CanShow` = available && prerequisite && CanAfford;
sim `src/shared/sim.js buttons()`: `open = !bought && prereq(u)`, `visible = open && (enabled || !hideUnaffordable ||
tutorial unlock)`, state `unlocked` (flash) | `hidden` | `guided` (tutorial target && enabled) | `affordable` | `locked`)
| UI state | name | when (gameplay) |
|---|---|---|
| `locked` | Khóa | prerequisite NOT met (previous slot / sawmill not unlocked). Unity hides the button and so does the sim (`open` false -> hidden): it only appears when a snapshot says `state:'locked', prereq:false` (editor/test preview, custom hosts). |
| `poor` | Chưa đủ tiền | the sim's `locked`: open (prerequisite met), visible, `cash < cost`. Happens in game for the tutorial's unlock before you can pay and for every open unlock when `pacing.hideUnaffordable` is off (the default template shows them: 100 $ pins at t=1 s). |
| `affordable` | Đủ tiền | `cash >= cost`, not the tutorial target. |
| `guided` | Đang hướng dẫn | tutorial target and affordable (hand shown). |
| `unlocked` | Đã mở | 0.9 s after the purchase (ghost + toast). |
Mapping in createUI `buttonState`: sim `locked` -> `poor` unless `b.prereq === false`. No change to src/shared was needed
(the sim already distinguishes the two cases by visibility). Themes: `states.poor` is optional and layered on
`states.locked` (STATE_INHERIT) - a theme saved before this round keeps its look (resolveTheme sets `poor:{}` when the
theme has its own unlock states); the built-ins define it (white pill, pin, red cost).

## 9. Fonts, images, same code path, export
- Fonts (bundled only, no CDN): `LC Museo Sans Rounded` (Unity TMP font, 21,404 B, in every ad) and `LC Liberation Sans`
  (Unity `Assets/TextMesh Pro/Fonts/LiberationSans.ttf`, SIL OFL 1.1; subset Basic Latin + Latin-1 + Ext-A + ơư +
  U+1EA0-1EF9 + combining marks + ₫€, 499/2,587 glyphs, GPOS/GDEF/GSUB dropped: 38,048 B WOFF2) - full Vietnamese, regular
  weight (bold is synthesized). `node pipeline/ui/convert_ui.mjs --fonts-only` rebuilds both (Museo bytes unchanged).
  The optional font data is in `data/fonts/fonts_extra.json`, never imported by the runtime: `src/ui/fonts_extra.js`
  `usedUiFonts(theme)` -> src/export adds `uiAssets.fonts` only when the resolved theme / overrides name its family
  (`report.uiFonts`). A text a bundled font cannot draw falls back to the system stack as a whole (`familyFor`).
- Images: the inspector offers all 22 data/ui sprites; exports already ship the used non-core ones (`usedUiImages` walks
  the overrides; `report.uiImages.added`).
- Same code path: Editor preview, Studio Preview (createPlayable) and the exported ad all render with createUI from
  `uiThemeFor(level)` = theme + `level.ui.overrides`. Studio-only registries make the studio see what an export ships
  explicitly: `registerUIAssets` (editor module registers all images + optional fonts; `builtinUIAssets().ids()` stays the
  9 core ids so the export still adds the rest) and `registerThemeSource(() => M.project.themes)` (Studio Preview resolves
  project themes by id; before, a saved+applied theme previewed as classic because the runtime only reads
  `options.themes`). Measured equality: §6 ui_inspector_test.

## 10. Requests / notes
- R2 (BUILD): exports should carry `data/ui/embedded_core.json` images (already bundled via `src/ui/assets.js`) and may
  pass `options.uiAssets` with only the used images; font is bundled via `src/ui/fonts.js` (21 KB). Studio build at the time
  of writing failed in SHELL's `src/app/i18n_v2.js:65` (not UI code); the UI modules bundle cleanly with esbuild.
- R3 (GAMEPLAY): keep `level.ui.overrides` and `level.ui.lang` through `normalizeLevel` (they are preserved today).
- Unlock states: see §8 (`poor` = the sim's `locked`; `locked` = khóa, preview only).
- Edits outside UI-owned dirs this round (small, noted for their owners): `src/export/index.js` (import of
  `src/ui/fonts_extra.js`; `uiAssets.fonts` for used optional fonts; `report.uiFonts`), `pipeline/ui/convert_ui.mjs`
  (`--fonts-only`, Liberation Sans subset). `src/runtime/playable.js` and `src/shared` were NOT changed.
- export_test currently fails on "music 0 still ships bgm" (audio selection, AUDIO's lane); its UI checks pass.

## 11. Per-truck buttons + two-step unlock (owner UIBTN, CONTRACTS_V4; sim side = docs/TRUCKBTN.md)
Unity references: `Bot1-3` prefab `Canvas/FullButton` (`PATruckController.truckActionButton`, world-space rect 5 x 5.5 m
centred 5.4 m above the truck root, `PAFacingCameraUI`), indicators `Can_go` (`readyDispatchVisualIndicator`: Vector.png =
our `pin_green` + `Ord_Customize 1` = `icon_planks`), `Cant_go` (`busyDispatchVisualIndicator`: Vector (1).png, orange),
`MoneyRequest` (`collectVisualIndicator`: Vector.png + Icn_Cash); unlock canvases `Canvas (n)/ShowButton` (Group 127 pin,
5 x 5.5 m at +5.7) and `Canvas (n)/Unlock` (Vector (3) white bubble 13.4 x 8.7 m, Icon = Icn_Cash, TMP price;
`PAUnlockButtonPresenter`).
- **Model** `src/ui/truck_buttons.js` (pure): `truckButtonsOf(snap)` -> `[{id, mode, enabled, guided, cargo, required,
  reward, anchor, machineId}]` from `snapshot.trucks[i].button` (servicing + hidden -> `loading`). A pre-V4 snapshot (global
  `dispatch` entry) is derived so that only the truck the legacy command would act on is enabled. `tutorialElementId` maps
  'dispatch' / 'truck.auto' / 'truck.<id>' / an unlock whose confirm is open to the element the hand points at.
- **Geometry** `src/ui/project.js`: the pin TIP is pinned to `button.anchor` lowered by `TRUCK_PIN_HALF` 2.75 m (half the
  Unity rect: 2.65 m above the truck root; fallback = truck root + 2.65 m). Runtime: `truckPoint(b)` projects it through the
  live three camera every frame (`createUI({truckPoint, pxPerMetre})` / `ui.setTruckProjector(fn, ppm)`); the UI editor and
  the preflight measure use `screenProjector(level, orientation)` (same maths as preflight's layoutProjector). Size = theme
  `worldSize` (5.5 m) x camera px/m, clamped to `minScale..maxScale` (1..1.4): at the templates' ortho 60 the pin is 58 x 64
  px (bold 64 x 71) + label pill, element 68-103 x 91 px. DOM buttons are always screen-facing (= PAFacingCameraUI) and
  clamped into the safe rect.
- **Looks** (component `button.truck`; parts icon / badge / label / amount / ring; `labelBox` = the label pill; `guide.{ring,
  scale}`): **ready** green pin, planks + white "go" arrow badge, pill "Đi lấy hàng", idle `bob`; **busy** dark slate pin,
  planks at 50 %, hourglass badge, grey pill "Xưởng bận", idle `wobble`, no press feedback, NOT tappable (no data-btn: a tap
  falls through to the canvas); **collect** orange/gold pin, cash icon, "+$100" on the pin, gold pill "Thu tiền", idle `beat`
  (strong pulse + shine on the pill); **loading** optional progress ring (hidden in both themes: Unity has no button while
  servicing). Mode change = 0.36 s flip (`lcui-e-flip`); first show = pop. Guided = pulsing ring + x1.12 + the hand on THAT
  button (mirrored to the left when the right-hand pose would cover another button or leave the screen).
- **Layout priority**: guided / tappable truck buttons first (trucks side by side are pushed apart horizontally with a 4 px
  gap, a guided one keeps its place; a white leader line + dot joins a moved button to its truck), then unlock launchers,
  then confirms, then busy / loading truck buttons (they step up out of the way). The tutorial text and toasts move off every
  button (and off the hand zone).
- **Unlock**: launcher = sim `affordable` (+`hint` = guided look); `confirm` = the launcher keeps its look and the white bubble
  `unlock.N.confirm` ("Mở khóa" + coin + price, tail toward the launcher) opens above it (else beside / below, never
  overlapping); hand on the confirm; `unlocking` = grey striped pill "Đang xây…" (idle `build`, not tappable); `unlocked` =
  "Đã mở!" badge until the sim hides it. Prices are re-read every frame. FX2 hook: the UI root dispatches `lcui:unlock`
  `{id, state, targetId, x, y}` when a launcher enters confirm / unlocking / unlocked.
- **Stacking** (F1, docs/PINFIX.md "Stacking"): the world pin layer sits inside the UI root (`ui.root`), first child. Order:
  HUD (auto) < truck pins (layer 10) < unlock launcher + confirm (z 20) < tutorial hand (z 30). A truck pin can cover a HUD
  pill but never an unlock launcher, its confirm or the hand. FX canvases and coins are outside the root and
  `pointer-events: none`. Overlap of a truck pin with any element is an informational `ui.pin_overlap` warning (ui_render
  reports it, does not fail); overlap between other elements is still a failure.
- **Input** (src/runtime/playable.js): a tap = pointer up within `dragThreshold` of its down AND over the SAME `[data-btn]`
  (elementFromPoint at release; the root captures the pointer) -> `tap('truck.<id>')`, `tap('unlock.N')`,
  `tap('unlock.N.confirm')`. A drag starting on a button never fires it and never pans; a second pointer is ignored (gesture
  tracker). A pointer down outside the open launcher / confirm sends `tap('outside')` (Unity PAUnlockButtonPresenter.Update
  closes on touch Began), recorded like a tap so seek() replays it. A sim without per-truck commands answers
  `unknown button`: the legacy `dispatch` is then sent only if it would act on that very truck.
- **Truck body taps: verified in Unity, differs from the request.** `collectCollider` (Bot1.prefab BoxCollider
  5774922269346437764, trigger, 6.25 x 2.49 x 2.81 m, centre y 1.63) is an added component of the `Vehicle_Truck_3` MODEL root,
  so it covers the truck body; `PAPlayableController` raycasts on release and calls `hitTruck.HandleTruckActionButtonClicked()`
  for Waiting / ReadyToCollect; the collider is enabled only while the button shows. In Unity a tap on the body of a ready /
  collect truck therefore DOES act for that truck. The Studio does what CONTRACTS_V4 asked (body = canvas = no command);
  making the body act would need a per-truck screen hit box (decision for the lead).
- **Editor**: element "Nút xe tải" (`truck`, no layout anchor), children Biểu tượng / Huy hiệu / Chữ trạng thái / Số tiền
  thưởng / Vòng tiến độ; sections Khung chữ trạng thái (labelBox), Khi hướng dẫn, Bố cục (+ world size, min / max scale).
  Toolbar switcher "Nút xe tải: Thật / Đi lấy hàng / Bận / Thu tiền" = the first REAL bot-run frame where a truck has that
  mode (`previewFrames(level, scen, unlockState, truckState)`); per-state edits go to
  `components['button.truck'].states.<mode>`. The unlock switcher adds Nút mở / Xác nhận / Đang mở / Đã mở (one confirm
  forced). A click on any truck / confirm instance selects its element (`canonicalId`). Checks cover truck buttons (touch
  < 44 px, overlap, overflow); the preflight measure projects them too. Texts: `level.ui.strings` `truck.ready|busy|collect|
  amount|loading`, `unlock.confirm|unlocking` (vi + en defaults in src/ui/strings.js).
- **Assets**: `node pipeline/ui/convert_ui.mjs --core-only` rebuilds `data/ui/embedded_core.json` from the theme references
  without Unity: 12 images (+ pin_dark, pin_orange, pin_progress), 96,702 B; the runtime (and every export) carries them.

### Tests (measured 2026-10-20, headless Edge, this machine)
- `node tools/tests/uibtn_core_test.mjs` (node): 8 ok (modes ready/busy/collect/loading in a bot run, ids, rewards, busy taps
  inert, legacy fallback, tutorial targets, themes, strings vi/en, projector, editor frames per mode).
- `uibtn_play_test` (@browser, real pointer events): 88/88. Portrait, landscape, bold theme, touch: busy not tappable;
  launcher -> confirm (above, no overlap, hand on it) -> outside tap closes -> confirm buys -> unlocking -> badge -> gone; a
  drag from the ready button does not dispatch; a tap dispatches that truck only; body tap (elementFromPoint = CANVAS) = no
  command; collect pays that truck (+$100); follow while panning: worst 0.15 px portrait / 0.17 px landscape (14 samples
  each); two parked trucks 31.6 px (portrait) / 14.6 px (landscape) apart get separate 68 x 91 px buttons, measure() >= 44 px,
  not covered, press-A-release-B 8.4 px apart = nothing, tap A / tap B dispatch A / B; touch digest == mouse digest.
- `uibtn_editor_test` (@browser): 26/26. `uibtn_export_test` (@browser, network blocked, 0 requests): studio runtime vs
  exported ad, computed styles + rects equal in 8/8 groups per orientation, worst 0.00 px; export 1,844,286 B.
- Shots: `data/_shots/uibtn_{portrait,landscape,bold_portrait}_{busy_launcher,unlock_confirm,unlock_unlocking,unlock_unlocked,
  truck_ready,truck_collect}.png`, `uibtn_{portrait,landscape}_two_trucks.png`, `uibtn_editor_*.png`, `uibtn_export_*_collect.png`.
- Updated for the new buttons: ui_parts, ui_render (+fixture), ui_editor / e2e_designer (drag the CTA instead of the removed
  button), ui_inspector (touch check on the truck pin), runtime_play (gestures on a truck button, two-step tap log),
  e2e_round3 / export_mobile pickers (confirm first, then truck buttons).
- Edits outside UI dirs: `src/runtime/playable.js` (truck projector, tap rules, outside close, camera-guide target),
  `src/export/preflight.js` (truck projector in the measure), `src/app/ops.js` (no 'dispatch' in HUD_ELEMENTS),
  `pipeline/ui/convert_ui.mjs` (`--core-only`). `src/shared/level.js` HUD_IDS still lists 'dispatch' (TRUCKBTN's file; the
  layout entry is ignored).
