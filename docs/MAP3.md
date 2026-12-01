# MAP3 - Map_03 = Assets/Scenes/Map9.unity (Gate = PaintShop)

Nguồn hiện tại (từ 2026-12-01): `Map9.unity`, pipeline `pipeline/scene/build_map9.mjs` (copy `build_map6.mjs` + phần PaintShop của `build_map8.mjs`: `LAYOUT_MANAGED_GATES=1`, `paintMats`/`paintNames`). Logic/HUD/UI giống Map_03 cũ; 4 Gate là PaintShop (Scissor_Up, khói sơn, đổi Material, `layout.gates[i].paint`), spec `../../paintshop.md` và `docs/MAP4.md`. FBX nguồn giống Map6 (TestMap6, Assets_Map6, ... ), GLB đổi tiền tố `m9_`/`m9x_`; regex nước coastal nhận `m[469]_ground`. Camera `LEVEL_PATCH` giữ của Map6 (pos (-146,317.8,-139), ortho 110): chiếu 4 ô + 4 gate nằm trong khung 9:16 (xem `tools/map4_qa_shot.mjs` đổi map3). Chưa kiểm bằng mắt vì ảnh headless không render 3D. Nếu cần cũ: history Map6 ở các phần dưới (số liệu node/model bên dưới là của Map6).


Map_01/Map_02 không đổi: sha256 `data/env.json`, `data/scene_graph.json`, `data/airport_layout.json`, `data/maps/map2/map2.json`, `data/materials.json`, `data/models/index.json` giữ nguyên; `data/textures/index.json` và `pipeline/assets/convert_info.json` chỉ thêm mục. Map_03 nằm gọn trong `data/maps/map3/`.

## Sinh dữ liệu
`node tools/lane.mjs -- node pipeline/scene/build_map6.mjs [--step convert|models|graph|optimize|layout|materials|bundle|all]` (cùng cách làm `docs/MAP2.md`, cần Chrome headless cho `convert`). Tên file là `build_map6.mjs` vì `build_map3.mjs` đã có (rác LumberCity). Truyền `LC_NESTED_ROOTS=1` cho script con. GLB mới tiền tố `m6_` / `m6x_` (`m6x_*` = supplement của `m4_pack`, `m4_slot`).

## Kết quả (`data/maps/map3/map3.json`, `thomoc.map/1`, id `map3`, label `Map_03`, 506 KB)
- 2175 node graph (hierarchy `Map_6/...`), models +18 (26 GLB m6 trên đĩa, gồm bản `_break` ẩn), materials +4 (`M_Grass_Wind`, `M_Roadline_6`, `M_Worker`, `M_ground_5`), sprite 0 mới. Texture mới: `data/textures/t_helicopter.webp`.
- FBX mới: `TestMap6` (ground), `Assets_Map6` + `Assets_Map5`/`Asset_Map_3`/`Assets_Map_2` (decor), 9 tòa nhà bản M5 + break: Gas, Wash, Paint, Food, Cargo, Repair, Souvenir, DecalPrinter, và `GasStation_M0`. Map6 KHÔNG dùng TestMap5/Assets_Map.fbx/Cart/Cargo_Box/Letter/Penguin nên không có m6_ tương ứng.
- Không có "layout nodes missing" / "materials without a definition". Report còn: 3 "no mesh", Helicopter.fbx (2 node ẩn) và Fishing.fbx (clip anim) không convert (không hiển thị).

## Map6 so với Map5 (layout)
| | Map_02 | Map_03 |
|---|---|---|
| ô đỗ / mở sẵn | 4 / 1 | 4 / 1 (slot0 mở, giá 0/15/150/300) |
| gate / có worker | 4 / 4 (giá 0/15/200/250) | 4 / 4 (cùng giá), mở sẵn 0 |
| entryTrunk / serviceTrunk | 7 / 9 | 11 / 9 |
| spawn đầu entry / exit | (-105.7,104.3,-290.9) / (-248.2,104.3,-198.8) | (336.6,104.3,-34.4) / (-181.0,104.3,299.9) |
| slot0 | (9.7,0,-62.5) | (26.5,-0.28,23.6) |
| gate0 | (51.0,0.66,-8.4) | (72.3,0.1,69.8) |
| camera gameplay / outro | (-155.6,317.8,-213.4) fov 40 / (-126.9,361.8,-110.5) | y hệt Map_02 |
| config (cash 0, reward 600, 4 máy bay, spawn 1.5 s, speed 30) | `Map4AirportConfig.asset` | cùng asset, giá trị y hệt (layout.config bằng nhau) |
Thứ tự `parkingSlotOrder` [0,1,2,3]; gate0 dùng `Slot_Gas_map5`, các cổng nối `Service_Centre (2)`.

## QA (2026-11-30): ảnh `data/_shots/map3/`, `tools/map3_qa_shot.mjs`
- Studio: Map_03 mở được, 2175 node, 0 lỗi console. Ô đỗ trong Map6 là `Zone_Map5/QueueController/QueueSlot*` (không có `P_Slot_*`), mỗi QueueSlot có `Asset_Slot` + `pre_spawn` làm con; 0 `Asset_Slot` ở root, 40 Asset_Slot đều có cha hợp lệ (ảnh `slots_top.png`).
- Camera: camera Map5 không gồm gate trong khung dọc (gate ở (33..81, 70..108), ngoài khung, ô đỗ lệch trái). Sửa bằng `levelPatch` trong bundle (`LEVEL_PATCH` ở `build_map6.mjs`): gameplay.pos (-146,317.8,-139) (dời +9.6/+74.4 trên mặt đất, ortho nên chỉ đổi tâm), drag theo pos, `layouts.portrait.orthoSize` 110, focus (42.6,49.7). Tính chiếu: cả 4 ô và 4 gate nằm trong khung 9:16, gate dưới thanh nhiệm vụ. Lưu ý: camera chỉ đọc `gameplay.pos` + `layouts.<orient>.orthoSize`; `focus` chỉ là dữ liệu.
- Chơi bằng tap thật 360x640 @3 (applovin): máy bay vào ô, đổ xăng, thu tiền, mở khóa `unlock.0`, end card, CTA (mraid.open Play Store), `reason: Completed` ở t=60.6 s, 33 tap, 0 lỗi, 0 request ngoài file. Export applovin Map_03 3133392 B (62.7 % của 5 MB; Map_01 2541609 B, sha `2cc569c53e80...` giữ nguyên). Project: `project.map='map3'` lấy từ Studio (`setMap('map3')` rồi `JSON.stringify(__studio.project)`).
- test:fast 30/34; 4 fail (editor_i18n, export, net_static, preflight) có sẵn, do sửa dở `src/ui/index.js`, `outrofx.js`, `store.js`, `networks/index.js`, template chưa commit của agent khác (thiếu khóa i18n `tut.hint`/`scene.camera`, theme bold, cảnh báo store url, over_budget); không thuộc Map_03. `map_tab` pass.

## Gap / chưa kiểm
- Chưa kiểm ngang (không có layout ngang), chưa kiểm các mạng khác ngoài applovin, chưa chơi hết 4 gate/4 ô (bot mở khóa 2/8 trong 60 s).
- `Helicopter` (node ẩn) bỏ; nếu tác giả bật trong outro cần thêm job. Camera intro/outro Map6 chưa đối chiếu với cảnh Unity (giữ như Map_02).

## Cập nhật 2026-11-30 13:40 (sau khi tác giả sửa lại)
- Map6.unity không đổi (mtime 11:19, trước lần sinh 11:28); chỉ `Assets/_Game/Prefabs/ParkingSlot.prefab` (11:42) mới hơn, không FBX/material nào đổi. Sinh lại `build_map6.mjs` (exit 0): chỉ `layout` khác (+41 B, 506735 B); sceneGraph, models, materials, levelPatch camera, config, gates, workers, vị trí ô giống hệt.
- Khác thật: 4 ô đỗ `yaw`/`parkingPose.rot` quay 180 độ (slot0/1 -147.12 -> 32.88, slot2/3 -57.12 -> 122.88; máy bay đỗ quay đầu ngược lại), kéo theo `points/QueueSlot*/Pos_1` (rot, curve) và `routesSampled.slotToGate` (đường ô -> gate vẽ lại).
- Camera: không đổi (levelPatch còn áp, cam gameplay (-146,317.8,-139), 4 ô + 4 gate trong khung). Chơi tap thật applovin: Completed t=59.4 s, 32 tap, CTA mraid.open, 0 lỗi, 0 request ngoài; export 3133403 B. Map_01 applovin sha `2cc569c53e80` giữ, Map_01/02 data không đổi byte; `map_tab` + `map_tab_ui` pass. Ảnh làm mới trong `data/_shots/map3/`.

## Cập nhật 2026-11-30 14:xx (tác giả sửa đường đi, Map6.unity save 13:59)
- Sinh lại `build_map6.mjs` (exit 0, map3.json 487929 B; sceneGraph/models/materials/levelPatch/config không đổi). So cũ/mới theo `layout`:
  - `serviceTrunk` 9 -> 8: bỏ `Service_PosOut` (GameObject còn trong scene tại (-82.7,0.5,188) nhưng không nằm trong danh sách RoadNetwork nữa). Chỉ số junction của join/branch ô và gate 2/3 giảm 1 (slot1 join 4->3, gate2/3 branch 4->3, exitBranch 5->4).
  - Thêm điểm `Gate_0_Out (1)` (33.27,0.5,68.51); `Gate_0_Out` dịch (50.14,60.90) -> (50.47,64.93); `Gate_1_Out` dịch (58.29,74.25) -> (57.00,75.08). `gateExitBranches` 0/1 nối vào `Service_PosOut 1`: gate0 = Gate_0_Out, Gate_0_Out (1); gate1 = Gate_1_Out, Gate_0_Out, Gate_0_Out (1).
  - `slotToGate` mọi tuyến hết đi qua `Service_PosOut` (vd 0>2 = QueueSlot/Pos_1, Service_Centre (2), Service_Centre (3), Gate_2_In). Entry trunk (11), spawn (336.6,104.3,-34.4), exit (-181,104.3,299.9), slot/gate pos, workers, giá không đổi.
- Pipeline `airport_layout.mjs` đọc danh sách trunk/branch từ component RoadNetwork nên hiểu đúng, không cần sửa. Không đổi byte Map_01/02 (sha256 env, scene_graph, airport_layout, map2.json kiểm trước/sau).
- Hình: `tools/map3_route_shot.mjs` (mới) chụp tab Đường đi top-down 1080x1920 -> `data/_shots/map3/route_*.png`. Camera levelPatch giữ, 4 ô + 4 gate trong khung. Chơi tap thật applovin: Completed t=60.1 s, 34 tap, CTA mraid.open, 0 lỗi, 0 request ngoài; export 3131294 B. Map_01 applovin sha `2cc569c53e80` giữ; `map_tab` + `map_tab_ui` pass.
- Gap: chưa kiểm bằng mắt từng tuyến cắt địa hình (ảnh top-down có dùng được nhưng zoom theo viewport); chưa có shot ngang/mạng khác.

## Nước biển phẳng (2026-11-30 14:20)
- Hiện tượng: nước Map_03 một màu phẳng, không bờ/gợn. Nguyên nhân: nước Map_01 không phải texture bake mà là shader runtime `src/runtime/coastal_water.js` (độ sâu theo khoảng cách tới đường bờ, bọt, gợn), gắn bằng `world.js` cho node `Water` có model đúng `m4_ground`; Map6 dùng model `m6_ground` nên bị bỏ qua (chỉ lambert phẳng). `bake_water_map2/3/4.mjs` là của LumberCity cũ, không dùng cho Map_01/02/03.
- Sửa: 3 chỗ regex `^m[46]_ground$` / `^m[46]_decor$` (world.js 1, coastal_water.js 2). Chỉ `m6_*` (chỉ có ở Map_03) thêm vào, hành vi Map_01/02 không đổi; không đổi dữ liệu map3.json. Byte runtime đổi nên export Map_01 applovin 2541609 -> 2541619 B (sha đổi theo; vốn đã lệch `2cc569c5` do thay đổi chưa commit của agent khác); data Map_01/02 sha256 y nguyên.
- Ảnh `data/_shots/map3/`: `water_map1(_zoom).png` (mẫu Map_01), `water_map3_before.png` (trước), `water_map3_after(_zoom).png` (sau: bờ bọt, thềm nông, gợn). `tools/map3_water_shot.mjs <map1|map3> <out>` (env `OH`=zoom).
- Chơi tap thật applovin Map_03: Completed 66 s, CTA ok, 0 lỗi, 0 request ngoài; export 3131304 B; `map_tab` + `map_tab_ui` pass.
- Gap: chưa có ảnh "trước" zoom gần; `Water.001` (đáy, y thấp) vẫn dùng material terrain; chưa so màu chi tiết với Unity.
