# CONTRACTS V13: Lumber River round 7 (lead-owned)

Scope: the Lumber River variant only. LumberCity (sawmill) templates, UI, intro/outro, exports must not change
(sawmill samples byte-identical except unavoidable shared-runtime bytes, each one attributed). Reference = Unity
`Assets/Scenes/Map1_River.unity` read through a Unity batch dump of a SCRATCH COPY (never the open project), the river
mesh "Sông" excepted (keep the current Studio river). Previous rounds: CONTRACTS_V11 (scene), V12 (zone visuals).

## 1. Scene parity (SCENE-R7)
- Every GameObject of Map1_River (except Sông and its children, UI Canvas/EventSystem, cameras/lights handled in §1c) is
  represented in the river level with the same parent/child relation, local TRS, model/node, materials and active state:
  environment → `level.decor[]`, gameplay-linked → `level.sceneObjects[]` (CONTRACTS_V11 §1-2) or the V12 `visual`s.
  No primitive/placeholder stands in for an existing model. Output: `docs/RIVER_PARITY.md` table
  (Unity path → Studio id/kind, status: ok / added / fixed (what) / not reproducible (why)).
- Road colour: find the material Unity actually renders on every road mesh (renderer materials in the dump, FBX
  remap/externalObjects, submesh order) and fix the conversion; verify the colour under the web lighting/colour space
  against a Unity render of the same view (mean RGB diff ≤ 12/255), not by renaming.
- 1c. Camera: Main Camera / PAIntroCamera / Pos_1 settings of the scene (orthographic size, angles, follow offset) →
  river camera config; checked in portrait 390x844 and landscape 844x390.
- MC_Worker (`Assets/3D/MC_Worker/MC_Worker.fbx`, Unity import scale) is the size reference: worker and Logger Bots get
  `scale = height(MC_Worker as Unity imports it) / height(current logger model)`; measured from Unity bounds.

## 2. River UI and intro/outro (UIIO-R7)
- A river project owns its own UI config (HUD, joystick + "Drag to move" hint, target arrow, carried items, cash,
  pad/upgrade display, Level 2 progress, CTA) and its own intro/outro timelines. Stored in the river project/level, edited
  in the Studio when a river project is open, exported with it. Editing them never changes a sawmill project or its
  template, and vice versa (test: edit river UI/intro → sawmill project JSON + export bytes unchanged).
- ≥ 2 river presets (e.g. "Nhanh & hài" and "Xây xưởng"): camera, durations, texts, VFX, SFX, CTA timing editable.
  Intro: short, worker + logs on the river + waiting yard, guides the eye to "Drag to move", control given early (≤ 3 s
  until input). Outro: on Level 2 paid, a short climax showing the running yard (workers, machines, belts, trucks), then the
  "LUMBER INC / PLAY NOW" end card with a big tappable CTA.

## 3. Scene conveyors (GAME-R7 sim/data, VIEW-R7 draw)
- `Conveyor_ Máy cưa 1/2/3_ sau khi nâng cấp` are imported as `sceneObjects` (model, TRS, materials, animation, initially
  inactive) and are THE belts: `belts[i].sceneObject` = that object; no auto belt from old endpoints, nothing drawn over it.
- The upgrade pad that unlocks machine k's automation reveals its conveyor; from then on finished items of machine k ride
  the conveyor from its start to its end (path from the object's own geometry/markers) and enter the next machine's input
  directly; the worker no longer carries on that link. Item conservation: every item produced is consumed exactly once
  (sim invariant + test).
- Studio: select a conveyor → transform, speed, FX editable; model and route stay the scene object's.

## 4. Pads removed (GAME-R7)
`up_price` and `belt_truck` are removed from the river template, UI, sim, unlock conditions (`requires` rewritten) and
export; `normalizeRiverLevel` drops them from saved river levels (migration). Sawmill code using similar features stays.

## 5. Product model per machine (GAME-R7 data, VIEW-R7 draw, EDITOR in VIEW-R7)
`machines[i].product = { model, node?, scale:[x,y,z] | number, materials? }`: used for that machine's output pile, belt
items, worker/bot carry stack and truck cargo when that product is delivered. Default = the current look. Studio:
picker + scale + live preview at output / belt / carry / truck. Per machine only.

## Ownership (round 7)
| agent | owns |
|---|---|
| SCENE-R7 | Unity scratch dump/renders, pipeline/scene/river_*, data/scene_river*.json, river_scene_map, decor/sceneObjects generation in pipeline/scene/river_level.mjs, models/materials append, docs/RIVER_PARITY.md |
| GAME-R7 | src/games/lumber_river/**, data/templates/lumber_river.project.json + build, docs/RIVER_SIM.md |
| VIEW-R7 | src/runtime/river/** (except hud/intro/outro files), src/app/river/** (except UI/intro panels), docs/RIVER_RUNTIME.md |
| UIIO-R7 | river UI + intro/outro: src/runtime/river/hud.js, outro.js, intro/sequence files for river, src/app/introoutro + ui_editor river paths, data/presets river, docs/RIVER_UI.md |
| FINAL-R7 | one full run, targeted fixes, samples, delivery |
Changes elsewhere = `R7: <request>` in your doc.
