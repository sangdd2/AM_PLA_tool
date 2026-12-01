# GOAL – mục tiêu và nhiệm vụ tổng thể

## Mục tiêu
ThoMocStudio là Studio offline (Three.js + Preact, giao diện tiếng Việt, có chuyển EN) để dựng và xuất **playable ad HTML một file** cho game sân bay Unity `Assets/Scenes/Map4.unity` (project `/home/sangdd/Game/Tho Moc`). Studio phải giống Unity về lối chơi, đường đi, giao diện, màu sắc, và xuất được cho các mạng quảng cáo.
Tham chiếu: `/home/sangdd/Game/LumberCity_Tool/Tools/LumberCityStudio` (Studio cùng họ, nguồn của nhiều tính năng) và ma trận `docs/BAO_CAO_THOMOCSTUDIO.md` đối chiếu `LumberCityStudio/docs/ACCEPTANCE_MATRIX.md`.

## Ràng buộc cố định
- HUD Map4 chỉ ở màn **dọc**; riêng EndCard có thiết kế dọc và ngang tách biệt.
- Sim tất định (bước 0.02 s, có seed). Studio, Xem thử, Chơi thử và bản xuất dùng chung một đường code.
- Chỉ agent Sonnet/Haiku (xem `CLAUDE.md`); không chạy `export_studio`.
- Dự án đã lưu giữ bản chụp layout cũ; layout mới chỉ tới project qua nút "Đồng bộ từ Scene" hoặc project mới.

## Phạm vi đã giao và trạng thái
| Hạng mục | Trạng thái |
|---|---|
| Sim sân bay, đường đi từ Scene, ô đỗ, gate, giãn cách máy bay, tăng tốc khi vào | Xong |
| HUD Map4 dọc, nút mở khóa trên nút máy bay, nút máy bay đổ xăng/bận/thu tiền, ký hiệu "$" | Xong |
| EndCard (logo, icon, một dòng tên, CTA), dọc/ngang tách biệt, không ép hiệu ứng | Xong |
| Mở đầu & Kết (timeline, preset "Vui nhộn", xóa khối) | Xong |
| Hướng dẫn: chữ VI/EN, rộng và cỡ chữ, bàn tay, camera tới bàn tay | Xong |
| Thanh nhiệm vụ (port từ LumberCity, sprite từ `TaskLayer.prefab`) | Xong; font Baloo chưa có |
| Màu/ánh sáng theo Unity, Gas_Can ở tay worker | Xong một phần |
| Template mặc định = project đã tinh chỉnh của tác giả | Xong |
| Map_02 (Map5.unity): dữ liệu `data/maps/map2/map2.json`, pipeline `build_map2.mjs`, `docs/MAP2.md` | Xong end-to-end: Studio chạy, pack đủ model, export applovin 3.03 MB chạy được (chưa tinh chỉnh HUD/camera so Unity); 2026-11-26: sửa Asset_Slot trôi khỏi P_Slot, sinh lại từ Map5 mới (1614 node) |
| Map_03 (Map9.unity từ 12-01, Gate PaintShop; trước đó Map6.unity): dữ liệu `data/maps/map3/map3.json`, pipeline `build_map9.mjs`, `docs/MAP3.md` | 12-01 dựng lại từ Map9 (camera chiếu đủ 4 ô + 4 gate, 0 lỗi console, map_tab tests ok; chưa chơi tap/export lại, chưa kiểm ảnh). Trước đó xong: đăng ký, camera dọc chỉnh (levelPatch) thấy đủ 4 ô + 4 gate, chơi tap thật tới CTA 0 lỗi, export applovin 3.13 MB; ảnh `data/_shots/map3/`; 11-30 13:40 sinh lại sau sửa ParkingSlot.prefab (ô đỗ quay 180 độ), QA lại đạt; 11-30 14:xx sinh lại sau khi sửa cấu trúc đường đi (bỏ Service_PosOut, thêm Gate_0_Out (1)), QA đạt; 14:20 nước biển Map_03 dùng shader coastal (regex m[46]_ground) |
| Map_04 (Map8.unity, nước + thác + PaintShop): dữ liệu `data/maps/map4/map4.json`, pipeline `build_map8.mjs`, `docs/MAP4.md` | Dữ liệu (936 node, `layout.gates[i].paint` cho agent PAINT) + đăng ký + camera dọc (levelPatch) xong, 0 lỗi console, map_tab/map_tab_ui pass; chưa có ảnh (headless không WebGL), chưa chơi tap/export; hiệu ứng nước/thác thuộc agent khác |
| Ô đỗ `layout.slots[i].reverseOut` (Xe đi lùi, mặc định true; tab Sân bay) thay cờ cấp máy bay | Xong (sim + UI + test) |
| Nghiệm thu đầy đủ, xuất theo mạng, điện thoại thật | **Chưa** |

Chi tiết và bằng chứng từng dòng: `docs/BAO_CAO_THOMOCSTUDIO.md`.

| Mục Map (Map_01 / Map_02): chuyển map, layout/camera/scene graph theo map (`docs/MAP_TAB.md`) | Code xong, test node + UI qua; Map_02 thật đã nhúng; `map_tab_ui_test` dùng bundle thật |

- 2026-11-26: tăng tốc lúc spawn áp cho cả máy bay bypass (kết thúc tại điểm dừng Emoji). Xong; export hash Map_01 chưa tính lại (không chạy export_studio).

- 2026-11-26: preset intro/outro "Vui nhộn 2" (`fun2`, outro theo PAOutroCamera từng map + reveal ẩn/hiện). Xong, có test node + ảnh Map_01/Map_02; Map_01 chưa có node reveal (graph cũ), HUD chưa ẩn trong outro.
- 2026-11-26: camera outro Map_02 theo PAOutroCamera mới + hiệu ứng xu -> tiền giấy (outro coinRain, coinBurst thu tiền). Xong, test + ảnh trong HANDOFF.
- 2026-11-26: outro ẩn toàn bộ HUD gameplay (`outroHud`), test `introoutro_hud_test` qua.
- 2026-11-26: Map_01 mặc định = project tinh chỉnh mới của tác giả (`Map_4.lcproj.json` -> `data/templates/user_default.json`; tutorial chữ mới, taskBar earn 300, preset fun2 active, publish). Layout giữ của repo. Xong; hash export applovin Map_01 mới `58732c07...`.
