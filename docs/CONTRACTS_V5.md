# CONTRACTS V5 (addendum; lead owns this file)

Earlier rules hold (V1 §0, V2, V3, V4): Unity READ-ONLY (C:/prj/LumberCity_Tool), lane lock for browser jobs, ESM, deterministic output, look at every
screenshot you cite, measured numbers only, max 4 agents at once, others edit the repo concurrently (re-read right before editing, small local edits,
never revert others). Python 3.13 installed, ffmpeg not. NO new npm deps without asking. Keep everything that works today (gameplay, tutorial,
variants, intro/outro, audio, fx styles, per-truck buttons, two-step unlock, motion).

## A. Networks (owners NETCORE = src/export, NETUI = Studio Publish UI)
Unity reference: `Assets/Editor/PlayableExporter/PlayableExportModels.cs` enum PlayableAdNetwork = GoogleAds, Mintegral, AppLovin, Facebook, IronSource,
Moloco, TikTok, Unity, Vungle (all nine still exist) + `Networks/*MarkupBuilder.cs`, `NetworkMarkupTemplates.cs`, `NetworkMarkupBuilderFactory.cs`,
`Verification/PlayableExportVerifier.cs`, `Patching/*`, `PlayableAdsExporter.cs`, `PlayableExporterWindow.cs` (+ spec dated 2026-10-02 in skill
`playable-ad-network-export`, cheat-sheet §4: size/limit basis/CTA/gotchas/confidence). Studio profiles = those nine (ids google, mintegral, applovin,
facebook, ironsource, moloco, tiktok, unity, vungle; mapped from the Unity names) + extra variants where Unity's builder is clearly zip vs html (e.g.
facebook zip + facebook_html if the cheat-sheet and the Unity builder agree; mintegral html + mintegral_zip only if Unity emits zip) + the existing
generic/mraid/luna (keep). One gameplay build for all; network = profile (data) + adapter (runtime) + packager.
Public API (NETCORE publishes it first, docs/NETWORKS.md + marker `src/export/networks/READY.txt`; NETUI codes against this until then):
```
listNetworks() -> [{ id, name, group, unityName|null, output:'html'|'zip', files:[...], maxBytes, limitBasis:'file'|'zip'|'unzipped',
   advisoryBytes?, confidence:'high'|'medium'|'low', verification:{ staticChecks:true, mockHost:bool, realPreview:false }, ctaCall:'...',
   requirements:[{code, text_vi, text_en, severity}], rules:{autoRedirect:bool, forbid:[...], require:[...], noDomBeforeReady:bool},
   previewTool:'name of the network tool to use', sources:[{url,kind,checked,quote}], specChecked:'2026-10-02' }]
exportNetwork(project|level, { variantId, network, storeUrls:{ios,android,default}, name?, overrides? })  // sync/async, browser+node, deterministic
   -> { network, files:[{ path, bytes, mime, data(Uint8Array) }], artifact:{ type:'html'|'zip', name, bytes }, report:{ ok, sizeBytes, limitBytes, limitBasis,
        pctOfLimit, errors:[{code,message_vi,message_en,ref}], warnings:[...], info:[...], parts:{shell,config,assets,runtime}, verified:{ tier:'static'|'mock'|'none', checks:n } } }
exportAllNetworks(project, { variantId, storeUrls, networks? }) -> per-network results + one zip bundle (fflate) with a SIZES table
validateArtifact(files, profile) -> findings (stable codes): external URL/CDN, internal/Unity/file paths, forbidden strings, missing required literals,
   size per limit basis, non-ASCII hygiene, missing assets
```
Adapters (src/playable/adapters/<id>.js, ES2019, never throw, no network, no storage/eval; all host calls recorded in a ring buffer): CTA call per network,
lifecycle (ready/gate/start/end), viewability, audio pause; bounded waits (host 1.5 s, no answer 6 s, viewability 4 s); standalone fallback window.open;
CTA before SDK ready is queued; automatic CTA sources refused where the profile forbids redirects. Same gameplay runtime for every network.
Honesty rule: NEVER label a network 'đạt chuẩn' / certified. Studio shows per network: output type, size vs limit (on the network's basis), errors/warnings,
verification tier reached ('đã kiểm tĩnh', 'đã chạy với host giả lập (mock)', 'chưa kiểm trên công cụ preview của mạng') and the preview tool to use; low
confidence profiles are flagged. Spec date shown.
Tests: tiers 1–3 of the skill (static; adapter vs mock hosts written from docs for every profile; end-to-end export + open in headless browser with request
recording and a DOM spy for AppLovin's rule). Mocks live in `tools/mocks/networks/`.

## B. Unlock button when cash is short (owner UNLOCK)
User decision (changes the earlier 'hidden until affordable' default ONLY for the case below): when it is the element's turn (prerequisite unlocked,
tutorial gate allows, not purchased, not pending) but cash < cost, the launcher IS shown, dimmed (reduced opacity/desaturated), with its price visible and
NOT tappable. When cash reaches the cost it transitions smoothly (animated, ~250 ms) to the prominent affordable state and is tappable immediately. All other
rules unchanged: prerequisite not unlocked / tutorial gate closed / already purchased / pending upgrade → hidden (no hint). Update the sim state machine
(state 'locked' with reason 'cash' = this case; make `ui.unlock.showWhenUnaffordable` default TRUE through read-time defaults and in the templates; the
earlier 'hidden' behaviour stays available when the flag is false), the UI looks for state 'locked' (both themes, UI Editor 'chưa đủ tiền' state already
exists), tap on a locked launcher does nothing (and a soft 'shake' + price hint is allowed), refresh on the SAME tick when cash changes (collect increases,
purchase decreases). Review pacing/tutorial text so hints don't point at a dim button inappropriately.

## C. World-space truck buttons (owner WSBTN)
Unity: the Button is on a World Space Canvas that is a child of the truck prefab (truckActionButton, PAFacingCameraUI keeps it facing the camera). Currently
the Studio draws DOM buttons projected from sim positions each frame; the user reports jitter/jumps while trucks or the camera move. Required: fix the root
cause inside a true world-space system (do not turn it into a plain screen-space HUD): each truck has ONE stable anchor Object3D (above the cab at the
prefab's FullButton point, ~[x,5.4,z] local) parented under the SAME Object3D that carries the truck's rendered pose (vehicle_pose.js: yaw, lean, bounce,
suspension), the button is attached to that anchor (CSS3DObject via three's CSS3DRenderer with the same camera and the same frame as the WebGL render, or an
equivalent that is rendered with identical matrices in the same frame; billboard to camera) so it can never lag or drift; hit-testing is done on the same
object (raycast / the CSS3D element), drag vs tap rules unchanged; visibility and function follow the real truck state (parked & can take order → dispatch;
moving/loading → hidden; fully loaded → collect; after collect or when it leaves → hidden); several trucks, portrait and landscape, camera pan/zoom/rotate.
Diagnose first with evidence (candidate causes: anchor from the sim's fixed-step snapshot vs mesh pose interpolated/smoothed at render rate; button projection
using last frame's camera matrices (update order); DOM layout rounding/transform subpixel; personality offsets (bounce/lean) applied to the mesh but not the
anchor; reverse/turn). Record the measured jitter before/after (px per frame RMS while a truck drives and while the camera pans) and prove ≤ 0.5 px error
between the button's tip and the projected anchor every frame.

## Ownership
| owner | files |
|---|---|
| NETCORE | `src/export/` (profiles, packagers, validators, exportNetwork/exportAllNetworks), `src/playable/` adapters + main entry hooks, `tools/mocks/networks/`, `build/export-cli.mjs`, `tools/tests/net_*`, `docs/NETWORKS.md` |
| NETUI | Studio Publish workspace `src/app/publish*`/`src/app/export*` (network picker, store URLs per platform, requirements panel, per-network results table, export one/all, status), preflight UI integration, i18n keys, `tools/tests/netui_*`, `docs/NETWORKS_UI.md` |
| UNLOCK | `src/shared/` unlock state machine + schema defaults, `src/ui/` unlock looks/transition, templates, `tools/tests/unlock_*` (plus adapting truckbtn_unlock/uibtn/introoutro tests that encode the old hidden behaviour), `docs/UNLOCK.md` |
| WSBTN | `src/ui/truck_buttons.js` + world-space layer, `src/runtime/vehicle_pose.js`/anchor + render-order changes in playable.js (small, marked), `tools/tests/wsbtn_*`, `docs/WSBUTTONS.md` |
| FINAL | QA, samples, docs, packaging |
