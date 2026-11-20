# NETWORKS_UI: the Publish workspace for ad networks (owner NETUI)

Contract: docs/CONTRACTS_V5.md §A (NETUI part). Engine and profiles: docs/NETWORKS.md (NETCORE, `src/export/networks/`).
Owned: `src/app/publish.jsx`, `src/app/publish_views.jsx`, `src/app/publish_net.js`, `src/app/publish_api.js`,
`src/app/publish.css` (prefix `np-`), `src/app/i18n_np.js`, `src/app/_stubs_v2/networks.js`, `tools/tests/netui_*_test.mjs`.

## 1. What the user sees (Publish tab)
- **Biến thể cần xuất** (left): which variants to check/export (base + every variant), select all / none.
- **Mạng quảng cáo** (centre, top): one card per network from `listNetworks()`: output (HTML or ZIP, file names), size limit
  with its basis (per file, per zip file, sum of unzipped files), CTA call, spec date, the network's preview tool, and a
  confidence badge (low = dashed amber card + "Độ tin cậy thấp"). `Chọn tất cả` / `Bỏ chọn`. Clicking a card's name opens
  the **requirements panel** below the grid: `requirements[]` with Vietnamese and English text and severity, the
  `rules` (automatic store redirect, no DOM before SDK ready), spec date, and the preview-tool note.
- **Link cửa hàng**: iOS (`apps.apple.com` / `itunes.apple.com`), Android (`play.google.com`), shared link (fills a
  missing platform). Validation is inline and on every key stroke: not a URL, not https, wrong host. Valid values save on
  blur or Enter into the project (`meta.publish.storeUrls` and mirrored into `base.config.ad.storeUrl*`), so they survive
  reload and undo. An empty pair keeps the `no_store_url` warning.
- **Link riêng theo mạng** (collapsed, advanced): per network, the same three fields. An override replaces the project
  links for that network and applies to every variant of the project.
- **Kiểm và xuất**: `Kiểm tra` (run the checks, no download), `Xuất N bản` (run, then download one html, or one zip when
  several), `Tải tất cả (zip)` (the results already in memory, with `SIZES.txt` and `report.json`), and
  `Xuất dù có lỗi` (see §3). A progress line shows the pair being processed.
- **Kiểm tra studio (theo biến thể)**: the studio checks (`M.services.preflight(variant)`) per variant, the existing
  cards: links to the problem (variant, entity, UI element), size estimate, `Xuất biến thể này`.
- **Kết quả**: a results table, one row per network x variant: status (`Export không có lỗi`, `Có cảnh báo`, `Lỗi, chưa
  xuất được`, `Chưa chạy`), artifact type and file name, size bytes and a bar with % of the limit on the network's basis
  (green < 85 %, amber 85-100 %, red > 100 %), counts of errors / warnings / notes, the verification tier badge
  (`đã kiểm tĩnh` / `đã chạy với host giả lập (mock)` / `chưa kiểm trên công cụ preview của mạng`), download and preview
  buttons, and expandable findings (stable code, message in the current language, the other language in small text,
  `Đến chỗ lỗi` jumps to the problem). `Xem bảng SIZES` shows the SIZES table. A standing notice sits above the table.
- **Xem thử** (right): a phone frame, portrait (9:16) or landscape (16:9), the exported page in a sandboxed iframe
  (`sandbox="allow-scripts"`). For a zip, the note says the frame shows `index.html` and the extra files are not shown.
  The **CTA log** lists `window.open` / `mraid.open` calls made in the frame (studio spy, see §5).

## 2. Honesty rules (asserted by tests)
- Nothing says a network accepted or approved the file. Banned phrases (`publish_net.js` BANNED_CLAIMS, incl. `đạt chuẩn`,
  certified, approved, đã được duyệt) must not appear in any NETUI string or in the DOM.
- A green row only says `Export không có lỗi`, with its tier. The standing notice says only the network's own preview
  tool proves acceptance; each network card and the preview note name its tool.
- Tiers: `static` (studio checks + profile checks ran), `mock` (adapter run against a mock host, from NETCORE's report),
  `none` (not run). Low-confidence networks are flagged everywhere they appear.

## 3. Preflight integration and blocking
- Studio checks come from `M.services.preflight(variant)` (BUILD's checks, with the network chosen in `M.ui.net`).
- Network checks come from the run (`exportNetwork` report, or the fallback in §6).
- Blocking is per network: a network whose own result has an error is blocked (`Bị chặn: mạng này có lỗi`). A variant with
  studio errors blocks all its networks (`Bị chặn: lỗi kiểm tra studio`) unless `Xuất dù có lỗi` is ticked; then a warning
  banner says the file may not run or be rejected. Blocked rows never download.
- A broken level (for example an empty route) is refused by the exporter: the row shows `Không xuất được: dữ liệu màn có lỗi
  chặn` with the `route.missing` errors listed, and the export says `Không có bản nào xuất được`.

## 4. Persistence (project, variant-safe)
- `project.meta.publish = { nets: [ids], storeUrls: {ios, android, default}, overrides: {netId: {...}}, last: {variantKey: {netId: summary}}, lastAt }`.
  `variantKey` is the variant id or `base`. A summary is small: status, artifact name/type/bytes, limit, basis, pct, counts,
  tier, time. No html and no file contents are stored.
- Selection, links and summaries use `M.commitProject` (one undo step per coalesced edit, label `pub.*`).
- Old projects: store links fall back to `base.config.ad.storeUrlIos / storeUrlAndroid / storeUrlDefault`.

## 5. Preview and CTA log
- The preview copy gets a small script in its `<head>` that wraps `window.open` and `mraid.open` and posts
  `{lcCta, arg}` to the studio. The exported file never contains it (asserted by `netui_flow_test`).
- The adapter ring buffer (NETCORE's `src/playable/adapters/*`) is not readable from the sandboxed frame. When NETCORE
  exposes it through the export bundle, the log can show those calls too; until then the note says so.

## 6. Data source
- `src/app/publish_api.js` imports `lc-optional:networks` (build hook in `src/app/build_plugins.mjs`, `OPTIONAL.networks`).
  When `src/export/networks/index.js` exports `listNetworks` and `exportNetwork`, the UI uses them (NETCORE READY,
  2026-10-21: 13 profiles: generic, mraid, luna, google, mintegral, mintegral_zip, applovin, facebook, ironsource, moloco,
  tiktok, unity, vungle). Otherwise the stub `src/app/_stubs_v2/networks.js` applies and the UI uses the fallback
  (`FALLBACK_NETWORKS` in `publish_net.js`: generic, mraid, luna through `exportPlayable` and `preflight`, tier `static`).
- `normResult` maps the contract shape (`report.errors|warnings|info` with `message_vi/en`, `verified.tier`, `artifact`,
  `files`) to the one result shape used by the UI. A zip artifact keeps its bytes (`zip`) and the `index.html` for the preview.
- Download names: NETCORE's artifact name when it names the network, else `<project>_<variant>_<network>.<ext>`, so
  names are unique per network and variant.

## 7. Tests
- `tools/tests/netui_logic_test.mjs` (node): store-link validation, effective links and overrides, fallback runs for Rush
  and Builder (size vs 5 MB, artifact names), no_store_url, broken level refusal, deterministic bundle with SIZES.txt,
  no banned phrase in any NETUI string.
- `tools/tests/netui_flow_test.mjs` (@browser, via lane): every network listed, store links invalid/valid/reload,
  network selection persisted, check for every network x Rush/Builder/base (rows, tiers, sizes), export one (html name per
  profile, no spy in the file), zip of selected networks (SIZES.txt, report.json), preview sandboxed and playing, export all
  networks x Rush and Builder into one zip, broken level blocked with a message, zero console errors.
- `tools/tests/netui_shots_test.mjs` (@browser): screenshots `data/_shots/netui_*.png` at 1440x900 and 1280x720 (picker,
  requirements, store with an inline error, results, results with errors, preview, English), overflow check, banned-phrase check.
- Existing suites that drive Publish keep their selectors (`[data-pick]`, `[data-export-one]`, `[data-est]`,
  `[data-action="export"]`, `input[data-path="config.ad.ctaText"]`, `[data-preflight]`).

## 8. Measured (2026-10-21, studio build, Rush and Builder, all 13 networks)
- Check all: 39 rows (13 networks x base, Rush, Builder). 37 ok or with warnings; 2 blocked: `Facebook / Meta (html)` for Rush
  and Builder, `E_SIZE_OVER_LIMIT` 2,051,421 / 2,051,577 B against 2,000,000 B (102.6 %). The blocking is correct; the UI shows it.
- The same profile through `exportNetwork` in node gives 1,867,6xx B (93.4 %). The studio build embeds more media, so the two
  numbers differ by about 0.18 MB. Reported to NETCORE as an open item: the browser number is the one Publish blocks on.
- Zip profiles google, mintegral_zip, tiktok: 1.43 MB (28.6 %) in the studio build; vungle 1.43 MB (37.4 %, unzipped basis).

## 9. Known limits
- Fallback catalog (3 profiles) is used only when NETCORE's module is absent.
- Real preview: none of these networks' own preview tools were run. The tiers are static (and mock where NETCORE reports it).
  Check each network in its own tool before any upload: AppLovin Playable Preview, Unity Ad Testing, Vungle Creative
  Verifier, Mintegral / Mindworks preview, Google Ads upload dialog, TikTok Ads Manager preview, Meta Playable Preview.
- Confidence badges and the "Độ tin cậy thấp" flag come from NETCORE's listNetworks(); the UI does not decide them.
- The studio's size estimate in the right column uses the first selected network's profile when it is one the exporter knows.
