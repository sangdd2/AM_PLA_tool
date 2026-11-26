# ThoMocStudio – quy tắc chia việc cho agent

- Chỉ dùng agent model **sonnet** và **haiku** (không dùng opus/fable cho subagent).
- Ưu tiên haiku cho việc nhỏ, rõ ràng. **Nếu haiku bị lỗi** (lỗi tool, kết quả sai/không hoàn thành, hết context) thì **giao lại việc đó cho sonnet**.
- Tối đa 4 agent chạy cùng lúc; hai agent không sửa cùng một file.
- Không chạy `export_studio`; không để test chạy ngầm sau khi xong việc (dùng `node tools/lane.mjs -- <cmd>`, kết thúc hết tiến trình).
- UI Map4 chỉ chỉnh ở **màn dọc** (portrait); không có layout ngang.

## Quy tắc khi hoàn thành một nhiệm vụ (bắt buộc cho mọi agent)
Trước khi báo cáo xong, agent phải:
1. **GOAL.md**: nếu nhiệm vụ làm đổi phạm vi hoặc trạng thái một hạng mục, cập nhật bảng "Phạm vi đã giao và trạng thái".
2. **lessons.md**: thêm mục ngắn cho mỗi sai lầm, bất ngờ hoặc mẹo đã gặp (Hiện tượng → Nguyên nhân → Cách xử lý). Không có gì mới thì không thêm.
3. **HANDOFF.md**: cập nhật ngày, commit mới nhất, phần "Đã hoàn thành", "Đang mở" và "Bước tiếp theo".
4. Chỉ `git add` các file của mình (kể cả ba file trên) rồi commit; không `git add -A`; ghi các file này vào báo cáo cuối. Nếu hai agent cùng sửa ba file này, chỉ thêm mục mới ở cuối/đúng mục, không viết lại phần của agent khác.
