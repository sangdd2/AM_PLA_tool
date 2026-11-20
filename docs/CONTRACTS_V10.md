# CONTRACTS V10: Lumber River round 4 (lead-owned)

Scope: river gameplay only; sawmill variants untouched (platform_golden ok, e2e_round4 ok). Same ownership/glue rules as V9.

## 1. Asset library (river)
- Every library item is ONE placeable model. Composite sources (e.g. `Assets/Creative/Asset_new.fbx`, 111 nodes; scene
  prefabs made of several meshes) are split into per-part GLBs (or per-part entries that reference one GLB + node name),
  each with its own id, name, category, thumbnail, bbox and pivot at the base centre. The original composite may stay as
  one extra entry.
- Catalogue file: `data/river_library.json` = [{ id, name:{vi,en}, category, model, node?, materials, thumb, size:[x,y,z],
  source:'<unity path>#<node>' }]. Categories: ground, road, nature, building, prop, fence, machine, slot, vfx.
- Materials: every library item renders with its Unity material. Palette-textured meshes use the shared `M_Color 3`
  (M_Color_03) palette texture + UV cells (same mapping as glbMaterialMap). No item may render untextured/grey in Studio,
  Preview or export (test: average saturation/colour of a rendered thumbnail is not grey).
- `level.decor[i].asset` = library id (V9). Decor renders identically in Studio, Preview and export.

## 2. Machine slot tiles (Drop / Out)
`machines[i].input.tile` and `machines[i].output.tile` = { enabled:true, asset:'river_slot', size:[w,d], color, icon,
label:{vi,en}, pulse:true } placed at the input zone / output zone centre (rot = zone rot). Built from
`Assets/Creative/Slot.prefab` (Asset_Slot.fbx at 0.4 + Layout_Level0 sub-mesh at 1.5). Visible in gameplay (they are the
"step here" floor), lit up when the actor stands on them, editable in Studio.

## 3. Pads (upgrade tiles)
Rebuilt from the original game's visuals (read-only Unity: PAUnlockButtonPresenter, PAUpgradeVisualState,
PABuildingSlotState, their prefabs/sprites/materials, the ground unlock slots in Map1_Long). Same states as V8 §5.
`level.ui.river.pad` keeps the editable look; new defaults come from the original assets.

## 4. Data changes
- Remove the Log net pad (`grid`) from the default level and the river template variants; old saved levels that still have
  it keep working (effect handler stays), the validator warns `river.pad_deprecated`.
- Chop yield: `logs.chop.yieldPerLog` range 1..20, used by the sim, shown in Studio (Gameplay tab + log inspector) and
  visible in Preview (N log flights). The template must carry `logs.chop` (no legacy instant pickup in the template).

## 5. Look
- Carry walking uses the normal walk clip (same as walking empty); the stack stays attached.
- Lighting: river scene lights tuned so Logger, bots, machines, trucks read as bright as the sawmill variant (match its
  light rig/env values); editable in Studio (`level.view.light.river`: ambient/hemi intensity+colours, sun intensity,
  direction, shadow, exposure); same in Preview and export.

## Ownership (round 4)
| agent | owns |
|---|---|
| ASSET-R4 | pipeline/**, data/models (append), data/river_library.json, data/textures (river entries), docs/RIVER_ASSETS.md |
| VIEW-R4 | src/runtime/river/{view,static,props,outro,trucks*,road*,conveyor}.js, docs/RIVER_RUNTIME.md |
| PADS-R4 | src/runtime/river/{pads,hud,fx_*}.js, src/games/lumber_river/** (pad/lognet/yield data only), river template, docs/RIVER_UI.md |
| EDITOR-R4 | src/app/river/**, docs/RIVER_EDITOR.md |
