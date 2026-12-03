---
target: src\ui\session\TechniqueDock.tsx
total_score: 21
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Users\\tinho\\Documents\\app treino\\src\\ui\\session\\TechniqueDock.tsx"
target_fingerprint: "sha256:09b160268a6e951794fec884578702358b4fb94c2de0a7972fb75ad0ed9ec53c"
target_path: "C:\\Users\\tinho\\Documents\\app treino\\src\\ui\\session\\TechniqueDock.tsx"
timestamp: 2026-12-03T05-07-00Z
slug: src-ui-session-techniquedock-tsx
---
Method: design review only (detector not applicable, native platform)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Live countdowns, haptics, and mini-dock status work well; hidden Hands-Free `workDuration` limit and missing block progress in full-screen view |
| 2 | Match System / Real World | 2 | Clear Brazilian Portuguese technique names (`Cluster Set`, `Muscle-Round`, `Myo-Reps`, `Rest-Pause`); `Resetar bloco N` silently cascades to later blocks and green `Revisar blocos` reads like "Finish" |
| 3 | User Control and Freedom | 2 | Main flows have minimize, backdrop tap, and `Desfazer`, but Android `BackHandler` is absent across all layers, `sheetHandle` has no drag gesture, and `Reiniciar série` / `Descartar e sair` are identical |
| 4 | Consistency and Standards | 2 | Violates `DESIGN.md` Flat Tonal Rule (uses drop shadows and heavy `#7D746B` borders), uses banned dashed borders, mixes `DMSans` with `fontWeight: '700'`, uses `Alert.alert`, and uses `#D8B480` close to PR-exclusive `#FFC46B` |
| 5 | Error Prevention | 2 | Reopening a completed fixed-block set keeps `Concluir série` active and appends a 5th block; `Resetar bloco N` wipes subsequent blocks with no confirmation; `+ Bloco` cancels rest |
| 6 | Recognition Rather Than Recall | 2 | Helpful live rep math (`X feitas + Y neste bloco = Z reps`), but `blockBoxCurrent` ("agora") looks tappable when non-interactive and Hands-Free auto-log window (`6–16s`) is hidden |
| 7 | Flexibility and Efficiency | 2 | Mini-dock and Hands-Free mode fit gym workflows, but the rep stepper lacks hold-to-repeat acceleration for 12–20 rep activation sets |
| 8 | Aesthetic and Minimalist Design | 2 | Clean 3-zone sheet skeleton, cluttered by high-contrast `#7D746B` borders on nearly every element, dashed tiles, and redundant nested `Pressable` in `miniDockBar` |
| 9 | Error Recovery | 2 | `Desfazer` and inline block editing aid manual recovery, but `Desfazer` disappears in Hands-Free mode and cascading block resets have no confirmation or undo |
| 10 | Help and Documentation | 2 | Good inline phase cues (`Ativação (12–20 reps)`, `Série base até a falha`), but no hint explaining Hands-Free auto-advance / auto-log behavior |
| **Total** | | **21/40** | **Acceptable — solid workout mechanics undermined by state-edge bugs, missing Android Back handling, and `DESIGN.md` drift** |

## Design Specificity Verdict

**LLM assessment**: Functionally, `TechniqueDock.tsx` is authentically authored for strength training: it handles fixed-block (`cluster`, `muscle_round`) vs. open-ended (`myo_reps`, `rest_pause`) micro-pause logic, timestamped drift-free intra-rest timers, Myo-Reps minimum-rep termination warnings, and a non-blocking `mini` dock. Visually and ergonomically, however, it slips toward generic dark-mode UI boilerplate and violates several explicit commitments of **Volt Precision Warm** (*The Warm Iron Sanctuary*): it relies on heavy `#000` drop shadows (`elevation: 10–16`), wraps almost every control in high-contrast `colors.outline` (`#7D746B`) wireframes, uses web-style `borderStyle: 'dashed'` tiles, introduces un-tokenized colors (`#1B2D22`, `#2E2925`, and `#D8B480` on the Muscle-Round badge which encroaches on PR-exclusive `#FFC46B`), and drops below the 48×48 dp touch-target floor on several gym-critical controls.

**Deterministic scan**: not applicable (native platform)

## Overall Impression

The underlying timing engine and dual `sheet` / `mini` architecture are strong foundations for intra-set techniques in a gym, but high-stakes interactions break down at the edges: reopening a completed Cluster/Muscle-Round set can append an extra block, Android hardware Back is unhandled across four overlay layers, and overlapping `hitSlop` zones plus unconfirmed cascading block resets create real risk for tired, sweaty hands. Tightening state guards, Android Back/gesture compliance, 48 dp ergonomics, and strict `DESIGN.md` tonal styling would elevate this from functional prototype to precision training hardware.

## What's Working

1. **Drift-free timestamped timers & live accessibility cues** (`TechniqueDock.tsx` lines 296–339, 458–513): Both manual intra-rest and Hands-Free timers compute remaining seconds from `Date.now()` endpoints rather than tick counters, paired with milestone haptic cues (`3, 2, 1`, `success`) and `AccessibilityInfo.announceForAccessibility` at `10s`, `5s`, and rest completion.
2. **Non-destructive `sheet` ↔ `mini` dock continuity** (`TechniqueDock.tsx` lines 785–856): Keeping the component mounted when switching between `sheet` and `mini` preserves running intra-rest timers and reports `onMiniHeightChange` so `ActiveSessionScreen` adjusts scroll padding without losing focus or state.
3. **Clear live rep math and Myo-Reps termination feedback** (`TechniqueDock.tsx` lines 778–783, 1173–1180): Showing `${doneSum} feitas + ${stepperValue} neste bloco = ${doneSum + stepperValue} reps` removes mental arithmetic between sets, and `myoWarningBanner` uses `colors.errorContainer` (instead of reserved PR amber) to warn before ending a Myo-Reps set early.

## Priority Issues

1. **[P1] Reopening a completed fixed-block set allows appending an extra block, and block reset silently wipes later blocks**
   - **Why it matters**: In `TechniqueDock.tsx` (lines 567, 594–597, 693, 1247–1327), when a user taps a completed 4-block Cluster or 6-block Muscle-Round set (`isAtFixedCap === true`), `isLastBlock` still evaluates to `true` (`currentBlockIdx >= totalBlocks - 1`), so the footer keeps rendering the rep stepper and `Concluir série` — tapping it appends a 5th/7th block (`[...subReps, stepperValue]`). Separately, tapping `Resetar bloco N` in `editingBlock` (line 1644) executes `subReps.slice(0, targetIdx)` without confirmation, deleting block `N` and every block after it while only warning screen-reader users via `accessibilityLabel`.
   - **Fix**: When `isAtFixedCap` is true, replace the stepper + `Concluir série` footer with a completion summary bar and `Fechar` / `Reiniciar série` actions (blocks remain tappable to edit reps). Rename `Resetar bloco N` to `Resetar a partir do bloco N` and gate it behind confirmation whenever `targetIdx < subReps.length - 1`. Also add a guard or confirmation for `0`-rep blocks and enforce `max_mini_sets` on `myo_reps` (`shouldStopMyoReps`).
   - **Suggested command**: `/impeccable harden`

2. **[P1] Missing Android `BackHandler`, non-functional drag handle, and duplicate "Reset" vs. "Discard" menu actions**
   - **Why it matters**: `TechniqueDock` renders four stacked custom layers (`mode === 'sheet'`, `moreMenuVisible`, `editingBlock`, `fullScreenVisible`) without `<Modal>` and without registering `BackHandler.addEventListener('hardwareBackPress', ...)` (verified in `TechniqueDock.tsx` and `ActiveSessionScreen.tsx`). Pressing Android Back exits or bypasses the active overlay instead of dismissing it. Meanwhile `sheetHandleArea` (lines 887–889) displays a bottom-sheet handle with no swipe-down `PanResponder`, `moreMenu` presents `Reiniciar série` and `Descartar e sair` that both invoke the exact same `performFullResetOrDiscard(false)` (lines 644–690), and `Alert.alert` breaks the app's themed dialog UI.
   - **Fix**: Register `BackHandler` to close `moreMenuVisible` / `editingBlock` first, then `fullScreenVisible`, then minimize `sheet` → `mini`. Attach a swipe-down `PanResponder` to `sheetHandleArea` (respecting `reduceMotion`). Differentiate `Reiniciar série` (clear `subReps` and stay in the dock ready at Block 1) from `Fechar painel`, and replace `Alert.alert` with a themed Volt Precision Warm confirmation dialog.
   - **Suggested command**: `/impeccable adapt`

3. **[P1] Sub-48 dp touch targets, overlapping `hitSlop` zones, and missing stepper long-press repeat**
   - **Why it matters**: `PRODUCT.md` and `DESIGN.md` require ≥48×48 dp touch targets with ≥8 dp spacing for sweaty/shaky gym use. In `TechniqueDock.tsx`, `headerNeutralIconBtn` (`38×38`, lines 1986–1995), `handsFreeChip` (`minHeight: 36`, line 2005), `undoChip` (`minHeight: 32`, line 2060), `miniExpandBtn` (`minHeight: 44`, line 1921), `hfIconBtn` (`44×44`, line 2425), `hfDoneNowBtn`/`hfScreenBtn` (`minHeight: 44`, lines 2413, 2438), and `moreMenuCloseBtn` (`34×34`, line 2700) are visually undersized. With `gap: 8` and `hitSlop: 6` on adjacent controls (`⋯` + `⌄`; `Terminei` + `Pause` + `Tela`), hit areas overlap by 4 dp. Additionally, `stepperBox` lacks continuous press-and-hold repeat (`DESIGN.md` line 258), forcing 7+ single taps to adjust Myo-Reps activation sets, and `miniDockBar` nests a `<Pressable>` (`miniExpandBtn`) inside an identical outer `<Pressable>` (lines 804–854).
   - **Fix**: Size interactive buttons to ≥48×48 dp (56 dp for primary/secondary footer actions per `DESIGN.md`) with ≥8 dp non-overlapping gaps, flatten `miniDockBar` to a single `Pressable`, and add hold-to-repeat acceleration on the `-` and `+` stepper buttons.
   - **Suggested command**: `/impeccable polish`

4. **[P2] Duplicate block-add controls in open techniques and surprising Hands-Free auto-log / green button semantics**
   - **Why it matters**: In `myo_reps` and `rest_pause`, `blocksGrid` renders a `+ Bloco` tile (`blockBoxAddBtn`, lines 1146–1161) alongside the footer `Feito · Pausar 15s` button, both calling `startManualPauseAndSaveBlock` — and tapping `+ Bloco` while resting unexpectedly cancels the rest countdown (`stopManualRest()`, line 606). In `handsFree`, `workDuration` (`Math.min(16, Math.max(6, Math.round(targetBlockReps * 2.5)))`, line 364) is never surfaced to the user, auto-logs `targetBlockReps` on timeout even if the athlete missed reps, and auto-closes `fullScreenVisible` on `review`, while `fullScreenPrimaryBtn` (`Revisar blocos`, lines 1784–1799, 2581–2588) uses bright `colors.success` green instead of neutral secondary styling.
   - **Fix**: Remove `+ Bloco` from `blocksGrid` so the footer owns all state transitions, and tone down `blockBoxCurrent` (`2.5px` solid `onSurface` border) so it clearly reads as status rather than a tappable button. Surface `workDuration` before starting Hands-Free (and/or let users tap `+5s` or choose manual confirmation), keep `Revisar blocos` in `surfaceContainerHigh`, and allow reviewing/finishing without abruptly yanking out of full-screen mode.
   - **Suggested command**: `/impeccable distill`

5. **[P2] Violations of `Volt Precision Warm` tokens, Flat Tonal Rule, and Tabular Outfit typography**
   - **Why it matters**: `TechniqueDock.tsx` uses drop shadows (`shadowOpacity: 0.35`, `elevation: 10–16` on lines 1845–1849, 1880–1884) forbidden by `DESIGN.md`'s Flat Tonal Rule, `borderStyle: 'dashed'` (lines 2143, 2162) explicitly banned in `DESIGN.md` Don'ts, `24px` sheet radius instead of `28px`, heavy `colors.outline` (`#7D746B`) borders instead of `1px` `colors.outlineVariant` (`#3A3531`), off-token hexes (`#1B2D22`, `#2E2925`, and `#D8B480` on the `MR` badge which visually mimics reserved PR Amber `#FFC46B`), `opacity: 0.4` on `mainActionBtnDisabled` (degrading contrast on `#7BC98F`), and `DM Sans` + `fontWeight: '700'` on numeric labels (`B1`, `meta 4`, `Bloco 2/4`, `15s`) instead of `Outfit` + `tabular-nums`.
   - **Fix**: Strip `shadow*`/`elevation` in favor of tonal surface layers (`#1A1715` → `#23201D` → `#2D2925`) and `1px` `colors.outlineVariant` borders, remove `borderStyle: 'dashed'`, replace raw hexes with named tokens in `colors.ts` (giving `MR` a distinct non-amber hue), use `28px` top radii on `sheetContainer`, apply `F.number`/`F.numberBold` + `tabular-nums` to all numeric strings, and remove `fontWeight` overrides from `DMSans_*` font-family styles.
   - **Suggested command**: `/impeccable polish`

## Persona Red Flags

- **Casey (Distracted Mobile User — gym floor, one-handed, sweaty hands)**:
  - **Overlapping touch zones in header & Hands-Free**: Tapping `Minimizar` (`⌄`) in the top-right (`38×38` with `hitSlop: 6` and `gap: 8`) can hit `Mais ações` (`⋯`) across the 4 dp overlap; same in Hands-Free (`Terminei`, `Pause`, `Tela`).
  - **No long-press on stepper**: Adjusting a Myo-Reps activation block from `15` to `22` reps requires 7 rapid taps between sets instead of holding `+`.
  - **Unexpected exit / Back trap**: Swiping back with Android's edge gesture while `fullScreenVisible` or `sheet` is open bypasses the dock instead of stepping down to `mini` mode.

- **Sam (Accessibility-Dependent User — TalkBack / font scaling)**:
  - **Duplicate focus stop in `miniDockBar`**: Outer `Pressable` and inner `miniExpandBtn` `Pressable` share `onPress={handleExpand}` and separate `accessibilityRole="button"` labels (lines 804–854).
  - **Missing `accessibilityLabel` on inline edit value**: `stepperValCol` inside `editingBlock` sets `accessible={true}` and `accessibilityValue` without an `accessibilityLabel` (lines 1569–1573).
  - **Low-contrast disabled state & unannounced Hands-Free work countdown**: `mainActionBtnDisabled` applies `opacity: 0.4` over `colors.success` (`#7BC98F`) with `#1A1715` text, and `fullScreenGiantTimer` changes every second without `prep`/`work` audio-accessibility milestones or a live region.

- **Riley (Deliberate Stress Tester — edge cases & state invariants)**:
  - **Fixed-cap overflow bug**: Opening a finished 4-block Cluster Set (`subReps.length === 4`) still shows `Concluir série` (`isLastBlock === true`), letting Riley log a 5th block `[2, 2, 2, 2, 2]` into a 4-block set.
  - **Unconfirmed cascading deletion**: Clicking `Resetar bloco 1` inside `editingBlock` when 4 blocks are completed silently deletes blocks 1–4 via `subReps.slice(0, 0)` with no confirmation dialog.
  - **Mislabeled `+ Bloco` side effect & duplicate menu items**: Tapping `+ Bloco` while manual rest is active aborts the rest timer instead of adding a block, and `Reiniciar série` vs. `Descartar e sair` call the exact same handler (`performFullResetOrDiscard(false)`).

## Minor Observations

- `sheetContainer` uses `minHeight: 0.48 * windowHeight` and `maxHeight: 0.72 * windowHeight` (lines 879–880); at Android `fontScale: 1.3` with a long `exerciseName` + `myoWarningBanner` + `secondaryFinishOpenBtn`, the footer remains pinned but `blocksGrid` inside `ScrollView` can shrink tightly — verify at 360dp compact width and 1.3× font scale.
- `Work` phase in Hands-Free shows `Faça 2` on the sheet pill (`hfPhaseBadge`, line 1417) vs `Execute 2 reps` in full-screen (`fullScreenPhasePill`, line 1731); aligning copy improves consistency.
- `activeDotIndicator` (line 1066) and `handsFreeDotOn` (line 967) convey active/on status via small green dots; pairing them cleanly with the existing text (`agora`, `Mãos livres: ligado`) is good, though `blockBoxCurrent` using a thick white border makes it visually compete with tappable cards.

## Questions to Consider

- "What if `editingBlock` let the athlete re-run *only* that specific block (or adjust its reps) instead of silently truncating every block after it?"
- "In open techniques like Myo-Reps and Rest-Pause, does `+ Bloco` in the grid earn its place when the footer already owns `Feito · Pausar` and `Concluir série`?"
- "If Hands-Free mode shows a silent `6–16s` work timer and auto-logs `targetBlockReps` on expiration, should it instead ask for a quick tap or clearly expose the work window before starting?"
