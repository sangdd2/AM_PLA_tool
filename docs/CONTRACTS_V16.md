# CONTRACTS V16: Lumber River round 10 — river region and scales (lead-owned)

Scope: Lumber River only; other variants unchanged. One source of truth per concept, used by Editor, Preview, export.

## 1. River region (RIVERZONE-R10)
- `world.river.polygon` (as edited in the Studio) is THE river: the water drawn, the walkable river area (wading), the log spawn
  and drift area. No other limit may cut it: `world.bounds`, `worker.moveZone`, fence/collision segments, old clamps, or a
  second river shape must not block a point inside the polygon unless it is an explicitly configured obstacle
  (`world.river.obstacles[]`: polygons/circles, editable, shown in the Editor).
- Walkable area = moveZone ∪ river polygon − obstacles. Point-in-polygon must be robust (any vertex order, concave shapes;
  self-intersecting edits reported as a Studio warning). The Editor's drawing of the polygon and the sim's test use the SAME
  coordinate mapping (check the level→sim z sign).
- Editing a polygon point updates walkability at once in the Editor overlay and on the next Preview/export.
- Editor overlay (edit only): walkable vs blocked visualisation (e.g. tinted grid sampling the sim's own walkable test).

## 2. Floating logs (RIVERZONE-R10 sim side, STUDIO-R10 UI side)
Logs spawn only inside the river polygon (minus obstacles, with a margin from the banks), drift with the flow and are
respawned/clamped so they never leave the polygon or cross invalid stretches. Log look moves to the **Sông (river)** Inspector:
`logs.types[] = { id, model, node?, scale, weight }` (≥ 1 type; old `logs.look` migrates to one type); scale per type; scene
preview of the size; Preview/export use it; save/reload keeps it; the pick radius follows the drawn size (round 9 rule).

## 3. Machine item scales (MACHINE-R10)
In each **machine** Inspector: input item (model + scale), item on the machine (model + scale, default = input), output product
(model + scale). Used on the whole path DROP → entry → on machine → transform → push → OUT pile, in the Editor (static preview of
DROP/OUT items), Preview and export.

## Ownership
| agent | owns |
|---|---|
| RIVERZONE-R10 | src/games/lumber_river/** (walk, bounds, obstacles, log spawn/drift), river polygon editing + walkable overlay in src/app/river (overlay/ops files for the river polygon), template rebuild |
| STUDIO-R10 | river Inspector log types UI + scene size preview (src/app/river panels for "Sông"), log look rendering in src/runtime/river (log template/scene_parts) |
| MACHINE-R10 | machine Inspector item scales (src/app/river machine panels), src/runtime/river/machine_flow.js + products.js, machine schema fields in level.js (coordinate with RIVERZONE via R10 lines) |
| E2E-R10 | verification afterwards |
Shared files (view.js, level.js, panel.jsx): targeted edits only, never rewrite whole files; never git checkout/reset/stash.
