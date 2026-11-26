# MAP2 - Map_02 = Assets/Scenes/Map5.unity

Map_01 = Map4.unity (`data/env.json`, `data/scene_graph.json`, `data/airport_layout.json`, `data/materials.json`, `data/models/index.json`: không đổi byte nào). Map_02 nằm gọn trong `data/maps/map2/`.

## Sinh dữ liệu
`node tools/lane.mjs -- node pipeline/scene/build_map2.mjs [--step convert|models|graph|optimize|layout|materials|bundle|all]` (cần Chrome/Edge headless cho `convert`; `UNITY_ROOT` mặc định `/home/sangdd/Game/Tho Moc`).
Driver mỏng gọi lại script Map_01 qua biến môi trường: `SCENE`, `OUT_DIR` (build_scene_graph.mjs), `SCENE`/`GRAPH`/`OUT` (airport_layout.mjs), `GRAPH`/`OUT` (build_env.mjs), `USED_REPORT` (optimize_glb.mjs). Không đặt biến thì chạy y như cũ.
Thứ tự `all`: convert FBX mới -> graph lượt 1 (lấy usedNodes) -> optimize GLB theo usedNodes Map5 -> graph lượt 2 -> layout -> materials (chạy trong bản sao tạm `/tmp/thomoc_map2_work`, chỉ giữ mục MỚI) -> bundle.

## Kết quả (`data/maps/map2/`)
- `map2.json` (`thomoc.map/1`): `sceneGraph` (graph compact như env.json v2), `models` (+16 id mới), `materials` (3 mới), `layout` (`thomoc.airport_layout/1`), `sourceScene`. Khóa thêm (CORE có thể bỏ qua): `materialDefs` (định nghĩa 3 material mới, dạng mục `data/materials.json`), `glbMaterialMap`, `modelDefs` (mục kiểu `data/models/index.json`), `textures`.
- Phụ: `env.json`, `scene_graph.json`, `layout.json`, `scene_graph_report.json`, `models_additions.json`, `materials_additions.json` (sprite), `materials_new.json`.
- GLB mới: `data/models/m5_*.glb` và `m5x_pack.glb` (cùng FBX với `m4_pack` nhưng keep-list khác: đồ cầm tay của worker; `supplementOf` = chỉ dùng cho node mà GLB gốc thiếu). Có thêm `m5_*_break`, `m5x_slot` (ẩn, không vào `models`). Texture mới: `t_ground_5.webp`, `t_terrain_lumber1_baked_map2.webp` (bake terrain Map5; trùng tên bản Map4 nhưng khác nội dung nên đổi tên), `sprite_ord_food_1.webp`. `pipeline/assets/convert_info.json` và `data/textures/index.json` chỉ được thêm mục.
- Material mới: `M_Terrain_5`, `M_ground_5`, `sprite:Ord_Food 1`.

## Map5 khác Map4 (so với `data/airport_layout.json` đã commit)
| | Map_01 (đã commit) | Map_02 |
|---|---|---|
| node graph | 1385 | 2214 (hierarchy `Map5_asset/...`) |
| waypoint (points) | 45 | 45 (đường cong 28 -> 36) |
| entryTrunk / serviceTrunk | 9 / 5 | 7 / 8 |
| ô đỗ / mở sẵn | 4 / 1 | 4 / 1 |
| gate / mở sẵn / có worker | 4 / 0 / 4 | 4 / 0 / 4 |
| spawn đầu trunk | (220.3, 104.3, 67.6) | (-105.7, 104.3, -290.9) |
| exit | (-282.2, 98.5, 95.3) | (-248.2, 104.3, -198.8) |
| slot0 | (-35.3, 0.5, 99.1) | (9.74, 0, -62.48) |
| gate0 / worker0 | (-28.8, 0.48, 171.7) / (-19.6, 0.48, 165.9) | (51.0, 0.66, -8.4) / (55.7, 0.66, -18.2) |
| camera gameplay | (-250, 323, -110) fov 40 | (-155.6, 317.8, -213.4) fov 40 (cùng quaternion) |
| camera start | (-148.9, 362.4, -144.9) fov 11 | (-155.6, 317.8, -213.4) fov 11 |
| config (cash 0, reward 600, giá mở, 4 máy bay, spawn 1.5 s) | giống nhau | dùng chung `Map4AirportConfig.asset` |
Map5 dùng tòa nhà bản M4 (`Building_*_M4`), có thêm RepairShop, Cart/Cargo_Box/Letter và Penguin; ground là `TestMap5.fbx`, decor `Assets_Map5.fbx`.

## Lưu ý
- `data/` Map_01 đã commit sinh từ phiên bản Map4.unity cũ: chạy lại pipeline Map_01 trên Map4.unity hiện tại (sửa 25/11 15:24, sau commit dữ liệu) cho ra 1345 node và khác byte. Vì vậy KHÔNG chạy lại pipeline Map_01 tại chỗ; đã kiểm bản script mới = bản script cũ trên cùng scene (cùng sha256 env/scene_graph). Việc đồng bộ Map_01 là quyết định riêng của tác giả.
- 13 renderer `BattleC_Ground.001` (m5_ground) có mesh rỗng 0 đỉnh trong FBX: không vẽ gì, được ghi là "GLB node missing" trong report.
- Chưa chụp ảnh Map5 (`airport_shot.mjs` chưa tham số hóa); Penguin chỉ có mesh tĩnh; chưa kiểm hiển thị trong Studio (việc của CORE).

## Asset_Slot trôi khỏi P_Slot (sửa 2026-11-26)
`ParkingSlot.prefab` có root là instance lồng `Asset_Slot.fbx` nên không có root riêng; `expand.mjs` (khi không có `LC_NESTED_ROOTS=1`) không gắn nó vào `P_Slot_*` -> 8 `Asset_Slot` nằm ở root graph (p=-1). `build_map2.mjs` nay truyền `LC_NESTED_ROOTS=1` cho mọi script con (Map_01 không chạy lại, sha256 không đổi). QA ảnh: `node tools/lane.mjs -- node tools/map2_slot_shot.mjs out.png`.
