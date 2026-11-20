# RUNTIME / FX: src/runtime (owner FX)

Owner (CONTRACTS_V2 §7 FX row): `src/runtime/` except FIDELITY's `world.js`, `assets.js`, `colors.js`, `lighting.js`
(docs/FIDELITY.md); `pipeline/audio/`, `data/audio/`, `tools/tests/runtime_*`, `tools/tests/fixtures/runtime_*`, this file.
The world (scene graph, slots, actors) is FIDELITY's; FX runs on top of it through its public API only
(`getNodeObject`, `nodeInfo`, `pickables`, `truckAnchor`, `root`), never by editing world.js.

> FX2 (CONTRACTS_V4 wave 2): effect styles, vehicle personality, truck / unlock moments, 2D overlay, procedural cues:
> **docs/FX2.md** (`fx_style.js`, `fx_vehicles.js`, `fx_overlay.js`, `fx_cues.js`; the truck personality below moved to fx_vehicles.js).

## Files
| file | what |
|---|---|
| `playable.js` | `createPlayable`: sim loop, camera (intro/outro/guide/punch), HUD (src/ui createUI, UI §4 changes kept), input, `controls` |
| `fx.js` | FX orchestrator: trees, sawmill rhythm, unlock build, truck personality, landing puffs, punch |
| `fx_items.js` | item layer: every `snapshot.items` log/plank as its own instance, slot resolver, station counts |
| `fx_particles.js` | one `THREE.Points` draw call, CPU particles, hard cap; 3 pooled ground rings |
| `fx_coins.js` | DOM cash burst (PAMoneyWalletUI timing) |
| `fx_common.js` | eases (DOTween names), hash, Unity->three, `juiceOf(level)` + `FX_DEFAULTS` |
| `audio.js` | WebAudio (gesture unlock, per-event sounds, ducking, rate limit, mute, never throws) |
| `input.js` | gesture tracker (drag never taps) |

## API
`createPlayable({container, level, bank, env, options})`, options as V1 plus `{seed, orientation, autoplayBot, audio
(true|false, default true), audioAssets ({sounds:{id:{mime,b64}}, volumes} = data/audio/embedded.json), muted, theme,
themes, uiAssets, onCta, onEnd}`. Returns `{start, pause, resume, restart, setLevel, setOrientation, screenshot, destroy,
fastForward, controls, setDebugView, setTheme, ui, audio, fx, game}`.
- `fastForward(s)`: exactly `round(s/DT)` fixed steps (bot included), then one render with the HUD in instant mode (no
  popups, transient particles cleared). After the session ends the sim keeps stepping 3 s so flying items/coins land;
  `advanced` counts sim time up to the end only. Returns `{t0, t, advanced, done, reason}`.

### Controls (CONTRACTS_V2 §3; SHELL Preview/Timeline)
| call | exact semantics |
|---|---|
| `pause()` / `resume()` | stop / start the rAF loop (audio context suspended / resumed). Sim state untouched. |
| `restart()` | new sim (same seed, same bot setting), clears events, taps, FX; starts the loop (V1 behaviour). |
| `setSpeed(n)` | real-time multiplier 0.05..16 for the loop (`acc += dt*n`, at most 0.25 s*n of steps per frame). Returns n. Fixed steps stay 0.02 s, so results do not depend on speed. |
| `step(dt=0.02)` | advance exactly `max(1, round(dt/DT))` steps (bot included), render one frame; running/paused unchanged. Returns `{t, step}`. |
| `seek(t)` | deterministic re-simulation from t=0 (new sim, same seed/bot) to step `round(t/DT)`, replaying recorded player taps at the step index they happened; renders once (instant HUD); keeps the running state. Recorded taps after t are KEPT (seeking forward again replays them) until the player taps live, which drops every recorded tap after that step (a new future). Returns `{t, step, taps, done}`. |
| `getEvents()` | copy of every sim event since the start/last restart/seek, in order (`{t, type, ...}`, capped at 20 000). After `seek(t)` it holds exactly the events of 0..t. |
| `onEvent(fn)` | `fn(ev, {replay})` for every sim event as it is drained, including events re-simulated by `seek` (`replay: true`), `step` and `fastForward`. Returns an unsubscribe function. Listener errors are swallowed. |
| `getTaps()` | recorded player taps `[{n, id, t}]` (bot taps are not recorded: the bot is deterministic). |
| `setMuted(b)`, `muted` | audio mute (master gain). |
| `stats()` | `{frames, avgMs, p95Ms, maxMs (render() wall time), fx:{flying, settling, lane, drawn, particles, particlePeak, particleCap, particlesDropped, builds}, coins, audio:state, drawCalls}`; `resetStats()`. |
| `t`, `speed`, `running` | getters |

## Items -> visuals (fx_items.js)
- Every `snapshot.items` entry of kind log/plank is its own instance (InstancedMesh per kind, cap 96, geometry/material
  cloned from the scene's own log / plank slot meshes). Flying: `pos = lerp(from, to, ease(u)) + up*4*height*u*(1-u)`
  (PAJumpAnimation), `u = (t - t0)/dur` on the SIM clock, ease/height/spin from the item (`arc`) or `level.juice`, rotation
  slerps from the source slot to the destination slot. `from` = where the item was drawn last (its slot), else the fallen
  trunk (tree logs), else the sim point; `to` = the destination slot's live world pose (trucks/forklifts may move).
- Landed items are drawn by the WORLD's slot objects (`Wood (n)` nodes, showCount). FX passes world.update a visual
  snapshot whose station counts (`sourceStorage.count`, `machines[].inputCount/outputCount`, `logger.carrying`,
  `forklifts[].carrying`, `trucks[].cargo`) are computed from the landed items themselves. With `landSquash > 0` an item is
  drawn by FX for `juice.fx.settle` s (damped squash y-down/xz-out) and left out of its station count meanwhile.
  Items resting on the saw lane (no slot object) are drawn by FX. Slot order = world.js logSlots (stackVisuals order, else
  bottom layer first); slot indices in the sim are always contiguous (measured over the full bot run).
- Removed counters not backed by items: world.js's machine progress bar + glow group is hidden every frame in play.
- Tree (PATreeController): chop impact every 1.0 s chop loop, at 0.5 s into it (was 0.9 s; FINAL: updated per docs/LOGGER.md) (4 deg, 0.22 s shake around the axis perpendicular to the
  logger, wood chips, `fx.chop` -> sound); fall 85 deg ease-in (p^2) toward Unity local +z, dust on impact; the trunk stays
  down for the harvest window `(n-1)*stagger + duration + 0.05` while the logs hop from positions along the trunk into
  the logger's carry slots (logger state `collecting`); stump while regrowing; standing visual pops 0.2 -> 1 (OutBack)
  after 70 %.

## Juice (fx.js), all from `level.juice` (GAMEPLAY schema) + `level.juice.fx` (FX-only, optional)
- Sawmill: per sawed log (`machine.log`) squash/shake pulse 0.28 s + sawdust burst; sawdust puff every 0.14 s while
  working; blades/rollers spin (world). Landing puffs at pile/input/output.
- Cash: DOM coins (above the canvas, BELOW the HUD) = the sim's cash items (`juice.cashBurst.count`, capped by
  `fx.maxCoins` 28), Unity timeline scaled to `dur`: explode 0.35 (scatter radius `spread`, up arc `jump`, Unity px x
  min(W,H)/900), punch 0.2, hold 0.15, fly 0.55 (InBack) to the money pill icon. Coin image = the money pill's icon.
  Money count-up = `snapshot.cashDisplay` (rises as each coin lands), clamped at 0.
- Unlock build (`unlock` event): drop from `unlockBuild.dropHeight` (ease-in fall to 60 %, squash settle) or, with drop 0
  (Unity), scale 0.2 -> 1 OutBack over `unlockBuild.duration`; sparkle burst always (Unity upgradeVfx), dust ring + 12 dust
  puffs when `unlockBuild.dust`; `fx.build` -> chime; screen punch when `camera.punch > 0`.
- Trucks: spring suspension (k 140, c 9) excited by road bumps and a thunk per plank landing on the bed, roll on turns
  (yaw rate x speed, max 0.07 rad), pitch on acceleration (max 0.05), exhaust puffs every 0.16 s while moving + burst on
  dispatch, from the rear of the truck's bounding box.
- Camera guide (`camera.guide`): targets guided button > truck ready to collect > affordable unlock; moves only when the
  target is outside the central 60 % of the width, only after `fx.guideDelay` 1.6 s without touch, never during a drag,
  intro, outro or debug view; eases with `fx.guideSpeed` 2.2/s, clamped to `view.camera.drag.minX..maxX`, stops once centred.
- Screen punch: decaying offset in the camera plane, 0.45 s, amplitude `punch * 0.03 * orthoSize` (unlock) and x0.6 on
  `cash.gain >= fx.punchMinCash` ($50).
- `juice.fx` keys (defaults in `fx_common.js FX_DEFAULTS`): `enabled` (false = no particles/shakes/truck motion/guide/punch;
  items and coins still move), `particles`, `maxParticles` 160, `sawdust`, `exhaust`, `truckMotion`, `treeFall`,
  `machineShake`, `sparkle`, `coins`, `maxCoins` 28, `settle` 0.22, `guideDelay`, `guideSpeed`, `punchMinCash`.
- Readability: particles are in the 3D canvas and coins are below the HUD layer, so nothing covers a button (tested with
  `elementFromPoint` on every visible button during the burst and after an unlock); nothing blocks input or delays the
  first tap (the guide never moves when the target is on screen; at t = 4 s the guided sawmill is).

## Audio
> V3: superseded by **docs/AUDIO.md** (owner AUDIO): level.audio event table, gesture-only AudioContext, sustain/delay/
> distance, Audio Lab, export of referenced clips only. The V2 notes below are kept for history.

- `pipeline/audio/convert_audio.mjs` -> `data/audio/<id>.(mp3|ogg)`, `index.json` (per-file bytes, durations, channels,
  bitrate, role, Unity volume) and `embedded.json` (base64 for `options.audioAssets`). ffmpeg is NOT installed here
  (checked): fallback = MP3 cut on frame boundaries (tags and Xing/Info frame dropped), OGG copied; no re-encode, so no
  mono downmix (`takeoff` and `bgm` stay stereo). With ffmpeg the same script writes mono 22.05 kHz MP3 48k/32k.
- Measured: 12 files, 249,832 B (budget 250,000): SFX 177,943 B (11 files), BGM loop 71,889 B (first 4.49 s of the
  113.6 s, 128 kbps stereo; optional, `--no-bgm` drops it). embedded.json 333,814 B (base64).
- `audio.js`: context created + resumed on the first pointerdown or `start()` (the ad's tap-to-play); decode errors,
  missing AudioContext or blocked autoplay only make it silent (`state().errors`). Master/sfx/music gains from
  `juice.audio`; music ducks to 40 % for ~1.1 s under cash/unlock; per-sound minimum gap (drop 70 ms, chop 120 ms, cash
  250 ms, ...) and 10 voices max; 10 ms fade-in / 30 ms fade-out on every decoded clip; 0.4 s equal-power loop crossfade on
  the music. Mapping: `fx.chop` chop; `item.land` at pile/forklift/input drop, at output/truck drop (rate 1.15);
  `machine.start` saw; `cash.gain` cash; `unlock` upgrade (sawmill) / barrier (slot) / unlock_slot (other); `fx.build`
  unlock_building; `truck.dispatched`, `order.collected` takeoff; `truck.parked` truck_move; UI taps click.

## Tests (measured 2026-10-19, headless Edge, SwiftShader software GL)
- `node tools/lane.mjs -- node tools/tests/runtime_play_test.mjs`: 22/22. Edge chip at the first guided unlock (t 4.1 s,
  unlock.2, chip 79 px inside the canvas); items conserve visually (37 samples, 12 stations, 0 mismatches); Unity-faithful
  bot run ends `completed` at 104.82 s (earned 420, 20 orders); seek determinism (bot: digests equal at 20 s and 30 s after
  seek 12.5 -> 30 -> 20; player taps at steps 230/280 replayed, digest equal at 20 s); getEvents 168 events at 20 s before
  and after seek; audio: 12/12 decoded, 0 errors, plays on events, mute; 0 console errors. Live loop: p95 9.6-13.3 ms per
  render, avg 17-32 ms incl. one 350-710 ms shader-compile frame; 362 draw calls (scene graph); particle peak 43-45 of 160.
- `node tools/lane.mjs -- node tools/tests/runtime_fx_test.mjs`: 11/11, filmstrips `data/_shots/fx_{logjump,logpile,planks,
  cash,unlock}.png` (+ frames `fx_<name>_NN.png`, `fx_unlock_full.png`, `fx_guide_after.png`): every flying log drawn
  individually; squash keeps pile == landed (1 world slot + 1 settling = 2); sawdust while sawing; up to 28 coins = cash
  items; coins below the HUD and every button clear; UI's own coins hidden; unlock dust under the cap; guide brings the
  off-screen guided sawmill back ~1 s after the 1.6 s wait; `fx.enabled=false` -> 0 particles, items still fly.
- `runtime_edit_test`: ok (framing now from the scene graph the world builds, FIDELITY R4). `runtime_input_test`: ok.
- Code size (esbuild minify, per module): fx 10.2 KB, fx_items 7.1, audio 4.6, fx_particles 3.4, fx_coins 2.3,
  fx_common 1.4; playable 13.7 KB (was 9.1). FX total ~33.5 KB; audio data 249.8 KB raw if BUILD embeds it.

## R-notes
- R1 (UI): read `snapshot.cashDisplay` for the money count-up and skip `coinBurst` when `ctx.fxCoins` is true (passed
  now). Until then playable.js overwrites the money pill's `.lcui-tx` text after `ui.update` and hides `.lcui-coin` via a
  scoped style (`[data-lcfx-coins]`). Optional: a mute button in the HUD calling `playable.controls.setMuted`.
- R2 (FIDELITY): please expose `world.slotsOf(kind, id) -> Object3D[]` (same lists as showCount; FX uses it when present,
  else replicates logSlots via nodeInfo) and an option to not build the machine progress bar in play (FX hides it by
  structure match). FX overrides tree matrices/visibility (fall, harvest, regrow), machine matrices (shake/build), truck
  matrices (suspension) after `world.update` every frame.
- R3 (GAMEPLAY): add the `juice.fx` keys above to the schema (optional, visual); consider `landSquash` 0.2 in the tuned
  template (Unity 0 = no squash). `cashDisplay` goes negative when an unlock is bought while coins fly (tuned bot: -100 at
  10.2 s) so the shown money stays 0 through that burst; a display that never dips below the post-purchase cash would read
  better.
- R4 (BUILD): exports should pass `options.audioAssets` (data/audio/embedded.json, or only the used ids) and leave
  `audio` on; size table in `data/audio/index.json`. Without ffmpeg four files stay OGG Vorbis (chop, drop, saw,
  truck_move: 57 KB), which older iOS Safari cannot decode (they are then silent, no error); re-run the pipeline where
  ffmpeg exists to get all-MP3 mono.
- R5 (SHELL): `controls` is live; `seek` keeps the tap log for scrubbing, `onEvent` also delivers replayed events
  (`{replay:true}`) so the Timeline can rebuild from `getEvents()` after a seek.
