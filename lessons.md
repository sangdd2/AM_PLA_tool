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
