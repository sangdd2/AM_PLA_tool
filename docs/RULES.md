# RULES: Map4 airport core loop (ThoMoc Studio, Map_1)

Source of truth: `Assets/Script/Map4Flow/*.cs` (paths below are relative to it) and the values serialized in
`Assets/Scenes/Map4.unity` / `Map4AirportConfig.asset` (scene and asset beat C# defaults). Numbers are in `ECONOMY.md`.
The sim (`src/games/airport/sim.js`) implements every rule here; differences are listed at the end.

Components Map4.unity actually uses (script GUID found in the scene): PAPlayableController, PAEconomyController,
PAGateController, PABoardingGate x4, PAPlaneManager, PAPlaneParkingSlot x4 (+4 decorative slot prefabs not in the manager
list), PAPlaneRoadNetwork, PAWaypointCurve x30, PAIntroCamera, PAOutroCamera, PATutorialStep, PAGateUIBridge,
PAMoneyWalletUI, PALunaBridge. Not used: PAFuelWorkerController / IPAFuelService (each gate drives its own attendant),
PAWaypointRouteGizmo. Old scripts present but **disabled** (`m_Enabled: 0`): BuyManager, TutorialStep, IntroCamera.
ControlDecor + PathFollowerSimple = ambient decor planes, no gameplay. No passengers exist in Map4Flow: "boarding" =
the gate service window (plane parked at the gate until it is ready to leave).

## 1. Life cycle (PAPlayableController.cs)
- `Start` -> `Initialize` (wallet = startingCash, gates and slots reset, attendants spawned) -> `StartPlayable`:
  state Playing, `BeginSpawning` (first plane spawns at t = 0).
- One `Tick(dt)` per frame while Playing and not paused: gates first (`PAGateController.Tick`), then planes + spawn
  (`PAPlaneManager.Tick`). dt is capped at 0.1 s (`MaxDeltaTimeStep`). The sim uses a fixed 0.02 s step.
- End: after **every** unlock, if all gates AND all parking slots are unlocked -> `EndPlayable(Completed)` (PAPlayableController.cs:212).
  `completeOutroImmediately: 0` (Map4.unity:4785), so the state stays **Ending** (world frozen: Tick only runs while
  Playing, spawning stopped) while PAOutroCamera moves 1 s, plays the reveal effect (swap old/new building), holds 1 s,
  then calls `CompleteOutro` -> **EndCard** (endCardRoot on, `Luna.LifeCycle.GameEnded`). CTA = `GoToStore` ->
  `Luna.Unity.Playable.InstallFullGame`.
- `PAEndReason.Timeout` exists but **nothing in Map4 raises it** (no timer). The studio adds an optional `timeLimit`
  (0 = off, the Unity behaviour); when > 0 it ends with reason Timeout through the same outro.
- Pause (Luna OnPause / app pause) stops Tick; the sim has no pause (the host just stops stepping).

## 2. Plane spawn (PAPlaneManager.cs)
- Pool of 4 planes created at init (initialPoolSize 4, max 8); a spawn takes a **random** inactive pooled plane
  (`Random.Range`, :254) - the only randomness in the mode (sim: seeded RNG, affects plane ids only).
- Spawn attempt (`TrySpawnPlane`, :97): refused if active planes >= maxActivePlanes (4) or a plane is still on the
  spawn road (state Entering, BypassingToEmoji or ShowingEmoji, :280).
  - a free slot exists (unlocked and empty, first by index) -> plane spawns at SpawnPoint and taxis to that slot;
  - no free slot -> **bypass**: plane follows the whole Entry Trunk, stops at `LaneEntry_EmojiStop` showing the angry
    emoji for 1 s (emojiPauseDuration), then continues to the trunk's last point (Lane_5, airborne) and returns to the pool.
- Timer (:180): after a success the next attempt is in planeSpawnInterval (1.5 s), after a refusal in 0.25 s.
  Dispatching a parked plane caps the timer to 0.35 s (:134). Unlocking a slot tries a spawn at once (:157).

## 3. Taxi routes (PAPlaneRoadNetwork.cs, PAWaypointMover.cs)
- Spawn -> slot: Entry Trunk from SpawnPoint to the slot's junction (EmojiStop for all 4 slots), branch points, ParkingPoint.
- Slot -> gate: ParkingPoint, slot join point, Service Trunk from the slot junction to the gate junction (both =
  Service_Centre), gate branch point (Gate_0_In / Gate_1_In), gate transform. The first segment is driven **in reverse**
  (backing out of the slot) only when `layout.slots[i].reverseOut !== false` (per slot, missing = true; the old `controller.reverseOutOfSlot === false` maps to false on slots without the field).
- Gate -> exit: gate exit branch point, Service Trunk from Service_PosOut to its end, Service_Exit (airborne, y 98.5).
- Speed = planeMoveSpeed 30 m/s; x2 after passing the Entry Trunk boost point Lane_3 (take-off run). The Service
  Trunk boost point (Gate_2_Service) is on no route, so it never applies.
- Arrival at the slot: state **Waiting** (plane turns to the slot yaw; a tap works at once). Arrival at the gate: the
  plane turns to the gate yaw at 360 deg/s, then state **Servicing**.
- Safety: each moving leg has a 15 s timeout (moveTimeout); on expiry the plane stops where it is and the leg's
  arrival logic runs (Entering -> Waiting, Bypass -> emoji, MovingToGate -> gate align, Leaving -> pool).
- Each of the 30 PAWaypointCurve points bends its segment (bezier handles, 48 samples per curved leg); the sim follows
  the same samples (data/airport_layout.json `routesSampled`).
- Facing (PAWaypointMover, yaw only): toward the path direction, Slerp by 1-exp(-14 dt) then at most turnSpeed*dt
  (planes 360 deg/s, attendants 540 deg/s); reversed (nose to the slot) on the first leg out of a slot.

## 4. Tap interactions (PAPlayableController.ProcessPointerInput, PAPlaneController.HandleActionClicked)
- A tap (not over UI) raycasts: a plane collider, or a gate collider = that gate's servicing plane.
- Plane **Waiting** -> dispatch: reserve the first unlocked, free gate (lowest index). No free gate -> nothing happens
  (the plane shows the "busy" indicator instead of "ready"). The slot is freed at once.
- Plane **ReadyToLeave** -> collect: wallet += rewardPerPlane (600), the plane leaves at once (state Leaving) and the
  gate is free again. Any other state ignores taps. Only Playing state reads taps.

## 5. Fuel attendant (PABoardingGate.cs; nhân viên đổ xăng)
- One attendant per gate. When the gate unlocks he appears at `Worker_HomePosition` (station) and runs to
  `Worker_WorkingPosition` (idle) at fuelWorkerMoveSpeed 8 m/s.
- Plane starts Servicing -> attendant runs from wherever he is to the FuelPoint (empty in Map4 = the gate's service
  point = the plane), turns to the plane, refuels for refuelDuration 3 s (hose on, progress bar 0->1 on the plane),
  then runs back to idle. The plane becomes **ReadyToLeave** the same tick the refuel ends (Done/collect indicator).
- A gate without an attendant would be ready at once (:142); all 4 Map4 gates have one.

## 6. Money
- Wallet starts at startingCash 0. The only income is the collect tap (600 per plane, `TryGrantOrderReward`). There is
  no money pile to pick up: PAMoneyWalletUI flies 10 coins from the gate to the HUD as a visual. Sim events:
  `cash_spawn` when the plane becomes ReadyToLeave (the collect indicator appears), `cash_collect` on the tap.
- Spending = unlocks only.

## 7. Unlocks (PAPlaneParkingSlot / PABoardingGate.TryPurchaseUnlock, PAUnlockButtonPresenter)
- Start state: slot 0 open (prefab default), slots 1-3 locked; **all 4 gates locked** (scene overrides), gate 0 costs 0.
- Strict order per kind: item i needs item i-1 unlocked. Gates and slots are independent lists.
- The unlock button is shown only when locked AND previous unlocked AND cash >= cost (`CanShow`). It is two-step in
  the UI (tap the price tag, then the confirm button; only one confirm open at a time); the sim has one command.
- Gate unlock spawns its attendant. Slot unlock tries a spawn at once. Every unlock re-checks the end rule.

## 8. Tutorial hand (PATutorialStep.cs)
1. **dispatch**: gate 0 still locked -> hand on gate 0's unlock button; else hand on the first Waiting plane; as soon as
   any plane is MovingToGate/Servicing/ReadyToLeave -> step 2.
2. **collect**: hand on the first ReadyToLeave plane. The first collect -> step 3.
3. **unlock**: hand on the next locked gate's button if visible (affordable), else the next locked slot's; done after
   one gate and one slot bought (or nothing left of that kind) -> hidden for good.
- The hand hides while the intro camera plays: it follows the first entering plane for introTime 3 s or until that
  plane parks, then 1 s back to the gameplay pose (camera only; the game already runs).

## 9. Sim differences (deliberate, documented)
- Facing follows the chord between curve samples instead of the lerped Bezier tangent (< 1 deg difference).
- (MoveToGate passes reverseCurveStrength 0, so Unity draws no extra reverse curve either: the reversed first leg is the
  ordinary curved leg, driven nose-first toward the slot.)
- Unlock = one command (no show/confirm two-step); taps apply immediately between steps.
