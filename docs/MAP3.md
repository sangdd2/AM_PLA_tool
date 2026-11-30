# MAP3 - Map_03 = Assets/Scenes/Map6.unity (scene tên "Map_6")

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

## Gap / chưa kiểm
- Camera Map6 vẫn là camera Map5 (tác giả chưa dời); tia giữa màn hình chạm đất ~(33,0,-25), ô đỗ ở quanh đó nhưng gate (72..85, 70..115) nằm xa mép, cần xem trong Studio xem có lọt khung dọc.
- Chưa chụp ảnh, chưa mở trong Studio/chưa đăng ký map (việc của CORE, `src/shared/maps.js`); chưa chạy sim bot map3.
- `Helicopter` (node ẩn) bỏ; nếu tác giả bật trong outro cần thêm job.
