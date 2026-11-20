# ThoMocStudio – quy tắc chia việc cho agent

- Chỉ dùng agent model **sonnet** và **haiku** (không dùng opus/fable cho subagent).
- Ưu tiên haiku cho việc nhỏ, rõ ràng. **Nếu haiku bị lỗi** (lỗi tool, kết quả sai/không hoàn thành, hết context) thì **giao lại việc đó cho sonnet**.
- Tối đa 4 agent chạy cùng lúc; hai agent không sửa cùng một file.
- Không chạy `export_studio`; không để test chạy ngầm sau khi xong việc (dùng `node tools/lane.mjs -- <cmd>`, kết thúc hết tiến trình).
- UI Map4 chỉ chỉnh ở **màn dọc** (portrait); không có layout ngang.
