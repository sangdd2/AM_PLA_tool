# Báo cáo hoàn thành ThoMocStudio và ma trận tính năng đối chiếu LumberCityStudio

Ngày lập: 2026-11-26. Nguồn số liệu: lịch sử git của `Tools/ThoMocStudio` (28 commit), báo cáo của các agent và kết quả test chạy trong session làm việc này.
Chuẩn đối chiếu: `LumberCityStudio/docs/ACCEPTANCE_MATRIX.md` (mã A1–H1 giữ nguyên để so sánh).

Quy ước cột **KQ** (ghi đúng những gì đã chạy, không suy diễn):
- **ĐÃ KIỂM**: có test tự động chạy qua trong session (tên test ghi kèm), hoặc đã xem ảnh chụp.
- **CÓ, CHƯA KIỂM**: tính năng đã làm nhưng chưa có test hoặc chưa chạy lại trong session.
- **TRƯỢT**: test chạy và báo lỗi.
- **KHÔNG CÓ**: ThoMocStudio không có tính năng này (khác với LumberCity do khác game).

---

## 1. Tóm tắt

| Mục | Nội dung |
|---|---|
| Sản phẩm | Studio offline (Three.js + Preact) xuất playable ad HTML cho game sân bay Unity `Assets/Scenes/Map4.unity`. Giao diện tiếng Việt, có chuyển EN. |
| File giao | `dist/ThoMocStudio.html`, khoảng 10 MB (một file, chạy offline). |
| Trạng thái | Dùng được: xem thử, chơi thử, chỉnh Cảnh, đường đi, Giao diện, Mở đầu và Kết, Hướng dẫn, Thanh nhiệm vụ, Xuất bản. Xuất đúng định dạng từng mạng mới được kiểm một phần (xem mục 4). |
| Chưa nghiệm thu | Mọi dòng P0 chưa có người ký. Chưa chạy bộ test đầy đủ `tools/test_all.mjs`. Chưa thử trên điện thoại thật hay mạng quảng cáo thật. |
| Lỗi test còn mở | `airport_view_test` (tap area ≥ 44 px, do kích thước nút bạn tinh chỉnh), `editor_tutorial_test` (intro fov 11), và các lỗi có từ trước: `ui_inspector_test`, `ui_runtime_test`, `introoutro_multiselect_test`, `editor_i18n_test`, `land_check`. |

---

## 2. Thời gian hoàn thành

### 2.1 Mốc theo commit (giờ địa phương, UTC+7)

| Ngày | Khoảng commit | Số commit | Nội dung chính |
|---|---|---|---|
| 11-20 | 11:49 → 15:12 | 3 | Khởi tạo git với toàn bộ Studio Map4; chơi thử và xuất dùng giao diện theme có sẵn; sửa xem thử (xoay, phát lại, tốc độ) và thước giao diện. |
| 11-21 → 11-24 | không có commit | 0 | Không có lịch sử trong git. Không biết công việc diễn ra thế nào trong các ngày này. |
| 11-25 | 08:32 → 17:21 | 16 | Đồng bộ Scene; tăng tốc khi vào; sprite "Linh tinh"; Intro/Outro "Vui nhộn"; nút "Đồng bộ từ Scene"; EndCard dọc/ngang tách riêng; thứ tự bóng theo ô đỗ và giãn cách máy bay; Gas_Can ở tay worker; màu theo Unity; làm sáng máy bay; nút mở khóa luôn trên nút máy bay; hiện tiền ở trạng thái thu tiền; tự co chữ ruy băng; đổi chữ nút theo cây xăng; sửa xóa khối Intro/Outro; port thanh nhiệm vụ và chỉnh theo prefab. |
| 11-26 | 09:48 → 11:27 | 9 | Đặt project của bạn làm mặc định; ký hiệu "$"; EndCard một dòng; sửa hướng dẫn (chữ lưu, vị trí, bàn tay, camera); ô rộng và cỡ chữ thanh hướng dẫn; bỏ hiệu ứng ép của EndCard. |

Lưu ý khi đọc mốc:
- Commit đầu (11-20 11:49) là `git init` của Studio đã có sẵn. Thời gian làm Studio trước đó **không được ghi** trong git nên báo cáo này không tính.
- Tổng thời gian có lịch sử: 3 ngày lịch có commit (11-20, 11-25, 11-26), cách quãng 4 ngày không có commit.
- Phần lớn khối lượng (25 trên 28 commit) nằm trong 2 ngày 11-25 và 11-26, mỗi ngày làm theo lượt: bạn báo lỗi hoặc yêu cầu, chia việc cho agent, build, commit.
- Đây là thời gian đồng hồ của lịch sử commit, không phải giờ công.

### 2.2 Thời gian chạy của agent (các việc có số liệu trong session)

| Việc | Agent | Thời gian chạy |
|---|---|---|
| Port Thanh nhiệm vụ (sim, view, validate, panel, test) | Sonnet | khoảng 11 phút |
| Sửa không xóa được khối Intro/Outro và bỏ "Chữ {game}" | Sonnet | khoảng 12 phút |
| Chỉnh giao diện thanh nhiệm vụ theo `TaskLayer.prefab` (12 sprite) | Sonnet | khoảng 22 phút, bị ngắt một lần do giới hạn 5 giờ |
| Thêm "$" cho mọi giá tiền | Haiku | khoảng 9 phút |
| EndCard hai dòng chữ | Sonnet | khoảng 27 phút |
| Hướng dẫn: chữ, bàn tay, camera | Sonnet | khoảng 37 phút |

Các việc nhỏ (đổi chữ nút, sửa chỉ vài dòng) mình làm trực tiếp, không qua agent, nên không có số liệu thời gian chạy riêng.

---

## 3. Ma trận tính năng đối chiếu `ACCEPTANCE_MATRIX.md`

Mức P0/P1/P2 giữ như ma trận LumberCity. Cột "LumberCity" cho biết dòng tương ứng có trong ma trận gốc không. Hàng "KHÔNG CÓ" là phần của LumberCity không áp dụng cho game sân bay.

### A. Nền tảng Studio

| ID | Tính năng | Mức | LumberCity | ThoMocStudio | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|---|---|
| A1 | Build ra 1 file offline | P0 | ≈ 11 MB | 1 file khoảng 10 MB (`npm run build`) | CÓ, CHƯA KIỂM | Build chạy được nhiều lần trong session; chưa so sha256 hai lần liên tiếp, chưa mở `file://` kiểm request mạng. `build_test`, `check_tree_test`, `isolation_test` có trong repo, chưa chạy lại. |
| A2 | Khởi động và dock | P0 | có | Dock, panel, bố cục | ĐÃ KIỂM (một phần) | `ui_editor_test` (18), các test mở shell chạy qua; `dock_core_test`, `editor_boot_test` chưa chạy lại trong session. |
| A3 | Template và dự án | P0 | 3 template | 1 template (Map_1 sân bay) lấy từ project của bạn; mở/lưu `.lcproj.json`; tự lưu | CÓ, CHƯA KIỂM | `data/templates/build.mjs --check` báo "template up to date". Project cũ không tự nhận mặc định mới. |
| A4 | Hoàn tác / làm lại | P0 | có | Có (xóa khối rồi undo khôi phục được) | ĐÃ KIỂM (phần Intro/Outro) | `introoutro_delete_test`. Phần Cảnh chưa chạy lại. |
| A5 | Song ngữ VI/EN | P1 | có | Có | TRƯỢT | `editor_i18n_test` báo lỗi có từ trước (khóa `scene.camera` thô). |
| A6 | Phân vai | P2 | có | Có (`role.js`) | CÓ, CHƯA KIỂM | `role_test` chưa chạy lại. |
| A7 | Biến thể | P0 | có | Biến thể "Nhanh" có sẵn | CÓ, CHƯA KIỂM | `shell_flow_test` chưa chạy lại. |
| A8 | Tab Map (Map_1…Map_5) | P0 | có | KHÔNG CÓ (chỉ một map sân bay) | KHÔNG CÓ | Khác game. |

### B. Mô phỏng và lối chơi

| ID | Tính năng | Mức | LumberCity | ThoMocStudio | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|---|---|
| B1 | Sim tất định | P0 | có | Sim bước cố định 0.02 s, có seed; test xác định chạy | ĐÃ KIỂM | `airport_sim_test` (20 ca, gồm giãn cách máy bay tất định). `net_determinism_test`, `orientation_independent_test` chưa chạy lại. |
| B2 | Kinh tế và nhịp | P0 | khớp Unity | Tiền, giá mở khóa, thưởng/máy bay lấy từ cấu hình Unity | ĐÃ KIỂM (sim) | `airport_sim_test`. `estimateAirportEconomy` chưa tính hệ số tăng tốc khi vào; bot Unity chuẩn chưa đối chiếu lại. |
| B3 | Mở khóa | P0 | 2 bước | Nút mở khóa theo ô đỗ và gate; luôn nằm trên nút máy bay (z 200) | ĐÃ KIỂM | `bubble_zorder_test`, `airport_view_test` (mua bằng chạm thật). |
| B4 | Nút trên máy bay (thay xe tải) | P0 | có | Nút "Đổ xăng" / "Cây xăng bận" / "Thu tiền" kèm số "$"; thứ tự theo ô đỗ | ĐÃ KIỂM | `bubble_zorder_test` (thu tiền hiển thị "+$600"). Thu tiền kiểm bằng bản sao snapshot ép trạng thái, chưa kiểm trên sim chạy thật. |
| B5 | Xếp hàng lên xe (cargo) | P1 | có | KHÔNG CÓ | KHÔNG CÓ | Khác game. |
| B6 | Xưởng cưa, forklift | P1 | có | KHÔNG CÓ | KHÔNG CÓ | Thay bằng đường máy bay, worker đổ xăng. |
| B6' | Đường đi máy bay, ô đỗ, gate, exit | P0 | n/a | `routesSampled` từ Scene; giãn cách `planeSpacing`; tăng tốc khi vào | ĐÃ KIỂM (sim) | `airport_sim_test`. Chưa xem lại hình học đường đi sau lần sync scene mới nhất. Scene tự tham chiếu chéo gate Slot (1) và Slot (2). |
| B7 | Nhân vật | P1 | có | Worker, clip Unity thật, Gas_Can theo xương tay | CÓ, CHƯA KIỂM | `gascan_hand_test` có trong repo, chưa chạy lại. Hướng Gas_Can và gate 3 chưa kiểm. |
| B8 | Hiệu ứng (FX) | P1 | có | FX panel, Intro/Outro "Vui nhộn" (`fun_fx`) | CÓ, CHƯA KIỂM | `fx_*_test` chưa chạy lại. |
| B9 | Auto CTA | P0 | có | Có (`autoCtaOf`) | CÓ, CHƯA KIỂM | |
| B10 | Bot tự chơi | P2 | có | `createBot` | CÓ, CHƯA KIỂM | |

### E. Editor

| ID | Tính năng | Mức | LumberCity | ThoMocStudio | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|---|---|
| E1 | Cảnh (Scene) | P0 | có | Cảnh, cây đối tượng, gizmo, sửa đường đi (`route_editor`) | CÓ, CHƯA KIỂM | `scene_airport_test`, `route_editor_test`, `route_edit_test` chưa chạy lại. |
| E2 | Lối chơi (Gameplay) | P1 | có | Tab Lõi chơi, có nhóm "Thanh nhiệm vụ" | ĐÃ KIỂM (phần thanh nhiệm vụ) | `taskbar_test` (6). |
| E3 | Giao diện (UI editor) | P0 | có | WYSIWYG, inspector, theme, EndCard dọc/ngang tách riêng | ĐÃ KIỂM; một phần TRƯỢT | `ui_editor_test` (18), `ui_endcard_split_test`. Trượt: `ui_inspector_test`, `ui_runtime_test` (lỗi có từ trước). |
| E4 | Audio Lab | P1 | có | Có (`src/app/audio_lab`) | CÓ, CHƯA KIỂM | `audio_*_test` chưa chạy lại. Chưa nghe thử bằng tai. |
| E5 | Mở đầu và Kết | P0 | có | Timeline, preset "Vui nhộn" và các preset khác; xóa khối; EndCard một dòng; không ép icon xoay hay CTA nhấp nháy | ĐÃ KIỂM; một phần TRƯỢT | `introoutro_delete_test`, `endcard_one_name_test`. Trượt: `introoutro_multiselect_test` (lỗi có từ trước), `editor_tutorial_test` (intro fov 11). |
| E6 | Dòng thời gian, chơi thử | P1 | có | Xem thử: phát/dừng/tua/tốc độ/xoay | ĐÃ KIỂM | `preview_controls_test` chạy trong các vòng trước; `recording_test`, `film_timeline_test` chưa chạy lại. |
| E7 | Hướng dẫn (tutorial) | P0 | gộp trong E5/E2 | Chữ lưu VI/EN, ô rộng và cỡ chữ thanh hướng dẫn, bàn tay chỉ khi cây xăng còn chỗ, camera trượt tới bàn tay | ĐÃ KIỂM (logic) | `tutorial_rules_test` (28), `tutorial_gating_test`. Camera trượt chưa có test riêng. |
| E8 | Thanh nhiệm vụ | P1 | có (`taskbar`) | Port từ LumberCity, dùng sprite từ `TaskLayer.prefab`, tắt mặc định ở code nhưng bật trong template của bạn | ĐÃ KIỂM (logic, HUD) | `taskbar_test` (6), `airport_view_test`. Chưa so được bằng mắt với Unity; font Baloo chưa có. |

### F. Xuất bản playable ad

| ID | Tính năng | Mức | LumberCity | ThoMocStudio | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|---|---|
| F1 | Preflight | P0 | có | `preflight.js`, `preflight_editor.js` | CÓ, CHƯA KIỂM | `preflight_test` chưa chạy lại. |
| F2 | Export HTML đơn | P0 | có | `src/export/index.js` | CÓ, CHƯA KIỂM | Không chạy `export_studio` theo yêu cầu. Bạn đã tự xuất bản AppLovin (khoảng 2.5 MB, 50.7% giới hạn 5 MB, theo `meta.publish.last` trong project của bạn). Mình chưa mở file xuất để kiểm. |
| F3 | Export theo mạng | P0 | 10 mạng trả phí + generic/mraid/luna | `networks/` (hồ sơ, đóng gói, validate) | CÓ, CHƯA KIỂM | `net_*_test`, `netui_*_test` chưa chạy lại. Mới có dấu vết xuất AppLovin. |
| F4 | Xuất trên di động | P0 | có | Chỉ dọc cho HUD Map4; EndCard có ngang | CÓ, CHƯA KIỂM | `export_mobile_test` chưa chạy lại. |
| F5 | Link cửa hàng | P0 | có | Link Android có trong template (`play.google.com/...manager.tycoon`), iOS để trống | CÓ, CHƯA KIỂM | iOS trống: cần xác nhận cảnh báo preflight. |
| F6 | Âm thanh khi xuất | P1 | có | `audio_budget_test` có trong repo | CÓ, CHƯA KIỂM | |

### G. Khoảng trống đã biết (đối chiếu mục G của LumberCity)

| ID | Hạng mục | Tình trạng ThoMocStudio |
|---|---|---|
| G1 | mraid, luna | Chưa thử trên mạng thật. |
| G2 | Điện thoại thật | Chưa thử. Chỉ giả lập trình duyệt. |
| G3 | Âm thanh | Chưa nghe bằng tai. |
| G4 | Độ giống Unity | Màu đã chỉnh gần (sea, sun, plane lift) nhưng chưa so đủ vùng: cát hơi nhạt, mặt bên đá hơi xanh, chưa so vạch trắng và tường; thân `plane_01` còn tối trong bóng. Font Baloo Bhaijaan của thanh nhiệm vụ không có trong repo. Shader toon, particle, TextMeshPro không giống 100%. |
| G5 | `platform_golden` | ThoMocStudio không có test này. |
| G6 | Font Museo Sans Rounded | Theme dùng chung font này: cần xác nhận giấy phép như LumberCity. |
| G7 | Khoảng trống riêng của sân bay | (a) Scene có gate Slot (1) dùng chung điểm worker với Slot (2). (b) `spawnClearDistance` mặc định 0, nhịp spawn thực tế khoảng 4 s ở cấu hình gốc. (c) Còn khả năng máy bay chồng nhau ở giao lộ. (d) Dự án đã lưu giữ layout cũ cho tới khi bấm "Đồng bộ từ Scene". (e) Kích thước nút theo thiết kế của bạn nhỏ hơn 44 px chạm tối thiểu. (f) Chồng lớp: thanh nhiệm vụ (z 300) và nút mở khóa (z 200) có thể nằm trên popup, tooltip hoặc EndCard; chưa kiểm hết. |

### Hàng riêng của ThoMocStudio (không có trong ma trận LumberCity)

| ID | Tính năng | Mức | KQ | Ghi chú |
|---|---|---|---|---|
| T1 | Đồng bộ từ Scene (layout, đường đi) | P0 | CÓ, CHƯA KIỂM bằng test | Nút trong tab đường đi; pipeline `build_scene_graph`, `build_env`, `airport_layout` đã chạy lại, template cập nhật. |
| T2 | Bố cục EndCard tách dọc và ngang | P1 | ĐÃ KIỂM | `ui_endcard_split_test`. |
| T3 | Màu và ánh sáng theo Unity | P1 | CÓ, CHƯA KIỂM đủ | Xem G4. |
| T4 | Template mặc định = project của tác giả | P1 | ĐÃ KIỂM (build) | `data/templates/user_default.json` rồi `build.mjs`; chưa mở project mới trong trình duyệt để so từng cài đặt. |

---

## 4. Điều kiện ký nghiệm thu (đối chiếu mục H)

| Điều kiện | Hiện trạng |
|---|---|
| Mọi dòng P0 = ĐẠT có ngày và người kiểm | Chưa. Nhiều dòng P0 mới ở mức "CÓ, CHƯA KIỂM" hoặc ĐÃ KIỂM một phần. |
| Dòng P1 TRƯỢT có ngoại lệ và hạn sửa | Cần lập cho: `editor_i18n_test`, `ui_inspector_test`, `ui_runtime_test`, `introoutro_multiselect_test`, `editor_tutorial_test` (intro fov), `airport_view_test` (tap area). |
| `test_all` xanh | Chưa chạy bộ đầy đủ. Mới chạy các test nêu ở cột Bằng chứng. |
| Hai lần build cùng sha256, `npm run check` ok | Chưa kiểm. |
| G1, G2, G3 có người nhận và ngày | Chưa. |

## 5. Việc nên làm trước khi bàn giao

1. Chạy `npm run test:fast`, sau đó chạy bộ đầy đủ qua `tools/lane.mjs` để có KQ thật cho các dòng "CHƯA KIỂM".
2. Quyết định xử lý 6 test đang trượt: sửa test hoặc ghi ngoại lệ (đặc biệt chạm tối thiểu 44 px so với thiết kế của bạn).
3. Mở file xuất thật (AppLovin và 1–2 mạng khác) trên điện thoại thật, kiểm EndCard, hướng dẫn, thanh nhiệm vụ, bàn tay và camera.
4. So ảnh Game view Unity với Studio theo các vùng chưa so ở G4.
5. Kiểm chồng lớp thanh nhiệm vụ với EndCard, popup, tooltip.
6. Điền link iOS và xác nhận preflight cảnh báo khi link trống.
