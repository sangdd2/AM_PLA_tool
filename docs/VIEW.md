# VIEW / RUNTIME of the airport (wave 2)

Owner: VIEW. Files: `src/games/airport/view*.js`, `world*.js`, `src/ui/**`, `src/runtime/**` except `fx_airport/`, `audio*`,
`sequence*`; tests `tools/tests/airport_view*_test.mjs`, `ui_render_test.mjs`, `ui_runtime_test.mjs`.

## 1. FX hook (for FXAUDIO) — stable contract
`src/games/airport/view.js` `createAirportView` holds `let fx = attachAirportFx(fxHost, level);` right after `fxHost`, with
`import { attachAirportFx } from '../../runtime/fx_airport/attach.js';`. Both lines are asserted by
`tools/tests/fx_settings_test.mjs` (node, test:fast): a rewrite of view.js that drops them fails the suite (FX R3).
Coins (INTEGRATE): view passes `fxCoins` (= `fx.settings.on.coinBurst`), `coinTarget` (= `hudTarget('coin')`) and
`cashDisplay` (= `fx.walletCash(snap)`, sim cash minus the coins in flight) to `ui.update`; `view.walletCash(snap)` feeds the
sequence layer's doc money bar. `hudEl(key)` / `hudTarget(key)` return the first VISIBLE `[data-fx=key]` searched in the
container (the doc overlay is a sibling of root), then the src/ui money.

`fxHost` (built before `fx`, all getters are live):
| field | meaning |
|---|---|
| `scene`, `camera` (getter), `THREE` | three.js scene / camera of the view |
| `root`, `hud` | view root div / HUD overlay div (DOM effects go into `hud`, pointer-events none) |
| `plane(id)` | Object3D of the active plane with sim pool id `id` (or null) |
| `worker(gate)` | Object3D of the fuel attendant of gate index `gate` |
| `anchor(id)` | world Vector3 of `'truck.<planeId>'` (6 m above the plane), `'slot<i>'`, `'gate<i>'` |
| `unity([x,y,z])` | Unity point -> three Vector3 (z flipped) |
| `hudTarget('coin')` | centre `{x,y}` in px (relative to root) of the visible HUD cash coin (`[data-fx="coin"]`), for coin-fly targets |
| `hudEl('coin')` | that element (bump on landing) |
| `screenToWorld(x, y, dist)` | px of root -> world point `dist` m in front of the camera |

Calls the view makes on `fx` (every member optional except `onSimEvents`/`update`):
- `fx.onSimEvents(events, snap)` once per frame with the sim events drained since the last frame (docs/SIM.md events table),
  before the actors are posed for `snap`. On seek/fastForward events are `[]` (instant).
- `fx.update(dt, snap)` once per frame after actors + HUD are updated, before render. `dt` = sim seconds of that frame.
- `fx.cameraOffset` (Vector3, optional): added to the camera for the render only (shake), removed after.
- `fx.dispose()` on view destroy.

## 2. Actors (src/games/airport/view.js, view_worker.js)
- Planes: keyed by `seq` (pool ids are reused), pose = snapshot pos/yaw (sim does the Unity turn smoothing, reverse out of
  the slot and the take-off climb along `routesSampled.gateToExit`, y up to 98.5 m). View-only juice: bank into turns
  (yaw rate × 0.12, max 22°, none while reversing), pitch from the climb / descent slope (max 18°), propeller spin with
  speed, 0.35 s spawn pop. No smoothing on position (poses are final per frame).
- Fuel attendant (`createWorkerView`): `data/models/worker.glb` + its baked clips (`scene.extras.lcClips`, decoder ported
  from LumberCity's logger view), `AnimationMixer` per gate, clip = `gates[i].worker.anim` (Idle / Walking / Refueling),
  0.2 s cross-fade, rig scale 5.5 (Map4 MC_Worker). Walking rate = low-passed ground speed / (clip footSpeed × rig world
  scale), clamped 0.25..4 (no foot slide beyond the clip's own ~17 % stance slide; no foot IK). Facing = snapshot yaw.
  The scene's `Gas_Can` under each gate's static Worker (layout `fuelHose`) is shown only while `worker.hose`.
- Slots / gates: layout `lockedVisual` / `unlockedVisual` node ids toggled from `unlocked` (the editor scene shows both).
  The old red placeholder pads are gone.

## 3. World bubbles (src/ui/world_doc.js) and HUD
- `createWorldDoc({root, doc, assets, boost})` renders the `world` templates of `docOf(level)` (level.ui.doc = UI-tab edits,
  else `data/ui/map4.studio-ui.json`): `plane` (state from the element `state` text: ready = SlotP_mes, busy = SlotP_mes_Busy, servicing = InWork with
  `fillMethod: 'radial360'` bound to `progress`, collect = Done with `{reward|int}`, emoji = BillboardUI bubble) and
  `slot` / `gate` (`same: 'slot'`: affordable = the pulsing SlotP_UP2 pin, else the BuyP price tag with `tint #fee4d5`; Unity's
  two-step pin -> tag is one tap in the sim and both share one spot, so only one shows).
  Supported element keys: img, text binding, tint (multiply + alpha mask), frames/frameInterval, radial360, anim.idle
  pulse/tap, introMove {to, delay, dur, ease, fade}, follow (= the item's world anchor), opacity/rot/scale, children,
  0.25 s pop on appear. Size = Unity 10 px per metre × screen px per metre at the anchor × `level.ui.worldScale`
  (default 1.5: Unity's 8.5 m bubble is ~24 px at the FOV 40 gameplay camera on a 390 px phone).
- Tap areas: one invisible `<button data-btn="truck.<id>|unlock.0|unlock.1" data-state data-guided>` per item (data-state =
  the bubble state for planes: ready / busy / collect / servicing / emoji; for unlocks the createUI look: affordable / locked /
  guided; `data-guided="1"` on the tutorial target: the DOM contract of export_mobile / net_e2e / networks), >= 48 px, centred on the visible
  bubble (the sequence layer's hand reads these rects). Unlock items `yield`: they move up (then sideways) out of plane
  tap rects so they never overlap. A 3D tap within 8 m of the next affordable locked slot / gate also buys it.
- createUI (`src/ui/index.js`) keeps the HUD (cash, wait hint, toasts, end card). New options: `worldDoc` (no truck pins /
  unlock launchers: the world layer draws them), `extraMeasure()` (world items appear in `ui.measure()` as
  `component: 'world.plane' | 'world.slot' | 'world.gate'`). `level.ui.worldBubbles: false` = the old createUI pins.
- Fixes: 'unlocked' badge after a purchase (airport `unlock {kind,index}` event or the launcher moving to the next target
  -> 0.9 s badge at the old spot, then the next launcher); world-anchored launchers are nudged out of truck pins / other
  buttons / the wait pill; end card `t` = seconds since the end (was 0 = the 0.65 start scale forever: Retry 29 px).

## 4. Props (src/games/airport/world_props.js)
Sky = vertical gradient CanvasTexture background; water ('Warter' material / nodes named water) = cloned material with a
two-sine light-band shimmer (onBeforeCompile, no texture); the 4 scissor lifts (`scissor_up` nodes grouped by x) rise and
fall 2.4 m on a 6 s cycle, each part in proportion to its height in the stack; the fish flag sways ±7°.

## 5. Tests
- `node tools/lane.mjs -- node tools/tests/airport_view_test.mjs`: exports the generic HTML, plays it in portrait and
  landscape by real touch taps on the bubbles / pins, checks clips, visuals, overlap, tap sizes, end card, console.
- `ui_render_test`, `ui_runtime_test` (createUI fixes above).
- Measured 2026-11-19 (this box): airport_view 22/22, ui_render 129/129, ui_runtime 33/33, test:fast 25/26 (editor_i18n
  fails on fx.* / thomoc.tourDone keys of other owners' panels). Generic export 2,065,832 B. Studio Preview (built studio,
  scratch probe): 14 real mouse taps on the bubbles -> cash 1170, 2 planes served, 4 slots/gates unlocked, worker clips
  Idle / Refueling / Walking (rate 1.53 at walking speed), 0 console errors. Shots: data/_shots/view_{portrait,landscape}_
  {early,mid,play,end}.png, view_studio_preview.png.

## 6. Gaps
- No foot IK on the attendant (rate matching only; the clip itself slides ~17 % in stance). The worker material renders
  white (texture of M_Character not in the pack: SCENE).
- Gas can follows the attendant root, not the right hand bone.
- Scissor-lift motion is a uniform per-part lift by stack height (no arm rotation); flag = rigid sway, no cloth wave.
- Map4 doc `hud` / `win` screens are not rendered by the runtime: the HUD and end card stay createUI / the sequence layer.
- Plane bubbles hide during the intro and on the end card; no 'unlocked' badge in world-bubble mode (FX unlock reveal
  covers it).

## 7. Requests
- R1 (EDITOR, src/export/select.js usedUiImages): the export ships only theme/override images, so the world templates'
  `bubble_speech` and `emoji_angry` (angry no-slot bubble) are missing in the ad (the bubble falls back to nothing). Please
  add every `img`/`frames` id of `data/ui/map4.studio-ui.json` `world` (or import it from the view) to the used ids.
- R2 (FXAUDIO): wire fx_airport with the single line in view.js (§1). `fxHost.hudTarget('coin')` resolves the HUD cash
  icon (`[data-ui="money"]`) for the coin fly; give an element `data-fx="coin"` to override.
- R3 (EDITOR, UI editor): the world bubble size knob is `level.ui.worldScale` (default 1.5) and `level.ui.worldBubbles`
  (false = legacy createUI pins); expose them in the Giao diện tab if wanted.
