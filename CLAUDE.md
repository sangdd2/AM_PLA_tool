# ThoMocStudio – quy tắc chia việc cho agent

- Chỉ dùng agent model **sonnet** và **haiku** (không dùng opus/fable cho subagent).
- Ưu tiên haiku cho việc nhỏ, rõ ràng. **Nếu haiku bị lỗi** (lỗi tool, kết quả sai/không hoàn thành, hết context) thì **giao lại việc đó cho sonnet**.
- Tối đa 4 agent chạy cùng lúc; hai agent không sửa cùng một file.
- Không chạy `export_studio`; không để test chạy ngầm sau khi xong việc (dùng `node tools/lane.mjs -- <cmd>`, kết thúc hết tiến trình).
- UI các Map chỉ chỉnh ở **màn dọc** (portrait); không có layout ngang.

## Quy tắc khi hoàn thành một nhiệm vụ (bắt buộc cho mọi agent)
Trước khi báo cáo xong, agent phải:
1. **GOAL.md**: nếu nhiệm vụ làm đổi phạm vi hoặc trạng thái một hạng mục, cập nhật bảng "Phạm vi đã giao và trạng thái".
2. **lessons.md**: thêm mục ngắn cho mỗi sai lầm, bất ngờ hoặc mẹo đã gặp (Hiện tượng → Nguyên nhân → Cách xử lý). Không có gì mới thì không thêm.
3. **HANDOFF.md**: cập nhật ngày, commit mới nhất, phần "Đã hoàn thành", "Đang mở" và "Bước tiếp theo".
4. Chỉ `git add` các file của mình (kể cả ba file trên) rồi commit; không `git add -A`; ghi các file này vào báo cáo cuối. Nếu hai agent cùng sửa ba file này, chỉ thêm mục mới ở cuối/đúng mục, không viết lại phần của agent khác.

## Từ khoá và nguồn các Map
- **"ThoMocStudio"** = `Tools/ThoMocStudio/` (Studio offline ra `dist/ThoMocStudio.html`); Unity project `/home/sangdd/Game/Tho Moc` chỉ ĐỌC.
- Bảng Map (tab Map của Studio; id trong `src/shared/maps.js`):

| Map Studio | id | Scene Unity (nguồn) | Dữ liệu |
|---|---|---|---|
| Map_01 | `map1` | `Assets/Scenes/Map4.unity` ("Scene Map4") | `data/env.json`, `data/scene_graph.json`, `data/airport_layout.json` (không chạy lại pipeline tại chỗ) |
| Map_02 | `map2` | `Assets/Scenes/Map5.unity` | `data/maps/map2/map2.json`, `pipeline/scene/build_map2.mjs`, `docs/MAP2.md` |
| Map_02_Noel | `map2noel` | = Map_02 (Map5.unity) + trang trí Noel (tuyết, đèn cây, mũ nhà/máy bay, quà, cây thông lớn, người tuyết) | dẫn xuất từ bundle map2 bởi `src/shared/map2_noel.js`, `docs/MAP2_NOEL.md` |
| Map_03 | `map3` | `Assets/Scenes/Map9.unity` ("Scene Map9", mới nhất từ 2026-12-01; logic/HUD như Map6 nhưng Gate dùng **PaintShop**, spec `/home/sangdd/Game/Tho Moc/paintshop.md`) | `data/maps/map3/map3.json`, `pipeline/scene/build_map9.mjs`, `docs/MAP3.md` |
| (cũ) Map_03 | — | `Assets/Scenes/Map6.unity` ("Scene Map6", Gate GasStation) — nguồn Map_03 trước 2026-12-01 | `pipeline/scene/build_map6.mjs` (giữ để tham chiếu) |
| Map_04 | `map4` | `Assets/Scenes/Map8.unity` ("Scene Map8", mới nhất; thay GasStation bằng **PaintShop**, spec `/home/sangdd/Game/Tho Moc/paintshop.md`) | `data/maps/map4/map4.json`, `pipeline/scene/build_map8.mjs`, `docs/MAP4.md` |
| (cũ) Map_04 | — | `Assets/Scenes/Map7.unity` ("Scene Map7", có nước + thác nước) — nguồn Map_04 trước đây, nay thay bằng Map8 | `pipeline/scene/build_map7.mjs` (giữ để tham chiếu) |

- Map_04 (nay là Map8.unity): logic/HUD/giao diện giống Map_03, chỉ khác Gate dùng PaintShop (Scissor_Up nâng worker, khói sơn, máy bay đổi Material) thay vì đổ xăng. Vùng nước + thác nước; chân thác có bọt khí + khói, nước trong veo, gợn sóng do thác tác động (shader/hiệu ứng runtime, xem `docs/MAP4.md`).
- Scene Unity khác: `Map7.unity` (nguồn Map_04 cũ), `Map6.unity` (nguồn Map_03 cũ). `Map1.unity`, `Map 2.unity`, `Map3.unity` là scene LumberCity cũ, KHÔNG thuộc Studio.
- Map_01/02/03/04 dùng chung logic, HUD, giao diện, intro/outro; chỉ khác camera, Hierarchy (model 3D, cách sắp xếp), đường đi tới Gate và Park slot.
- Thêm Map mới: copy `build_map2.mjs` (đổi SCENE/OUT/tiền tố GLB), đăng ký ở `maps.js` + `build/build.mjs` + `export-cli.mjs` + `map_panel.jsx`, cập nhật bảng này.
