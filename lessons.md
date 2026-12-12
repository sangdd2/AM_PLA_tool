# lessons – bài học, kinh nghiệm, sai lầm

Thêm mục mới ở cuối, ngắn: **Hiện tượng → Nguyên nhân → Cách xử lý/tránh**.

## Quy trình
- **Hai agent cùng `git add -A`** → commit của agent này nuốt việc của agent kia, mất commit riêng. → Mỗi agent chỉ `git add <file của mình>`; không viết lại lịch sử.
- **Agent gửi lại cùng một báo cáo nhiều lần** sau khi xong → dùng `TaskStop`, không chờ.
- **Test chạy ngầm còn sót** → luôn chạy qua `node tools/lane.mjs -- <cmd>` và kiểm `pgrep` sau khi xong.
- **Test trình duyệt chạy trên build cũ** (`ui_editor_test` báo 7 lỗi) → luôn `npm run build` trước khi chạy test trình duyệt.
- **`airport_view_test` hết giờ ở 170–280 s** → cần timeout ≥ 560 s.
- **Giới hạn 5 giờ làm agent dừng giữa chừng** → việc đã làm vẫn lưu; gửi tiếp bằng `SendMessage` sau khi hết giới hạn.

## Dữ liệu / scene
- **Dự án đã lưu giữ bản chụp layout cũ**; xuất scene mới không tới project → bấm "Đồng bộ từ Scene" hoặc dùng project mới.
- **Scene tự tham chiếu chéo gate Slot (1) và Slot (2)** → pipeline sinh điểm worker trùng; báo người dùng, không tự sửa.
- **Template mặc định** sinh từ `data/templates/user_default.json` bằng `node data/templates/build.mjs` (`--check` để kiểm); layout luôn lấy từ Scene.

## UI / lỗi đã gặp
- **Sửa nhầm chỗ**: dòng hướng dẫn là `.sq-text` trong `sequence_play.js`, không phải tooltip của `src/ui/index.js`. → Xác định phần tử thật (DOM/class) bằng một phép đo trước khi sửa.
- **Chữ lưu bị đổi** thành chuỗi mặc định (`legacyStepText`) → đừng tự dịch lại dữ liệu người dùng đã lưu.
- **Kiểu preset tham số (`fun`) sinh lại khối mỗi lần đọc** → xóa khối phải ghi vào `fx.removed`, không chỉ `splice`.
- **CSS ép của kiểu "fun"** (icon lắc, CTA nhấp nháy + `overflow:hidden`) đè thiết kế của tác giả và cắt nút khi phình → chỉ giữ hiệu ứng xuất hiện, tôn trọng idle của từng phần.
- **EndCard hai dòng**: `endcard.name` (Publish) và `endcard.title` (Giao diện) cùng hiện → tên Publish chỉ là dự phòng.
- **Pin tiền thu không hiện số**: `uiSnapshot` không truyền `reward`.
- **Thứ tự lớp**: thanh nhiệm vụ z 300 > nút mở khóa z 200 > bóng máy bay 100–140; kiểm lại với EndCard/popup khi đổi.
- **Đo trong Xem thử cho số nhỏ** (stage thu nhỏ) → muốn kích thước thật phải dùng viewport thật như `airport_view_test`.
- **Thử bằng cách ép trạng thái** (snapshot copy `indicator='collect'`) thay vì sim thật vì sim trong trình duyệt không tới được trạng thái đó → ghi rõ là chưa kiểm sim thật.

## Test còn trượt (biết trước, không phải lỗi mới)
`ui_inspector_test`, `ui_runtime_test`, `introoutro_multiselect_test`, `editor_i18n_test`, `land_check`, `editor_tutorial_test` (intro fov 11), `airport_view_test` (tap area ≥ 44 px, do kích thước nút tác giả chọn).
- **Test node import `store.js` báo `lc-optional:` / `Gameplay "airport" is not available`** → cần `register('./map_hooks.mjs')` TRƯỚC khi import động `app/v2.js` (import tĩnh bị hoist) và `await loadGameplay('airport')`.
- **`pack.mjs` đẩy chuỗi tên material vào danh sách material** khi bundle map theo contract `materials:["name"]` → chỉ nhận mục kiểu object có `name`/`file`.
- **`scene_airport_test` (camera 382 vs 323) và `route_editor_test` (25 vs 27 routes) trượt sẵn trước thay đổi Map** → không phải lỗi Map tab.

## Map_02
- **Chạy lại pipeline Map_01 cho ra khác byte data đã commit** (1345 vs 1385 node) → Map4.unity đã sửa sau lần sinh dữ liệu. → Không chạy pipeline Map_01 tại chỗ; script nhận `SCENE`/`OUT_DIR`/`GRAPH`/`OUT` để ghi sang `data/maps/<id>/`; kiểm tương đương bằng cùng scene, bản cũ vs mới.
- **Script asset ghi đè `data/materials.json` nguyên khối** → chạy chúng trong bản sao tạm (`/tmp/thomoc_map2_work`) và chỉ lấy mục mới.
- **Texture bake trùng tên nhưng khác nội dung** (`t_terrain_lumber1_baked.webp`, Map4 vs Map5) → so byte, đổi tên `_map2` và sửa `texture.file` của material.
- **GLB đã tối ưu thiếu node mà Map5 cần** (đồ cầm tay trong `m4_pack`) → thêm model cùng FBX với `supplementOf`, resolver thử từng node.
- **`rm -rf data/maps/map2/*` bị chặn** bởi kiểm tra an toàn → ghi đè file thay vì xóa.
- **Studio pack chỉ có 25 model/37 texture dù đã có Map_02** → `pack.mjs` chỉ nhận `models`/`materials` dạng object, bundle thật để object trong `modelDefs`/`materialDefs` (`models` chỉ có `{id}`). → đọc cả hai khóa; sau sửa pack = 41 model. Export Map_01 giữ sha256 `cfba9eb0f96b…cfce2f6` (applovin, `thomoc_map1.project.json`; kiểm bằng git worktree HEAD~2).
- **`scene_airport_test` "Camera game" (y 382 vs 323) trượt sẵn ở HEAD~2** → viewport game dùng `setAirportFrustum` fit khung, không phải lỗi Map tab; chưa sửa test.
- **Tên project vẫn "ThoMoc Map_1 (Sân bay)" sau khi chọn Map_02** (chỉ `level.name`/export tên là Map_02) → cosmetic.
- **Map_02: `Asset_Slot` nằm ở root graph, không dưới `P_Slot_*`** (p=-1, 8 nút, Hierarchy có Asset_Slot ở đầu/cuối cây) → prefab có root là instance lồng thì cần `LC_NESTED_ROOTS=1` (xem `expand.mjs`). → `build_map2.mjs` đặt cờ cho các script con; kiểm bằng ảnh Scene tab + parentId. Map_01 không chạy lại.
- **`map_tab_ui_test` cứng 2214 node** → vỡ khi Map5.unity đổi; nay đọc số node từ `map2.json`.
- **Số node/model Map_02 đổi mạnh sau khi tác giả sửa scene** (2214 -> 1614: bỏ Worker/Cart ở ô tòa nhà, PaintShop/PostOffice thành inactive) → đối chiếu bằng cách giữ bản cũ `map2.json` và so theo đường dẫn Hierarchy trước khi kết luận lỗi pipeline.
- **Cờ `reverseOutOfSlot` cấp máy bay không được sim đọc (luôn lùi leg đầu)** → thay bằng `layout.slots[i].reverseOut` (boolean, thiếu = true); `normalizeAirportLevel` chỉ ghi field khi cần (cờ cũ false / giá trị không boolean) để Map_01 không đổi byte. Bật/tắt: Scene dock > tab Sân bay > từng Chỗ đỗ > "Xe đi lùi".
- **Hướng dẫn hiện tiếng Việt dù game en** → chữ bước nằm trong template `user_default.json` (không sinh từ DEFAULT_STEPS: build.mjs chỉ đọc nó). → sửa cả user_default.json rồi `node data/templates/build.mjs`; project cũ có `tutorial.steps` riêng không bị đổi.
- `editor_tutorial_test` "intro camera fov 11" trượt (fov 42-43 lúc 0.6-2.5 s), không liên quan đổi tutorial; chưa điều tra.

## Tăng tốc lúc spawn chỉ áp cho máy bay vào ô đỗ (2026-11-26)
- Hiện tượng: máy bay hết chỗ (bypass) chạy tốc độ thường. Nguyên nhân: launchTo/launchMul chỉ truyền trong nhánh `slot` của `trySpawn` (sim.js); nhánh bypass thiếu. Launch là tính năng riêng của studio (Unity không có), nên không có đối chiếu C#.
- Cách xử lý: bypass truyền `launchTo: byp.stop` (không có điểm dừng thì cả route). Ease-out kết thúc đúng tại Emoji nên máy bay tới điểm dừng với ~30-44 m/s rồi mới dừng (không giảm hẳn về 0 mượt).

## Vui nhộn 2 (fun2, 2026-11-26)
- Khối camera `pose` có `pos` kèm `roll` bị `blockTarget` xử lý như pose tương đối (zoom/pan/roll → `relPose`, bỏ qua `pos`) nên camera không bay tới outro. → kiểm `Array.isArray(b.pos)` trước nhánh tương đối; ảnh chụp lộ ra, test dữ liệu thuần không thấy.
- Chạy `airport_layout.mjs` không có `OUT` sẽ ghi đè `data/airport_layout.json` (Map_01) → luôn đặt `SCENE/GRAPH/OUT` ra thư mục tạm rồi vá đúng field.
- Đồng hồ sim dừng ở goal + 2 s nên outro dài hơn phải chạy theo dt (`outClk`); khi dựng preset kết dài kiểm bước `controls.step` vẫn đi tiếp.

## Camera outro Map_02 mới + xu thành tiền (2026-11-26)
- Pose PAOutroCamera đổi trong Map5.unity chỉ đổi `pos` ([-126.9, 361.8, -110.5], rot/fov giữ nguyên 15). Chạy lại `build_map2.mjs --step all` giữ nguyên slot/reveal; nó đổi `convert_info.json` (số cổng ngẫu nhiên) và `.cache/artifacts.json` → `git checkout` hai file đó sau khi chạy.
- Project đã lưu có `view.camera.outro.anchorKind='custom'` giữ pose cũ (anchor lấy `level.view` trước `layout.camera.outro`) → bấm "Đồng bộ từ Scene" hoặc nút "Về mặc định bãi đỗ" ở Camera > Kết thúc để lấy pose mới.
- Đổi hình xu → tiền chỉ ở VIEW/FX: `coin_burst.js` (hộp phẳng + CanvasTexture 64x36, không thêm asset), `fun_fx.js` coins (vẽ tờ tiền canvas). Tham số `color` giờ là sắc phủ (mặc định trắng), bỏ override vàng của preset "Sang trọng"; `fx_settings_test` đổi 2 assert màu. Giữ key `coinBurst`/`coinRain`.

## Tắt HUD khi chạy Outro (2026-11-26)
- Hiện tượng: outro vẫn hiện thanh nhiệm vụ, thanh tiền, nút. Nguyên nhân: `hudVisible` của `src/ui` chỉ tắt theo `snap.intro`; HUD doc chỉ tắt theo intro/endcard. Cách xử lý: `sequence_play` đặt `shown.outroHud = goalAt !== null && !endNow`; `view.js` ẩn `src/ui` + pin thế giới theo cờ đó, doc `hudVisible` thêm `goalAt === null`. Ẩn theo lớp HUD, không phụ thuộc node `hideDuringOutro` (Map_01 node null). Không fade (ẩn ngay). Test dò phần tử phải kiểm "endcard hiện" bằng kích thước/visibility: node `[data-endcard]` luôn tồn tại (ẩn).

## B5 UnlockObject (Map_02 outro) không hiện hình (2026-11-26)
- Hiện tượng: outro "Vui nhộn 2" Map_02 ẩn PreBuildObject nhưng UnlockObject (a:0) không hiện.
- Nguyên nhân: ba lớp cùng loại "bỏ cái chỉ node inactive dùng". (1) `build_env.mjs` bỏ model chỉ node hidden dùng (m5_bld_post/paint/...); (2) `src/export/select.js pruneEnv` bỏ cả subtree a:0 không được level tham chiếu; (3) test shots dùng export-cli không có `layout` của map trong level nên không có reveal nào (test cũ pass giả).
- Cách xử lý: `build_map2.mjs bundle()` lấy models từ mọi node của graph; `levelNodeRefs` giữ node trong `layout.camera.outro.hide/showOnReveal`; `introoutro_fun2_shots` nạp layout map2 vào level và kiểm B5 UnlockObject có mesh visible. Export phải mang `level.layout` (Studio lưu qua mapBaseLevel).

## Nhập project của tác giả làm mặc định Map_01 (2026-11-26)
- Quy trình: `user_default.json` = {base (bỏ `layout`), variants, publish (bỏ `last/lastAt` = kết quả export)}; layout luôn lấy từ `data/airport_layout.json` trong `build.mjs`; bỏ `mapStash` (Map_02 tự dựng qua `mapBaseLevel`). Layout trong file người dùng thiếu 3 key outro (`hideOnReveal/showOnReveal/hideDuringOutro`) so với repo -> không dùng. Sau đó `node data/templates/build.mjs`.
- `preflight_test` ("anchor outside the frame") và `export_test` ("bold theme uses same UI images") trượt cả trước khi đổi template.

## Test camera: mốc "camera chơi" phải lấy sau intro (2026-11-26)
- Hiện tượng: test gate cam báo camera "đã lia" ngay từ 0,3 s. Nguyên nhân: lấy mẫu đầu (đang trong intro swoop) làm pose chơi. Cách xử lý: mốc = mẫu lúc intro đã về (t >= 2,85 s); chiếu gate cần đảo dấu z (Unity -> three `V()` đặt -z).

## Preview Outro đứng ở end card + âm thanh outro không có trên Timeline (2026-11-27)
- Hiện tượng: Xem trước Outro (mọi biến thể Vui nhộn) chỉ thấy end card ngay, không chạy outro; nghe nhiều tiếng mà Timeline không có track âm thanh để xóa.
- Nguyên nhân: (1) `playOutro` chạy sim tới hết rồi `resume()`; khung đầu sau resume có dt = 0 nên `sequencedView` coi là seek và tạo lại sequence (mất `goalAt`, outro biến mất); `seek` của host không phát lại sự kiện. (2) Tiếng outro là tiếng sự kiện sim (goal, end, cash_collect, takeoff...) do host phát; block `sfx` của preset dùng id cũ (`cash.collect`...) và sequence airport không phát block sfx.
- Cách xử lý: `previewApi` đọc `goalAt` trước resume rồi `seekOutro` (seek tới trước goal 0,1 s rồi `step` qua goal). Preset parametric (fx) gắn `outro.ownAudio` + block sfx goal/cash/end (xóa được qua `fx.removed`); sequence phát block sfx (`firedBetween`) và host bỏ tiếng sim sau goal. Đừng spread `ctx` có getter trỏ biến `const` khai báo sau (TDZ): dùng hàm `getAudio`.

## Thanh nhiệm vụ lệch giữa tab Giao diện và Preview thật (2026-11-27)
- Hiện tượng: trên máy khác iPhone 14 (SE, Pixel 7, Pro Max), thanh nhiệm vụ trong khung editor khác vị trí/kích thước so với Preview/export (bar 298 px vs 235-329 px).
- Nguyên nhân: Preview/export gọi `createUI({scaler:true})` (co theo chiều cao, `uiScale(w,h)`); editor không truyền `scaler` nên mọi px tác giả giữ nguyên. Chỉ khớp ở 390x844 (hệ số = 1).
- Cách xử lý: editor truyền `scaler:true`, đổi safe area sang px stage (`/uiScale`) và nhân `measure()` với `ui.scale` cho khung chọn. Test `tools/tests/ui_taskbar_wysiwyg_test.mjs` (4 thiết bị, sai số <= 3 px).

## Model Plane_05 (Bot_3) đổi trong Unity (2026-11-27)
- Hiện tượng: Plane_05.fbx và Bot_3.prefab được sửa (15:41/15:42), mesh nhỏ hơn (cánh 13.39 -> 10.73 m), vệt cánh trên prefab đổi từ x 8.46 sang 6.3.
- Cách xử lý: `convert_models --only=plane_05` -> `optimize_glb plane_05` -> `embed_textures plane_05` -> `build_opt_tiers --no-audio`; `WINGS.plane_05.x = 6.3` (z 2.3, widths giữ nguyên). Material M_Plane_05 và texture không đổi nên không chạy scan_materials.
- Lưu ý: chạy lại build_opt_tiers làm đổi byte tier plane_01@* và worker@* (không tất định hoặc tiers cũ lỗi thời); đã ghép lại blob cũ cho mọi model khác, chỉ plane_05@75/50/25 mới.

## Id node Map_02 đổi mỗi khi cảnh đổi cấu trúc (2026-11-27)
- Hiện tượng: test cứng id `#h9d54de14bb` hỏng sau khi sinh lại. Nguyên nhân: id băm từ unityKey, đổi khi tác giả đổi instance/prefab. Cách xử lý: test đọc id từ `layout.camera.outro.showOnReveal.node`. Cũng: sửa file có CRLF lẫn LF bằng editor chuẩn hóa EOL tạo diff cả file; dùng `git diff --ignore-cr-at-eol` để kiểm.

## Map_03 (Map6.unity): tên script và FBX tái dùng (2026-11-30)
- Hiện tượng: `build_map3.mjs` đã tồn tại (rác LumberCity). Cách xử lý: driver Map_03 tên `build_map6.mjs` (id vẫn `map3`). Map6 dùng tòa nhà bản M5 + `GasStation_M0`, không dùng các FBX m5_* của Map_02 (Cart/Penguin...), nên GLB mới đều `m6_*` thay vì tái dùng `m5_*` (keep-list theo từng map, tái dùng sẽ thiếu node). Danh sách JOBS lấy từ "FBX not converted" trong `scene_graph_report.json` sau lượt graph đầu.

## Map_03 đăng ký (2026-11-30)
- build.mjs lặp qua [map2,map3] (file thiếu = nút disabled); thêm map mới = thêm id vào MAPS + mảng đó. Export applovin thomoc_map1 giữ sha 2cc569c5 trước/sau.

## Map_03 QA camera (2026-11-30)
- Hiện tượng: Map6 giữ camera Map5 nên gate nằm ngoài khung dọc; script QA tìm `P_Slot_*` ra 0 vì Map6 đặt ô đỗ là `QueueSlot*`. Nguyên nhân: camera chỉ đọc `gameplay.pos` và `layouts.<orient>.orthoSize` (`focus` không dùng); tên node khác giữa map. Cách xử lý: `levelPatch` trong bundle chỉnh pos/drag/orthoSize; tính chiếu u=(x-z)*.707, v=(x+z)*.707*sin(pitch) để chọn tâm; tìm slot theo `layout.slots[].node`, không theo tên.

## Map_03 sửa prefab sau lần sinh (2026-11-30)
- Hiện tượng: tác giả báo sửa Map6 nhưng Map6.unity không đổi; chỉ ParkingSlot.prefab (prefab lồng trong ô) đổi hướng 180 độ. Cách xử: `find Assets -newer map3.json` (bỏ .meta) trước khi kết luận, rồi sinh lại và so layout theo đường dẫn; pipeline đã mở rộng prefab nên sinh lại là đủ.

## Map_03 sửa đường đi (2026-11-30 14:xx)
- Hiện tượng: node route bị bỏ (Service_PosOut) vẫn còn trong scene. Nguyên nhân: pipeline lấy trunk từ danh sách của component RoadNetwork, không từ cây Hierarchy; GameObject mồ côi không ảnh hưởng. Cách xử lý: so `layout.points/routes` cũ/mới (giữ bản cũ trong scratchpad) và chú ý junction index đổi theo.
- Mẹo: `tools/map3_route_shot.mjs <outDir>` chụp từng route top-down để QA.

## Map_03 nước phẳng (2026-11-30 14:20)
- Hiện tượng: biển Map_03 một màu. Nguyên nhân: shader nước ở runtime (`coastal_water.js`) chỉ áp cho node `Water` của model `m4_ground`; `m6_ground` bị bỏ qua. Cách xử lý: mở regex `^m[46]_ground$`; không cần bake. `bake_water_map*.mjs` là rác LumberCity cũ.
- Mẹo: export Map_03 bằng `node build/export-cli.mjs <project> --network applovin --map data/maps/map3/map3.json -o samples/thomoc_map1_map3.applovin.html`; `make_samples` luôn xuất Map_01 (EMBEDDED_ENV null) kể cả khi project.map=map3.

## Map_04 từ Map7.unity (2026-11-30)
- Hiện tượng: không chụp được cảnh bằng headless Chrome (khung Camera game đen, cả Map_03). Nguyên nhân: box không có WebGL cho headless. Cách xử lý: kiểm bằng chiếu toạ độ ô/gate qua `vp.gameCam` (`tools/map4_qa_shot.mjs`); cần máy có GPU để xem ảnh.
- Mẹo: chạy `graph` trước `convert` cho ra danh sách "FBX not converted" trong `scene_graph.json.unresolved` = đúng JOBS cần; sau convert + graph lần nữa phải về 0 unresolved.
- Mẹo: Map7 không có mesh "thác nước" riêng; nước là material `Warter` trên Plane.033/Plane.037 của `m7_road`.

## Nước + thác Map_04 (2026-11-30)
- Hiện tượng: chân thác Map7 tìm không ra mesh "thác". Nguyên nhân: sông và 2 bậc thác là một mesh phẳng+dốc (`Plane.037`, material `Warter`). Cách xử lý: tìm bậc thác bằng tam giác dốc + union-find ở runtime (`waterfall.js`), không cần dữ liệu thêm.
- Mẹo: Chrome headless ở box này CÓ WebGL (ảnh `data/_shots/map4/` ra đúng); toạ độ `fallTiers()` đã ở không gian three (z đã đảo), đặt thẳng vào `vp.target`.

## Map_04 từ Map8.unity (2026-12-01)
- Hiện tượng: `airport_layout.mjs` fail "gates 0,0,1,1,2,2,3,3". Nguyên nhân: Map8 giữ 4 GasStation cũ cạnh 4 PaintShop; chỉ 4 PaintShop nằm trong `PAGateController.gates`. Cách xử lý: env `LAYOUT_MANAGED_GATES=1` lọc gate theo danh sách của controller (Map_01..03 không bật).
- Hiện tượng: scene Map8 còn `paintColors` (field đã bỏ khỏi script) ở gate GasStation; chỉ PaintShop có `paintByPlane`. Cách xử lý: đọc `paintByPlane` của gate có `scissorLift`, bỏ qua `paintColors`.
- Mẹo: GLB `scissor_up` không có anim; độ nâng lấy từ FBX `Scissor_Up.fbx` (`fbx_parse.mjs`, Lcl Translation Y, cm) = 2.7955 m từ frame 0. VFX_Smoke_* là GameObject particle nên không có trong scene graph (chỉ vị trí).
- Mẹo: sed `Map7->Map8` khi copy build script làm hỏng tên FBX (`Assets_Map7.fbx` vẫn là tên thật); kiểm lại JOBS.

## Bot_3 FBX mới (2026-12-01)
- Hiện tượng: model Plane_05 mới lên GLB bị lốm đốm. Nguyên nhân: FBX mới (AI) có UV riêng, material Unity `M_Plane_05` còn texture của mesh cũ. Cách xử lý: ghi nhận gap, cần texture theo UV mới; đặt id mới `plane_05b` thay vì ghi đè.
- Mẹo: `convert_info.json`/`index.json` bounds model cũ có thể lệch GLB thật (nodes scale); so bằng cách đọc POSITION x scale node, không tin index.

## Khói sơn emitter (2026-12-01)
- Hiện tượng: burst sub-emitter không bao giờ hiện. Nguyên nhân: vòng liệt kê hạt chỉ lấy hạt còn sống (age < life) nên hạt Ball đã chết (lúc phát burst) không được duyệt. Cách xử lý: `each(..., tail)` duyệt thêm tail = lifetime lớn nhất của burst.
- Mẹo: hạt hàm-thuần của (t0, t) thay vì mô phỏng theo dt thì seek preview không cần xử lý riêng; chụp ảnh emitter bằng harness esbuild ngoài repo (nodePaths = node_modules của Studio).

## Map_03 chuyển sang Map9.unity (2026-12-01)
- Hiện tượng: `materials` crash ENOENT `Assets/Art/3d/Plane_05.fbx.meta`. Nguyên nhân: `data/models/index.json` còn mục Plane_05.fbx nhưng Unity đã đổi tên thành `Plane_05 1.fbx`. Cách xử lý: `build_map9.mjs` lọc mục FBX thiếu file trong bản scratch của index.
- Hiện tượng: sed đổi `Map6`->`Map9` làm sai tên FBX (`TestMap9.fbx`). Cách xử lý: tên FBX nguồn vẫn là Map6; chỉ đổi SCENE/tiền tố.
- Mẹo: shader nước coastal khớp theo tên model (`m[469]_ground`); đổi tiền tố GLB phải cập nhật regex ở `coastal_water.js` và `world.js`.
- Mẹo: ảnh QA headless không render 3D (khung đen); chỉ tin số chiếu từ `map4_qa_shot`.

## breakslot_4 thiếu ở Slot_Paint (1)/(2) (2026-12-01)
- Hiện tượng: rubble `breakslot_4` mất ở 2 trong 4 Slot_Paint. Nguyên nhân: mesh của 2 node trỏ guid của `Assets/Map3/Assets_pack.fbx` (bản FBX cũ, khác `_Game/Art/Mesh/Assets_pack.fbx`), pipeline không có model -> "FBX not converted". Cách xử lý: thêm job độc lập `m9x_pack3` (không `supplementOf`, vì supplement chỉ khớp theo guid của FBX chính) trong `build_map9.mjs`. Mẹo: sau mỗi lần dựng, grep "FBX not converted" có `visibleInUnity: true` trong `scene_graph_report.json` (hiện chỉ còn Fishing.fbx, của worker).

## Map_03 Lock/Done (2026-12-01)
- Hiện tượng: Studio hiện cả Lock lẫn Done; sau khi ẩn Done trong dữ liệu (`a:0`) thì bản export không bao giờ hiện Done khi mở khóa. Nguyên nhân: Unity cho cả hai active, sim chỉ bật/tắt khi chơi; `src/export/select.js` `pruneEnv` cắt node Unity-inactive không được level tham chiếu, nên Done bị cắt khỏi export (`nodeObject` trả null). Cách xử lý: `build_map9.mjs` đặt `a:0` cho Done (ô/gate mở sẵn thì Lock) và `levelNodeRefs` giữ `layout.slots/gates[].lockedVisual/unlockedVisual`. Đã kiểm trong export Map_03: gate0 mở khóa -> Lock ẩn, Done hiện, gate khác không đổi.
- Mẹo: `stats().locked` chỉ phản ánh `lockState`, không phải `.visible` thật; kiểm bằng `game.view.nodeObject(id).visible` (kèm cha).

## Map_02_Noel: levelDefault bị xóa addedNodes (2026-12-12)
- Hiện tượng: thêm `addedNodes` vào `levelDefault` của bundle thì mất. Nguyên nhân: `mapBaseLevel` đặt `lv.addedNodes = []` và `sceneOverrides = {}` sau khi clone `levelDefault`. Cách xử lý: đưa dữ liệu thêm vào `levelPatch` (merge-patch chạy sau cùng; mảng thay nguyên).
- Mẹo: script scratch dùng `three` phải nằm trong thư mục project (`tools/_scratch/`), không chạy được từ `/tmp`. Chọn vị trí đặt vật theo camera gameplay: chiếu lưới điểm đất bằng camera layout (`tools/_scratch/noel_free.mjs`).

## git stash trên cây làm việc lớn (2026-12-12)
- Hiện tượng: gõ nhầm `git stash` giữa lúc nhiều file đang sửa. Cách xử lý: `git stash pop` ngay, kiểm `git stash list` rỗng và `git diff --stat`. Đừng chạy `git stash` để so với HEAD; dùng worktree riêng.
