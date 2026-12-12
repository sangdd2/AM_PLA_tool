# AUDIO: Map_1 airport (Map4.unity) sounds, event catalog, conversion

Owner: UI/AUDIO/FX. Unity is read-only. (The LumberCity version of this doc is in the reference studio; its event table lives on in
`src/shared/audio.js` until R1 below is done.)

```
node pipeline/audio/convert_audio.mjs   # Assets/SFX -> data/audio/*.mp3, index.json, embedded.json, catalog.json
node pipeline/audio/catalog.mjs --check # re-measure, verify embedded bytes == files, exit 1 if catalog.json is stale
```

## 1. What Map4 actually plays

Map4.unity has exactly two AudioSources, both on the GameObject `BGM`:
- `BGM Countryside.mp3`, volume 0.5, loop, playOnAwake;
- `sfx_cash fly.mp3`, volume 1 = `PAMoneyWalletUI.coinFlySound`, played `SoundDelay` 0.85 s after `PAGateController.PlaneCollected`
  (the counter rolls at `CountDelay` 1.3 s).

`PAGateUIBridge.gates[i].unlockSound` exists but is None for all 4 gates; no other Map4Flow script plays sound. The other files in `Assets/SFX`
(tap, takeoff, landing, unlock slot, upgrade x2, sad bubble) are mapped to the airport events below as reuse (`unity.wired: false` in the catalog),
so the ad is not silent where Unity is. Fuel pouring and boarding have no clip in the project: those events are off by default (gaps, §4).

## 2. Conversion

No ffmpeg on this machine. `convert_audio.mjs` decodes and resamples in Chrome (`OfflineAudioContext`, via playwright-core + /usr/bin/google-chrome),
downmixes to mono, trims silence (-48 dBFS, 5 ms pre-roll, 20 ms tail), caps each clip at `maxSec`, fades in 3 ms / out 15 ms (80 ms when capped),
scales down only if the peak would clip, and encodes CBR MP3 with the vendored lamejs 1.2.1 (`pipeline/audio/vendor/lame.min.js`, LGPL-3.0, build tool
only, never shipped). Every output is decoded once more in Chrome (`decodedDuration`). No loudness normalisation: the Unity levels are kept
(`volume` = Unity AudioSource volume or a proposed one for reused clips).

BGM: the 113.6 s track becomes a 9.6 s loop: the cut length (0.8-1.0 x 12 s) is chosen where the 20 ms RMS envelope of the 2 s after the cut best matches
the first 2 s, then the 0.4 s after the cut is blended into the head with an equal-power crossfade. lamejs writes no gapless tag, so decoders keep
1105 samples of priming: play the loop with `source.loopStart = 0.0501`, `loopEnd = 9.6501` (in `index.json` / `catalog.json`).

## 3. Size table (mono, 22,050 Hz; SFX 40 kbps, BGM 32 kbps)

| id | Unity file (Assets/SFX) | source B | source s | out B | out s | trim (s) | volume |
|---|---|---|---|---|---|---|---|
| cash | sfx_cash fly.mp3 | 24,715 | 1.541 | 7,184 | 1.365 | 0.04-1.40 | 1 |
| tap | sfx_button tap.mp3 | 1,727 | 0.105 | 653 | 0.059 | 0.04-0.10 | 1 |
| takeoff | sfx_takeoff.mp3 (stereo) | 11,340 | 0.705 | 3,396 | 0.614 | 0.08-0.69 | 0.9 |
| landing | sfx_landing.mp3 (stereo, peak 0.08: quiet) | 9,669 | 0.601 | 2,743 | 0.487 | 0.03-0.51 | 0.8 |
| unlock | sfx_Unlock Slot.mp3 | 16,356 | 1.019 | 3,918 | 0.714 | 0.07-0.79 | 1 |
| upgrade | sfx_Upgrade Building 2.mp3 | 38,090 | 2.377 | 11,624 | 2.268 | 0.06-2.33 | 1 |
| upgrade_short | sfx_Upgrade Building.mp3 | 13,012 | 0.810 | 4,179 | 0.760 | 0.03-0.79 | 0.8 |
| sad | sfx_sad_bubble_chat.mp3 | 7,579 | 0.470 | 1,959 | 0.320 | 0.07-0.39 | 0.8 |
| bgm | BGM Countryside.mp3 (stereo) | 1,818,178 | 113.633 | 38,661 | 9.600 | loop 0-9.6 | 0.5 |
| **total** | | 1,940,666 | | **74,317** | | | budget 150,000 |

SFX 35,656 B, music 38,661 B. In an ad as base64: about 99 KB (`embedded.json` 99,613 B).

## 4. Event catalog (`data/audio/catalog.json` `events`, same shape as `src/shared/audio.js` AUDIO_EVENTS)

| event (= FX trigger, docs/FX_PLAN.md) | clip | vol | default | Unity |
|---|---|---|---|---|
| bgm | bgm (loop) | 0.5 | on | wired: AudioSource "BGM" |
| ui_tap (plane_dispatch, unlock_open, ui.tap) | tap | 0.8 | on | reuse |
| plane_spawn | landing | 0.6 | on, cooldown 0.6, pitch ±6% | reuse |
| plane_park | tap | 0.4 | **off** | no sound in Unity |
| no_slot (plane_emoji) | sad | 0.7 | on, cooldown 1 s | reuse |
| fuel_start | - | | **off: gap, no fuel clip** | - |
| fuel_done | upgrade_short | 0.5 | on | reuse |
| board_start | - | | **off: gap, no boarding clip** | - |
| board_done | tap | 0.6 | on | reuse |
| takeoff | takeoff | 0.8 | on, cooldown 0.3 | reuse |
| cash_spawn | - | | off (Unity plays only the fly sound) | - |
| cash_collect | cash | 1 | on, delay 0.85 s | wired: PAMoneyWalletUI.coinFlySound |
| unlock | unlock | 1 | on | PAGateUIBridge.unlockSound field (None in Map4) |
| goal | upgrade | 0.9 | on | reuse |
| end | upgrade | 0.8 | on, delay 0.2 | reuse (Unity end card is silent) |
| cta | tap | 1 | on | reuse |

Each event default: `{clip, volume, enabled, loop, cooldown, pitchJitter, delay}`. Clips list the events that use them (`clips[].events`).

## 4b. Runtime (FXAUDIO wave 2)
- `src/shared/audio.js` reads the event table from `catalog.json` `events` (rows with `triggers` = airport sim event types; `bgm` is the
  music bus). `CLIP_LOOPS` / `bakedLoop(clip, decodedDuration)` expose the catalog loop points.
- `src/runtime/audio.js`: a baked loop (decoded length within 10 ms of the catalog's `decodedDuration`) plays the shipped buffer with
  `source.loopStart = 0.0501`, `loopEnd = 9.6501` and keeps its tail (no 30 ms edge fade, no second 0.4 s crossfade). A clip
  re-encoded by the Audio Lab has another length and falls back to the old runtime crossfade. The music log entry carries
  `loopStart/loopEnd`.
- Gesture rule unchanged: the AudioContext is created / resumed on the first pointerdown / touchend / keydown / click, in the
  Studio Preview and in the exported ad (checked by `tools/tests/fx_live_test.mjs`: first tap -> bgm on the loop points, sim
  events play their clips).
- `tools/tests/audio_catalog_test.mjs`: every trigger is an `AIRPORT_EVENTS` type or a UI trigger (`start`, `ui.tap`, `unlock_open`,
  `cta`), the loop points sit inside the file, and a 60 s bot run fires every enabled sim-triggered row.

## 5. Not verified
- Nothing was listened to by a human; checks are decode success, durations, peak/RMS (index.json) and byte equality.
- The BGM seam was not rendered across several loops; the choice is envelope-based, not beat-based.
- Mono downmix of the 3 stereo sources was not checked for phase cancellation by ear (RMS after downmix is in index.json).

## 6. Requests
- R1 (done: SHELL switched the table, FXAUDIO added the loop points, §4b) (runtime audio owner, `src/shared/audio.js` / `src/runtime/audio.js`): replace the LumberCity `AUDIO_EVENTS` with `catalog.json` `events`
  (ids above), read `embedded.json` schema `thomoc.audio/1`, and loop the BGM with `loopStart/loopEnd` from the catalog.
- R2 (done, §4b) (tests owner): `tools/tests/audio_catalog_test.mjs` still checks LumberCity events/clip ids; point it at `catalog.json.events`
  (`buildCatalog()` is still exported by `pipeline/audio/catalog.mjs`).
- R3 (user / sound designer): a fuel-pour loop and a boarding "pop" clip would close the two gaps; drop them in Assets/SFX and add a row to `SOUNDS`.

## 14. Tải âm thanh lên (port từ LumberCityStudio, 2026-12-12)
- Audio Lab: nút "Tải lên" (thư viện), biểu tượng tải lên cạnh nhạc nền và cạnh từng sự kiện. Chọn file (wav/mp3/ogg/m4a/aac/flac/webm/opus, tối đa 10 MB, 180 s) -> hộp thoại giải mã, nén sang MP3 chuẩn Luna (SFX 128 kb/s, nhạc 64 kb/s, mono; có A/B nghe thử) -> "Áp dụng" lưu vào `level.audioUploads["up_<slug>"] = {mime, b64, meta}` (theo biến thể, một bước undo) và gán cho sự kiện/BGM nếu mở từ đó. Xoá clip: sự kiện dùng nó về clip mặc định.
- Code: `src/shared/audio_upload.js` (id, `uploadsOf`, `stripUploads`, `LUNA_MP3`), `src/app/audio_lab/{convert.js (lamejs), upload.jsx}`, `edit.js` (`addUpload`/`removeUpload`), `studio_audio.js` (`clipMeta`, `clipIds(level)`), `audio_engine.js` (`withUploads`; `buildAudioAssets/prepareAudio/previewAssets` tự gộp clip tải lên). Export: `stripUploads` khỏi level nhúng, clip đi một lần trong audio bank; preflight cảnh báo `audio.upload_format` nếu không phải MP3 chuẩn Luna.
- Phụ thuộc mới: `@breezystack/lamejs` (đã thêm vào `package.json`; `package-lock.json` chưa cập nhật, chạy `npm install` khi có mạng).
- Test: `tools/tests/audio_upload_test.mjs` (node, 31 kiểm tra gồm export), `tools/_scratch/audio_up_smoke.mjs` (trình duyệt). `audio_upload_ui_test.mjs` được chép nguyên từ LumberCity, chưa chỉnh cho airport (dùng template/event của LumberCity).
