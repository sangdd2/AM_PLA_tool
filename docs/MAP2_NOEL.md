# MAP2_NOEL - Map_02_Noel (id `map2noel`)

Bản sao Map_02 (Map5.unity) theo concept Noel. Chọn ở Inspector > Map > `Map_02_Noel`. Dựa trên handoff Map_4_Noel của LumberCity, khác: nguồn Map_02, máy bay (`Plane`) thay xe tải, không có forklift.

## Kiến trúc
- Không copy dữ liệu: `src/shared/map2_noel.js` `makeMap2Noel(bundle map2)` trả bundle `map2noel` (cùng sceneGraph/layout/models, thêm `levelPatch` = `level.noel` + `addedNodes` `noel:*`). Đăng ký trong `build/build.mjs` (embedded) và `build/export-cli.mjs`; mục trong `src/shared/maps.js`.
- Trang trí chỉ là hiển thị: sim không đọc `level.noel`. `src/runtime/noel.js`:
  - tuyết: 1 draw call, hạt neo theo thế giới, hộp bám điểm camera nhìn xuống đất;
  - cây nền `M5_Tree_*` (111 cây): bóng nhấp nháy 4 màu + ngôi sao bằng InstancedMesh, đi theo cây khi dời/ẩn (`world.setNodeTransform` -> `markDirty`);
  - nhà `Building_*_M4*` (bỏ `Break`; chưa làm `M5_House`): mũ ông già Noel là con của node nhà (đi theo khi dời/ẩn), đặt bằng raycast xuống mái;
  - máy bay: `decoratePlane` (mũ ở buồng lái + đèn đỏ/xanh nhấp nháy ở đầu cánh) gọi từ `src/games/airport/view.js` khi sinh actor;
  - dây đèn nhấp nháy quanh mái hiên mỗi nhà (`lightRing`: lát cắt ngang rộng nhất ở phần trên mô hình -> bao lồi -> bóng + dây xanh);
  - worker: `santaWorker` đổi màu texture (xanh -> đỏ, cam -> trắng) + mũ + râu gắn xương `Head_M`, gọi từ `view.js`;
  - cây thông chính thay `M5_tower (1)` (node đó bị ẩn qua `sceneOverrides` trong `TOWER_HIDE`), cây phụ, 6 cụm quà nhiều kiểu;
  - vật thể chỉnh được trong Scene (`level.addedNodes`, model giả `noel:bigtree|gifts|snowman`, `NOEL_NODES`): `fillProp` vẽ procedural, không GLB. `src/export/preflight.js` bỏ qua model `noel:`.
- `level.noel = { enabled, snow:{count,size,speed,wind,radius,height,alpha}, trees:{star}, buildings, planes }`; tắt từng phần bằng `enabled:false`.

## Lưu ý
- Vị trí `NOEL_NODES` chọn theo camera gameplay dọc (cách xa route >24 m); dời trong Scene hoặc sửa file.
- Edit tab chỉ vẽ lại khi `vp.dirty`: tuyết chỉ chuyển động trong Preview/export.
- Chưa có: Inspector cho `count/height`, intro/outro riêng, đo draw call trên máy yếu.
- Test: `node tools/tests/map2_noel_test.mjs`; ảnh: `tools/_scratch/noel_{shot,play}.mjs`.
