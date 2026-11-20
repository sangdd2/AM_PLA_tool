# CONTRACTS V4 (addendum to CONTRACTS.md / V2 / V3; lead owns this file)

All earlier rules hold (read-only Unity at C:/prj/LumberCity_Tool; lane lock for browser jobs; ESM; deterministic sim; look at every
screenshot you cite; measured numbers only; max 4 agents active; others edit the repo concurrently: re-read a file right before
editing, keep edits small and local, never revert what you did not write). Python 3.13 is installed, ffmpeg is not. Ground truth =
Unity C# in Assets/Scripts/Playable (PATruckController, PATruckManager, PATruckParkingSlot, PAPlayableController, PAUpgradeController,
PAUnlockButtonPresenter, PASawmillMachine, PAForkliftController, PAWaypointMover, PAWaypointCurve) + prefabs/scene (Bot1-3 truck
prefabs and the Button under each truck, ForkLift objects, route/waypoint objects). For every fix name the Unity object/transform and
the script field/method in your doc.

## Facts established from the Unity C# (do not re-derive; verify only what you need)
- PATruckController has its OWN world-space `truckActionButton` per truck; `UpdateVisuals()` computes buttonMode:
  0 hidden (any state except below) · 1 Dispatch Busy (state Waiting at parking slot and ALL sawmills busy) · 2 Dispatch Ready
  (Waiting and ≥1 sawmill free) · 3 Collect (state ReadyToCollect at the sawmill). Indicators: busyDispatch/readyDispatch/collect
  visual objects + `collectCollider`. Click → `HandleTruckActionButtonClicked` → `TryRequestCollect`: Waiting+free sawmill →
  `Manager.TryDispatchWaitingTruck(this)`; Waiting+all busy → false; ReadyToCollect → `building.TryCollect(currentOrderId)`.
  A truck in Servicing (loading), Entering, Leaving, ShowingEmoji has NO button.
- `reverseIntoServiceSlot`, `reverseFirstWaypointOnly`, `reverseCurveStrength 0.5`, `serviceAlignmentSpeed 720°/s`,
  `_serviceTargetRotation` (service alignment at the machine) and `PAWaypointMover` (turn speed, route following) define heading.
- PAUnlockButtonPresenter: `CanShow = available && showButton!=null && unlockButton!=null && (prerequisiteUnlocked==null ||
  prerequisiteUnlocked()) && (economy.CanAfford(requiredCash) || requiredCash==0)`. So a launcher ("ShowButton") is visible ONLY when
  available + previous element unlocked + cash ≥ cost; tapping it opens the confirm ("Unlock") button; only one confirm open at a time;
  it closes when no longer eligible; visibility refreshes on every CashChanged and each Update (prerequisite changes).
  PAUpgradeController states: LockedByTutorial / ... / PendingApply / ... with SetTutorialGates (machine upgrade, second forklift);
  `_machineUpgradePurchased`/`_secondForkliftPurchased` forbid repurchase; HasPendingUpgrade blocks the next machine.
- THEREFORE the Studio's always-visible unlock buttons ('locked' shown from t≈1 s) and the single global 'dispatch' button are wrong.

## New contract: snapshot and commands (owner TRUCKBTN for sim; consumers UIBTN, FX2, SHELL, bot)
Commands: `sim.cmd.tap('truck.<truckId>')` is the ONLY way to dispatch or collect (ids from snapshot.trucks[].id). Legacy `tap('dispatch')`
remains as an alias used only by the bot/tests: it resolves to the truck the tutorial/bot should act on (collect first, else dispatch).
`tap('unlock.N')`: behaviour per Unity (launcher → opens confirm; confirm → buys; see below); `tap('unlock.N.confirm')` explicit confirm.
Results `{ok, action:'dispatch'|'collect'|'unlock.open'|'unlock.buy', reason?:'busy'|'wrong_state'|'cash'|'prereq'|'tutorial'|'pending'|'purchased'|'ended'}`.
```
snapshot.trucks[i].button = {
  mode: 'hidden'|'busy'|'ready'|'collect',   // Unity buttonMode 0/1/2/3
  enabled: bool,                               // busy => false, ready/collect => true
  guided: bool,                                // tutorial hand points at this truck's button
  cargo, required,                             // current cargo / needed for this truck's order (collect shows reward)
  machineId: id|null,                          // sawmill assigned (dispatch target or the one serving it)
  reward: number,                              // cash the collect will pay (0 unless mode 'collect')
  anchor: [x,y,z]                              // Unity world point where the button is drawn (above the truck, follows it)
}
snapshot.trucks[i].state  // existing names kept + 'waiting'(parking)/'servicing'/'readyToCollect'/'leaving'/'emoji' documented in docs/TRUCKBTN.md
snapshot.buttons[]: unlock buttons only now (no 'dispatch' entry). For each: {id:'unlock.N', kind:'unlock', targetId, cost,
  state:'hidden'|'locked'|'affordable'|'confirm'|'unlocking'|'unlocked', reason:'prereq'|'cash'|'tutorial'|'pending'|'purchased'|null,
  visible, enabled, hint, anchor}
  hidden   = not available / prerequisite not unlocked / tutorial-gated / (cash < cost unless level.ui.unlock.showWhenUnaffordable) / purchased and settled
  locked   = visible-but-unaffordable (ONLY when showWhenUnaffordable=true, default false = Unity-faithful: hidden until affordable)
  affordable = launcher visible (cash ≥ cost and prerequisite unlocked)   confirm = launcher tapped, confirm button open
  unlocking = purchase accepted, build animation running   unlocked = settled (button gone; may show 'đã mở' badge briefly)
```
New level keys (owner TRUCKBTN adds defaults to schema.js + level.js; all variant-safe): `pacing.unlockConfirm` ('twoStep' default per
Unity, or 'oneStep'), `ui.unlock.showWhenUnaffordable` (false), tutorial steps target 'truck.auto' (resolved at runtime to the right
truck) instead of 'dispatch'. Validation codes added by owner. Purchases must be rejected out of order and never repeated; UI must
update on the same tick cash/unlock changes (no scene reload).

## Heading/motion contract (owner MOTION)
Sim `yaw` (degrees, Unity convention: rotation about +Y, left-handed) is the SINGLE source for Editor, Preview and export; the runtime
applies it through one function that accounts for each model's forward axis (document which axis each model uses and how it was
measured). New pure module `src/shared/motion.js`: route-following heading with limited turn rate (PAWaypointMover semantics),
reverse-into-slot (reverseIntoServiceSlot/reverseFirstWaypointOnly/reverseCurveStrength), arrival alignment to the stop point's
rotation at the speed `serviceAlignmentSpeed`, forklift align at pick-up/drop and heading back along the return route, plus an optional
speed profile (accelerate/decelerate/corner slow-down) that is a DESIGN knob in `level.juice.motion` (defaults must not change
pacing numbers by more than the documented tolerance; if timing shifts, report first-cash/cycle numbers before and after).

## Ownership this round
| owner | dirs/files |
|---|---|
| TRUCKBTN | `src/shared/` state machine parts of sim.js (truck states, buttons, tutorial, unlock/upgrade gating, snapshot.trucks[].button / buttons[]), schema.js, level.js, validate.js, bot.js, `tools/tests/truckbtn_*`, `docs/TRUCKBTN.md` |
| MOTION | `src/shared/motion.js`, movement/yaw code in sim.js (actor move functions, truck/forklift route following), vehicle pose in `src/runtime/world.js`/vehicle views, `tools/tests/motion_*`, `docs/MOTION.md` |
| UIBTN | `src/ui/` (truck world buttons: ready/busy/collect looks+animations, unlock launcher/confirm/unlocking/unlocked looks), tap resolution in `src/runtime/input.js`/playable.js hit-testing (button vs truck body vs drag), UI Editor entries (`src/app/ui_editor/`) for the new elements/states, themes, `tools/tests/uibtn_*`, `docs/UI.md` additions |
| FX2 (wave 2) | juice variants + vehicle personality + unlock moment: `src/runtime/fx*.js`, `level.juice.style`, Studio Gameplay/FX panel, audio hooks, `tools/tests/fx2_*`, `docs/FX2.md` |
| FINAL (wave 3) | QA, export/preflight, samples, videos, docs |
