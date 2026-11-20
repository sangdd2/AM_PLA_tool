# ThoMoc Studio: hướng dẫn sử dụng

Studio là **một file**: `dist/ThoMocStudio.html`. Không cần cài đặt, không cần mạng.
Studio dùng để làm quảng cáo chơi thử (playable ad) cho game Thợ Mộc, màn **Map_1: Sân bay**.

## 1. Mở studio
1. Nhấp đúp `dist/ThoMocStudio.html` (mở bằng **Chrome** hoặc **Edge**).
2. Ở trang đầu, chọn mẫu **Map_1: Sân bay** rồi bấm **Tạo dự án**. Dự án cũ nằm ở *Dự án gần đây*.
3. Studio **tự lưu** trong trình duyệt. Muốn gửi dự án cho người khác: bấm **Lưu tệp** (tệp `.lcproj.json`);
   người nhận mở bằng *Mở tệp…* ở trang đầu.
4. Nút **TM** góc trái quay về trang đầu. Nút **EN/VI** đổi ngôn ngữ. **Ctrl+Z** để hoàn tác.

## 2. Chỉnh quảng cáo
- **Biến thể**: thanh trên cùng (*Bản gốc*, *Nhanh*…). Mọi chỉnh sửa áp dụng cho biến thể đang chọn.
- **Cảnh** (màn hình chính): nhấp vào mô hình để chọn; kéo mũi tên để di chuyển (W), xoay (E), phóng to (R).
  Shift+nhấp để chọn nhiều. Bảng bên phải: *Thuộc tính*, *Sân bay* (chỗ đỗ, cổng), *Camera*.
- **Lối chơi** (bảng dưới): tốc độ máy bay, tiền thưởng, giá mở khóa… Nút *Unity* trả về giá trị gốc của game.
- **Giao diện** (nút trên cùng): bấm vào một phần tử (tiền, nút, chữ, màn kết) trên khung điện thoại rồi sửa vị trí,
  chữ, hình, màu ở cột phải. Dọc và Ngang được chỉnh **riêng**.
- **Hướng dẫn** (nút trên cùng): các bước bàn tay chỉ dẫn người chơi (thêm, xóa, đổi thứ tự, đổi chữ).
- **Hiệu ứng** (bảng dưới): bật/tắt và chọn kiểu hiệu ứng (tiền bay, mở khóa, cất cánh…).
- **Âm thanh** (bảng dưới): chọn âm cho từng sự kiện.

## 3. Nút CTA và link cửa hàng
Mở **Xuất quảng cáo** (nút xanh góc phải, Ctrl+E):
- *Màn kết & nút CTA*: chữ nút (mặc định "Chơi ngay"), màu, khi nào hiện màn kết, chạm vào đâu để mở cửa hàng.
- *Link cửa hàng*: **Android** `https://play.google.com/store/apps/details?id=...` và **iOS**
  `https://apps.apple.com/app/id...`. Mẫu để **trống**: khi trống, phần kiểm tra báo **cảnh báo**
  "Chưa có link cửa hàng" và nút CTA không mở được gì. **Phải điền trước khi gửi quảng cáo cho mạng.**

## 4. Giảm dung lượng
Bảng **Tối ưu** (bảng dưới): chọn mức *Nhẹ nhất / Cân bằng / Đẹp nhất* cho ảnh, âm thanh và mô hình 3D.
Dung lượng ước tính hiện ngay. Các mạng giới hạn **5 MB**; mẫu hiện tại (Đẹp nhất) khoảng **2,1 MB** (Google: 1,7 MB zip), Nhẹ nhất khoảng 1,7 MB.

## 5. Chơi thử
Bấm **Xem thử** (Ctrl+Enter): quảng cáo chạy thật trong khung điện thoại; đổi Dọc/Ngang, tua nhanh, xem sự kiện.

## 6. Xuất cho từng mạng quảng cáo
1. Bấm **Xuất quảng cáo**. Chọn biến thể cần xuất và các mạng (AppLovin, Unity Ads, Mintegral, Google Ads…).
2. Bấm **Kiểm tra**: mục **lỗi** (đỏ) chặn việc xuất, **cảnh báo** (vàng) nên xem lại.
3. Bấm **Xuất**: mỗi mạng một tệp (nhiều bản: *Tải tất cả (zip)*). AppLovin / Unity / Mintegral = một tệp `.html`; Google Ads = tệp `.zip`.
4. Mở tệp vừa xuất bằng Chrome để xem lại trước khi tải lên trang quản lý của mạng.

Mẫu đã xuất sẵn nằm trong `samples/` (kích thước: `samples/SIZES.md`, kết quả kiểm tra: `samples/PREFLIGHT_*.md`).

## Dành cho lập trình viên
`npm ci`, `npm run build`, `npm test` (xem `TEST_REPORT.md`), `node tools/make_samples.mjs`,
`node build/export-cli.mjs data/templates/thomoc_map1.project.json --network applovin -o out/`. Ghi chú kỹ thuật: `NOTES.md`, `docs/`.
