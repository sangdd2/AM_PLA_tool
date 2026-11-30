# MAP4 - Map_04 = Assets/Scenes/Map7.unity ("Scene Map7", có nước + thác nước)

Map_01/02/03 không đổi: sha256 `data/env.json`, `data/scene_graph.json`, `data/airport_layout.json`, `data/maps/map2/map2.json`, `data/maps/map3/map3.json` kiểm trước/sau (giữ nguyên). `data/textures/index.json` và `pipeline/assets/convert_info.json` chỉ thêm mục (convert_info đổi dòng `url` cổng tạm của các mục cũ). Map_04 nằm gọn trong `data/maps/map4/`.

## Sinh dữ liệu
`node tools/lane.mjs -- node pipeline/scene/build_map7.mjs [--step convert|models|graph|optimize|layout|materials|bundle|all]` (khuôn `build_map6.mjs`, xem `docs/MAP3.md`). GLB mới tiền tố `m7_` / `m7x_` (`m7x_pack`, `m7x_slot` = supplement của `m4_pack`, `m4_slot`). Materials chạy trong `/tmp/thomoc_map4_work`, texture đổi tên trùng thành `*_map4.webp`.

## Kết quả (`data/maps/map4/map4.json`, `thomoc.map/1`, id `map4`, label `Map_04`, ~299 KB)
- 908 node graph (hierarchy `Map 7/...`), models +12 (17 GLB m7 trên đĩa, gồm các bản `_break` ẩn), materials +10 (`M_Color 3 shadowonly`, `M_Color 5_Tree`, `M_Color 6`, `M_Color 6_Tree`, `M_Roadline 1`, `M_Roadline 7`, `M_Terrain_7`, `M_ground_5`, `M_road_7`, `M_Helicopter`), sprite mới 1 (`BillBoard_01`). Không có renderer "unresolved".
- FBX mới: `Assets_Map7` (decor, cây, đá), `Road_M6` (đường + địa hình + đảo vách đá + nước), `Asset_Map_3`, `Assets_Map_2`, `Tool_asset`, `Goat`, `Building_GasStation_M6/PaintShop_M6/RepairShop_M6/RepairShop_M0` (+ `_Break`), `GasStation_M0_Break`. Map7 KHÔNG dùng ground riêng (TestMap*), `Assets_Map5/6` hay Helicopter hiển thị.

## Nước và thác nước (cho agent hiệu ứng)
Cả hai nằm trong model `m7_road` (Road_M6.fbx), material `Warter` (shader Unity `StylizedWater_Anime_Final`, màu #3f65bc):
- `Map 7/ART/Road_M6/Plane.033` (id `#hbfa5a5736a`): biển, phẳng y -9.79, x 115..384, z -420..-36.
- `Map 7/ART/Road_M6/Plane.037` (id `#hd9de31ce9c`): hồ/sông phía trên vách đá, y 70.6..72.3, x 190..287, z -380..-207.
- Không có mesh tên "waterfall": thác = chỗ nước hồ trên (Plane.037) rơi xuống biển (Plane.033) qua vách đá `Plane.025`/`Plane.014`/`Plane.016 (1)` (material `M_Color 6`), vùng quanh x 190..290, z -320..-210. Chân thác ước lượng ở mép giữa hai mặt nước (cần đối chiếu mắt).
- Địa hình đảo: `Plane.001` (`M_Terrain_7`), rock_model.* / Plane.* `M_Color 6`.
- `world.js`/`coastal_water.js` chưa nhận `m7_*` (agent khác làm).

## Layout (từ Map7.unity)
4 ô đỗ (slot0 (17.5,-0.5,14.5), mở sẵn slot0, giá 0/15/150/300), 4 gate gate0..3 (51.5,0.35,16.9) .. (55.7,0.35,59.3) giá 0/15/200/250; entryTrunk 7, serviceTrunk 9, 40 points; spawn đầu (17.9,100,194.8), exit (-23.2,100,-257.4). Config/HUD/intro/outro y hệt Map_02/03.

## Camera
Camera Map7 trong scene vẫn là PA_CameraGameplayPoint (-155.6,317.8,-213.4) (euler 50,45,0, giống Map_02): ô đỗ quanh gốc, gate ở (51..56, 17..59) nên lệch ngoài khung. `LEVEL_PATCH` trong `build_map7.mjs`: gameplay.pos (-167.1,317.8,-168.5), drag theo pos, `layouts.portrait` focus (21.5,20.0), orthoSize 80 (tính chiếu: tâm bao hộp 4 ô + 4 gate + lề 14 m).

## QA (2026-11-30)
- `npm run build` ok; `map_tab` + `map_tab_ui` pass (có "real Map_04: 908 nodes").
- `tools/map4_qa_shot.mjs <outDir>`: Map_04 mở, 908 node, 0 lỗi console; chiếu vào khung dọc 444x789 (x 28..472, y 359..1149): ô đỗ (256,781) (360,877) (135,858) (234,952), gate (366,681) (321,640) (277,598) (233,557): cả 8 trong khung. `tools/map4_route_shot.mjs` chụp route top-down.
- Gap: headless Chrome của box này không vẽ WebGL (khung game đen cả với Map_03) nên KHÔNG có ảnh; chưa nhìn bằng mắt cảnh, đường đi, nước/thác; chưa chơi tap thật/export; chưa kiểm khoảng trống HUD với orthoSize 80. Goat chỉ có mesh tĩnh.

## Nước + thác nước (runtime, `src/runtime/waterfall.js`)
- Nhận diện: node `m7_*` có material `Warter` (`Plane.033` = biển/hồ phẳng, `Plane.037` = sông + 2 bậc thác trong CÙNG một mesh). Không có mesh thác riêng, cũng không phải vách `Plane.025/014`: thác = các tam giác dốc (|n.y|<0.6) của Plane.037, gom thành cụm bằng union-find; mỗi cụm (tối đa 4) là một bậc, chân bậc (12% thấp nhất) = điểm tác động (x,y,z,độ rộng).
- Shader (1 ShaderMaterial, 2 instance: biển dùng texture đường bờ của `coastal_water.js`, sông không): mặt dốc = tấm nước vệt cuộn xuống + bọt ở mép/chân; mặt phẳng = nước trong (xanh ngọc nhạt, alpha 0.3-0.64 theo độ nông, thấy đáy) + gợn nhẹ + vòng sóng lan từ chân thác (tắt dần theo khoảng cách, theo `time`) + dải bọt + bong bóng.
- Hạt: một `THREE.Points` (1 draw call) chạy hoàn toàn trong vertex shader: khói/sương bốc lên, giọt văng, bong bóng nổi ra ngoài; mỗi chân ~146 điểm. Không render target, không request ngoài: chạy y nguyên trong export.
- Map_01/02/03 không đổi (regex cũ `m[46]_ground` trong world.js giữ nguyên; `waterline`/`shoreTexture` chỉ thêm `export`). `world.fallTiers()` trả các bậc để test/chụp.
- Chụp: `node tools/lane.mjs -- node tools/map4_water_shot.mjs` -> `data/_shots/map4/map4_{wide,fall0..3,fall*_side}.png`.
- Chưa làm: độ sâu thật (không có depth texture, độ trong chỉ theo khoảng cách bờ), hướng sương theo gió, tinh chỉnh bằng UI.
