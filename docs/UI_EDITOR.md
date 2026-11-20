# UI editor ("Giao diện" window) - comparison with the reference and gaps closed

Owner: UI-EDITOR. Code: `src/app/ui_doc/` (tab "Giao diện Map4": `level.ui.doc`, studio-ui/1), `src/app/ui_editor/` (tab "Nút & thông báo": theme parts),
`src/playable/ui/ops.mjs`. Test: `tools/tests/ui_doc_editor_test.mjs` (+ `editor_uidoc_test.mjs`). Shots: `data/_shots/uied_*.png`
(`uied_before_*` = before, `uied_ref_lumber.png` = reference at 1440x900, `uied_portrait*`, `uied_screen_slot` = after).

## Side by side (1440x900)
| area | reference LumberCity "Giao diện" | ThoMoc before | ThoMoc now |
|---|---|---|---|
| left | element tree grouped by purpose (HUD / NÚT / HƯỚNG DẪN / CTA), children indented | flat layer list of Unity names ("Image (1)"), screen `<select>` | 4 screen tabs (HUD, Màn kết, Bóng máy bay, Nút mở khóa) + jump chips (Hướng dẫn, Logo, Nút CTA, Tiêu đề) + layer list with Vietnamese names (Unity name in the tooltip), select kept only for the other screens |
| stage | phone frame with the real game | blank blue gradient | the real game (same `createPlayable` as Preview, paused after 4.5 s, its own HUD hidden) behind the UI; checkbox "Game phía sau" |
| selection | click on stage, frame | same | same + hover outline |
| handles | move / resize | move / 8 handles / rotate | same + snap guides (edges and centre, 7 px, Alt = off, checkbox "Hít vào lề / tâm") |
| per element | reset, show/hide | eye, up/down | eye, lock (row button), duplicate, delete, reset to Map4 original (toolbar), "Đặt lại màn này" per screen, "Khôi phục giao diện gốc" whole doc |
| orientation | device presets + safe area | "Dọc / Ngang" in the side column | none: Map4 UI is portrait only (no toggle, no landscape layout data; `ops.patchElement` edits the base fields) |
| fonts | real fonts | HUD text drew Arial: the stage registered only Lilita One, not LC Liberation Sans (per-glyph Vietnamese fallback of Preview / export) | `ensureFont(document, builtinUIAssets().fonts())`; `docOf` also forces the Liberation fallback on saved docs |
| help | tooltips, hints | partial | tooltips on every control, stage hint, keys line (Delete, Ctrl+D, arrows, Shift x10, Esc, Ctrl+Z) |

## Behaviour notes
- Edits are written with `M.commit` (one undo step per drag / number scrub); Preview and the exported HTML read the same `level.ui.doc`.
- World templates (plane bubbles, unlock pin + price tag) are pseudo screens `world:<name>`; the game behind the stage is mounted with `worldBubbles:false`
  so the template is not drawn twice. On "Màn kết" the end card covers the game as in the ad (black 99 %).
- Vietnamese diacritics missing from Lilita One are drawn per glyph in Liberation Sans (regular weight): this is also what the ad does.

## Pass 2 (parity with the reference tab; shots `data/_shots/uied2_*.png`)
| reference feature | ThoMoc now |
|---|---|
| sectioned element tree + dots | `ud-layers`: section headers (TIỀN, HƯỚNG DẪN, MÀN KẾT, LOGO, TIÊU ĐỀ, NÚT CTA, TRANG TRÍ; world screens one section per bubble state), children indented, a dot per row (orange = edited vs the Map4 original), drag-reorder / reparent kept. A header repeats when layer order interleaves sections (no reorder, so z-order stays visible). |
| device dropdown, safe area | stage bar: 9:16, iPhone 14 (390x844), iPhone SE, Android 360x800 / 412x915, iPad; "Vùng an toàn" overlay (top 5.5 % / bottom 3.5 % portrait) |
| screen / state chips | chips HUD, Màn kết, Bóng máy bay, Nút mở khóa (+ select for lose / intro); world screens add state chips (Tất cả, Đang đổ xăng, Chờ vào cổng, Thu tiền, Cổng bận, Emoji giận, Vùng chạm; slot: Nút mở khóa, Bảng giá) that hide the other states on the stage only |
| "Sửa cho: mọi trạng thái / chọn trạng thái" | not needed: each state is its own set of doc elements, an edit with a state chip active only touches the shown element. No per-state override layer exists in studio-ui/1. |
| inspector header, Hoàn tác / Làm lại / Đặt lại tất cả, Phần con | done (store undo / redo, reset whole doc, child chips select the child) |
| collapsible sections, KHUNG & NỀN Không / Màu / Chuyển màu / Ảnh, sprite grid | collapsible (state kept in localStorage); sprite grid of the 21 `data/ui` sprites (reuses the doc asset key of the same sprite so 9-slice is kept); gradient = two colours; VIỀN and BÓNG sections |
| warnings list | bar under the stage: text / button overlap, outside the safe area, empty text, plus validateDoc messages; click selects the element |
| live game | `createPlayable` of the real level with `introOutro:null` (gameplay camera, no intro camera) runs behind the stage; pause / play button. No change in src/games or src/runtime was needed (R1 closed). |

New runtime fields (same runtime in Preview / export): `fill: "linear-gradient(...)"` (isColor accepts it), `border` + `borderColor` (inset ring), `shadow` on image / button (drop-shadow); text `shadow` already existed. Marked `UI-EDITOR` in `src/playable/ui/runtime.js`.

Tests (`ui_doc_editor_test.mjs`): sectioned tree + dots, device ratio (std 0.563, iPad 0.750, iPhone 14 0.462), safe toggle, state chip (3 bubbles -> 1), sprite grid pick, gradient, collapsible, sub chips, Alt = no snap, font stack contains TM Lilita One + LC Liberation Sans, empty-text warning, lock, reset, independence, 0 console errors.

## Remaining gaps vs the reference
- The reference lists the Unity states of its theme parts per component; here states are the plane / slot bubble states only (HUD and end card have one state).
- No zoom / pan of the stage, no multi-select, no 1:1 device (the doc has a portrait layout only).
- The game behind does not refresh when the scene is edited (toggle "Game phía sau" to re-mount); on "Màn kết" the end card covers it as in the ad.


Map4 UI model (portrait only): the HUD is a fixed 1080x1920 UI canvas (anchor + offset, uniform CanvasScaler scale, `unity.canvas.match` = height), never auto-laid-out. World UI (plane bubbles, unlock buttons) is placed exactly at its world anchor and never moved to avoid overlap: bubbles follow their plane; unlock buttons sit at the Map4.unity world-canvas positions (slot canvas at the slot pos, gate canvas +6.2 m over the gate pos, then the template offset).