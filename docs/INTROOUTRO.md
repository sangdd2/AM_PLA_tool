# INTROOUTRO: intro & outro sequencer, presets, editor (owner INTROOUTRO)

Contract: docs/CONTRACTS_V3.md (`level.introOutro`). Owned: `src/runtime/sequence*.js`, `src/app/introoutro/`, `data/presets/`,
`tools/tests/introoutro_*`, this file (+ `src/shared/introoutro.js`, new, pure helpers the shared level code needs).

## 1. Idea
The first 1.5 s of a playable decide whether the viewer taps. Unity's intro (follow the truck 3 s, glide back 1 s) shows
a road and an empty pad and hands over control after 4 s; its outro glides to a fixed point and pops the end card. Both are
kept as the **Unity original** preset (reference), and two new directions replace them by default:

| preset | intro (story, ≤ 1.5 s to control) | outro completed | outro timeout | end card |
|---|---|---|---|---|
| **A `wake` "Nhà máy sống dậy"** (DEFAULT) | Night-blue, dim close-up of the sleepy sawmill, floating "Zzz", caption "Zzz… xưởng gỗ ngủ quên!". At 0.4 s a *bonk*: camera punch, chop sound, logger hops, every sawmill pad squash-wakes, truck honks, sawdust burst, stamp "DẬY ĐI NÀO!" while the night tint lifts to daylight. The camera glides to the free sawmill under a spotlight with pulsing rings + hand; control at **1.3 s** (camera still easing), tutorial hand takes over. | Victory parade: white flash, camera on the honking truck, then pulls back to a golden-hour wide shot of the busy yard; confetti from both corners, coin rain, truck drives past, logger cheers (hops + spin), machines pulse; ribbon "BẠN ĐÃ LÀM ĐƯỢC!" + "Cả nhà máy chạy hết công suất!". | Dusk tint + vignette, slow push-in on the sawmill and the logger who dozes off again (Zzz callback), the parked truck beeps "Bíp… bíp?"; "Hết giờ — nhà máy còn chờ bạn!". | slides up over sun rays at 2.6 s (completed) / pops at 2.0 s (timeout); shows total earned |
| **B `race` "Đơn hàng gấp!"** (Rush) | A wooden order board drops "ĐƠN 600$ TRONG 60s!" (`{goal}`, `{time}` from the level) while the truck shakes and honks "BÍP BÍP!"; punchy whip cuts on a 3-2-1-CHẠY! countdown: logger (axe swing clip) → forklift (hop) → sawmill (pulse + sawdust) with speed lines and a camera kick per cut, then gameplay; control at **1.2 s**. | Scoreboard: flash, truck honks and drives off, confetti rain, burst "GIAO HÀNG XONG!", end card drops in with a bounce, 3 rating stars pop one by one, cash counts up. | Buzzer: camera shake + red vignette, ribbon "HẾT GIỜ!", the truck beeps "BÍP! BÍP! BÍP!", "Nhà máy còn chờ bạn!", 1–2 stars (by goal progress), cash counts up. | drop + stars (completed) / pop + stars (timeout) |
| `unity` "Unity gốc" | `PAIntroCamera`: follow truck Bot1 (`followTarget`) from `introStartPoint` with the captured offset for `introTime` 3 s at `introOrthographicSize` 20, cosine back to gameplay in `moveBackTime` 1 s; control at 4 s; not skippable. | `PAOutroCamera`: cosine to `outroPoint` (`view.camera.outro.point`, size 20) in `moveDuration` 1.2 s, hold `holdDuration` 1 s, end card (`PAEndCardAnimation` 0.65→1.3 overshoot 0.5 s) at 2.2 s. | `EndPlayable(Timeout)` → `CompleteOutro` at once: end card at 0 s, no camera move (RULES §6.3). | Unity pop |

Unity references (READ-ONLY): `Assets/Scripts/Playable/PAIntroCamera.cs` (introTime, moveBackTime, followTarget, cosine ease),
`PAOutroCamera.cs` (moveDuration, holdDuration, outroOrthographicSize, outroPoint), `PAEndCardAnimation.cs`, scene
`Map1_Long.unity` lines 18830-18860 (followTarget = Bot1 818947978, introTime 3, moveBackTime 1, introOrthographicSize 20,
moveDuration 1.2, holdDuration 1, outroOrthographicSize 20), `PATutorialStep.cs` (hand waits for the intro).

**Why A is the default:** it works for every goal kind and session length (B's order board needs a cash goal and a short
timer to be funny, so B is the Rush variant's preset), it reveals the whole factory once (the viewer learns the place), and
its last beat is a spotlight on the one button to tap. It hands over at 1.3 s. Templates: `lumbercity_default` base and
Builder → `wake`, Rush → `race` (variant patch `introOutro.active`), `unity_original` → `unity`.

## 2. Data (`level.introOutro`, merge-patch / variant aware)
`{ active: <presetId>, presets: { <id>: preset } }` — `normalizeLevel` fills `{active:'wake', presets:{}}`. Built-in presets
live in `data/presets/<id>.json` (registered by `src/runtime/sequence_presets.js`); a level preset with the same id is the
edited copy (copy-on-write in the editor) and wins; duplicates get new ids. Exports ship only the active preset, materialised
into the level (`shipIntroOutro`, `src/export/index.js`), so the ad needs no registry.

preset: `{name:{vi,en}, desc, look:{bg, icon}, intro:{handover, skippable, scenes:[block]}, outro:{scenes:[block]},
strings:{'endcard.title.completed':{vi,en}, 'endcard.title.timer':{vi,en}}}`.
block: `{id, track, kind, at, dur, when?('completed'|'timeout'|'any', outro), ...}`. Texts are `{vi, en}` (the ad's
`level.ui.lang` picks; tokens `{goal} {time} {cash} {earned} {orders}`).

| track | kinds (params) |
|---|---|
| camera | `shot` (target `yard|all|first|sawmill|logger|forklift|truck|slot|chain|a+b|<entity id>`, zoom, drift, minSize, margin, rect per orientation, blend, ease), `pose` (pose.portrait/landscape `{focus:[x,z], size}`), `point` (Unity `outro` / `introStart` point, size), `follow` (target, size, offsetFrom `introStart`), `gameplay` (ease), `shake` (amp, freq), `punch` (amp, dir) |
| text | `caption` (text, pos `top|center|bottom|target|[fx,fy]|{portrait,landscape}`, target, size px@390, color, stroke, bg `none|pill|board|burst|ribbon`, anim `pop|stamp|slide|drop|type|wobble|fade`, idle `pulse|wobble`, rot), `countdown` (from, go) |
| actor | `logger` (`hop|spin|cheer|clip` + clip/rate), `truck` (`honk|hop|driveBy` distance), `forklift`, `machine` (`pulse|wake`, target `all|unlocked|first`, stagger) |
| vfx | `confetti` (count ≤140, origin `corners|top|target`), `coinRain` (≤60, `scale` 0.5..4 = coin size, default 1), `sawdust` (≤40), `spotlight`, `vignette`, `tint` (color, blend, strength), `pointer` (rings + the HUD hand image on the first action), `zzz`, `stars` (`auto` = rating), `flash`, `speedlines` |
| sfx | `sfx` (event id from AUDIO_EVENTS → `level.audio` clip & volume, or `clip` from the catalog, volume) |
| control | `handover` (intro: control time; the sim's intro window ends here) |
| endcard | `endcard` (style `pop|slide|drop`, rays, cash `earned|cash`, countUp s) |

## 3. Runtime (`src/runtime/sequence*.js`)
- `sequence_core.js` (pure, node-tested): `prepare(preset, phase, {reason})`, `cameraAt` (each camera block blends from the
  pose of the chain at its start to its live target: hard cuts with blend 0), `cameraOffset` (shake/punch), `activeAt`,
  `firedBetween` (one-shots), `hasControl`, `introDone`, `endCardAt`, eases (DOTween names + Unity cosine).
- `sequence.js` `createSequence({root, hud, ui, audio, api})`: camera poses (framing = fit of the target's entity points
  in the current aspect inside a safe rect: portrait `[.04, (64+safeTop)/H, .96, .84]`, landscape `[.03, (50+safeTop)/H, .97,
  .80]` — above the dispatch button, below the HUD bar, zoom only for close-ups), actors (matrix deltas on world objects,
  restored when the block ends), overlays, captions (`sequence_text.js`, DOM, theme font via `familyFor`), sounds,
  end card style. Layers: `under` canvas (half resolution, between 3D and HUD: vignette/spotlight/sawdust never cover a
  button) and `over` (canvas ≤1.5x DPR + captions, above the HUD, pointer-events none); empty canvases are hidden.
- Determinism: everything drawn is a pure function of (presT or presT−doneAt, skip time, snapshot); particles are analytic
  (no state, no per-frame allocation, cap 220 per frame); sounds fire only on live frames (never on seek/fastForward).
- Control: `simLevelFor(level, preset)` makes the sim's intro window (`introTime + moveBackTime`) end at the handover, so
  the tutorial hand, `phase:'play'` and the bot start there. Taps are accepted during the intro anyway; a tap/press during
  the intro (while running) also **skips** it (recorded in the tap log as `__skip`, replayed by `seek`): camera back to
  gameplay in 0.35 s, active captions/effects fade in 0.22 s, later blocks never start.
- Outro: starts when the sim ends; `when` selects completed vs timeout; `endCard()` feeds createUI `ctx.endCard`.
  End card title: the UI tab's text (`level.ui.strings['endcard.title']`, see docs/UI.md §3). The preset's `endcard.*` strings stay in the data (readable, not used: `seq.strings()` skips them). CTA text = `level.ui.strings.cta`.
- Changes in `src/runtime/playable.js` (owner FX/FIDELITY; all marked `INTROOUTRO`): import; `uiStringsFor(level, seqStrings)`;
  `createSequence` after the audio; `createSim(seq.simLevel(level))` + `seq.reset()` in `newSim`; `cameraPose` asks the
  sequencer first (legacy code path when no preset resolves); guide camera waits while the intro plays; `updateHud` end card
  timing from the preset; `applyTap('__skip')`; pointerdown skip; `seq.update` after `fx.after`, `seq.draw` after the HUD;
  `setLevel`, `destroy`, `stats().seq`, `resetStats`; new `controls.runToEnd(maxS)`, `controls.presT`, `controls.outroT`,
  getters `seq`, `camera`. A level whose preset does not resolve (no registry, unknown id) keeps the old behaviour.

## 4. Editor ("Mở đầu & Kết", `src/app/introoutro/`)
Left: preset cards (thumbnail = look gradient + intro track bars) with Dùng / Nhân bản / Đổi tên / Đặt lại về mẫu (edited
built-in) / Xóa (own preset). Centre: the real playable (same `createPlayable` as the export) in a phone frame, Dọc/Ngang
toggle, "Xem trước Intro / Outro / cả hai", pause, step 0.1 s, scrub; the playhead is the phase time (seek = deterministic).
Bottom: timeline with tabs Mở đầu / Kết: hoàn thành / Kết: hết giờ, one row per track (overlapping blocks stack), drag a
block to retime (0.05 s snap), drag its right edge to resize, "+" per track = block palette; ruler click = scrub.
Right: inspector for the selected block (time, duration, ending, easing, target, zoom, texts vi/en, size, colours, background,
animation, position, actor action/clip, effect count/strength/colour/blend, sound event/clip/volume + "Nghe thử", end card
style/cash/count-up/rays) plus end card titles + CTA text; "Lấy camera xem trước" / "Lấy camera Cảnh" capture a pose (ground
focus + ortho size) for the current orientation; checks (preflight io.* codes) live. Every edit is a store commit (undo/redo,
variant patches, autosave); sliders coalesce per field; drags are one undo step; the preview re-runs after each change.

## 5. Export / preflight
Exports materialise the active preset into the shipped level (`shipIntroOutro`), sounds go through `level.audio` events
(already shipped clips). Preflight (`src/runtime/sequence_check.js`, appended by `src/export/preflight.js`):
`io.unknown_preset` (error), `io.no_handover` (error), `io.intro_too_long` (warn, > 3 s before control),
`io.outro_no_cta` (error, per ending), `io.unknown_kind`, `io.unknown_sfx`, `io.bad_time`, `io.text_overflow` (estimated
width per orientation), `io.text_outside` (measured caption rects, `opts.ioCaptions`), `io.fx_covers_buttons` (over-HUD effect
or caption still on screen > 0.3/0.6 s after the handover).

## 6. Tests and measurements (2026-10-20, this machine, headless Edge + SwiftShader, other agents running)
- `node tools/tests/introoutro_core_test.mjs` (node, 0.1 s): 11 groups — easing/keyframes, seek == play (pure in t), one-shot
  sounds fire once on the fixed clock, handover (sim `phase:'play'` + guided button at 1.3 s; a tap at 0.5 s accepted), skip,
  endings, presets (known kinds, unique ids, handover ≤ 1.5 s, end card for both endings), normalise/variants/export
  materialisation, preflight codes, bot determinism.
- `introoutro_runtime_test` (@browser): seek == play at 0.3/0.62/1.04/1.5/1.7 s for camera pose, ortho size, caption rects
  and overlay boxes (wake + race); canvas skip recorded + replayed by seek; button tap during the intro accepted; first guided
  tap by a real pointer accepted at **1.32 s (wake) / 1.22 s (race)**; sequencer particle peak 124 (wake) / 80 (race) of 220.
- `introoutro_export_test` (@browser, exported ad, iPhone 14 390x844 + 844x390 DPR 3, touch, network blocked: 0 requests,
  0 console errors): 8 runs (2 presets × 2 orientations × completed/timeout). First tap accepted at 1.32 / 1.22 s; completed
  ends at 39.64 s (base, bot) / 26.26 s (Rush), timeout at 14 s; outro captions of the right ending; CTA tap reaches
  `window.open` (store URL). Shipped level carries only the active preset. Export 1,811,106 B (base) / 1,810,994 B (Rush).
- Frame time: the sequencer's own work (update + draw) p95 **0.2–0.9 ms** per frame in every run. Whole `render()` p95 on
  this machine was 8–1,660 ms (SwiftShader software GL at DPR 3 while ~55 browser processes of other agents ran; the
  sequencer is not the cost: a comparable run with the Unity preset, which draws no overlay, measured p95 157–173 ms vs 219 ms for wake).
- `introoutro_editor_test` (@browser, built studio): 10/10 — pick race, drag a clip +30 px → `at` 0.2, edit caption vi+en,
  add pose + capture the preview camera (`focus [-79.12,-22.71]`, size 8.89), undo/redo, preview intro/timeout, save+reload,
  export → shipped level has the edits and the ad shows "SUPER RUSH …", 0 console errors.
- Evidence: `node tools/lane.mjs -- node tools/tests/introoutro_shots.mjs` → `data/_shots/io_<wake|race|unity>_<intro|completed|timeout>_<portrait|landscape>.png`
  (frame every 0.4 s; checks captions inside the screen, our layers never on top of a button, particles ≤ cap);
  `node tools/lane.mjs -- node tools/tests/introoutro_videos.mjs` → `samples/video_io_wake.webm` 727,513 B,
  `video_io_race.webm` 750,395 B, `video_io_wake_timeout.webm` 641,038 B, `video_io_race_timeout.webm` 725,245 B (8 s each,
  25 fps stepped clock) + frames decoded back from the webm in `data/_shots/io_video_io_*.png`; export frames
  `data/_shots/io_export_*.png`; editor `data/_shots/io_editor.png`.
- Size: runtime code added (esbuild minify per module): sequence 15,730 B, sequence_core 4,549, sequence_vfx 6,349,
  sequence_text 4,766, shared/introoutro 1,774 = **33,168 B (15,372 B deflated)**; the shipped level grows by the active preset
  (+2,652 B base64 container for wake, +2,540 B for race). `sequence_check.js` (4.6 KB) and the preset registry are
  studio/export only.

## 7. Edits outside the owned dirs (small, marked INTROOUTRO)
`src/shared/level.js` (normalizeIntroOutro, 2 lines), `src/runtime/playable.js` (§3), `src/export/index.js` (shipIntroOutro,
3 lines), `src/export/preflight.js` (checkIntroOutro, 3 lines), `src/app/build_plugins.mjs` + `src/app/_stubs_v2/introoutro.js`
+ `src/app/v2.js` (2) + `src/app/shell.jsx` (2) + `src/app/store.js` (workspace id) + `src/app/i18n_v2.js` (`ws.introoutro`) +
`src/app/icons.jsx` (`film`): the tab mount; `data/templates/build.mjs` (Rush → race, Unity template → unity; templates
regenerated); `tools/tests/export_test.mjs` (the page level now includes the materialised preset).

## 8. Requests / notes
- R1 (UI): the landscape end card does not wrap a long title (the text column grows off screen); preset titles are kept short.
  A `ctx.endCard.style` hook (slide/drop of the panel) would be cleaner than our `position:relative; top` on `.lcui-endp`.
- R2 (GAMEPLAY/SHELL): `pacingReport` / Timeline use `view.camera.intro` (4 s) for the intro; the ad now hands over at the
  preset's handover (`simLevelFor`). Use `simLevelFor(level, resolvePreset(level))` there for identical numbers.
- R3 (AUDIO): `audio.trigger(eventId)` has no volume; sequence sounds use `playClip(eventClip, {volume})` when the clip is
  loaded. A `clip` picked in the editor ships only if an enabled event uses it (`usedClips`); otherwise it is silent.
- The gameplay camera guide (FX) eases only on live frames, so seek after the intro can differ in pan (not ours).

## 9. Preset "Vui nhộn 2" / "Fun 2" (`fun2`, airport)
- Dữ liệu `data/presets/fun2.json` (`fx.kind = 'fun2'`), mở đầu giống `fun` (gọi `expandFun`); `fun` giữ nguyên (sha256 expansion `7468332a5fb024a2` trước và sau). Chọn ở tab "Mở đầu & Kết" cùng dropdown/danh sách preset với "Vui nhộn".
- Kết (`outroFun2` trong `src/shared/outrofx.js`), hoàn thành: 0-0,3 s camera chúi (zoom 1,12, nghiêng -3°, yaw -5°) + flash; 0,3-1,6 s bay nảy (`outBack`) tới pose `layout.camera.outro.point` (pos/rot/fov của PAOutroCamera, mỗi map một bộ); 1,5 s zoom nhấn (fov x0,86, nghiêng -2,5°) rồi lắc +1,6°, về pose lúc 2,3-3,0 s; banner chữ nhảy (`letters`) từ 0,35 s; tia nắng 0,2 s, pháo giấy 0,3 s, sao 0,5 s và 1,45 s, pháo hoa 0,9 s, mưa tiền 1,0 s, lấp lánh 0,8 s, vòng sóng + flash lúc camera tới (1,45 s); end card `fun` lúc 3,4 s. Hết giờ: bay mượt 1,6 s, vòng sóng, lấp lánh, chữ squash, end card 3,4 s.
- PAOutroCamera hide/show: pipeline `airport_layout.mjs` ghi `camera.outro.{hideOnReveal, showOnReveal, hideDuringOutro}` (`{name, path, node, active}`; `node` = id trong scene graph của map, null nếu graph không có). Khối mới `actor/reveal {hide:[nodeId], show:[nodeId]}` chạy lúc camera tới (Unity `Reveal()`); `sequence_play.applyReveal` đặt `Object3D.visible` thuần theo thời gian (seek == play) và trả lại khi outro hết/khởi động lại. View lộ `nodeObject(id)`. `hideDuringOutro` (Canvas/Slot, UI, Tut1) là HUD: end card đã tự ẩn, không làm.
- Map_01: `data/airport_layout.json` chỉ được vá thêm 3 key trên (không chạy lại pipeline); 5 object đều `node: null` (scene graph Map_01 cũ không có Map_3/Trash, AirLine (1), Canvas/*) nên outro Map_01 không ẩn/hiện gì. Map_02: `PreBuildObject` (B5) ẩn, `UnlockObject` (B5) hiện.
- Test: `tools/tests/introoutro_fun2_test.mjs` (node), `tools/tests/introoutro_fun2_shots.mjs` (@browser, ảnh `data/_shots/fun2_<map1|map2>_<t>.png`).

## 10. Preset "Vui nhộn 3 – Toàn cảnh" / "Fun 3 – Overview" (`fun3`, airport)
- `data/presets/fun3.json` (`fx.kind = 'fun3'`, `outroFun3` in `src/shared/outrofx.js`); mở đầu giống `fun`; `fun`/`fun2` không đổi (sha expansion fun `7468332a5fb024a2`). Chọn ở dropdown preset cùng fun/fun2.
- Kết hoàn thành (ctaDelay 2,4 s, tổng 4,3 s): 0-0,3 s camera chúi (zoom 1,1, nghiêng -2,5°) + flash; 0,3-2,1 s lùi/bay cao nảy (`outBack`) ra TOÀN CẢNH (block camera `frame:'all'`, yaw -15°); 2,1-4,5 s xoay chậm (yaw -15° -> +15°, `inOutSine`); banner chữ nhảy từ 0,35 s; tia nắng 0,15 s, sao 0,4 s + 2,3 s, pháo giấy 0,25 s + 2,5 s, pháo hoa 0,8 s, mưa tiền giấy 0,9 s, lấp lánh 0,7 s, flash + vòng sóng lúc tới (1,9 s), `beat` (viền sáng nhấp theo nhịp 0,5 s đổi màu) từ 1,9 s; end card `fun` lúc 4,5 s. Hết giờ: bay mượt tới toàn cảnh + xoay nhẹ, vòng sóng, lấp lánh.
- Khung toàn cảnh: `sequence_play.js fitPose` chiếu mọi điểm mặt đất của `level.layout` (slots, gates, layout.points có y<30) qua camera ở yaw đó, chọn zoom (0,15..1,2) + dịch camera sao cho vừa khung với lề 30%, chừa chỗ banner phía trên. Mỗi map tự có khung. Chưa có kind actor máy bay/worker vẫy cho airport (không làm).
- Test: `introoutro_fun3_test.mjs` (node), `introoutro_fun3_shots.mjs` (@browser; ảnh `data/_shots/fun3_<map1|map2>_<t>.png`; kiểm cả 8 điểm slot/gate trong màn hình tại 2,1 và 3,7 s).

## 11. Camera lia tới nút mở cổng (Gate cam)
- `sequence_play.js` (`gateCamTarget`, tái dùng `tutorialPan` của camera-tới-bàn-tay, thêm tham số `centre`): khi nút `unlock.1` của cổng kế tiếp được phép hiện (cổng trước đã mở, đủ tiền `canUnlock`, và `unlockShow` của luật hướng dẫn cho phép hoặc null) thì camera lia tới giữa màn hình cổng đó, giữ `hold` giây sim (mặc định 1,75), rồi lia về camera chơi. Một lần mỗi lần nút hiện (khóa theo chỉ số cổng; nút biến mất rồi hiện lại = lần mới). Không chạy: ô đỗ, intro (chờ hết intro), outro/end card, khi bước hướng dẫn đang lia tới đúng cổng đó, khi người chơi đang kéo (kéo > 8 px hủy và giữ nguyên camera), khi tắt. Seek dựng lại lớp nên chạy lại tất định từ lúc nút hiện (không có zoom).
- Cài đặt (theo project, `level.tutorial.gateCam` mặc định bật, `gateCamHold`): tab "Hướng dẫn" > "Lia camera tới nút mở cổng" + "Giữ camera ở cổng (giây)" (VI/EN). Cùng code Studio/Xem thử/Chơi thử/export, Map_01 và Map_02.
- Test: `tools/tests/gate_cam_test.mjs` (@browser).
