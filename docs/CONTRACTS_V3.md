# CONTRACTS V3 (addendum to CONTRACTS.md / CONTRACTS_V2.md; lead owns this file)

Rules of V1 §0 and V2 (read-only Unity at C:/prj/LumberCity_Tool, lane lock for every browser job `node tools/lane.mjs -- <cmd>`,
2 cores, local Edge/Chrome only, ESM, deterministic sim, look at every screenshot you cite, report measured numbers only,
final message ≤ 300 words) still hold. **Max 4 agents active at once.** Several agents now edit the same repo at the same time:
re-read a file right before editing it, keep edits small and local, never reformat or reorganise files you do not own, never
revert changes you did not make. Python 3.13 is installed (new shells only; `python -I`), ffmpeg is NOT installed, no new npm
deps without asking. Level files must keep loading (normalizeLevel upgrades; defaults for every new key).

## Reference of truth
Unity scripts: `C:/prj/LumberCity_Tool/Assets/Scripts/` (Playable/*, Manager/SoundManager.cs, SoundDataSO.cs), scene
`Assets/Scenes/Map1_Long.unity`, prefabs, FBX. Always name, per fix, the Unity object/transform that is the reference and the
mechanism that drives it (script + field) in your doc. Existing data: data/scene_graph.json, docs/FIDELITY.md, docs/SIM.md,
docs/RUNTIME.md, docs/UI.md, docs/SCENE_EDITOR.md, docs/SHELL.md.

## New level/2 keys (each has ONE owner; add defaults to src/shared/level.js + schema.js through the owner named)
| key | owner | meaning |
|---|---|---|
| `audio` {master, sfx, music, mute, bgm:{clip,volume,loop}, events:{<eventId>:{clip, volume, enabled, loop, cooldown, maxDistance, pitchJitter}}, clips:{<clipId>:{trim:[s,e], gain, mono}} } | AUDIO | per-event sound assignment and mixer; eventIds fixed in docs/AUDIO.md (tree.chop, log.land, truck.move, saw.work, wood.transfer, cash.collect, unlock, cta, ...) |
| `machineMarkers` {<machineId>:{ pickup:[x,y,z], inStart:[x,y,z], inEnd:[x,y,z], outStart:[x,y,z], outSlots:[[x,y,z]...], truckHandoff:[x,y,z], jump:{height,duration,spin} }} | SAWMILL | visual transfer anchors per machine, draggable markers in Scene editor |
| `introOutro` {active:<presetId>, presets:{<id>:{intro:{scenes:[...]}, outro:{...}}}} | INTROOUTRO | scene timelines |
| `ui.overrides` (exists), `ui.inspector` (editor-only state, not shipped) | UI | per-element properties |
Merge-patch/variant rules (CONTRACTS_V2 §1.1) apply to all of them: variants may override any key.

## Ownership this round
| owner | dirs/files |
|---|---|
| AUDIO | `src/runtime/audio.js`, `pipeline/audio/`, `data/audio/`, `src/app/audio_lab/` (new tab "Âm thanh"), `tools/tests/audio_*`, `docs/AUDIO.md`; may add the tab mount line in `src/app/v2.js`/`shell.jsx` (one line each, note it) |
| LOGGER | logger model/animation: `pipeline/assets/` logger parts, `data/models/logger*`, logger actor code in `src/runtime/` (find it; create `src/runtime/logger_view.js` if cleaner), `tools/tests/logger_*`, `docs/LOGGER.md` |
| SAWMILL | `src/shared/` (sim item sources/targets, machine/lane/lock state, machineMarkers schema+validation+moveNode integration), `src/runtime/` machine/stack/item views (coordinate: FX files fx_items.js etc. are yours now), `src/app/scene/` markers (draggable markers + motion path preview), `tools/tests/sawmill_*`, `docs/SAWMILL.md` |
| UI | `src/ui/`, `src/app/ui_editor/`, `data/themes/`, `tools/tests/ui_*`, `docs/UI.md` |
| INTROOUTRO (wave 2) | `src/runtime/sequence*.js`, `src/app/introoutro/`, `data/presets/`, `tools/tests/introoutro_*`, `docs/INTROOUTRO.md` |
| FINAL (wave 3) | build/export/preflight/samples/docs/QA |
