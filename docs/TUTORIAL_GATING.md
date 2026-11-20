# TUTORIAL_GATING: when unlock pins are shown

Bug (reproduced, exported generic HTML, iPhone 14 emulation): after the intro (t >= 1.1 s) both unlock pins (next gate,
next slot with price "15") were on screen during every step (18 sampled frames outside a pin-targeting step). Cause:
`uiSnapshot` (view.js) listed the next locked gate and slot unconditionally (`visible: true`, unaffordable = price tag).
Unity (PAUnlockButtonPresenter.CanShow): previous unlocked AND cash >= cost, and the tutorial hand only points at them
on its unlock step.

## Rule
- `src/runtime/sequence_rules.js` `createAdRules().state.unlockShow`: array of HUD ids the view may show
  (`unlock.0` slot, `unlock.1` gate) or `null` = Unity rule (affordable + previous unlocked).
  - mode `tutorial` (default, `level.tutorial.unlockGate`): while the tutorial is not done, only the active step's target
    pin (target kind gate/slot, locked, and it is the next locked one of its kind); nothing during the intro, between
    steps or on plane steps. After the last step: Unity rule.
  - mode `money` ("luôn hiện theo tiền"): always the Unity rule.
  - tutorial disabled, or every step deleted in the editor (`tutorial.own` + empty steps): Unity rule.
- `sequence_play.js` passes it as `shown.unlockShow`; Preview, Tutorial tab and export share this layer, a seek
  rebuilds it (same rules, restarts at the first unfinished step via skipIfDone).
- Setting: tab "Hướng dẫn" > select "Hiện nút mở khóa" (`data-tu="unlockGate"`): theo hướng dẫn / luôn hiện theo tiền.
- Editor: `tutorialOps.unlockGate`; deleting the last step no longer restores the Map4 defaults (`tutorial.own`).

## Edits outside my files
- TUTORIAL: src/games/airport/view.js `uiSnapshot`: one line skipping a button not in `s.unlockShow` (array) or not
  affordable (null); `undefined` (no sequence layer) = old behaviour.

## Tests
`tools/tests/tutorial_rules_test.mjs` (section 9), browser `tools/tests/tutorial_gating_test.mjs`
(shots data/_shots/tut_{0s,step2,step4,done}.png). Note: a tap in the first ~0.5 s after a pin/plane bubble appears can be
lost (enter animation), the test waits 3 polls before tapping, like a human.
