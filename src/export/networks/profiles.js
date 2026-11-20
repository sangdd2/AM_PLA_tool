// Network profiles (NETCORE, docs/NETWORKS.md). A profile is DATA: what the file is, its size limit and basis, the markup
// it carries, the literals it must contain and the strings it must not contain, requirements (vi/en), sources and
// confidence. The runtime behaviour is the adapter in src/playable/adapters/<strategy>.js (code).
//
// Where Unity's builder (Assets/Editor/PlayableExporter, read-only reference) and the cheat-sheet of the skill
// playable-ad-network-export (spec 2026-10-02) disagree, the profile emits what Unity emits and records the
// disagreement in `disagreements` and as a requirement. Sizes are decimal (5 MB = 5,000,000 bytes), the stricter reading.
import { POLICY, STRATEGY_OF } from '../../playable/adapters/policy.js';

export const SPEC_DATE = '2026-10-02';
export const CODE_CHECKED = '2026-10-21';
const UNITY = 'Assets/Editor/PlayableExporter/';
const CHEAT = 'skill playable-ad-network-export, section 4 (cheat-sheet)';

const MB5 = 5000000;
const sizeLabel = (n) => `${(n / 1000000).toFixed(0)} MB`;

const U = (file, quote) => ({ url: UNITY + file, kind: 'code', checked: CODE_CHECKED, quote });
const C = (row) => ({ url: CHEAT, kind: 'secondary', checked: SPEC_DATE, quote: row });

/** orientation text used by Google's ad.orientation meta (Unity default is "portrait,landscape"). */
export function orientationText(ad) {
  const o = (ad && ad.orientation) || 'auto';
  if (o === 'portrait') return 'portrait';
  if (o === 'landscape') return 'landscape';
  return 'portrait,landscape';
}

/** TikTok config.json playable_orientation: 0 both, 1 portrait, 2 landscape (PlayableAdsExporter.GetTikTokOrientationCode). */
export function tiktokOrientationCode(ad) {
  const o = (ad && ad.orientation) || 'auto';
  if (o === 'portrait') return 1;
  if (o === 'landscape') return 2;
  return 0;
}

const TIKTOK_SDK = 'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';
const EXITAPI = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
const STORE_HOSTS = ['http://www.w3.org/', 'https://apps.apple.com/', 'https://play.google.com/', 'https://itunes.apple.com/'];

// Pre-scripts: ES5, ASCII. They hold the literal calls the networks grep for and define the globals the SDK calls.
const MINTEGRAL_PRE = "<script>window.__lcMw={s:0,c:0,h:null};window.gameStart=function(){window.__lcMw.s=1;if(window.__lcMw.h){window.__lcMw.h('start')}};window.gameClose=function(){window.__lcMw.c=1;if(window.__lcMw.h){window.__lcMw.h('close')}};</script>";
const VUNGLE_PRE = "<script>window.lcVungleDownload=function(){if(window.parent!==window){window.parent.postMessage('download','*');return true}return false};window.lcVungleComplete=function(){if(window.parent!==window){window.parent.postMessage('complete','*')}};</script>";

const COMMON_FORBID = ['localStorage', 'sessionStorage'];

/** Profiles. Keys are the profile ids; the adapter strategy is STRATEGY_OF[id]. */
export const PROFILES = {
  generic: {
    id: 'generic', name: 'Generic (window.open)', group: 'builtin', unityName: null, output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'high', previewTool: 'any browser',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'window.open(url, "_blank", "noopener")',
    markup: () => ({}), rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_NONE', severity: 'info', text_vi: 'Không có SDK mạng; chỉ dùng để xem thử và kiểm tra độc lập.', text_en: 'No network SDK; for preview and standalone checks only.' },
    ],
    sources: [{ url: 'docs/CONTRACTS_V2.md section 6', kind: 'code', checked: CODE_CHECKED, quote: 'generic: Opens the store URL in a new window.' }],
    specChecked: SPEC_DATE, verified: 'n/a: plain browser, no SDK', disagreements: [],
    unityEmit: 'none (no Unity builder for generic)',
  },
  mraid: {
    id: 'mraid', name: 'MRAID 2 (mraid.open)', group: 'builtin', unityName: null, output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'high', previewTool: 'IAB MRAID reference host',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'mraid.open(url); window.open when no mraid',
    markup: () => ({}), rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_MRAID_HOST', severity: 'warn', text_vi: 'Host phải cung cấp đối tượng mraid; playable không nạp mraid.js.', text_en: 'The host must provide the mraid object; the playable does not load mraid.js.' },
    ],
    sources: [{ url: 'docs/CONTRACTS_V2.md section 6', kind: 'code', checked: CODE_CHECKED, quote: 'mraid: Waits for mraid "ready" when the host provides mraid' }],
    specChecked: SPEC_DATE, verified: 'spec only: not run against a real MRAID host', disagreements: [],
    unityEmit: 'none (MRAID tail exists in the Unity builder as the Unity/AppLovin variant)',
  },
  luna: {
    id: 'luna', name: 'Luna (InstallFullGame)', group: 'builtin', unityName: null, output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'low', previewTool: 'Luna preview (not checked)',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'Luna.Unity.Playable.InstallFullGame(); window.open otherwise',
    markup: () => ({}), rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_LUNA_UNVERIFIED', severity: 'warn', text_vi: 'Tên lời gọi Luna chưa đối chiếu với host Luna thật.', text_en: 'Luna call names are not checked against a real Luna host.' },
    ],
    sources: [{ url: 'src/playable/network.js (legacy)', kind: 'code', checked: CODE_CHECKED, quote: 'Best effort: Luna.Unity.Playable.InstallFullGame() when present' }],
    specChecked: null, verified: 'unverified: Luna call names not checked against a Luna host (flag)', disagreements: [],
    unityEmit: 'the Unity build calls Luna.Unity.Playable.InstallFullGame in every tail script',
  },

  google: {
    id: 'google', name: 'Google Ads (zip)', group: 'paid', unityName: 'GoogleAds', output: 'zip',
    artifact: '{name}.zip', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'zip', confidence: 'medium', previewTool: 'Google Ads upload dialog',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'ExitApi.exit() (exitapi.js); window.open when ExitApi is missing',
    markup: (ctx) => ({
      head: `<meta name="ad.orientation" content="${orientationText(ctx.ad)}"><script src="${EXITAPI}"></script>`,
    }),
    rules: { forbid: COMMON_FORBID.concat(['<iframe']), require: ['exitapi.js', 'ad.orientation', '<!doctype html>'], allowHosts: [EXITAPI] },
    requirements: [
      { code: 'REQ_GOOGLE_TAG', severity: 'info', text_vi: 'Thẻ exitapi.js nằm trong head (không được chèn bằng JS).', text_en: 'The exitapi.js tag is a literal script in the head (not injected).' },
      { code: 'REQ_GOOGLE_ZIP_ENTRY', severity: 'warn', text_vi: 'Tệp HTML trong zip theo tên Unity ({name}.html); cheat-sheet ghi index.html. Xác nhận trong hộp thoại tải lên Google Ads.', text_en: 'The HTML entry is {name}.html as Unity writes it; the cheat-sheet says index.html. Confirm in the Google Ads upload dialog.', },
      { code: 'REQ_GOOGLE_IFRAME', severity: 'info', text_vi: 'Không dùng iframe; kiểm tra chuỗi URL trong three.js (cảnh báo của trình quét).', text_en: 'No iframes; URL strings inside three.js may be flagged by the scanner (warning).' },
    ],
    sources: [
      U('Networks/GoogleAdsNetworkMarkupBuilder.cs', '<meta name="ad.orientation" content="... "><script src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>'),
      U('PlayableAdsExporter.cs', 'UsesSingleFileZipArtifact: GoogleAds || Mintegral; entry = Path.GetFileName(singleHtmlPath) = {baseName}.html'),
      C('Google | zip index.html, at most 512 files | ExitApi.exit() | 5 MB (zip) | high | literal exitapi.js tag in head (not injected), ad.orientation meta, DOCTYPE, no iframes'),
    ],
    specChecked: '2026-10-21', verified: 'unverified: Google Ads preview not run (official support page read 2026-10-21; entry name not stated there)', disagreements: [
      'entry name: Unity writes {name}.html inside the zip; cheat-sheet says index.html (kept Unity, requirement REQ_GOOGLE_ZIP_ENTRY)',
    ],
    unityEmit: 'zip with one file {baseName}.html; head: ad.orientation meta + exitapi.js script; CTA ExitApi.exit()',
  },
  mintegral: {
    id: 'mintegral', name: 'Mintegral (html)', group: 'paid', unityName: 'Mintegral', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'medium', previewTool: 'Mintegral / Mindworks preview',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'window.install()',
    markup: () => ({ preScript: MINTEGRAL_PRE }),
    rules: { forbid: COMMON_FORBID, require: ['gameStart', 'gameClose'], allowHosts: [] },
    requirements: [
      { code: 'REQ_MINT_GLOBALS', severity: 'info', text_vi: 'Trang định nghĩa gameStart() và gameClose() trước runtime; SDK cung cấp gameReady, gameEnd, install.', text_en: 'The page defines gameStart() and gameClose() before the runtime; the SDK provides gameReady, gameEnd and install.' },
      { code: 'REQ_MINT_ZIP_VARIANT', severity: 'warn', text_vi: 'Unity xuất zip (mintegral_zip). Bản html này theo bảng cheat-sheet; hỏi account manager cách nộp.', text_en: 'Unity emits a zip (mintegral_zip). This html variant follows the cheat-sheet; ask the account manager which one to upload.' },
    ],
    sources: [
      U('Networks/MintegralNetworkMarkupBuilder.cs', 'window.gameClose=function(){window.dispatchEvent(new Event(\'luna:pause\'))};window.gameStart=function(){...}'),
      U('PlayableAdsExporter.cs', 'UsesSingleFileZipArtifact: GoogleAds || Mintegral'),
      C('mintegral | html | window.install() | 5 MB (file) | medium | page must define gameStart() and gameClose(); SDK provides gameReady, gameEnd, install; send gameEnd once'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: Mintegral preview not run', disagreements: [
      'Unity emits zip only for Mintegral; the html variant is the cheat-sheet row (kept as an extra profile)',
    ],
    unityEmit: 'zip with {baseName}.html; tail defines gameStart/gameClose; InstallFullGame calls window.install()',
  },
  mintegral_zip: {
    id: 'mintegral_zip', name: 'Mintegral (zip, Unity)', group: 'paid', unityName: 'Mintegral', output: 'zip',
    artifact: '{name}.zip', entry: '{name}.html', nameRule: 'mintegral', extra: {},
    maxBytes: MB5, limitBasis: 'zip', confidence: 'low', previewTool: 'Mintegral / Mindworks preview',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'window.install()',
    markup: () => ({ preScript: MINTEGRAL_PRE }),
    rules: { forbid: COMMON_FORBID, require: ['gameStart', 'gameClose'], allowHosts: [] },
    requirements: [
      { code: 'REQ_MINT_ZIP_ONE_FILE', severity: 'info', text_vi: 'Zip chỉ chứa một tệp HTML ở gốc; tên zip và tên HTML chỉ dùng chữ, số và _ .', text_en: 'The zip holds exactly one HTML file at its root; zip and file names use letters, digits and underscore only.' },
      { code: 'REQ_MINT_LAYOUT', severity: 'warn', text_vi: 'Cheat-sheet ghi {name}/{name}.html (LOW). Unity ghi tệp phẳng {name}.html; theo Unity. Hỏi account manager.', text_en: 'The cheat-sheet says {name}/{name}.html (LOW confidence); Unity writes a flat {name}.html. Followed Unity. Ask the account manager.' },
    ],
    sources: [
      U('PlayableAdsExporter.cs', 'singleHtmlPath = ... Path.Combine(exportDirectory, $"{baseName}.html"); CreateSingleFileZip(artifactPath, singleHtmlPath, Path.GetFileName(singleHtmlPath))'),
      U('Verification/PlayableExportVerifier.cs', 'Mintegral ZIP contains exactly one file.'),
      C('mintegral_zip | zip {name}/{name}.html | window.install() | 5 MB (zip) | LOW | three conflicting layout conventions, none official'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: Mintegral zip layout not confirmed', disagreements: [
      'zip layout: Unity flat {name}.html at the root; cheat-sheet {name}/{name}.html (followed Unity)',
    ],
    unityEmit: 'zip with exactly one file {baseName}.html (verifier: exactly one entry, name equals the html)',
  },
  applovin: {
    id: 'applovin', name: 'AppLovin (html)', group: 'paid', unityName: 'AppLovin', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'high', previewTool: 'AppLovin Playable Preview',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'mraid.open(url) (store URL by device)',
    markup: () => ({}),
    rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_AL_NO_DOM', severity: 'warn', text_vi: 'Không chạm DOM trước sự kiện ready của MRAID. Bộ chạy đã chờ; cần kiểm bằng DOM spy (chỉ có trong kiểm thử).', text_en: 'No DOM access before the MRAID ready event. The runtime waits; verified only by the DOM spy test.' },
      { code: 'REQ_AL_EVENTS', severity: 'info', text_vi: 'Sự kiện ALPlayableAnalytics (LOADING, LOADED, ...) chưa được phát; tên API chưa xác nhận.', text_en: 'ALPlayableAnalytics events (LOADING, LOADED, ...) are not emitted; the API name is not confirmed.' },
      { code: 'REQ_AL_FILE', severity: 'info', text_vi: 'Unity đặt tên tệp {name}.html; cheat-sheet ghi index.html. Tên tệp không ảnh hưởng nếu nộp html đơn.', text_en: 'Unity names the file {name}.html; the cheat-sheet says index.html. The name does not matter for a single html upload.' },
    ],
    sources: [
      U('Networks/AppLovinNetworkMarkupBuilder.cs', 'BuildTailScript() returns NetworkMarkupTemplates.BuildMraidPlayableTailScript()'),
      U('Networks/NetworkMarkupTemplates.cs', 'var url=/iphone|ipad|ipod|macintosh/i.test(window.navigator.userAgent.toLowerCase())?ios:android;if(\'undefined\'!=typeof mraid&&mraid.open){mraid.open(url)}'),
      { url: 'https://support.applovin.com/en/growth/promoting-your-apps/creatives/best-practices-and-guidelines', kind: 'official', checked: '2026-10-21', quote: 'Each ad file must be 5 MB or smaller. / Each ad must be a single HTML file. / HTML ads must support MRAID v2.0. / Use mraid.open() for click-through actions / External network calls are prohibited.' },
      C('applovin | html (index.html) | mraid.open plus ALPlayableAnalytics events | 5 MB (file) | high | NO DOM access before the MRAID ready event'),
    ],
    specChecked: '2026-10-21', verified: 'unverified: AppLovin Playable Preview not run (official page read 2026-10-21)', disagreements: [
      'file name: Unity {name}.html, cheat-sheet index.html (followed Unity)',
      'events: cheat-sheet lists ALPlayableAnalytics events; Unity emits none (not emitted here)',
    ],
    unityEmit: 'html {baseName}.html; MRAID tail (luna:start on viewable, mraid.open on CTA)',
  },
  facebook: {
    id: 'facebook', name: 'Facebook / Meta (html)', group: 'paid', unityName: 'Facebook', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: 2000000, limitBasis: 'file', confidence: 'low', previewTool: 'Meta Ads Manager Playable Preview',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'FbPlayableAd.onCTAClick()',
    markup: () => ({}),
    rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_FB_LIMIT', severity: 'warn', text_vi: 'Giới hạn 2 MB theo cheat-sheet (html). Unity ghi zip hay html không nói; tệp hiện tại đo theo html.', text_en: 'Limit 2 MB for html per the cheat-sheet. Unity emits html; the artifact is measured as html.' },
      { code: 'REQ_FB_PAGE', severity: 'warn', text_vi: 'Trang chính thức của Meta không đọc được (robots.txt); thông số LOW.', text_en: 'Meta official page unreadable (robots.txt); confidence LOW.' },
    ],
    sources: [
      U('Networks/FacebookNetworkMarkupBuilder.cs', 'BuildTailScript() returns NetworkMarkupTemplates.BuildFacebookPlayableTailScript()'),
      U('Networks/NetworkMarkupTemplates.cs', "if('undefined'!=typeof FbPlayableAd&&FbPlayableAd.onCTAClick){FbPlayableAd.onCTAClick()}"),
      C('facebook | zip index.html | FbPlayableAd.onCTAClick() | 5 MB (sum of files) | LOW | Meta\'s page unreadable (robots.txt); facebook_html | html | 2 MB (file)'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: Meta preview not run', disagreements: [
      'artifact: Unity emits html; cheat-sheet lists zip index.html (5 MB) and html (2 MB). Only the html profile is emitted, measured against 2 MB',
    ],
    unityEmit: 'html {baseName}.html; FbPlayableAd.onCTAClick on InstallFullGame and open_ctalink',
  },
  ironsource: {
    id: 'ironsource', name: 'ironSource (html)', group: 'paid', unityName: 'IronSource', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', advisoryBytes: 4000000, confidence: 'low', previewTool: 'ironSource preview (name to confirm)',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'dapi.openStoreUrl(url) when dapi exists, otherwise mraid.open(url)',
    markup: () => ({}),
    rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_IS_ADVISORY', severity: 'warn', text_vi: 'Khuyến nghị 4 MB; vượt mức này cần xác nhận với account manager.', text_en: 'Advisory 4 MB; above it, confirm with the account manager.' },
      { code: 'REQ_IS_DAPI', severity: 'warn', text_vi: 'DAPI hay MRAID, và tự phát: hỏi account manager (tên DAPI lấy từ mã nguồn mở).', text_en: 'DAPI or MRAID, and autoplay: ask the account manager (DAPI names come from open-source code).' },
      { code: 'REQ_IS_CORNERS', severity: 'info', text_vi: 'Giữ HUD tránh hai góc trên (khoảng 50 x 50 px) vì nút đóng của mạng.', text_en: 'Keep the HUD out of the two top corners (about 50 x 50 px): the network draws its close button there.' },
    ],
    sources: [
      U('Networks/IronSourceNetworkMarkupBuilder.cs', 'BuildTailScript() returns NetworkMarkupTemplates.BuildMraidPlayableTailScript()'),
      C('ironsource | html | dapi.openStoreUrl or mraid.open | 5 MB, advisory 4 MB | LOW | DAPI names only from open-source code; the Exchange page wants autoplay'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: ironSource preview not run', disagreements: [
      'CTA: Unity emits mraid.open only; cheat-sheet allows dapi.openStoreUrl (adapter uses dapi when the host has it)',
    ],
    unityEmit: 'html {baseName}.html; MRAID tail (same as AppLovin/Unity)',
  },
  moloco: {
    id: 'moloco', name: 'Moloco (html)', group: 'paid', unityName: 'Moloco', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'high', previewTool: 'Moloco creative preview (name to confirm)',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'FbPlayableAd.onCTAClick()',
    markup: () => ({}),
    rules: { forbid: COMMON_FORBID.concat(['XMLHttpRequest', 'mraid.js']), require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_MOLOCO_FORBID', severity: 'error', text_vi: 'Cấm chuỗi XMLHttpRequest và mraid.js ở bất kỳ đâu trong tệp.', text_en: 'The strings XMLHttpRequest and mraid.js are forbidden anywhere in the file.' },
    ],
    sources: [
      U('Networks/MolocoNetworkMarkupBuilder.cs', 'BuildTailScript() returns NetworkMarkupTemplates.BuildFacebookPlayableTailScript()'),
      C('moloco | html (not zipped) | FbPlayableAd.onCTAClick() | 5 MB (file) | high | forbids the strings XMLHttpRequest and mraid.js anywhere'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: Moloco preview not run', disagreements: [],
    unityEmit: 'html {baseName}.html; Meta tail (FbPlayableAd.onCTAClick)',
  },
  tiktok: {
    id: 'tiktok', name: 'TikTok (zip)', group: 'paid', unityName: 'TikTok', output: 'zip',
    artifact: '{name}.zip', entry: 'index.html', nameRule: 'safe',
    extra: { 'config.json': (ctx) => `{"playable_orientation":${tiktokOrientationCode(ctx.ad)},"playable_languages":["en","en"]}` },
    maxBytes: MB5, limitBasis: 'zip', confidence: 'medium', previewTool: 'TikTok Ads Manager preview',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'window.openAppStore()',
    markup: () => ({ head: `<script src="${TIKTOK_SDK}"></script>` }),
    rules: { forbid: COMMON_FORBID, require: [TIKTOK_SDK], allowHosts: [TIKTOK_SDK] },
    requirements: [
      { code: 'REQ_TT_SDK', severity: 'warn', text_vi: 'Thẻ SDK TikTok nằm trong head (theo Unity). Cheat-sheet ghi cuối body; cần xác nhận. URL SDK theo khu vực: hỏi account manager.', text_en: 'The TikTok SDK tag is in the head (as Unity writes it). The cheat-sheet says the end of body; confirm. SDK URL per region: ask the account manager.' },
      { code: 'REQ_TT_CONFIG', severity: 'info', text_vi: 'config.json có playable_orientation (0 cả hai, 1 dọc, 2 ngang) và playable_languages.', text_en: 'config.json holds playable_orientation (0 both, 1 portrait, 2 landscape) and playable_languages.' },
      { code: 'REQ_TT_LAYOUT', severity: 'info', text_vi: 'GLSL layout(location = 0) được viết lại thành layout(location/**/= 0) (TikTok từ chối "location =").', text_en: 'GLSL layout(location = 0) is rewritten to layout(location/**/= 0) (TikTok rejects "location =").' },
    ],
    sources: [
      U('Networks/NetworkMarkupTemplates.cs', 'BuildTikTokHeadMarkup(): <script src="https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js"></script>'),
      U('PlayableAdsExporter.cs', 'BuildTikTokConfigJson: {"playable_orientation":..,"playable_languages":["en","en"]}; CreateTikTokZip: index.html, config.json'),
      C('tiktok | zip index.html plus config.json | window.openAppStore() | 5 MB (zip) | medium | SDK script tag at the bottom of body and before your JS'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: TikTok preview not run', disagreements: [
      'SDK tag placement: Unity in head; cheat-sheet at the end of body (followed Unity)',
    ],
    unityEmit: 'zip: index.html + config.json; head: TikTok SDK script; CTA window.openAppStore()',
  },
  unity: {
    id: 'unity', name: 'Unity Ads (html)', group: 'paid', unityName: 'Unity', output: 'html',
    artifact: '{name}.html', entry: '{name}.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'file', confidence: 'high', previewTool: 'Unity Ad Testing app',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: 'mraid.open(url) after viewableChange',
    markup: () => ({}),
    rules: { forbid: COMMON_FORBID, require: [], allowHosts: [] },
    requirements: [
      { code: 'REQ_UNITY_VIEWABLE', severity: 'info', text_vi: 'Chờ viewableChange trước khi chạy (giới hạn chờ 4 s).', text_en: 'Wait for viewableChange before running (bounded to 4 s).' },
      { code: 'REQ_UNITY_NO_AUTO', severity: 'info', text_vi: 'Không tự mở cửa hàng: CTA chỉ từ lần chạm của người chơi.', text_en: 'No automatic store redirect: the CTA is a user tap only.' },
    ],
    sources: [
      U('Networks/UnityNetworkMarkupBuilder.cs', 'BuildTailScript() returns NetworkMarkupTemplates.BuildMraidPlayableTailScript()'),
      { url: 'https://docs.unity.com/grow/acquire/creatives/playable/specifications', kind: 'official', checked: '2026-10-21', quote: "A single minified index.html file less than 5 MB, with all assets inlined / Playables must support Mobile Rich Media Ad Interface Definitions (MRAID) 3.0 / Audio stops when the ad isn't viewable ... mute and resume audio from your viewableChange handler / Redirects without player interaction aren't allowed / Call this function only from a player tap on your CTA / The playable runs without network requests (XHR)." },
      C('unity | html (index.html) | mraid.open | 5 MB (file) | high | wait for viewableChange before running'),
    ],
    specChecked: '2026-10-21', verified: 'unverified: Unity Ad Testing app not run (official page read 2026-10-21)', disagreements: [
      'file name: Unity {name}.html, cheat-sheet index.html (followed Unity)',
    ],
    unityEmit: 'html {baseName}.html; MRAID tail',
  },
  vungle: {
    id: 'vungle', name: 'Vungle / Liftoff (zip)', group: 'paid', unityName: 'Vungle', output: 'zip',
    artifact: '{name}.zip', entry: 'index.html', nameRule: 'safe', extra: {},
    maxBytes: MB5, limitBasis: 'unzipped', confidence: 'medium', previewTool: 'Vungle Creative Verifier',
    verification: { staticChecks: true, mockHost: true, realPreview: false },
    ctaCall: "parent.postMessage('download','*')",
    markup: () => ({ preScript: VUNGLE_PRE }),
    rules: {
      forbid: COMMON_FORBID.concat(['location.reload']),
      require: ["parent.postMessage('download','*')", "parent.postMessage('complete','*')"],
      allowHosts: [],
    },
    requirements: [
      { code: 'REQ_VG_LITERALS', severity: 'info', text_vi: "Chuỗi parent.postMessage('download','*') và parent.postMessage('complete','*') có trong trang; complete gửi một lần.", text_en: "The literal parent.postMessage('download','*') and parent.postMessage('complete','*') are in the page; complete is sent once." },
      { code: 'REQ_VG_MEDIA', severity: 'warn', text_vi: 'Unity tách hình và video ra tệp riêng trong zip; bản này nhúng tất cả vào index.html. Vungle Creative Verifier cần xác nhận.', text_en: 'Unity externalises images and videos as separate zip files; this build inlines them in index.html. Confirm with the Vungle Creative Verifier.' },
      { code: 'REQ_VG_UNITS', severity: 'info', text_vi: 'Không dùng vw/vh trong CSS (cảnh báo); không reload.', text_en: 'Avoid vw/vh units in CSS (warning); never reload.' },
    ],
    sources: [
      U('Networks/NetworkMarkupTemplates.cs', "BuildVungleTailScript(): parent.postMessage('download','*') and parent.postMessage('complete','*') on luna:ended"),
      U('PlayableAdsExporter.cs', 'CreateVungleZip: index.html + runtime images and videos (vungle-package)'),
      C('vungle | zip, flat index.html | parent.postMessage(\'download\',\'*\') | 5 MB (sum of unzipped files) | medium | the literal text must exist in the page; send complete once; no location.reload; vw / vh warned'),
    ],
    specChecked: SPEC_DATE, verified: 'unverified: Vungle Creative Verifier not run', disagreements: [
      'basis: Unity checks the zip artifact size; cheat-sheet the sum of unzipped files (the stricter sum is measured)',
      'media: Unity externalises runtime media; this build inlines them (open question)',
    ],
    unityEmit: 'zip: index.html + externalised runtime media; parent.postMessage download/complete',
  },
};

for (const p of Object.values(PROFILES)) {
  if (!POLICY[p.id]) throw new Error(`profile ${p.id} has no runtime policy`);
  p.rules = {
    autoRedirect: POLICY[p.id].autoRedirect,
    noDomBeforeReady: POLICY[p.id].noDomBeforeReady,
    awaitViewable: POLICY[p.id].awaitViewable,
    adapter: STRATEGY_OF[p.id],
    forbid: p.rules.forbid,
    require: p.rules.require,
    allowHosts: p.rules.allowHosts.concat(STORE_HOSTS),
  };
}

export const PROFILE_IDS = Object.keys(PROFILES);
export const PAID_IDS = PROFILE_IDS.filter((id) => PROFILES[id].group === 'paid');
export const UNITY_MAP = {
  GoogleAds: ['google'],
  Mintegral: ['mintegral', 'mintegral_zip'],
  AppLovin: ['applovin'],
  Facebook: ['facebook'],
  IronSource: ['ironsource'],
  Moloco: ['moloco'],
  TikTok: ['tiktok'],
  Unity: ['unity'],
  Vungle: ['vungle'],
};

/** Profile by id, or null. Accepts the Unity enum name too ("AppLovin" -> applovin; Mintegral -> mintegral). */
export function getProfile(id) {
  if (!id) return null;
  if (PROFILES[id]) return PROFILES[id];
  const hit = Object.keys(PROFILES).find((k) => PROFILES[k].unityName === id);
  return hit ? PROFILES[hit] : null;
}

export { sizeLabel, MB5, STORE_HOSTS };
