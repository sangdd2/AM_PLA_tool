# Networks (NETCORE)

Status: 2026-10-21. Spec date of the profiles: 2026-10-02 (skill cheat-sheet). Unity builder read: 2026-10-21.
Nothing here is certified. A profile is "static + mock" verified at most; only each network's own preview tool proves acceptance.

## API

Module `src/export/networks/index.js` (see `src/export/networks/READY.txt`).

- `listNetworks()` returns one description per profile: id, name, group (`paid`/`builtin`), unityName, output (`html`/`zip`), files, maxBytes, limitBasis (`file`/`zip`/`unzipped`), advisoryBytes, confidence, verification, ctaCall, adapter, requirements (code, severity, text_vi, text_en), rules, previewTool, sources (url, kind, checked, quote), specChecked, disagreements, unityEmit.
- `exportNetwork(input, {network, variantId, storeUrls:{ios,android,default}, ...exportPlayableOptions})` returns `{network, files, artifact:{type,name,bytes,data}, report}`. `report` has `ok`, `sizeBytes`, `limitBytes`, `limitBasis`, `pctOfLimit`, `errors`, `warnings`, `info` (each a finding `{code, severity, message_vi, message_en, ref}`), `parts`, `verified:{tier,checks}`, `hygiene`, `confidence`, `specChecked`. Fatal input (unknown network, level validation errors) throws; problems in the finished file set `ok:false`.
- `exportAllNetworks(input, {variantId, storeUrls, networks?})` returns per-network results, one bundle zip (`<name>_networks.zip`, entries `<id>/<artifact>` and `SIZES.txt`), and the size rows. Default networks: the ten paid profiles.
- `validateArtifact(files, profileOrId, opts)` returns findings.
- Legacy callers are unchanged: `exportPlayable` (now accepts every profile id; generic output is byte-stable except for the runtime bundle change), `exportVariants`, `zipExports`, `preflight`.
- CLI: `node build/export-cli.mjs <project> --variant <id> --network <id>|--all -o <dir|file> [--store-ios u] [--store-android u] [--store-default u]`. `--all-variants` is the old `--all` (all variants). Exit 1 when a report has errors.

## Profiles and Unity's builders

Unity reference: `Assets/Editor/PlayableExporter/` (read only). `UNITY_MAP` in `src/export/networks/profiles.js` maps the Unity enum.

| Unity enum | profile id(s) | Unity emits | we emit | differences |
|---|---|---|---|---|
| GoogleAds | `google` (zip) | zip with one file `{name}.html`; head: `ad.orientation` meta + `exitapi.js` script; CTA `ExitApi.exit()` | same | cheat-sheet says zip `index.html`; followed Unity, requirement REQ_GOOGLE_ZIP_ENTRY |
| Mintegral | `mintegral` (html), `mintegral_zip` (zip) | zip with exactly one `{name}.html`; `gameStart`/`gameClose` defined; CTA `window.install()` | both | cheat-sheet zip layout `{name}/{name}.html`; followed Unity (flat). Html variant added because the spec allows it when Unity emits zip |
| AppLovin | `applovin` (html) | html `{name}.html`; MRAID tail | same | cheat-sheet `index.html`; ALPlayableAnalytics events not emitted (API name not confirmed) |
| Facebook | `facebook` (html, limit 2 MB) | html `{name}.html`; `FbPlayableAd.onCTAClick`, `open_ctalink` | same | cheat-sheet has zip (5 MB) and html (2 MB); only html emitted, measured against 2 MB |
| IronSource | `ironsource` (html, advisory 4 MB) | html; MRAID tail | same; DAPI used when the host has `dapi` | DAPI from open-source names only |
| Moloco | `moloco` (html) | html; Meta tail | same | none |
| TikTok | `tiktok` (zip `index.html` + `config.json`) | SDK script tag in head; `config.json` `playable_orientation` (0/1/2) | same | cheat-sheet: SDK tag at end of body; followed Unity (head) |
| Unity | `unity` (html) | html; MRAID tail, viewable gate | same | cheat-sheet `index.html`; followed Unity `{name}.html` |
| Vungle | `vungle` (zip) | `index.html` + externalised runtime media; `parent.postMessage('download','*')`, `'complete'` | `index.html` only (media inlined) | Unity externalises media; basis: Unity the zip, cheat-sheet the unzipped sum (we measure the stricter sum) |
| (none) | `generic`, `mraid`, `luna` | kept from the earlier set | same | none |

Limits are decimal (5,000,000 B). The file names above are what Unity writes; `{name}` is the export name, sanitised (Mintegral: letters, digits, underscore only).

Requirements per profile (vi/en) are in `listNetworks()`; the disagreements are in each profile's `disagreements`.

## Runtime adapters

`src/playable/adapters/`: `base.js` (shared machinery), `policy.js` (autoRedirect, noDomBeforeReady, awaitViewable per profile), one strategy file per network, `index.js` (registry). Rules:

- CTA: `cta(source)`; `tap` is a user tap; `auto`, `timer`, `interactions`, `end`, `forced`, `redirect` are automatic and refused where `autoRedirect` is false (every profile except generic).
- A CTA before the host answers is queued (max 4) and sent when it does.
- Bounded waits: host object 1.5 s (else standalone), host never answers 6 s, Unity viewable 4 s, Mintegral gameStart 4 s.
- `end()` runs once. `destroy()` stops everything; no call afterwards.
- Never throws (every host call is wrapped). Ring buffer of the last 64 calls in `info.calls`.
- AppLovin: no DOM access before the MRAID ready event; the boot loader and the entry both wait for it (no timer while mraid is loading).
- Store URL: iPhone, iPod, and iPadOS (Mac UA with touch points) get the iOS URL. Desktop Mac gets Android (Unity's regex would pick iOS; the spec rule was followed; difference noted).

Pre-scripts (ES5, ASCII) carry the literals: Mintegral's `gameStart`/`gameClose` stubs, Vungle's `parent.postMessage('download','*')` and `'complete'`.

## Facebook size and browser/node parity (2026-10-21)

Browser vs node: the same project, variant and store URLs give identical bytes. The studio embeds the same inputs (runtime, boot, the full pack serialised as zlib+base64, env, media). `tools/tests/net_determinism_test.mjs` rebuilds those browser-side inputs in node and asserts sha256 equality for facebook, google, mintegral_zip and tiktok. Variant choice moves the size by about 150 B. So the studio's 2,051,513 B for facebook comes from the content of the live project (report.inputs names models, textures, sounds, UI images, fonts), not from a second code path. The data template is 1.87 MB before this pass.

Lever applied: containers (runtime, models, env, level, meta) are base85 (`b85:` prefix, 1.25x instead of base64's 1.333x), decoded by the boot loader. Media (textures and sounds, base64 in the page) is unchanged.

| part (facebook rush, template) | before (base64) | after (base85) |
|---|---|---|
| runtime | 528,700 | 495,767 |
| models | 814,588 | 763,679 |
| env | 63,400 | 59,441 |
| level | 25,552 | 23,958 |
| meta (index, materials) | 5,708 | 5,354 |
| textures (base64) | 172,858 | 172,858 |
| audio (base64) | 248,314 | 248,314 |
| boot | 6,801 | 7,402 |
| total | 1,867,701 | 1,778,576 (88.9 % of 2 MB) |

Estimate for the 2,051,513 B live project: about 1.96 MB after base85 (about 2 % margin); not measured, the project file is not in the repo. Further cheap levers not applied: base85 for media (about -26 KB, needs a runtime decode change for textures and sounds), audio re-encode (no ffmpeg here). The deflated-runtime flag is not needed: the runtime already sits inside a deflated container.

Browser e2e after base85: facebook, google and generic (rush) pass with 0 blocked requests and 0 errors.

Adapter call log: `window.__PLAYABLE__.adapterLog()` returns the last 64 calls ([seq, name, detail]); `window.__PLAYABLE__.adapter` is the live info object.

## Store URL rule (decided 2026-10-21)

The store URL is chosen per device by `storeUrl()` in `src/playable/adapters/base.js`:
- iPhone, iPod, and iPadOS 13+ (Mac UA with `maxTouchPoints > 1`) get `storeUrlIos`.
- Other devices get `storeUrlAndroid`; a missing platform URL falls back to the other one.
- A desktop Mac (Mac UA, no touch) gets the Android URL. Unity's builder uses a regex that matches `macintosh` and would pick iOS. We follow the spec rule and document the difference; a desktop browser is not an ad target, so this only matters in the preview tools. Covered by `tools/tests/net_adapter_test.mjs`.

## Official spec reads (2026-10-21)

Pages actually read with WebFetch (verbatim quotes in each profile's `sources`):
- Google Ads HTML5 support page (support.google.com/google-ads/answer/9981650): 5 MB zip, no more than 512 files, exitapi.js in the head, `ExitApi.exit()`, external references only for listed exceptions. It does not state the entry file name, so the `{name}.html` vs `index.html` question stays open.
- AppLovin best practices (support.applovin.com, redirected from support.axon.ai): "Each ad file must be 5 MB or smaller", "Each ad must be a single HTML file", MRAID v2.0, wait for the ready event, mraid.open for click-through, "External network calls are prohibited". Profile specChecked = 2026-10-21.
- Unity playable specifications (docs.unity.com/grow/acquire/creatives/playable/specifications): single minified index.html under 5 MB with assets inlined; MRAID 3.0; mute/resume on viewableChange; no redirect without a player tap; mraid.open only on the CTA tap; no XHR; store URLs. Profile specChecked = 2026-10-21. Note: the page requires MRAID 3.0 and Android 5 / iOS 13 minimums; our MRAID calls are the MRAID 2 subset (compatible).

Not readable (kept at 2026-10-02, verified "unverified"):
- Meta playable docs (developers.facebook.com/docs/audience-network/guides/playable-ads): HTTP 404.
- Liftoff/Vungle docs (docs.liftoff.io redirects to support.accelerate.liftoff.io): HTTP 403.
- Mintegral, TikTok, ironSource, Moloco: not read in this pass.

## Packaging and validation

- ASCII hygiene: non-ASCII becomes `\uXXXX` inside script/style and `&#x..;` in markup. GLSL `layout(location = ` is rewritten to `layout(location/**/= `.
- Zip: fflate, fixed mtime (2026-01-01), sorted entries, deflate 6. Deterministic (tested by hash).
- Finding codes (stable): E_SIZE_OVER_LIMIT, W_SIZE_ADVISORY, I_SIZE_NEAR_LIMIT, E_EXTERNAL_URL, E_UNITY_PATH, E_FORBIDDEN_STRING, E_STORAGE_API, E_EVAL, E_NON_ASCII, E_REQUIRED_LITERAL, E_ZIP_ENTRY_MISSING, E_ZIP_ENTRY_COUNT, E_MISSING_ASSET, E_GLSL_LOCATION, E_CONFIG_JSON, W_VIEWPORT_UNITS, W_NO_STORE_URL, W_AUTO_CTA_REFUSED, I_LOW_CONFIDENCE, I_DOM_RULE, I_LEVEL_NOTE, E_UNKNOWN_PROFILE.

## Verification tiers reached

| tier | what | status |
|---|---|---|
| 1 static | `tools/tests/net_static_test.mjs`: every profile, unzipped read-back, ES5/ASCII markup, literals, forbidden strings, URL allow-list, determinism, layouts, negative tests for the codes | passed: 13 profiles, 516 checks |
| 2 adapter vs mocks | `tools/tests/net_adapter_test.mjs` with `tools/mocks/networks/hosts.mjs` (written from the documented host APIs): CTA once with the right arguments per UA, queueing, refusal, visibility, end once, destroy, hostile host, late host, standalone bound, AppLovin DOM rule, Unity viewable gate, Mintegral order, Vungle literals, ring buffer | passed: 61 scenarios, 317 checks |
| 3 browser e2e | `tools/tests/net_e2e_test.mjs` (`// @browser`): export, unzip, open from file://, SDK tags stubbed, all other requests blocked and counted, real taps for >= 30 s of sim, CTA by touch, console errors, AppLovin DOM spy, Vungle in an iframe | written; run queued behind other browser jobs on the lane; see the report for the result |

## Tier 3 results (2026-10-21, headless Chromium, mock container, iPhone 390x844)

All 13 profiles x Rush and Builder: 26/26 runs ok. For every run: 0 requests attempted outside the allowed SDK stubs, 0 console or page errors, one CTA through the adapter, the expected host call (see the table), canvas drawn. Sim time >= 30 s, except Rush levels that the game completed first (endReason `completed` at 27.4-28.8 s: google rush, mintegral_zip rush, unity rush, vungle rush). That is a deviation from the 30 s rule and is recorded, not hidden.

| profile | Rush / Builder: CTA host call | sim s (rush / builder) | notes |
|---|---|---|---|
| generic | window.open(store) | 32.2 / 31.0 | |
| mraid | mraid.open(store) | 30.7 / 30.5 | |
| luna | Luna.InstallFullGame | 31.1 / 31.8 | |
| google (zip) | ExitApi.exit | 27.4 / 30.3 | rush completed early |
| mintegral | gameReady, gameEnd, install | 31.7 / 31.7 | gameEnd before install |
| mintegral_zip (zip) | gameReady, gameEnd, install | 28.0 / 30.3 | rush completed early |
| applovin | mraid.open(store) | 31.7 / 30.2 | AppLovin DOM spy: 0 DOM accesses before ready |
| facebook | FbPlayableAd.onCTAClick | 31.6 / 32.0 | 93.4 % of 2 MB |
| ironsource | mraid.open(store) | 31.9 / 31.3 | no dapi in mock |
| moloco | FbPlayableAd.onCTAClick | 31.6 / 32.2 | |
| tiktok (zip) | openAppStore | 30.6 / 31.0 | |
| unity | mraid.open(store) | 28.8 / 30.8 | rush completed early |
| vungle (zip) | parent postMessage 'download' (message recorded by the host iframe) | 27.8 / 30.6 | rush completed early; complete sent once |

Failures found and fixed in this pass: the zip entry name placeholder in the test (test bug, fixed; the product export was correct). Google Rush first run: sim 28.4 s, not completed; rerun completed at 27.4 s.

Regressions outside the NETCORE area (not caused by the network files, not fixed here):
- `tools/tests/export_mobile_test.mjs`: "first cash null s after the first tap (limit 20 s)". The gameplay path changed under other agents (UNLOCK / WSBTN). Needs their confirmation; the export and network adapter do not touch the cash path.
- `tools/tests/export_studio_test.mjs`: waits for `window.__lastExport`, which no longer exists in src (the Publish workspace now calls listNetworks/exportNetwork). The test is stale; NETUI should update it.

Passing after the runtime bundle change: export_smoke_test, export_test (115 checks), preflight_test. `tools/make_samples.mjs` regenerated samples (generic/mraid/luna bytes changed: the runtime bundle changed).

## Per-network numbers (Rush variant, measured 2026-10-21)

| profile | artifact | bytes | basis | % of limit | findings |
|---|---|---|---|---|---|
| generic | html | 1,864,016 | file | 37.3 | none |
| mraid | html | 1,864,014 | file | 37.3 | none |
| luna | html | 1,864,013 | file | 37.3 | none |
| google | zip | 1,426,589 | zip | 28.5 | none (I_DOM_RULE info) |
| mintegral | html | 1,864,253 | file | 37.3 | none |
| mintegral_zip | zip | 1,426,597 | zip | 28.5 | none |
| applovin | html | 1,864,017 | file | 37.3 | none |
| facebook | html | 1,864,017 | file (2 MB) | 93.2 | I_SIZE_NEAR_LIMIT |
| ironsource | html | 1,864,019 | file (advisory 4 MB) | 37.3 | none |
| moloco | html | 1,864,015 | file | 37.3 | none |
| tiktok | zip | 1,426,704 | zip | 28.5 | none |
| unity | html | 1,864,014 | file | 37.3 | none |
| vungle | zip | 1,426,613 | unzipped sum 1,864,361 | 37.3 | none |

Export with no store URL set gives W_NO_STORE_URL (warning).

## Open questions for account managers

- Liftoff/Vungle: media externalisation (we inline); Creative Verifier outcome.
- Mintegral: zip layout (flat vs folder), html vs zip acceptance.
- TikTok: SDK tag placement (head vs end of body) and the SDK URL per region.
- ironSource: DAPI vs MRAID, autoplay, the 4 MB advisory.
- Facebook/Moloco: html limit 2 MB for Meta; Moloco preview name.
- Google: entry file name in the zip (`{name}.html` vs `index.html`).
- AppLovin: ALPlayableAnalytics event API; preapproved external calls.

## Specs checked on the web

Three official pages were read (Google, AppLovin, Unity; see "Official spec reads" above); their profiles carry specChecked 2026-10-21. All other profiles keep specChecked 2026-10-02 and are marked unverified: Meta and Liftoff/Vungle pages were unreadable (404 / 403), and Mintegral, TikTok, ironSource and Moloco were not read.

## Adding a network

1. Add the profile in `src/export/networks/profiles.js` (data, sources, requirements).
2. Add the strategy in `src/playable/adapters/<id>.js`, its policy in `policy.js`, and register it in `adapters/index.js`.
3. Add a mock in `tools/mocks/networks/hosts.mjs` and a case in `net_adapter_test.mjs`; add the expected call to `net_e2e_test.mjs`.
4. Update this document.
