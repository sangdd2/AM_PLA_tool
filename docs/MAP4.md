# MAP4 - Map_04 = Assets/Scenes/Map8.unity ("Scene Map8", có nước + thác nước, Gate = PaintShop)

Nguồn hiện tại: `Map8.unity` (từ 2026-12-01; trước đó `Map7.unity`, `build_map7.mjs` giữ để tham chiếu). Hierarchy gốc vẫn tên `Map 7/...` (tác giả chưa đổi tên); không đổi gì ở runtime vì mọi chỗ tìm theo id/model, không theo tên gốc. Khác Map7: 4 Gate là PaintShop (`Slot_Paint`, có Scissor_Up + `paintByPlane`) thay GasStation; 4 GasStation cũ còn nằm trong scene nhưng KHÔNG nằm trong `PAGateController.gates` nên pipeline bỏ qua (`LAYOUT_MANAGED_GATES=1` ở `airport_layout.mjs`).

Map_01/02/03 không đổi: sha256 `data/env.json`, `data/scene_graph.json`, `data/airport_layout.json`, `data/maps/map2/map2.json`, `data/maps/map3/map3.json` kiểm trước/sau (giữ nguyên). `data/textures/index.json` và `pipeline/assets/convert_info.json` chỉ thêm mục (convert_info đổi dòng `url` cổng tạm của các mục cũ). Map_04 nằm gọn trong `data/maps/map4/`.

## Sinh dữ liệu
`node tools/lane.mjs -- node pipeline/scene/build_map8.mjs [--step convert|models|graph|optimize|layout|materials|bundle|all]` (khuôn `build_map6.mjs`, xem `docs/MAP3.md`). GLB mới tiền tố `m8_` / `m8x_` (`m8x_pack`, `m8x_slot` = supplement của `m4_pack`, `m4_slot`). Materials chạy trong `/tmp/thomoc_map4_work`, texture đổi tên trùng thành `*_map4.webp`.

## Kết quả (`data/maps/map4/map4.json`, `thomoc.map/1`, id `map4`, label `Map_04`, ~309 KB)
- 936 node graph (hierarchy `Map 7/...`), models +12 (17 GLB m8 trên đĩa, gồm các bản `_break` ẩn; cùng FBX nguồn như Map7), materials +16 (10 cũ của Map7: `M_Color 3 shadowonly`, `M_Color 5_Tree`, `M_Color 6`, `M_Color 6_Tree`, `M_Roadline 1`, `M_Roadline 7`, `M_Terrain_7`, `M_ground_5`, `M_road_7`, `M_Helicopter`; 6 mới của PaintShop: `M_Plane_01_2/01_3/02_2/02_3/05_2/05_3` + texture `t_plane_*_*.webp`, đăng ký trong `materialDefs`), sprite mới 1 (`BillBoard_01`). Không có renderer "unresolved".
- FBX mới: `Assets_Map7` (decor, cây, đá), `Road_M6` (đường + địa hình + đảo vách đá + nước), `Asset_Map_3`, `Assets_Map_2`, `Tool_asset`, `Goat`, `Building_GasStation_M6/PaintShop_M6/RepairShop_M6/RepairShop_M0` (+ `_Break`), `GasStation_M0_Break`. Map7 KHÔNG dùng ground riêng (TestMap*), `Assets_Map5/6` hay Helicopter hiển thị.

## Nước và thác nước (cho agent hiệu ứng)
Cả hai nằm trong model `m7_road` (Road_M6.fbx), material `Warter` (shader Unity `StylizedWater_Anime_Final`, màu #3f65bc):
- `Map 7/ART/Road_M6/Plane.033` (id `#hbfa5a5736a`): biển, phẳng y -9.79, x 115..384, z -420..-36.
- `Map 7/ART/Road_M6/Plane.037` (id `#hd9de31ce9c`): hồ/sông phía trên vách đá, y 70.6..72.3, x 190..287, z -380..-207.
- Không có mesh tên "waterfall": thác = chỗ nước hồ trên (Plane.037) rơi xuống biển (Plane.033) qua vách đá `Plane.025`/`Plane.014`/`Plane.016 (1)` (material `M_Color 6`), vùng quanh x 190..290, z -320..-210. Chân thác ước lượng ở mép giữa hai mặt nước (cần đối chiếu mắt).
- Địa hình đảo: `Plane.001` (`M_Terrain_7`), rock_model.* / Plane.* `M_Color 6`.
- `waterfall.js` nhận cả `m7_*` và `m8_*` (Map_04 hiện là `m8_road`; id node nước `#hbfa5a5736a`/`#hd9de31ce9c` không đổi).

## Layout (từ Map8.unity)
4 ô đỗ (slot0 (17.5,-0.5,14.5) mở sẵn, giá 0/15/150/300; các ô khác (14.7,-18.2) (-14.1,17.6) (-17.6,-14.4)), 4 gate PaintShop gate0..3 (service point ~(55.9,..,17.0) .. (55.9,..,60.4), `pos` = ServicePoint), giá 0/15/200/250; Scissor_Up x 65..69, z 17..59; entryTrunk 7, serviceTrunk 9, 40 points. Config/HUD/intro/outro y hệt Map_02/03.

## PaintShop (hợp đồng dữ liệu cho agent PAINT)
Spec Unity: `/home/sangdd/Game/Tho Moc/paintshop.md`. Trong `map4.json` -> `layout.gates[i]` (i = thứ tự chơi, `PAGateController.gates`), gate có PaintShop có thêm `paint`; `fuelPoint` = vị trí [x,y,z] (không gian Unity, z chưa đảo) của điểm worker đứng trên Scissor_Up (child của prefab lift, ~ +1.09 m trên đáy bệ). Gate không có Scissor thì không có `paint`. Đơn vị mét/giây, không gian Unity (three = (x,y,-z)).
```json
"paint": {
  "liftNode": "#h5c8f39b135",          // id node graph của Scissor_Up gate đó (model scissor_up, các mảnh con cũng là node)
  "liftPos": [65.1731, 0.25, 16.9167], // world, gốc/đáy bệ (transform Scissor_Up)
  "liftRise": 2.7955,                  // m, đỉnh bệ tăng thêm từ frame 0 của clip tới frame cuối (Scissor_Up.fbx "Take 001", Scissor_Jnt4 Y)
  "liftRiseFromGlbBind": 1.8115,       // m, cùng điểm cuối nhưng tính từ tư thế bind của GLB scissor_up (GLB không có anim, đỉnh ~ +2.237 m)
  "liftDuration": 1.25,                // s, độ dài clip (lên = xuôi, xuống = ngược; PABoardingGate chạy 1 lần mỗi chiều)
  "liftTopNode": "Scissor_Jnt4",       // tên bone tấm đỉnh trong FBX
  "smokeNodes": [],                    // id node graph của VFX_Smoke_*: RỖNG vì VFX particle không nằm trong scene graph
  "smoke": [{ "name": "VFX_Smoke_Washing", "path": "...Slot_Paint/Working_Vfx/VFX_Smoke_Washing", "pos": [55.8915, 5.49, 60.4407], "scale": [3,3,3] }], // thay cho smokeNodes: vị trí world để agent PAINT tự sinh hạt khói
  "materials": [["M_Plane_01_3","M_Plane_01_2"],["M_Plane_02_2","M_Plane_02_3"],["M_Plane_05_2","M_Plane_05_3"]], // [loại máy bay Bot_1..3][2 material, xoay vòng mỗi lần sơn]
  "materialPaths": [["Assets/_Game/Art/Model/Material/M_Plane_01_3.mat", "..."]],
  "paintDuration": 3                   // s, = PAGateController.refuelDuration; sơn bắt đầu sau khi bệ lên tới đỉnh (liftDuration)
}
```
- 6 material sơn nằm trong `bundle.materials` + `bundle.materialDefs` (entry như `data/materials.json`, texture `data/textures/t_plane_*_*.webp`); tên khớp `layout.gates[i].paint.materials`. Map_01 có sẵn `M_Plane_01/02/05` (thân gốc). Loại máy bay i ↔ `planes.prefab[i]` (Bot_1..3 = plane_01/02/05).
- Lưu ý Unity: `Paint` gán 1 material cho mọi renderer thân; Bot_2/3 gốc dùng 2 material khác nhau nên material sơn phải phủ cả máy bay (texture `t_plane_*_*`).
- Scissor_Up trong scene đang ở frame 0 của clip (đỉnh thấp hơn GLB bind ~0.98 m, 1.8115 vs 2.7955 là hai điểm gốc khác nhau; world_props.js hiện nhún +2.4 m kiểu cũ trong 6 s, agent PAINT thay bằng `liftRise`/`liftDuration`).
- Pipeline: `airport_layout.mjs` (`paintOf`, `liftClip` đọc FBX qua `fbx_parse.mjs`); `build_map8.mjs` thêm `materialPaths` vào scratch report để `scan_materials` đọc và thêm tên vào `bundle.materials`. Chỉ thêm; Map_01..03 giữ nguyên sha256.

## Camera
Camera Map8 trong scene vẫn là PA_CameraGameplayPoint (-155.6,317.8,-213.4) (euler 50,45,0): gate ở x 55..69 lệch ngoài khung. `LEVEL_PATCH` trong `build_map8.mjs`: gameplay.pos (-160.5,317.8,-168.6), drag ±60 quanh pos, `layouts.portrait` focus (28.1,19.9), orthoSize 86 (focus = tâm bao hộp 4 ô + 4 gate + 4 Scissor chiếu lên mặt đất, cùng cách tính của Map7; orthoSize nới 80->86 vì bao hộp rộng hơn 21%).

## QA (2026-12-01, Map8)
- `npm run build` ok; `map_tab` + `map_tab_ui` pass ("real Map_04: 936 nodes"); sha256 `data/env.json`, `scene_graph.json`, `airport_layout.json`, `map2.json`, `map3.json` giữ nguyên.
- `tools/map4_qa_shot.mjs`: 936 node, 0 lỗi console; khung dọc 444x789 (x 28..472, y 359..1148): ô đỗ (234,796) (331,884) (121,867) (213,955), gate (348,688) (307,649) (265,611) (224,573): cả 8 trong khung.
- Gap: chưa nhìn bằng mắt cảnh Map8 (Scissor/khói/máy bay đổi màu thuộc agent PAINT), chưa chơi tap/export; 4 GasStation cũ vẫn hiển thị trong scene nếu không ẩn (chưa kiểm xem Map8 có tắt chúng không).

## Nước + thác nước (runtime, `src/runtime/waterfall.js`)
- Nhận diện: node `m7_*` có material `Warter` (`Plane.033` = biển/hồ phẳng, `Plane.037` = sông + 2 bậc thác trong CÙNG một mesh). Không có mesh thác riêng, cũng không phải vách `Plane.025/014`: thác = các tam giác dốc (|n.y|<0.6) của Plane.037, gom thành cụm bằng union-find; mỗi cụm (tối đa 4) là một bậc, chân bậc (12% thấp nhất) = điểm tác động (x,y,z,độ rộng).
- Shader (1 ShaderMaterial, 2 instance: biển dùng texture đường bờ của `coastal_water.js`, sông không): mặt dốc = tấm nước vệt cuộn xuống + bọt ở mép/chân; mặt phẳng = nước trong (xanh ngọc nhạt, alpha 0.3-0.64 theo độ nông, thấy đáy) + gợn nhẹ + vòng sóng lan từ chân thác (tắt dần theo khoảng cách, theo `time`) + dải bọt + bong bóng.
- Hạt: một `THREE.Points` (1 draw call) chạy hoàn toàn trong vertex shader: khói/sương bốc lên, giọt văng, bong bóng nổi ra ngoài; mỗi chân ~146 điểm. Không render target, không request ngoài: chạy y nguyên trong export.
- Map_01/02/03 không đổi (regex cũ `m[46]_ground` trong world.js giữ nguyên; `waterline`/`shoreTexture` chỉ thêm `export`). `world.fallTiers()` trả các bậc để test/chụp.
- Chụp: `node tools/lane.mjs -- node tools/map4_water_shot.mjs` -> `data/_shots/map4/map4_{wide,fall0..3,fall*_side}.png`.
- Chưa làm: độ sâu thật (không có depth texture, độ trong chỉ theo khoảng cách bờ), hướng sương theo gió, tinh chỉnh bằng UI.

## Bot_3 mới + khói sơn (2026-12-01)
- `Bot_3.prefab` nay trỏ `Assets/Art/3d/Plane_05 1.fbx` (guid `fde4f8b6...`; `Plane_05.fbx` cũ đã bị xoá). Model AI mới: 2140 tris, 1 mesh, material FBX `3`, nhịp 9.56 x 3.32 x 8.81 m (cũ 6322 tris, 10.7 m), cùng hướng mũi, prefab vẫn `s` xoay 180, scale 1.5, trail (+-6.3, -2.3) và material `M_Plane_05` không đổi. Chuyển thành GLB mới `plane_05b` (convert_models JOBS + optimize KEEP_WHOLE + embed_textures + `glbMaterialMap.plane_05b`, entry tay trong `data/models/index.json`); `PLANE_MODELS[2]`, `wing_trails.js`, `plane_shot.mjs`, `export_test` đổi sang `plane_05b`. `plane_05.glb` cũ giữ trên đĩa nhưng không còn nạp (đổi chung mọi Map vì `PLANE_MODELS` dùng chung; sha data Map_01..03 giữ nguyên).
- GAP: UV model mới là atlas riêng (FBX tham chiếu `base_color_texture`, không nhúng ảnh) còn `T_Plane_05*.tga` trong Unity vẫn là atlas của mesh cũ, nên thân máy bay lên hình lốm đốm (Unity cũng vậy cho tới khi tác giả đưa texture mới); texture sơn `t_plane_05_2/3` cùng vấn đề. Cần texture mới theo UV `Plane_05 1.fbx`.
- Khói sơn: `paintVfx` của gate trong Map8 chỉ gán `VFX_Smoke_Washing` (Slot_Paint.prefab, scale 3) + một tham chiếu hỏng (gate 0, object không còn trong prefab); layout đã sinh lại không đổi (smoke[] đúng). Prefab gồm: sương hồng trắng (life 1-2 s, 2-3 hạt/s, size 4-6 x scale lớn dần 0.5->1, alpha 0->0.6->0, bay 0.2-0.5 x scale), "Ball" (white, life 1-3 s, 1-3/s, size 1-2.5, gravity -0.2), "explode" (burst nhỏ, bỏ qua). (Bản sprite này đã thay bằng emitter bên dưới.)

## Khói sơn VFX_Smoke_Washing (emitter CPU, 2026-12-01)
Code: `src/games/airport/smoke_emitter.js` (+ `smoke_tex.js` texture nhúng base64; bản WebP gốc `data/textures/vfx_smoke_{cloud,ball,ray}.webp`), `view_paint.js` gọi. 3 draw call cho CẢ 4 gate (mỗi system 1 mesh InstancedBufferGeometry quad + ShaderMaterial billboard), không render target, không request ngoài, chạy trong export. Hạt là hàm thuần của (t0 phiên sơn, t): seek không vỡ; phiên sơn = từ `painting` bật tới tắt (ghi theo `clock`), hạt đang bay chết tự nhiên, burst "explode" cũng chạy nốt. Mọi kích thước/tốc độ nhân S = scale prefab (3, `smoke[].scale`; scalingMode Hierarchy, simulationSpace Local), kích thước nhân thêm 1.25 (giữ mốc độ lớn tác giả đã duyệt).
| | VFX_Smoke_Washing (sương) | Ball | explode (sub-emitter của Ball, type Death) |
|---|---|---|---|
| duration/loop/prewarm | 0.2 s / loop / không | 1 s / loop / không | 1 s / không loop / không |
| lifetime | 1-2 s | 1-3 s | 0.1-0.2 s |
| speed | 0.2-0.5 | 1-3 | 2-3 |
| size | 4-6 (đều), x curve 0.504 -> 1 | 1-2.5 | 0.1-0.3 x curve 1 -> 0 |
| rotation | random 0..2pi, không quay | 0 | stretched theo vận tốc |
| color | trắng, alpha over life 0 -> 0.6 (0.295) -> 0.616 (0.725) -> 0 | trắng alpha 0.384 hằng | trắng alpha 1 -> 0 |
| gravity | 0 | -0.2 (bay lên 0.98 t^2 m, không nhân S) | 0 |
| emission | rate 2-3/s (mô phỏng 2.5) | rate 1-3/s (mô phỏng 2) | burst 5 hạt lúc Ball chết, 1 lần |
| shape | sphere r 1, thể tích, vận tốc hướng ra tâm | sphere r 1, thể tích, hướng ra | sphere r 2 mặt cầu (radiusThickness 0), hướng ra |
| texture | `cfxr smoke cloud x4.png` 2x2 (tile ngẫu nhiên, 256 px WebP 9.8 KB) | `tear.png` (bong bóng, 128 px) | `cfxr stretch ray blur.png` (128x64) |
| material / blend | shader builtin 10721, alpha blend | idem | shader 10720, additive; Stretch billboard lengthScale 2 velocityScale 0.2, flip X |
Không bật: velocity/limit/force/noise/rotation over lifetime (đều tắt trong prefab). Gap: xấp xỉ rate ngẫu nhiên bằng giá trị trung bình + jitter; không sort hạt theo độ sâu (Unity sort back-to-front); hạt không chạm depth máy bay (depthTest có, depthWrite tắt); burst "explode" rất nhỏ (0.1-0.3 x 3 x 1.25 m, sống 0.2 s) nên gần như không thấy ở khoảng cách camera; chưa chụp trong scene thật (chỉ harness ortho + hộp xanh): `data/_shots/map4/smoke_washing_t{1.5,3.2}.png`; shader ShaderMaterial không qua tone mapping/fog. Test: `tools/tests/paint_view_test.mjs` (chỉ khi sơn, tắt dần, tất định, 3 draw call).
