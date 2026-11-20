# CONTRACTS V15: Lumber River round 9 (lead-owned)

Scope: the Lumber River variant. LumberCity (sawmill) and other variants unchanged (sawmill exports byte-identical except
attributed shared bytes; scene_editor, platform_export, e2e_round4 behaviour unchanged). Every editable value is stored in
the river level and used identically by the Editor, the Preview and the export; survives save/reload. Keep all round 6-8
behaviour (zones, unlock order, main worker carries logs / bots fly items, moveZone, wading, audio rows) unless stated.

## 1. Floating logs (SCENE-R9)
Each floating log (initial `logs.spawn` entries) is a selectable object in the Scene and the hierarchy: model/node, pos, rot,
scale via Inspector and gizmo. Spawned logs use a template `logs.look` (model, node, scale, rot jitter) + spawn points/area.
The chop/pick interaction radius follows the drawn size (derived from model bounds × scale, or an explicit radius shown as a
ring in Edit). Same values in Preview/export.

## 2. Machine flow (MACHINE-R9)
Study the LumberCity sawmill machine (src/runtime machine view, docs/SAWMILL.md markers, Unity PASawmillMachine/PAMachineView)
and give each river machine the same readable chain: item taken from DROP → travels along the machine's own entry path
(machine markers/orientation) → processed (machine work animation, squash/stretch, wobble, sawdust; transformation moment) →
product pushed out to OUT with a visible push. Per machine: input item model + scale and output product model + scale,
editable in the Editor (R8 fields machines[i].inputItem / product), used in Preview/export. No teleports, no duplicates, no
item visible while the machine is idle unless it is really queued, counts equal the sim.

## 3. Belt points (SCENE-R9)
Belt control points editable on X, Y, Z (Inspector + 3D gizmo). The sim path and the drawn item path follow the 3D points
(slopes included). Save/reload/Preview/export keep Y.

## 4. Truck exit route (SCENE-R9)
Remove the road geometry generated from truck waypoints (buildTruckRoad etc.) in the Preview and the export (and in the Editor
except as thin edit-only lines/points). Trucks drive on the scene's existing road meshes; route and heading unchanged.

## 5. Audio (AUDIO-R9)
The user still hears nothing. Find the real cause with an AUDIBLE-output measurement (tap the AudioContext destination with an
AnalyserNode / capture, RMS > threshold after the first gesture) in the Studio Preview AND the export, not event counts. Fix
loading, export embedding, volume/mute/master chain, event wiring and gesture unlock as needed; the Audio Lab settings must
change the measured output (volume 0 → silent, clip change → different signal).

## 6. Water (WATER-R9)
Redesign the river water: bright, playful palette matching the Map1_River models; flow, ripples, foam at banks, splash/ripple
response to floating logs and to the Logger wading; logs and Logger stay readable; wading depth (1/3 body) unchanged; mobile
performance (no heavy post-processing; measure frame time in the export at 390x844).

## Ownership (round 9) — view.js is shared: targeted edits in your own sections only, never rewrite the whole file
| agent | owns |
|---|---|
| SCENE-R9 | src/app/river/**, src/games/lumber_river/** (logs, belt 3D points, sim belt path), road removal in src/runtime/river/scene_parts.js/static.js/view.js road code, docs/RIVER_EDITOR.md R9 |
| MACHINE-R9 | machine flow: new src/runtime/river/machine_flow.js + the machine/flight sections of view.js, docs/RIVER_RUNTIME.md R9 machine |
| AUDIO-R9 | src/runtime/audio.js, src/runtime/gameplay_host.js audio parts, src/runtime/river/audio_cues.js, src/shared/audio.js, src/games/lumber_river/audio.js, src/app/audio_lab, export audio, docs/AUDIO.md R9 |
| WATER-R9 | water rendering (new src/runtime/river/water.js + water code in static.js/view.js), docs/RIVER_FX.md R9 |
