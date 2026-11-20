# FX: airport effects in the real Map_1 view + the "Hiệu ứng" panel (owner FXAUDIO, wave 2)

View only: the sim never reads `level.fx`; the sim event stream is byte-identical with effects on and off
(`tools/tests/fx_live_test.mjs`). Module catalogue and per-effect budgets: `docs/FX_PLAN.md`. Audio: `docs/AUDIO.md`.

## 1. Files
| file | what |
|---|---|
| `src/runtime/fx_airport/attach.js` | `attachAirportFx(fxHost, level)`: sim events -> the 7 modules + the extras below, camera shake / punch-in, wallet roll, studio hooks (`set`, `preview`, `stats`) |
| `src/runtime/fx_airport/settings.js` | presets, `EXTRA_DEFAULTS`, `resolveFx(level.fx)` (pure; shipped in the ad and used by the panel) |
| `src/runtime/fx_airport/*.js` | the 7 modules (`coin_burst`, `fuel_stream`, `takeoff`, `unlock_reveal`, `board_hop`, `celebration`, `ui_juice`) + `core.js` |
| `src/games/airport/view.js` | VIEW's file: one line `let fx = attachAirportFx(fxHost, level); // FXAUDIO` + its import (hook contract `docs/VIEW.md` §1) |
| `src/app/fx_style/` | dock panel "Hiệu ứng" (registered in `src/app/shell_dock.jsx`, 2 lines marked FXAUDIO) |
| `tools/tests/fx_settings_test.mjs` (node), `fx_live_test.mjs`, `fx_panel_test.mjs` (browser) | |

## 2. Event -> effect (real scene)
| sim event (docs/SIM.md) | effect | where |
|---|---|---|
| `plane_park` | dust puff + squash/stretch bounce of the plane (its matrix is scaled after the view poses it) | plane |
| `fuel_start` / progress / `fuel_done` | glossy hose from the attendant (`fxHost.worker`) to the wing root, ring gauge over the plane filling red -> yellow -> green from `snap.gates[i].progress`, pop + green sparkle when full; one instance per gate (created on first use) | gate |
| `board_start` | passengers hop from the terminal side into the plane (Map4 has no passengers: off in Sang trọng / Tối giản) | gate |
| `cash_spawn` + every 0.7 s while `indicator = 'collect'` | gold glints over the plane | plane |
| `cash_collect` | 3D coins burst from the plane and fly into the HUD coin (`[data-hud=money] [data-part=coin]` unprojected half way to the apron); wallet number rolls up per landed coin and bumps every 3rd coin; "+$600" floats from the plane; combo: collects within `comboWindow` s -> "x2!", "x3!" (bigger, gold) + screen starburst + 2 more coins per step | plane -> wallet |
| `unlock` | ground shockwave, light pillar, confetti, sparkles, screen-space starburst, camera punch-in toward the spot (6 % of the distance, 0.8 s) + small shake; a gate's attendant pops in elastically | slot / gate |
| `takeoff` | dust while rolling, speed lines, wing-tip contrails once airborne, camera shake | plane |
| `goal` | celebration (corner confetti cannons + fireworks in front of the camera), vignette flash, shake | screen |
| `end` | celebration again behind the end card | screen |

Scale: the gameplay camera is ~420-490 m from the apron (planes ~30 px tall on a 390x844 phone). The 3D modules sit under one group
scaled by `S = camDist / (60 x PLANE_SCALE) x size`, PLANE_SCALE = 1.7 since SCENE pass 2 made the planes 1.7x bigger (INTEGRATE; measured S = 4.13, was 7.0-8.1), so they read at the size they were tuned for; `core.js` sparks now scale
their point size by the group's world scale. Camera shake amplitude = trauma² x camDist x 0.006 x `extra.shake`.
The view passes `fxCoins` to src/ui, which then skips its DOM coins; the wallet number is `fx.walletCash(snap)` (R1, INTEGRATE).

## 3. Settings (`level.fx`, saved per variant)
`{ preset: 'vui'|'sang'|'gon', intensity: 0..2, size: 0.5..2, on: {<module>: bool}, <module>: {<key>: value} }`, only what differs.
Resolve per key: module `DEFAULTS` <- `FX_PRESETS[preset][module]` <- `level.fx[module]`; `intensity` multiplies the count /
amplitude keys (`INTENSITY_KEYS`, clamped; 0 = every effect off except the fuel gauge and the wallet juice). Values are validated
against the DEFAULTS entry (number clamped, colour `#rrggbb`, boolean). Variants: RFC 7386 merge-patch like every key (a variant
can change one slider; `null` removes an override). Preview and export read the same `level.fx` through the same code.

| preset | idea |
|---|---|
| **Vui nhộn** (default) | 14 coins, high jump, fast spin, 110 confetti, 8 fireworks, passengers on, shake 1.2, punch 1.2 |
| **Sang trọng** | gold `#ffd76a` coins/fuel, 8 slower coins, 25 confetti, 24 m pillar, 3.2 s celebration, shake 0.35, passengers off |
| **Tối giản** | 5 coins, no sparkle, no speed lines / contrails, no unlock confetti / pillar, no corner cannons, no shake / punch / combo / starburst |

## 4. Panel "Hiệu ứng" (dock, bottom zone)
3 preset cards (a preset replaces the per-effect overrides; intensity / size stay), Cường độ + Cỡ hiệu ứng, one card per
module with an on/off switch and its sliders / colour pickers / switches (Vietnamese labels from `DEFAULTS[k].label`), reset per
field, variant chip on overridden fields, every edit = one undo step (`M.commit`, coalesced per field). Right side: live phone
preview (the ad runtime, bot plays, portrait / landscape) that applies a change at once through `root.__fx.set(level.fx)` without
restarting the sim, and 8 "Xem thử" buttons (coins, combo, refuel, unlock, take-off, park, boarding, celebrate).

## 5. Measured (2026-11-19, headless Chrome + SwiftShader, 2-core box, 390x844, template base, bot, 1/30 s frames)
| | fx on (Vui nhộn) | fx off |
|---|---|---|
| WebGL draw calls per frame, peak / p50 | 499 / 457 | 483 / 444 (+16 at peak = budget) |
| CPU of the fx calls per frame, p50 / p95 / max | 0.1 / 0.6 / 6.8-14.3 ms over 4 runs (max = one-off frame, likely first fuel instance build) | - |
| FX group scale S / camera distance | 8.14 / 488 m | |
| sim event stream | identical | |
| export generic HTML | 2,066,032-2,191,220 B over the runs (< 5 MB; other owners changed the pack meanwhile) | |
Audio in the export after one tap: bgm on loopStart 0.0501; plays plane_spawn 5, unlock 7, ui_tap 2, no_slot 2, fuel_done 2,
board_done 2, takeoff 2, cash_collect 2, goal 1, end 1 (1 skip: first plane_spawn while decoding).
Shots `data/_shots/fx_live_{mid_fuel,cash_collect,unlock,takeoff,end}.png` (sim t 9.96 / 12.32 / 0.36 / 12.12 / 23.7 + delay),
`fx_panel.png`. Suites: `fx_settings` 146 checks, `fx_panel` 11 checks, `fx_live`, `audio_catalog` 114 checks.
Fixed on the way: the `end` sound (delay 0.2 s) never played because the sim clock stops at the end card; it now waits in wall time.


## 6. Not done / limits
- Only checked in headless Chrome + SwiftShader on a 2-core box; no real phone. Frame CPU of the FX calls is measured, GPU fill
  cost of the additive sprites is not.
- Planes are tiny at the Unity camera distance: the in-world effects are scaled for the screen, so a coin is larger than a plane.
- `fuel_start` / `board_start` have no sound (catalog gap, AUDIO R3).
- End card: the UI end card is opaque, so `end` also rains DOM confetti above the HUD (`uiJuice.rain`).
- The panel's preview is a separate playable from the Preview window (both read `level.fx`; the Preview rebuilds on change).

## Requests (R1-R3 closed by INTEGRATE, docs/INTEGRATE.md)
- R1 (VIEW): pass `fxCoins: !!fx?.settings.on.coinBurst` in the `ui.update` ctx of view.js (and `cashDisplay` = cash minus the coins
  still flying; FXAUDIO can add `fx.walletCash(snap)` on request), so `src/ui` skips its DOM coins / own count-up instead of FX
  hiding `.lcui-coin` with CSS and overwriting the amount text after `ui.update`.
- R2 (VIEW): give the HUD cash coin `data-fx="coin"` (docs/VIEW.md §1 names it; today FX falls back to `[data-hud=money] [data-part=coin]`).
- R3 (VIEW): keep the two FXAUDIO lines of view.js (import + `let fx = attachAirportFx(fxHost, level);`) when rewriting the file:
  a rewrite at 2026-11-19 ~18:40 dropped them once (re-added). `level` is the second argument (level.fx settings).
