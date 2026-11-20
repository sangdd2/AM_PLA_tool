# CONTRACTS V12: Lumber River zone visuals from Map1_River.unity (lead-owned)

Scope: river variant only. The five gameplay areas and the machine zones are drawn with the objects the designer built in
`Assets/Scenes/Map1_River.unity` and their triggers follow those objects. Sawmill variants are untouched
(`platform_golden`, `platform_export`, `e2e_round4`, sawmill samples must not change).

Inputs: `data/river_zones_unity.json` + `data/_ref_unity_river/**` (UREF, dumped by Unity itself: transforms, materials,
RectTransforms, Image sprites, TMP), `docs/RIVER_ZONES_REF.md`, `docs/RIVER_ZONES_AUDIT.md` (old visuals, triggers, frame,
persistence, tests), `data/scene_river.json`, `data/river_scene_map.json`.

## 0. Object → function (Unity → Studio)
| Unity object (Asset_Map001/…) | Studio | Function |
|---|---|---|
| Vùng nạp máy 1/2/3 | `machines[m0/m1/m2].input` | worker drops the machine's input items |
| Vùng nhận thành phẩm 1/2/3 | `machines[m0/m1/m2].output` | worker picks up the machine's products |
| Ô nâng cấp máy cưa 1/2/3 | `pads[up_saw/up_cut/up_pack]` | money deposited in parts (remaining kept) |
| Ô nâng cấp máy cưa 3 (1) (LEVEL 2 / 2000) | `pads[level2]` (the goal pad) | Level 2 complete when fully paid |
| Ô nhận tiền | `money` pile + pick-up zone | money appears here, credited only on pick-up |
| (none in the scene) | `pads[hire]` | Logger Bot hire. USER DECISION: a CLONE of the visual of "Ô nâng cấp máy cưa 1" (models + Canvas), placed at the current hire position, label "HIRE", number = hire price/remaining. Marked `visual.clonedFrom`; reported as a clone, not a scene object |
Ids follow the existing template/river_scene_map mapping; verify, do not guess from proximity.

## 1. `visual` (level data, LEVEL owns the schema and the template)
On `machines[i].input`, `machines[i].output`, `pads[i]`, `money`:
```
visual: {
  source: 'Map1_River#Asset_Map001/<name>',     // or the cloned source + clonedFrom
  clonedFrom?: 'Map1_River#Asset_Map001/Ô nâng cấp máy cưa 1',
  root: { pos:[x,y,z], rot:[qx,qy,qz,qw], scale:[x,y,z] },   // LEVEL frame, Unity convention (same as sceneObjects: sceneMatrix)
  parts: [                                                    // every renderer / Image / TMP of the Unity subtree, nothing else
    { id, name, kind:'mesh',  model, node?, materials:[unityName...], pos, rot, scale, active },
    { id, name, kind:'image', image:'data/textures/river_zone/<file>.webp', size:[w,h], pivot:[px,py], color:'#rrggbbaa', pos, rot, scale, active },
    { id, name, kind:'text',  text, bind?:'remaining'|'cost', font, fontSize, color:'#rrggbbaa', align, rect:[w,h], style, outline?, pos, rot, scale, active }
  ],                                                          // part TRS = Unity LOCAL to root (left-handed, metres)
  states?: { locked:'hide'|'show', done:'hide'|'show' }       // pads; default { locked:'hide', done:'hide' }
}
```
- Level frame = Asset_Map001-local (RIVER_ZONES_AUDIT §C): `local = inverse(Ry(34.42)) * (world - (-7,0,12))`; three = (lx, y, -lz)
  and quaternions (-qx, -qy, qz, qw) (world.js unityTRS). Composition: three(root) * three(part) = three(Unity root * part).
- Values come from `data/river_zones_unity.json` (Unity's own numbers). Text parts whose content is the price get `bind:'cost'`
  in data and show the pad's REMAINING amount at runtime (integer, same font/colour); "UPGRADE" / "LEVEL 2" stay as authored.
- Materials: Unity names resolved through `data/materials.json` (bank.unityMaterial); missing materials are added by ASSET.

## 2. Triggers follow the visual (LEVEL)
- `zoneFromVisual(visual)` (in `src/games/lumber_river/`) = the footprint of the `Plane.002` part in the level frame (sim coords),
  an axis-aligned rect (all level-frame yaws are multiples of 90; if not, the enclosing rect, reported). Used by the template
  build, by `normalizeRiverLevel` and by the editor after a visual moves. `zone.manual: true` keeps a hand-edited zone.
- Money: `money.zone` (from Ô nhận tiền). The worker picks up money while inside `money.zone` (replaces the 1.5 m circle when a
  zone exists); bills stack at the zone centre. Pads, input, output keep their mechanics (partial pay, remaining, pick-up order).
- Hire: rect zone from the cloned visual at the hire position.

## 3. Rendering (VIEW owns src/runtime/river/**)
- Editor viewport, Preview and export draw `visual.parts` (mesh = GLB node through bank/rig + Unity material; image = textured
  quad; text = canvas-texture quad with the TMP font/size/colour/alignment in its RectTransform). Same code in all three.
- REMOVED for these areas in every mode: pads.js parking-slot sprite, dashed outline, price bubble, balloons, lock, progress
  ring, level-2 gold ring; static.js tinted `river_slot` tiles for input/output; money spot disc / money label; any role-colour
  circle. A level object WITHOUT `visual` draws nothing but the editor gizmo (and a console warning), never the old visuals.
- Editor-only gizmo: thin outline of the trigger rect + small name label, `mode === 'edit'` only; never in Preview/export.
- Pad states: `locked` hidden (pops in with the reveal when requirements are met), `paying/partial` as authored + remaining
  number, `done` per `visual.states.done` (default hidden after the completion moment).

## 4. Completion moment (VIEW, data in juice; EDITOR exposes it)
`juice.river.moments.upgrade` / `.level2` / `.hire`: `{ enabled, intensity 0..2, duration 0.3..3 s, coins (money flies into the
pad while paying, count cap), light (additive flash/glow around, never an opaque overlay), assemble (machine/belt/Bot assemble or
pop, scale ≤ 1.1), sound (audio cue id), reveal (pop-in of revealed objects) }`. Effects surround the model; they never hide or
replace it. Input is never locked longer than 0.3 s.

## 5. Persistence (LEVEL)
- Template stamp `base.build.riverZones = 'Map1_River@<date>'`.
- `normalizeRiverLevel` migration: a river level whose zones/pads/money have no `visual` (old saves) gets `visual` + zone from the
  template BY ID (machines, pads, money); old pad/zone positions are replaced. A level that has `visual` keeps it as saved
  (user edits survive save/reload). `defaultRiverLevel()` is not used to fill visuals.
- Variants (RFC 7386 patches) may patch `visual`; normalisation keeps working on the resolved level.

## 6. Assets and export (ASSET owns pipeline/assets/**, src/export/**, data/textures/river_zone/**, models/materials append)
- Every model, node, material and texture referenced by `visual.parts` is in the Studio pack and in the exported HTML
  (fix the export path that drops the `river_slot` / slot GLBs). Large GLBs referenced for one node (e.g. `sawmill_layout` for
  `Plane.005`) get a small per-node GLB (e.g. `slot_corners`) so the export stays small.
- Sprites: from `data/_ref_unity_river/sprites/` → WebP in `data/textures/river_zone/`. TMP fonts → the matching font in
  `data/fonts` (or a converted one); report the mapping.
- Exports stay one offline HTML, 0 network requests.

## Ownership (round 6)
| agent | owns |
|---|---|
| UREF | data/river_zones_unity.json, data/_ref_unity_river/**, docs/RIVER_ZONES_REF.md |
| LEVEL-R6 | src/games/lumber_river/**, pipeline/scene/river_level.mjs, data/templates (build + lumber_river.project.json), docs/RIVER_SIM.md |
| VIEW-R6 | src/runtime/river/** (incl. fx), docs/RIVER_RUNTIME.md |
| EDITOR-R6 | src/app/river/**, docs/RIVER_EDITOR.md |
| ASSET-R6 | pipeline/assets/**, src/export/**, data/textures/river_zone/**, data/models + materials.json (append), docs/RIVER_ASSETS.md |
| FINAL-R6 | tests, samples, delivery; may fix others' files (marks `FINAL`) |
A change outside your area = `R6: <request>` line in your doc; work around it.
