# HANDOFF – trạng thái hiện tại và bước tiếp theo

Cập nhật: 2026-11-30 (Map_03 nước biển dùng shader coastal như Map_01, xem docs/MAP3.md; Map_03 QA; Map_02 end-to-end 11-26). Commit mới nhất tại thời điểm viết: `de525d2` (nhánh `main`, repo git nằm trong thư mục này).

## Map_03 dựng lại từ Map9.unity (2026-12-01)
- Đã làm: `build_map9.mjs` -> `data/maps/map3/map3.json` (2196 node, Gate PaintShop có `paint`), GLB `m9_*`, regex nước `m[469]_ground`, `docs/MAP3.md`; sha Map_01/02/04 giữ nguyên; build + map_tab tests ok.
- Đang mở: chưa chơi tap thật/export applovin cho Map9; ảnh 3D headless đen nên camera chỉ kiểm bằng số; GLB `m6_*` cũ còn trên đĩa (dư).
- Sửa 12-01: thêm job `m9x_pack3` (Assets/Map3/Assets_pack.fbx) nên `breakslot_4` hiện đủ ở 4 Slot_Paint; report còn 'FBX not converted' hiển thị: Fishing.fbx (worker) thôi.
- Sửa 12-01 (Lock/Done): `build_map9.mjs` ẩn Done (hoặc Lock nếu mở sẵn) ở dữ liệu; `src/export/select.js` giữ Lock/Done của layout khi prune. Đã kiểm export Map_03: mở khóa gate0 -> Lock ẩn, Done hiện. Chưa kiểm ô đỗ (slot) bằng script (cùng mã), chưa chạy airport_view_test (treo trong lane).
- Bước tiếp theo: chơi thử Map_03 trong Studio, kiểm animation paint.

## Đã hoàn thành (chi tiết: `docs/BAO_CAO_THOMOCSTUDIO.md`)
- Map_03 QA (11-30): `levelPatch` camera dọc, chơi tap thật tới CTA 0 lỗi, export applovin 3133392 B, Map_01 sha giữ `2cc569c5`; chi tiết `docs/MAP3.md`. Đang mở: 4 test fail có sẵn do sửa dở `src/ui` của agent khác (editor_i18n, export, net_static, preflight); chưa kiểm các mạng khác và ngang cho Map_03. Cập nhật 13:40: sinh lại map3 sau sửa ParkingSlot.prefab, 4 ô đỗ quay 180 độ (yaw, route), camera giữ, QA lại 0 lỗi. 14:xx: tác giả sửa đường đi (Map6 save 13:59): serviceTrunk 9->8 (bỏ Service_PosOut), thêm Gate_0_Out (1), exit branch gate0/1 đổi; sinh lại, pipeline không cần sửa, chơi tap thật 0 lỗi, export 3131294 B; xem `docs/MAP3.md`.
- Đồng bộ Scene Map4, đường đi và vị trí worker; nút "Đồng bộ từ Scene".
- HUD dọc: z-order theo ô đỗ, nút mở khóa trên nút máy bay, nút "Đổ xăng"/"Cây xăng bận"/"Thu tiền", "$" trước mọi giá.
- EndCard dọc/ngang tách riêng, một dòng tên, CTA không bị cắt, icon không bị ép xoay.
- Mở đầu & Kết: xóa được khối, bỏ "Chữ: {game}", chữ ruy băng tự co.
- Hướng dẫn: chữ lưu VI/EN, ô rộng và cỡ chữ thanh hướng dẫn, bàn tay chỉ khi cây xăng còn chỗ, camera tới bàn tay.
- Thanh nhiệm vụ: sim, HUD, panel Gameplay, sprite theo `TaskLayer.prefab`.
- Template mặc định = project tinh chỉnh của tác giả (`data/templates/user_default.json`).
- Màu/ánh sáng theo Unity, Gas_Can theo tay worker, máy bay sáng hơn.

- Mục Map (Map_01/Map_02): `src/shared/maps.js`, `map_sync.js`, `scene/map_panel.jsx`, `store.setMap`; export Map_01 giữ nguyên sha256. Xem `docs/MAP_TAB.md`.

- Map_02: `pipeline/scene/build_map2.mjs` sinh `data/maps/map2/map2.json` từ Map5.unity (`docs/MAP2.md`); Map_01 không đổi.

## Đang mở / cần biết
- Map_02 chưa chụp ảnh, chưa kiểm trong Studio; `data/` Map_01 cũ hơn Map4.unity hiện tại (xem `docs/MAP2.md`).
- Test trượt đã biết: xem cuối `lessons.md`. `airport_view_test` trượt tap area ≥ 44 px (nút tác giả chỉnh nhỏ hơn); cần quyết định giữ thiết kế hay phóng to.
- Chưa chạy bộ test đầy đủ (`node tools/test_all.mjs --jobs 2 --retry-failed`), chưa so sha256 hai lần build.
- Chưa kiểm: file xuất thật, điện thoại thật, mạng quảng cáo thật, âm thanh bằng tai.
- Camera trượt tới bàn tay chưa có test riêng, chưa có zoom.
- Màu chưa so đủ vùng với Game view Unity (cát, mặt bên đá, vạch trắng, tường); font Baloo của thanh nhiệm vụ chưa có.
- Chồng lớp thanh nhiệm vụ (z 300) với EndCard/popup chưa kiểm hết.
- iOS store URL trong template để trống.

- Map_02: chưa có `data/maps/map2/map2.json` (PIPE); khi có, `npm run build` rồi kiểm HUD/camera/hướng worker bằng mắt, chạy `map_tab_ui_test` với bundle thật; cân chỉnh `orthoSize` (đang dùng của Map_01).

## Bước tiếp theo đề nghị
1. `npm run build`, rồi `npm run test:fast`, rồi bộ đầy đủ qua `tools/lane.mjs`; điền KQ thật vào `docs/BAO_CAO_THOMOCSTUDIO.md`.
2. Xử lý 7 test trượt (sửa hoặc ghi ngoại lệ có hạn).
3. Mở file xuất thật trên điện thoại; kiểm EndCard, hướng dẫn, thanh nhiệm vụ.
4. So ảnh Unity và Studio theo các vùng ở mục "Đang mở".
5. Kiểm chồng lớp thanh nhiệm vụ; điền link iOS.

- Tích hợp Map_02 vào Studio (agent CORE), rồi so ảnh Map5 Unity và Studio.

## Lệnh hay dùng
`npm run build` · `node tools/lane.mjs -- node tools/tests/<x>.mjs` · `node data/templates/build.mjs [--check]` · pipeline: `node pipeline/scene/build_scene_graph.mjs`, `node pipeline/runtime/build_env.mjs`, `node pipeline/scene/airport_layout.mjs`.

## Map_02 end-to-end (agent INTEG, 2026-11-26)
- Đã làm: `build/pack.mjs` đọc `modelDefs`/`materialDefs` của bundle (pack Studio 41 model); Studio chạy Map_02 (2214 node, camera Map5, Preview chạy, 0 lỗi console); export applovin Map_02 3025017 B (Map_01 2535357 B) mở được, state running, 0 lỗi; sha Map_01 không đổi; `map_tab_ui_test` dùng bundle thật. Ảnh: `data/_shots/map2/` (git-ignored).
- Đang mở: HUD/camera/orthoSize Map_02 chưa tinh chỉnh so Unity Map5; chưa kiểm worker/máy bay đi đúng waypoint bằng mắt chi tiết; `scene_airport_test` trượt sẵn (xem lessons).

## Map_02 sửa Asset_Slot + đồng bộ Map5.unity mới (2026-11-26)
- Đã làm: sửa gốc lỗi Asset_Slot trôi (cờ `LC_NESTED_ROOTS=1` trong `build_map2.mjs`); sinh lại `data/maps/map2/*` từ Map5.unity (15:01): 1614 node (cũ 2214), layout.slots khớp node graph; ảnh trước/sau `data/_shots/map2/slots_*.png`; `tools/map2_slot_shot.mjs`. Map_01 sha256 data + export applovin `cfba9eb0...` giữ nguyên.
- Đang mở: Worker/Cart ở ô tòa nhà bị scene bỏ (m_RemovedGameObjects) nên sim Map_02 chỉ còn 4 worker gate: cần tác giả xác nhận là cố ý; PaintShop/PostOffice (UnlockObject) nay inactive trong Map5.

## Xe đi lùi theo ô đỗ (2026-11-26)
- Đã làm: `slot.reverseOut` (sim.js dispatch, level.js normalize, airport_panel.jsx công tắc, airport_layout.mjs ghi mặc định, map2.json slots = true, test trong airport_sim_test). Map_01 không đổi hành vi.
- Đang mở: người dùng tự tắt từng bãi Map_02 trong Studio; chưa kiểm bằng mắt hướng mặt khi chạy tiến.
- Bước tiếp theo: kiểm ảnh Preview Map_02 sau khi tắt bãi.
## Hướng dẫn tiếng Anh + bước 6 "Drag to view map" (2026-11-26)
- Đã làm: mọi chữ bước mặc định tiếng Anh (template + DEFAULT_STEPS + mẫu UI editor); bước 6 timer (done `time` 2.5 s, không target/bàn tay), xem `docs/TUTORIAL_GATING.md`. Export applovin Map_01 (template) 2535614 B, sha256 `2d5c77f0af5f9724d538548b68ce63b2c3eb117f371b68e745955f0bcaf97a0f` (đổi vì chữ + bước 6; gồm cả thay đổi chưa commit của agent "xe đi lùi").
- Đang mở: `editor_tutorial_test` bước "intro fov" trượt (chưa rõ nguyên nhân); chưa chụp ảnh Map_02 riêng cho bước 6.

## 2026-11-26 - launch boost cho bypass
- Đã làm: `sim.js` trySpawn nhánh bypass thêm launchTo/launchMul/launchDecay (launchTo = byp.stop); test mới trong `airport_sim_test.mjs` (22 pass); doc `docs/SIM.md`. Seed 3: bypass plane peak ~172-175 m/s, giảm về ~44 trước khi dừng ở Emoji.
- Đang mở: export Map_01 sha256 sẽ đổi (hành vi sim bypass đổi), chưa tính vì không chạy export_studio; cần chạy ở lượt có phép.

## 2026-11-26 - preset "Vui nhộn 2" (fun2)
- Đã làm: preset `fun2` (EN "Fun 2") cạnh `fun` (fun không đổi: sha expansion `7468332a5fb024a2`); kết bay nảy tới pose PAOutroCamera của map, nhấn zoom/lắc, vòng sóng, tia nắng, pháo, sao, mưa tiền, banner chữ nhảy; khối mới `actor/reveal` ẩn/hiện node theo PAOutroCamera. `airport_layout.mjs` ghi `camera.outro.{hideOnReveal,showOnReveal,hideDuringOutro}`; vá đúng 3 key vào `data/airport_layout.json` (Map_01, không chạy lại pipeline) và `data/maps/map2/{map2,layout}.json`. Xem `docs/INTROOUTRO.md` §9. Test: `introoutro_fun2_test.mjs`, `introoutro_fun2_shots.mjs` (ảnh `data/_shots/fun2_*`).
- Đang mở: Map_01 không có node nào của PAOutroCamera trong scene graph cũ (5 object null) nên chưa ẩn/hiện; HUD (thanh tiền, nhiệm vụ) vẫn hiện trong outro (hideDuringOutro chưa áp); pose outro Unity của Map4 và Map5 giống hệt nên Map_02 nhìn vào vùng cạnh biển HIGHWAY, không ra sân bay; chưa có âm thanh riêng cho outro mới.
- Bước tiếp theo: sinh lại scene graph Map_01 (lượt có phép) để có node ẩn/hiện; quyết định ẩn HUD trong outro; xem lại pose outro Map5.

## Camera outro Map_02 mới + hiệu ứng tiền giấy (2026-11-26)
- Đã làm: `layout.camera.outro.point.pos` của map2 = [-126.9, 361.8, -110.5] (đọc từ PAOutroCamera trong Map5.unity, rot/fov không đổi); xu → tờ tiền xanh ở outro (fun/fun2 `coinRain`) và khi thu tiền ở Gas/gate (`coinBurst`), nhãn VI/EN "tiền". Sim/Map_01 không đổi.
- Đang mở: project đã lưu có outro `anchorKind: custom` giữ pose cũ -> bấm "Về mặc định bãi đỗ"/"Đồng bộ từ Scene". Tiền chưa dùng sprite `icon_cash.webp` của Unity (tờ vẽ canvas); DOM coin trong `src/ui` đã dùng icon_cash.
- Outro tắt toàn bộ HUD gameplay (thanh nhiệm vụ, thanh tiền, nút, pin) mọi preset/map, EndCard giữ; `tools/tests/introoutro_hud_test.mjs` (12 ca) + ảnh `data/_shots/hud_*`. Chưa fade; chưa kiểm seek ngược trong Studio bằng mắt. `fx_live_test` trượt "fx adds 23 draw calls (>16)", chưa xác định có sẵn từ trước không; `airport_view_test` chạy nhưng kết quả bị mất (chưa biết).

## Map_02 outro: B5 UnlockObject hiện (2026-11-26)
- Đã làm: sửa gốc 2 chỗ (`build_map2.mjs` bundle: models gồm model của node inactive, map2.json +5 model: m5_bld_post/paint/food_break/repair_break/wash_break; `src/export/select.js`: giữ subtree show/hideOnReveal). map2.json chỉ khác models/modelDefs; export Map_02 (cùng cấu hình test shots) 2960621 -> 3007029 B (< 5MB; Map_01 2538015 B). Ảnh `data/_shots/fun2_map2_*.png`: 0.9 s thấy PreBuild (đống đổ nát), 1.8 s thấy tòa PostOffice tím, EndCard vẫn thấy tòa phía sau.
- Đang mở: export-cli không tự gộp layout map vào level (cần project đã lưu layout như Studio). Chưa kiểm Studio Xem thử bằng mắt.

## Mặc định Map_01 = Map_4.lcproj.json của tác giả (2026-11-26)
- Đã làm: `data/templates/user_default.json` thay bằng base/variants/publish của file; sinh lại `thomoc_map1.project.json`; export applovin Map_01 2538614 B, sha256 `58732c07b3b9a4fec570f5f1b2f039eaeaf42a41b5898030f4a642f1d5bb7a73`. Khác template cũ: tutorial 6 bước chữ mới, taskBar earn 300, introOutro.active=fun2 + preset fun2, tutorial.own=true, publish.
- Đang mở: preflight_test/export_test trượt sẵn.

## Cam lia tới nút Gate + Outro fun3 "Vui nhộn 3 – Toàn cảnh" (2026-11-26)
- Đã làm: (1) camera lia tới nút mở cổng khi nút hiện (tái dùng `tutorialPan`, giữ 1,75 s rồi về; một lần mỗi lần hiện; chỉ Gate; không intro/outro/khi kéo; bật/tắt + thời gian giữ ở tab Hướng dẫn, lưu `level.tutorial.gateCam/gateCamHold`). (2) preset `fun3` (outro toàn cảnh tự khung theo bounds layout, xoay chậm, fx `beat` mới). Xem `docs/INTROOUTRO.md` §10-11. Test: `introoutro_fun3_test.mjs`, `introoutro_fun3_shots.mjs`, `gate_cam_test.mjs`; ảnh `data/_shots/fun3_*`, `gatecam_*`.
- Đang mở: gate cam không có zoom, seek giữa lúc giữ bắt đầu lại từ lúc nút hiện; fun3 không có máy bay/worker vẫy; chưa kiểm Studio bằng mắt (dropdown fun3, công tắc gate cam); khung fun3 Map_02 còn nhiều khoảng trống quanh đảo.

## Outro preview + âm thanh outro trên Timeline (2026-11-27)
- Đã hoàn thành: sửa preview Outro đứng ở end card (`seekOutro` trong `src/app/introoutro/index.jsx`); tiếng outro của preset fun/fun2/fun3/celebration/playful là block sfx (goal, cash, end) xóa được, xóa là hết tiếng ở preview và export; test `tools/tests/introoutro_audio_test.mjs`.
- Đang mở: preset không-fx (airport, wake, race, unity) vẫn phát tiếng sim trong outro, chưa có block; tiếng gameplay (takeoff, cash...) trong 2 s outro của preset fx không còn phát (chỉ còn block sfx); preview editor tắt audio nên chưa nghe bằng tai.
- Bước tiếp theo: thêm block sfx mặc định cho preset không-fx nếu tác giả cần.

## Thanh nhiệm vụ editor == Preview (2026-11-27)
- Đã hoàn thành: editor Giao diện dùng cùng canvas scaler với HUD thật (`src/app/ui_editor/editor.jsx`), test `ui_taskbar_wysiwyg_test.mjs` (ip14/se/pixel7/promax khớp <= 3 px).
- Đang mở: `ui_inspector_test` lỗi sẵn ở bước chọn ảnh `icon_lumber` (thiếu asset, không do thay đổi này); chưa kiểm tab Giao diện bằng mắt ở thiết bị khác 844 cao (kéo/đổi cỡ khi ks != 1).

## Model Plane_05 (Bot_3) cập nhật (2026-11-27)
- Đã hoàn thành: re-import plane_05.glb (+ tier opt), vệt cánh plane_05 x 8.46 -> 6.3 theo Bot_3.prefab. Ảnh so sánh: data/_shots/planes_{before,after}_plane_05.png.
- Đang mở: chưa chạy test nào (không có test riêng cho plane/wing); đường bay/va chạm dùng kích thước plane_05 chưa kiểm lại theo mesh nhỏ hơn.

## Map_02 resync từ Map5.unity 2026-11-27 15:49 + select.js (2026-11-27)
- Đã làm: chạy lại `build_map2.mjs --step graph|layout|bundle`. Đổi: serviceTrunk 8 -> 9 (thêm Service_Centre (2)), points 45 -> 41, slot join/gate branch dùng Service_Centre (2); gate0/1/3 mất điểm Gate_*_Out, gate2 và gate1 cùng Gate_0_In (cảnh tác giả bỏ điểm). Giữ nguyên: entryTrunk 7, spawn/exit, thứ tự slot P_Slot_3,2,0,1 + reverseOut, camera outro [-126.9,361.8,-110.5]. Id node đổi toàn bộ (TestMap5 không còn là instance FBX). `select.js` chỉ còn diff 3 dòng (bản kia đổi CRLF->LF toàn file).
- Đang mở: sim bot map2 chạy hết (4 máy bay) nhưng route gate2/gate1 trùng điểm vào chưa xem bằng mắt.

## Map_03 dữ liệu từ Map6.unity (2026-11-30)
- Đã làm: `pipeline/scene/build_map6.mjs` -> `data/maps/map3/map3.json` (2175 node, models +18, materials +4, layout 4 ô đỗ/4 gate, config = Map_02), GLB `data/models/m6*`, `docs/MAP3.md`. Dữ liệu Map_01/02 không đổi byte (đã kiểm sha256).
- Đang mở: chưa đăng ký map3 trong Studio; camera Map6 vẫn như Map5 (gate có thể sát mép khung); chưa chụp ảnh/sim bot.
- Bước tiếp theo: đăng ký map3, mở Studio kiểm camera/gate, chạy sim.

## Map_04 dữ liệu + đăng ký từ Map7.unity (2026-11-30)
- Đã làm: `build_map7.mjs` -> `data/maps/map4/map4.json` (908 node, models +12, materials +10), GLB `m7_*`, `docs/MAP4.md`, đăng ký `maps.js` + `build.mjs` (không có export-cli list, `map_panel.jsx` lấy từ MAPS), test map_tab/map_tab_ui thêm Map_04 (pass), `tools/map4_qa_shot.mjs`, `map4_route_shot.mjs`. Camera levelPatch (pos -167.1,317.8,-168.5; ortho 80): 4 ô + 4 gate trong khung dọc theo phép chiếu.
- Đang mở: chưa xem ảnh thật (headless không có WebGL); chưa chơi tap/export; shader nước/thác (`world.js`, `coastal_water.js`) cho `m7_road` Plane.033/037 do agent khác.
- Bước tiếp theo: mở Studio trên máy có GPU kiểm camera/đường; chơi bot tới CTA; hiệu ứng nước + thác.

## Nước + thác nước Map_04 (2026-11-30)
- Xong: `src/runtime/waterfall.js` (shader nước trong, thác cuộn, sóng vòng, bọt, 1 draw call sương/bọt khí), nối vào `world.js`, ảnh `data/_shots/map4/`, mục trong `docs/MAP4.md`.
- Đang mở: chưa đo kích thước export Map_01 (chỉ tăng code runtime); chưa thử trên mobile thật.
- Tiếp theo: tinh chỉnh màu/độ đậm sương theo ảnh tham chiếu khi có máy GPU.

## Map_04 đổi nguồn sang Map8.unity (2026-12-01)
- Đã làm: `pipeline/scene/build_map8.mjs` (copy build_map7, GLB `m8_*`), `airport_layout.mjs` thêm `paint` (+ `LAYOUT_MANAGED_GATES`), `waterfall.js` nhận `m[78]_`, `data/maps/map4/*` sinh lại (936 node, materials +16 gồm 6 material sơn `M_Plane_*_2/3` + texture), camera levelPatch tính lại (focus 28.1,19.9, ortho 86), `docs/MAP4.md` mục PaintShop (hợp đồng `layout.gates[i].paint`). map_tab/map_tab_ui pass; Map_01/02/03 sha256 giữ nguyên.
- Đang mở: agent PAINT dùng `paint` trong sim/view (lift, khói tại `paint.smoke[].pos`, đổi material); chưa xem ảnh thật; 4 GasStation cũ vẫn trong scene.
- Bước tiếp: PAINT nối runtime; kiểm khoảng trống HUD với ortho 86.

## Map_04 = Map8.unity + PaintShop (2026-12-01)
- Đã làm: data Map8 (`build_map8.mjs`, commit d10d52b, 936 node, `layout.gates[i].paint`), runtime PaintShop (sim.js, view.js, view_paint.js, world_props.js; commit ba90e32). `paint_sim_test` (map4 thật) và `airport_sim_test` (22) pass; Map_01..03 data sha không đổi.
- Đang mở: `airport_view_test` (trình duyệt) treo trên máy này nên view (bệ nâng, khói, đổi Material) chưa kiểm bằng mắt/trình duyệt; `smokeNodes` rỗng (khói đặt theo `paint.smoke[].pos`); GasStation cũ còn trong graph Map8; HUD ở orthoSize 86 chưa kiểm; chưa chơi tap thật/export.
- Bước tiếp theo: chạy lại `airport_view_test` khi máy rảnh, xem Preview Map_04 trong Studio, export thử (lượt có phép).

## Worker sơn: clip Painting + lọ Spray_color (2026-12-01)
- Đã làm: clip `Painting` (MC_Worker_Color.anim) đã bake sẵn trong `data/models/worker.glb`; sim phát `worker.anim='Painting'` + `hose:true` khi sơn (`sim.js` snapshot), `view.js` gắn node `Spray_color` (Worker prefab, nhánh GeneratedRightHandEquipment, = `layout.gates[i].fuelHose`) vào xương Wrist_R như Gas_Can. `paint_sim_test` + `airport_sim_test` pass.
- Đang mở: chưa kiểm bằng trình duyệt (gascan_hand_test chỉ chạy gate Map_01; vị trí lọ trong tay chưa xem ảnh).

## Bot_3 mới + khói sơn (2026-12-01)
- Đã hoàn thành: `plane_05b.glb` (Bot_3 từ `Plane_05 1.fbx`), PLANE_MODELS/wing_trails/tests đổi; khói sơn view_paint theo VFX_Smoke_Washing; layout Map_04 sinh lại không đổi; build + map_tab/paint_sim/paint_view pass.
- Đang mở: texture Bot_3 và 2 bản sơn không khớp UV mới (cần texture mới từ tác giả); chưa nhìn Map8 bằng mắt có khói.
- Bước tiếp theo: khi có texture mới, convert lại `t_plane_05*` và `embed_textures.mjs plane_05b`.

## Khói sơn VFX_Smoke_Washing (2026-12-01)
- Đã hoàn thành: emitter CPU `src/games/airport/smoke_emitter.js` (3 system Unity: sương, Ball, explode; 3 draw call), texture nhúng `smoke_tex.js` + `data/textures/vfx_smoke_*.webp`, `view_paint.js` dùng phiên sơn theo `painting`, test `paint_view_test.mjs`, bảng thông số ở `docs/MAP4.md`.
- Đang mở: chưa chụp trong scene Map8 thật (chỉ harness), không sort hạt theo độ sâu.
- Bước tiếp theo: nhìn bằng mắt khói trong Preview Map_04 và chỉnh `SIZE_BOOST` nếu cần.

## Map_02_Noel (2026-12-12)
- Đã làm: map `map2noel` dẫn xuất từ bundle Map_02 (`src/shared/map2_noel.js`), trang trí view-only `src/runtime/noel.js` (tuyết 1 draw call, đèn+sao 111 cây nền, mũ trên nhà `Building_*`, mũ + đèn cánh trên máy bay, quà/cây thông lớn/người tuyết là `addedNodes` `noel:*`). `docs/MAP2_NOEL.md`; `map2_noel_test` + `map_tab_test` + `npm run check` pass; ảnh Scene/Preview đã xem (không lỗi console).
- Đang mở: chưa có dây đèn bám tường, chưa trang trí `M5_House`, chưa có ô Inspector cho `count/height`, chưa chạy `npm test` đủ bộ và `npm run build` đầy đủ (mới `--fast`), chưa đo draw call máy yếu; Edit tab không hoạt họa tuyết (chỉ vẽ khi dirty).
- Bước tiếp theo: tác giả xem Preview Map_02_Noel, dời `NOEL_NODES` trong Scene, rồi export thử.

## Map_02_Noel vòng 2 (2026-12-12)
- Đã làm: cây thông chính thay `M5_tower (1)` (ẩn qua `TOWER_HIDE`) + cây phụ làm lại (6 tầng phủ tuyết, 3 dây bóng + quầng sáng, dây kim tuyến, bóng lớn, sao 3D), 6 cụm quà nhiều kiểu, dây đèn quanh mái nhà, worker mặc đồ ông già Noel (đổi màu texture + mũ + râu).
- Đang mở: râu/mũ worker chỉ xem ở ảnh nhỏ (chưa cận cảnh); dây đèn tính theo bao lồi nên nhà lõm có thể lệch; cây chính che tháp điều khiển cũ (tháp bị ẩn, ảnh hưởng gameplay: không).

## Tải âm thanh lên cho Audio Lab (2026-12-12)
- Đã làm: port từ LumberCityStudio (xem `docs/AUDIO.md` §14): nút tải lên ở thư viện / nhạc nền / từng sự kiện, nén MP3 chuẩn Luna, lưu `level.audioUploads`, export một lần trong audio bank, preflight kiểm định dạng. `audio_upload_test` (31), `audio_engine_test`, `audio_catalog_test`, `audio_budget_test`, `audio_decode_test`, `check` pass; smoke trình duyệt tải WAV -> MP3 mono 48 kHz và gán cho `cash_collect` OK.
- Đang mở: `preflight_test` fail ở mục "budget" (ngưỡng dung lượng, không liên quan âm thanh; chưa xác nhận có sẵn trên HEAD); `audio_upload_ui_test.mjs` chưa chỉnh cho airport; `package-lock.json` chưa có lamejs; chưa kiểm export thật phát clip tải lên trong trình duyệt.

## Worker đội mũ Noel + "Đặt làm mặc định" theo Map (2026-12-12)
- Đã làm: sửa `santaWorker` (mũ + râu hiện đúng chỗ trên đầu: bán kính đầu theo `Head_M`, cập nhật matrixWorld trước `attach`); mục "Đặt làm mặc định" ở tab Map (`store.mapDefault/setMapDefault/clearMapDefault`, i18n, `map_panel.jsx`), port từ LumberCity. Smoke trình duyệt: đặt mặc định map3 -> chuyển map -> quay lại nạp đúng, xoá được.
- Đang mở: mặc định chỉ nằm trong trình duyệt (không ghi vào mã nguồn; tệp dự án được tải xuống để tác giả đưa vào `data/templates`); mũ worker chỉ kiểm ở ảnh cận cảnh tư thế T, chưa xem khi worker đang chạy animation.
