# CONTRACTS V11: Lumber River scene from Map1_River.unity (lead-owned)

Scope: river gameplay only. Replace the river SCENE SETUP (environment, object placement, zones, pads, belts) with the
Unity scene `Assets/Scenes/Map1_River.unity`; keep the core river mechanics (drag move, chop, process chain, delivery,
money pickup, partial pad payments, bots, Level 2). Sawmill variants untouched (platform_golden, platform_export, e2e_round4).

## 1. Scene data
- `data/scene_river.json` + `data/river_scene_map.json` (SCENE-R5) are the source. A build step
  (`pipeline/scene/river_level.mjs`, SCENE-R5 or LEVEL-R5) writes the river template level from them; nothing is hand-placed
  with offsets to "look right".
- Coordinates: level keeps Unity coordinates (metres, left-handed); the renderer maps z -> -z exactly as the sawmill does
  (same helper). Rotations: Unity euler Y in degrees -> level rot (the V9 truck convention: front = (sin r, cos r)).
- Environment objects become `level.decor[]` entries `{ id, asset, layer, pos:[x,y,z], rot:[x,y,z], scale:[x,y,z],
  source:'Map1_River#<path>', active }` so they appear in the Layer Library and stay editable.

## 2. Scene-placed objects that pads reveal
- `level.sceneObjects[] = { id, name, asset, layer, pos, rot, scale, source, initiallyActive, revealedBy?:<padId> }` for
  gameplay-linked objects (belts, unlockable props, machines that appear).
- Pads: `pads[i].reveals: [sceneObjectId...]` (objects that appear when the pad completes) in addition to `effect`.
  The Studio pad Inspector shows: cost, remaining, trigger zone, requires (appearance conditions), reveals + effect targets
  (machine / bot / belt), FX and UI.

## 3. Scene-placed belts
`belts[i]` gains `{ sceneObject:<id>, asset, pos, rot, scale, fromPoint, toPoint }` taken from the Unity belt objects:
the belt is drawn with ITS OWN scene asset/transform (no procedural belt over it); the sim moves items along
fromPoint -> toPoint (polyline from the asset's length axis) at `speed`; `openedBy` = the pad whose purchase activates it
in Unity. Before purchase: not drawn, not simulated. After: drawn, items ride it from the `from` machine output to the
`to` machine input; the manual link is no longer needed. Studio may move/scale it; from/toPoint follow the transform
(stored in the belt's local frame) and the link (from/to/openedBy) is kept.

## Ownership (round 5)
| agent | owns |
|---|---|
| SCENE-R5 | pipeline/scene/river_*, data/scene_river.json, data/river_scene_map.json, data/models (append), data/river_library.json (append), docs/RIVER_SCENE_MAP.md |
| LEVEL-R5 | src/games/lumber_river/** (adapters: sceneObjects, pads.reveals, scene belts), river template (data/templates build + lumber_river.project.json), docs/RIVER_SIM.md |
| VIEW-R5 | src/runtime/river/** (render decor/sceneObjects/scene belts, camera from scene), docs/RIVER_RUNTIME.md |
| EDITOR-R5 | src/app/river/** (pad Inspector, sceneObjects in hierarchy/layers, belt link editing), docs/RIVER_EDITOR.md |
