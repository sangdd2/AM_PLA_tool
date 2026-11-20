# FX_PLAN: WOW effects for the Map_1 airport (next wave)

Owner: UI/AUDIO/FX. Prototypes live in `src/runtime/fx_airport/` (three.js only, no textures, no new dependency; 45 KB source,
28,228 B minified / 10,928 B gzip without three). Each module exports `DEFAULTS` (studio params: value, min, max, step, vi/en label),
`BUDGET`, and `create(scene | container, opts) -> { update(dt[, camera]), dispose(), <trigger fn> }`.
Demo: `node src/runtime/fx_airport/demo_shots.mjs` (one deterministic frame per effect -> `data/_shots/fx_*.png`, exits 1 on page errors;
`--serve` prints a URL that loops all effects live).

## 1. Wiring contract (for the runtime owner)

```js
import * as FX from './fx_airport/index.js';
const fx = { coins: FX.coinBurst.create(scene, level.fx?.coinBurst), fuel: FX.fuelStream.create(scene, level.fx?.fuelStream), ... ,
             juice: FX.uiJuice.create(overlayDiv, level.fx?.uiJuice) };
// every frame: for (const f of Object.values(fx)) f.update(dt, camera); camera.position.add(fx.take.cameraOffset) (after the camera rig)
```
Studio: one section "Hiệu ứng / Effects" per module listing `DEFAULTS` (number -> slider with min/max/step, string '#rrggbb' -> colour, boolean ->
toggle), stored as `level.fx.<module>.<key>` (only changed keys). Re-create the module on change (cheap: < 1 ms).
Audio fires on the same event ids (`data/audio/catalog.json` events; docs/AUDIO.md §4).

## 2. Effects

| # | effect | trigger event(s) | module / call | studio params (non-dev) | budget | status |
|---|---|---|---|---|---|---|
| 1 | **Coin burst -> wallet**: 10 gold coins jump out of the plane in a disk, punch, then arc (InBack) into the HUD coin; sparkle on each landing; HUD coin bumps, number rolls, "+$600" floats up | `cash_spawn` (PAGateController.PlaneCollected) -> `cash_collect` (first coin lands) | `coinBurst.burst(planePos, {target: () => hudCoinWorld, onArrive})` + `uiJuice.bump / countTo / floatText` | Số xu, Bán kính bung, Độ nảy, Thời gian bung / bay, Chờ trước khi bay, Lệch nhịp, Cỡ xu, Tốc độ xoay, Lấp lánh, Màu xu; +$ màu / cỡ / thời gian, Độ nảy ví, Thời gian đếm số | 2 draws, 60 coins, 128 sparks | ready (`fx_coin_burst.png`) |
| 2 | **Fuel hose + gauge**: glossy stream grows from the pump to the tank with pulses running along it; a ring gauge over the plane fills red -> yellow -> green; on full it pops, sparkles green and the hose retracts | `fuel_start`, progress each frame (`gate.Progress`), `fuel_done` | `fuelStream.start(nozzle, tank, plane)`, `setProgress(p)`, `stop()` | Màu xăng, Tốc độ chảy, Số nhịp, Độ dày ống, Độ cong, Cỡ / độ cao đồng hồ, Nảy khi đầy | 3 draws, 2.2k tris, 64 sparks; one tube build per start | ready (`fx_fuel.png`) |
| 3 | **Take-off**: dust puffs under the wheels while rolling, white speed lines streaming past, two wing-tip contrails once airborne, camera kick that decays in 0.6 s | `takeoff` (PAPlaneController.CollectAndExit -> Leaving) | `takeoff.follow(plane)`; host adds `cameraOffset` | Thời gian, Bụi, Màu bụi, Vệt tốc độ, Độ dài vệt, Vệt khói, Sải cánh, Rung camera | 3 draws, 256 sprites, 40 lines | ready (`fx_takeoff.png`) |
| 4 | **Unlock reveal**: golden shockwave ring on the ground, light pillar, 60 confetti, sparkles, elastic scale pop of the new slot / gate | `unlock` (ParkingSlotUnlocked / GateUnlocked) | `unlockReveal.play(groundPos, object3D)` | Màu vòng sóng, Bán kính, Cột sáng, Độ cao cột, Số giấy pháo, Nảy vật thể, Thời gian | 4 draws, 96 sparks, 160 confetti | ready (`fx_unlock.png`) |
| 5 | **Passenger boarding hop**: coloured little passengers queue at the gate, hop one by one in a parabola with squash & stretch into the door, tiny sparkle each, last one = boarding done | `board_start` -> `board_done` (gate service finished) | `boardHop.board(queuePos, doorPos, {onDone})`; or only `hop()/squash()` on the game's own people | Số khách, Cách nhau, Thời gian nhảy, Độ cao nhảy, Cỡ người, Lấp lánh | 2 draws, 20 instances | ready (`fx_board.png`) |
| 6 | **Celebration**: confetti cannons from both lower corners + firework bursts in 4 palettes, in front of the camera | `goal` (short, 1.2 s), `end` (2.5 s, under the end card) | `celebration.play(camera)` | Thời gian, Pháo giấy hai góc, Giấy pháo / giây, Số pháo hoa, Khoảng cách | 2 draws, 160 confetti, 240 sparks | ready (`fx_celebration.png`) |
| 7 | **Idle tutorial pulse**: white ring pulsing under the hand when the player idles > 2 s; hand flip-book 0.3 s (Unity ImageTut1) | tutorial step active + idle timer | `uiJuice.pulse(x, y)` / `pulse(null)` | (ring colour fixed) idle delay: R1 | DOM only | ready (CSS) |
| 8 | **Plane arrives**: touchdown dust puff + 1 bounce (scale 1.08 -> 1) when it reaches its slot; waiting bubble pops in (OutBack 0.25 s) | `plane_spawn` (Entering), `plane_park` (Waiting) | `takeoff.follow` is not needed: `createSparks().emit(8, wheels, dust)` + `popScale(bubble, {from: 0.3})` | reuse #3 dust colour; Nảy bong bóng on/off | +1 draw | plan (uses core.js) |
| 9 | **Combo**: collects within 2 s of each other -> "x2!", "x3!" float text bigger and gold, coin count +2 per step (max 20) | consecutive `cash_collect` | `uiJuice.floatText(x, y, 'x' + n + '!', {color:'#ffd43b', size: 80})` | Cửa sổ combo (s), Thêm xu mỗi combo | DOM | plan |
| 10 | **Affordable glow**: when cash >= price, the unlock pin hops (UIPulse 1.15) and gets a soft gold ring; tap = price tag pops (OutBack) | wallet `CashChanged` >= cost | UI runtime anim `pulse` + `uiJuice.pulse` at the pin | on/off | DOM | plan (R2) |
| 11 | **End card in**: dim fades 0.3 s, logo zooms in, plane slides up, title pops, PLAY NOW pops then pulses (ButtonTween 1.15/0.4 s) with a shine sweep every 2 s; celebration #6 behind | `end` | studio-ui `anim.in` / `delay` already in `data/ui/map4.studio-ui.json`; shine = idle `shine` | per element in the UI editor | DOM | doc ready; shine = R2 |
| 12 | **Gauge on the plane bubble** (Unity InWork radial fill) | servicing | studio-ui `fillMethod: 'radial360'` (R1 in UI_ASSETS.md) | - | DOM | plan |

Sound per effect: see the event table in docs/AUDIO.md §4 (cash_collect = Unity coin fly sound at 0.85 s, unlock = Unlock Slot, takeoff = takeoff, ...).

## 3. Performance budget (whole wave)
- All effects active at once: <= 16 extra draw calls, <= 1,000 sprites/instances, 0 textures, 0 render targets, no post-processing.
- No allocation per frame in update() (pools: typed arrays + InstancedMesh); create() allocates once. Confetti/sparks pools wrap instead of growing.
- CPU: < 0.4 ms/frame on a mid phone for the worst case (celebration + coins); measured only in headless SwiftShader so far (renders fine, no timing).
- Shaders are tiny (no loops, no texture reads); points are soft discs in the fragment shader; depthWrite off, renderOrder 9-20.
- Bytes: +10.9 KB gzip in the ad (all modules); tree-shaking keeps only the imported ones.

## 4. Gaps / not done
- Effects were checked as single frames in a stand-in scene (box plane, cylinder pump); not yet in the real Map_1 scene or the export.
- `+$600` float text is a real-time CSS animation, so the deterministic coin shot does not always catch it.
- No colour-space-aware shader chunk: shader colours are stored as sRGB values (correct with the default sRGB output).

## 5. Requests
- R1 (runtime owner): wire `FX_EVENTS` (index.js) to the sim events above; expose `level.fx` params; give the tutorial an idle timer (default 2 s) for #7.
- R2 (UI runtime owner): idle `shine` sweep for the CTA and `pulse` + ring for affordable pins (#10, #11).
- R3 (studio shell owner): an "Effects" panel built from each module's `DEFAULTS` (generic: number/colour/boolean) with a "Play" button per effect.
