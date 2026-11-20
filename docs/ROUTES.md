# ROUTES: "Đường đi" editor + plane heading (owner ROUTE)

## What it is
Scene dock tab **Đường đi** (`src/app/route/panel.jsx`, overlay `src/app/route/overlay.js`, data/ops `src/games/airport/routes.js`).
25 routes of Map_1: `toSlot:i` (vào chỗ đỗ, 4), `slotToGate:i>j` (chỗ đỗ → cổng, 16), `gateToExit:j` (cổng → cất cánh, 4), `bypass:0`
(đi vòng khi hết chỗ). Pick a route in the list: it is drawn white in the Cảnh viewport, the others faint. Drag a dot (waypoint), drag the two
yellow handles of a curved point (Bezier controls), `+ Thêm điểm` then click next to the route inserts a point, `Xóa điểm` / Delete key removes one,
checkbox = curved/straight leg, `Tốc độ (×)` = speed multiplier of the route group, `Hoàn tác / Làm lại` = store undo/redo (a drag = one step),
`Khôi phục gốc` = back to the Unity routes. Terminals (■ slot, gate, exit) are fixed here: move them in the `Sân bay` tab (the route end follows).

Main roads (**Đường lớn**, `trunk:entry` = spawn trunk, `trunk:service` = taxi/service trunk) are listed as their own group and edit exactly like
branch routes: drag any dot (spawn, junctions, boost / emoji-stop points included; they only cannot be deleted), add a point in any gap, curve handles.
They are not in `routesSampled` (the sim reads `entryTrunk` / `serviceTrunk`); the overlay samples them with `routeSampled()`. No speed field (speed is per plane route group).

## Data and persistence
Source of truth is in `level.layout` (RFC 7386 patch like every level key, base or variant): `points[name].pos/.curve`, `entryTrunkNames`,
`serviceTrunkNames`, `slots[i].entry/join.pointNames`, `gates[j].branch/exitBranch.pointNames`, `routeSpeed {toSlot,slotToGate,gateToExit,bypass}`
(multiplier, absent = 1). `rebuildLayout()` derives everything the sim reads (`entryTrunk`, `serviceTrunk`, branch `points`, junction / boost /
emoji indexes, `routes`, `routesSampled`) and runs inside every edit, so the stored layout is always consistent. Shared points (trunks) move every
route through them (Unity has one `Lane_*` point for all). The sim, Preview and the exported HTML only read the layout (`routesSampled`, `routeSpeed`),
so an edit is identical everywhere. `rebuildLayout(baked layout)` reproduces `data/airport_layout.json` exactly (test).
Sim change: `layout.routeSpeed[group]` scales `planeMoveSpeed` per route group (`spd()` in `sim.js`).

## Heading bug: root cause
Planes entered tail first because `view.js model()` wrapped every rig in a 180 deg Y flip. `plane_01.glb` has its propeller (`fan` node) at z = -2.85
in glTF space, i.e. its nose is already at three -z = Unity +z, which is what `worldPose(pos, yaw)` expects, so the flip pointed the nose at the
tail. The sim was right (yaw follows the segment direction, `reversing` only on the first leg out of a slot). Fix: no flip for plane rigs
(workers have their own transform in `view_worker.js`). Second, smaller fix: a spawned plane started at the SpawnPoint rotation (0 deg) and swung
up to 84 deg round during the first 0.24 s; it now starts facing the road (`faceStart` in `moveAlong`, spawn legs only).

## Measured (tools/tests)
- sim, one bot round (`airport_heading_test.mjs`, 2392 moving frames): 1635 steady frames (yaw rate < 30 deg/s), all within 3.01 deg of the velocity;
  0 frames > 90 deg except the hairpin out of a gate (travel direction itself turns > 45 deg). Frames > 10 deg: 188 (7.9 %) before the spawn fix, 129 after
  (Unity-style yaw smoothing at corners and the gate hairpin, 360 deg/s limit).
- rendered nose (fan node world position vs velocity, exported 1080x1920 playable, `route_editor_test.mjs`): 1611 steady frames, 0 above 10 deg.
  Before the fix the nose was 180 deg off by construction (flip of a -z nose); not re-measured in the browser.
- edit test (`route_edit_test.mjs`): waypoint `Lane_3 (1)` moved 15 m: closest plane approach to the new point 12.5 m -> 0.14 m (sim) / 0.25 m (exported HTML);
  speed x2 on toSlot: first park 3.48 s -> 1.74 s.

## Requests
- R1 (SHELL): `src/app/scene/panels_dock.jsx` got one import + one RIGHT entry (`routepath`) and `src/app/scene/i18n.js` two `tab.routepath` keys.
- R2 (SCENE): `pipeline/scene/airport_layout.mjs` unchanged; `routeSpeed` is optional and written by the editor only.
- Gaps: the overlay only draws while the tab is open; not shown in the game camera view; no multi-select of points.
