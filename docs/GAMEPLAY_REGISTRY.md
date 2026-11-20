# Gameplay registry (PLATFORM, CONTRACTS_V7 §1)

**ThoMoc Studio (2026-11-19): one gameplay, `airport`** (`DEFAULT_GAMEPLAY`; a level without the key is airport). The sawmill
built-in path, the river module, the sawmill descriptor files and the golden tests below no longer exist in this Studio; the
current wiring is in docs/SHELL.md §2. The rest of this file is the historical design (LumberCity), kept for reference.

A level picks its gameplay with the top-level key `level.gameplay`. Missing key = `'sawmill'` (the existing game). The key is
read-time only: no code writes it into an old level, so every old level, template and variant serialises byte-identically.

## Files

| file | role |
|---|---|
| `src/shared/gameplay.js` | registry: `registerGameplay`, `getGameplay`, `listGameplays`, `hasGameplay`, `gameplayIdOf`, `GameplayMissingError`. No imports. |
| `src/shared/gameplay_sawmill.js` | sawmill **core** descriptor (sim, bot, normalise, tutorial). Wrappers only. Imported by the runtime. |
| `src/shared/gameplay_sawmill_tools.js` | sawmill **tooling** part (validate, economy, pacing, schema, defaultLevel, editor flags, preflight). Imported by the full API only, so the ad bundle keeps neither `validate.js`, `pacing.js` nor the level JSON. |
| `src/shared/runtime_api.js` | rule API for the playable runtime: `createSim`, `createBot`, `normalizeLevel`, `getGameplay`, `DT`, `defaultLayouts`. |
| `src/shared/gameplay_api.js` + `src/shared/index.js` | full public API (the names and signatures of the old exports). Each function dispatches on `level.gameplay`. |
| `src/games/loader.js` | lazy gameplay modules (`GAMEPLAY_LOADERS`, `loadGameplay(id)`). `river` -> `src/games/lumber_river/index.js`. |
| `src/runtime/gameplay_host.js` | host for a non-sawmill descriptor: fixed-step sim, pluggable view and input. |
| `src/runtime/playable.js` | `createPlayable` dispatches: sawmill -> `createSawmillPlayable` (the old code, unchanged); other -> `createGameplayHost`. |
| `src/app/gameplay_editor.js` | `hiddenTools(level)` from `descriptor.editor.hide`. |

Dependency rule: nothing in `src/runtime`, `src/playable` or `src/ui` imports `src/shared/index.js` (it would drag the studio
validator into every ad). Use `runtime_api.js`.

## API

```js
import { registerGameplay, getGameplay, listGameplays, GameplayMissingError } from '../shared/index.js';

getGameplay(levelOrProject)      // descriptor by level.gameplay (a project: its base). Throws GameplayMissingError.
registerGameplay(descriptor)     // returns the descriptor; replaces an id registered before
listGameplays()                  // every registered descriptor
```

Missing gameplay (`level.gameplay` names nothing registered):
- `getGameplay` / `createSim` / `createBot` / `estimateEconomy` / `pacingReport` throw `GameplayMissingError`
  (`code: 'gameplay.missing'`, message `Lối chơi "river" chưa có trong bản Studio này. / Gameplay "river" is not available in this build.`).
- `validateLevel` returns one Issue `{code:'gameplay.missing', severity:'error'}`; export is refused by it.
- `normalizeLevel` keeps the key and the sawmill rules; it never throws.
- `preflight` skips the descriptor hook and keeps the validate Issue.

## Descriptor

| field | used by | sawmill |
|---|---|---|
| `id`, `label_vi`, `label_en` | registry, Start badges (`label_en`), errors | `sawmill` |
| `createSim(level, opts) -> Sim` | `createSim`, runtime, bot, pacing | wraps `sim.js` |
| `createBot(level, opts) -> (sim)=>void` | `createBot`, runtime `autoplayBot`, pacing | wraps `bot.js` |
| `normalizeLevel(json) -> level` | `normalizeLevel`, `project.js`, runtime | wraps `level.js` |
| `validateLevel(level, opts) -> Issue[]` | validate, Studio, export, preflight | wraps `validate.js` |
| `estimateEconomy(level)`, `pacingReport(level, opts)` | Studio, Timeline, preflight | wrap `economy.js`, `pacing.js` |
| `defaultLevel() -> level` | Scene tools | wraps `level.js` |
| `schema` | Gameplay tab | `levelSchema()` |
| `tutorialSteps(level)` | tutorial editor | `level.tutorial.steps` |
| `createGameView(level, ctx) -> view` | `createGameplayHost` (non-sawmill) | none: built-in runtime |
| `createInputController(level, host) -> {destroy}` | `createGameplayHost` when `inputMode:'joystick'` | none |
| `inputMode` `'buttons' \| 'joystick'` | runtime input | `buttons` |
| `cameraMode` `'drag-pan' \| 'follow'` | runtime camera (ctx) | `drag-pan` |
| `editor.hide` (string[]) | Scene: `'route'` tool, `'routes'` tab, `'cargo'` rows | `[]` |
| `preflight(level, {project, variantId, opts}) -> Issue[]` | export preflight | none |

Required when registering: `id`, `createSim`, `createBot`, `normalizeLevel` (functions). Everything else is optional; a
missing optional hook means "not applicable" (for example a missing `editor` hides nothing).

Hooks of the host (non-sawmill):
- `view.update(snapshot, t)` every animation frame, `view.destroy()`. The view reads only snapshots (RUNTIME rule).
- `input.destroy()`. The controller calls `host.move(dx, dz)` (= `sim.cmd.move`), magnitude 0..1.
- The host steps the sim with `DT` (0.02 s) and calls `options.onEnd()` once when `sim.done`.

## Variants and project

- A variant may patch `gameplay` with a merge-patch like any key. Export preflight then warns `gameplay.variant_changed`
  (warn, not error): the change is visible, never silent.
- `projectFromLevel` / `normalizeProject` keep `base.gameplay`. Creating a project from a template keeps the template's key.
- Start page: each template card shows a gameplay badge (`tcard-gp`, `data-gameplay`).

## Lazy modules and bundles

- `src/games/loader.js` lists the lazy gameplays. Studio boot awaits all of them (`store.boot`). The river module is
  registered by importing it; until its file registers a descriptor, `loadGameplay('river')` resolves `false`.
- Playable export: `build/playable_bundle.mjs` builds one runtime per gameplay with `define __LC_GAMEPLAY__`. esbuild folds
  the guard in `loader.js`, so a `sawmill` runtime contains no river code. `exportPlayable` picks `runtimeFor(gameplay)`
  (node: `nodeExportDefaults().runtimeFor`; Studio: `EMBEDDED_RUNTIMES`, built by `build/build.mjs`). A gameplay without a
  runtime is refused.
- `src/playable/main.js` awaits `loadGameplay(level.gameplay)` before `createPlayable`.

## How to add a gameplay

1. Create `src/games/<id>/index.js`. It calls `registerGameplay({ id, label_vi, label_en, createSim, createBot, normalizeLevel,
   defaultLevel, validateLevel, estimateEconomy, pacingReport, inputMode, cameraMode, createGameView, createInputController, editor, preflight })`.
2. Add `<id>: () => import('./<id>/index.js')` to `GAMEPLAY_LOADERS` in `src/games/loader.js`, and guard it like the river line
   (`if ((typeof __LC_GAMEPLAY__ === 'undefined' ? '*' : __LC_GAMEPLAY__) !== 'sawmill')`), so sawmill bundles stay small.
   Use `'=== '<id>' || ... '*'` instead if the module should only ship for that id.
3. Add `runtimeFor`/`EMBEDDED_RUNTIMES` entries in `build/build.mjs` (already builds `river`; copy the line).
4. Add a template `data/templates/<id>.project.json` whose base level has `"gameplay": "<id>"`.
5. Add tests in `tools/tests/<id>_*_test.mjs`. Run `node tools/test_all.mjs --fast --jobs 2`.

## Golden checks (no sawmill change allowed)

- `tools/tests/platform_golden_test.mjs`: for the default level, both templates' bases and all variants (5 levels), sha256 of
  the serialised level, validate output, pacing report, economy, and the bot-driven sim (12 digests every 250 steps over 60 s,
  final snapshot, event stream). Fixture: `tools/tests/fixtures/platform_golden.json` (captured before the registry).
  Re-capture only from a tree you have verified: `node tools/tests/platform_golden_test.mjs --write`.
- `tools/tests/platform_export_test.mjs`: export budget per template (sawmill exports vs the golden sha/bytes), the sawmill
  runtime has no river code, a river level without its module is refused, a variant that sets `gameplay` gets the warn.
- `tools/tests/platform_registry_test.mjs`: registry API, dispatch, missing-gameplay path, lazy loader, no-key serialisation.

Measured at the time of the registry change (sawmill, generic network, see `platform_export_test` output):
- Export of each template base and variant: -423 B (deflated) against the golden. Budget was +2048 B.
- Minified sawmill runtime: 1,142,794 -> 1,145,607 B (+2,813 B raw; the export carries the deflated runtime).
- Sawmill export sha256 changed (runtime bytes differ); level JSON and every sim/validate/pacing/economy digest did not.
