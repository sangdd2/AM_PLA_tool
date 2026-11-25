# ECONOMY: Map4 airport numbers (ThoMoc Studio, Map_1)

Every default lives in `DEFAULT_PARAMS` (`src/games/airport/level.js`) as `level.params.*`, editable in the studio
(`AIRPORT_FIELDS`). Source = where the value Unity runs with is stored (asset/scene beat the C# default).
Config asset: `Assets/Script/Map4Flow/Map4AirportConfig.asset` (Map4.unity PAPlayableController.config ->
guid aaa60c0767eb2ee4692b892a95d093fc). Cost arrays are hex int32 little-endian.

| param | value | source | C# default |
|---|---|---|---|
| startingCash | 0 | Map4AirportConfig.asset:15 | 0 |
| rewardPerPlane | **600** | asset:16 | 60 (PAAirportConfig.cs:12) |
| slotUnlockCosts | [0, 15, 150, 300] | asset:17 `000000000f000000960000002c010000` | {0,50,100} |
| gateUnlockCosts | [0, 15, 200, 250] | asset:18 `000000000f000000c8000000fa000000` | {0,100,200} |
| slotUnlockedByDefault | [T, F, F, F] | ParkingSlot.prefab:192 (`1`), Map4.unity PrefabInstance overrides 1845043730/1228849314/323948463 (`0`) | true |
| gateUnlockedByDefault | [F, F, F, F] | Map4.unity PABoardingGate &5590426128195417086, &8348707212042635043, &9093185879796068233, &6288456010813706140 | true |
| maxActivePlanes | 4 | asset:19 | 4 |
| planeSpawnInterval | 1.5 s | asset:20 | 1.5 |
| spawnRetry | 0.25 s | PAPlaneManager.cs:180 (const) | - |
| dispatchSpawnCap | 0.35 s | PAPlaneManager.cs:134 (const) | - |
| planeMoveSpeed | 30 m/s | asset:21 | 30 |
| planeTurnSpeed | 360 deg/s | asset:22 (visual) | 360 |
| serviceAlignSpeed | 360 deg/s | Prefab/Bot_1.prefab:478 | 360 |
| entryBoost | x2 after Lane_3 | Map4.unity:6865 (+ entryTrunkBoostPoint &1720448549) | 2 |
| entryBoostMul / entryBoostDecay | studio launch boost spawn -> parking junction, x6 eased out (decay 0.5) | docs/SIM.md Launch boost | 6 / 0.5 |
| serviceBoost | x2, never applies | Map4.unity:6885 point &1028642820 is on no route | 2 |
| fuelWorkerMoveSpeed | 8 m/s | asset:23 | 8 |
| refuelDuration | 3 s | Map4.unity:11268 (PAGateController) | 3 |
| moveTimeout | 15 s | asset:24 | 15 |
| emojiPauseDuration | 1 s | Map4.unity:6183 | 1 |
| poolSize | 4 | Map4.unity:6174 | 4 (max 8) |
| spawnClearDistance | 0 | studio (0 = Unity HasPlaneOnSpawnRoad) | 0 |
| planeSpacing | 14 | studio following distance, plane_01 14.4 m long (0 = off) | 14 |
| introTime / introMoveBack | 3 s / 1 s | Map4.unity:8957 (PAIntroCamera &1140781354) | 3 / 1 |
| outroMove / outroHold | 1 s / 1 s | Map4.unity:8930-8931 (PAOutroCamera &1140781353) | 1 / 1 |
| timeLimit | 0 (off) | studio only; Unity never raises Timeout | - |

Order of the 4 gates = PAGateController.gates list (Map4.unity &1424230290); each gate's own `gateIndex` field is
overwritten by its list index at Initialize. Gate 0 = "Slot (2)" object at (-25.44, 170.73).

## Totals (default level)
- Unlock spend to finish: slots 15 + 150 + 300 = 465, gates 0 + 15 + 200 + 250 = 465, **total 930**.
- Income 600 per collected plane -> **2 planes** pay for everything (1200, 270 left over).
- Leg times on data/airport_layout.json's Bezier-sampled routes (`estimateAirportEconomy`): spawn -> slot 0 3.46 s,
  slot 0 -> gate 0 4.11 s (+ turn to the gate yaw <= 0.5 s), attendant idle -> plane 0.59 s, refuel 3 s,
  gate -> exit 11.91 s. First tap to cash = 7.7 s; spawn to first cash = 11.16 s.
- Bot (reaction 0.3 s per tap, `bot.js`): Completed at **t = 23.7 s** (goal at 21.7 s + 2 s outro), 2 planes, cash 270.
- Measured with a tap-on-everything player (no reaction delay): goal 19.62 s, end card 21.62 s.
  (Straight legs instead of the curves: 21.28 / 23.28 bot, 19.2 / 21.2 tap-all.)

## Pacing notes
- Gate 0 is free but locked: the very first action is an unlock tap (tutorial hand points at it).
- With only slot 0 open the second and later planes bypass with the emoji until the player buys slot 1 (15).
- After the first collect (600) the player can afford gate 1 (15), slot 1 (15), gate 2 (200) and slot 2 (150) at
  once; the second collect pays gate 3 (250) and slot 3 (300) -> goal.
