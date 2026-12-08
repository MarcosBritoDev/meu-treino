# 002 — Asymmetric spring confirmation on set check and Quick Mode press alignment

- **Status**: DONE
- **Commit**: ac9c427
- **Severity**: HIGH
- **Category**: Physicality & origin / Interruptibility / Cohesion & tokens
- **Estimated scope**: 1 file (`src/ui/session/SetTable.tsx`), ~95 lines changed

## Problem

1. **Flat, symmetric check state transition (`src/ui/session/SetTable.tsx:1425-1486`, `2073-2112`)**:
   `AnimatedCheckButton` only crossfades `backgroundColor` and `opacity` over `150ms` while `<Check>` hard-swaps `color` and `strokeWidth`. Checking a set (`false → true`, the primary micro-reward of a workout, paired with a `success` haptic) and unchecking a set (`true → false`, an undo action) feel visually identical and flat:

   ```tsx
   // src/ui/session/SetTable.tsx:1457-1481 — current
   <Animated.View
     style={[
       s.checkPressable,
       reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
       pressed
         ? reducedMotion
           ? pressStyles.pressedOpacityOnly
           : pressStyles.pressed
         : pressStyles.idle,
     ]}
   >
     <Animated.View
       style={[
         s.checkCircle,
         pressStyles.transitionCheckState,
         done ? s.checkCircleDone : s.checkCirclePending,
       ]}
     >
       <Check
         size={17}
         color={done ? colors.onSuccess : colors.onSurfaceVariant}
         strokeWidth={done ? 3 : 2.2}
       />
     </Animated.View>
   </Animated.View>
   ```

2. **Quick Mode confirm button snaps without easing and ignores `reducedMotion` (`src/ui/session/SetTable.tsx:1394-1407`, `1245-1248`)**:
   `quickConfirmBtn` applies an instant 1-frame `scale(0.97)` on press, ignores `useReducedMotion()`, and fires `triggerHaptic('success')` even when saving an edit on an already-completed set (`isDone === true`):

   ```tsx
   // src/ui/session/SetTable.tsx:1245-1248 — current
   const handleConfirm = () => {
     triggerHaptic('success');
     onConfirmStandard(set.id, weightText, repsText);
   };
   ```

   ```tsx
   // src/ui/session/SetTable.tsx:1394-1407 — current
   <Pressable
     onPress={handleConfirm}
     hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
     accessibilityRole="button"
     accessibilityLabel={
       isDone ? `Salvar alterações da ${indicatorLabel}` : `Concluir ${indicatorLabel}`
     }
     style={({ pressed }) => [
       s.quickConfirmBtn,
       pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
     ]}
   >
     <Check size={20} color={colors.onPrimary} strokeWidth={2.8} />
   </Pressable>
   ```

## Target

1. **Asymmetric `AnimatedCheckButton` (`src/ui/session/SetTable.tsx`)**:
   - Keep press feedback as-is: `scale(0.96)` + `opacity: 0.85` over `120ms cubicBezier(0.23, 1, 0.32, 1)` (opacity-only `0.82` when `reducedMotion` is true).
   - **Check (`done: false → true`)**:
     - Circle background transition: `150ms cubicBezier(0.23, 1, 0.32, 1)`.
     - Circle confirmation spring (only when `!reducedMotion && !disableHeavyMotion`):
       ```ts
       cancelAnimation(circleScaleSV);
       circleScaleSV.set(0.9);
       circleScaleSV.set(
         withSpring(1, {
           duration: 240,
           dampingRatio: 0.72,
           reduceMotion: ReduceMotion.System,
         })
       );
       ```
     - Check icon pop-in (only when `!reducedMotion && !disableHeavyMotion`):
       ```ts
       cancelAnimation(iconScaleSV);
       iconScaleSV.set(0.82);
       iconScaleSV.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
       ```
   - **Uncheck (`done: true → false`)**:
     - **Zero spring / zero bounce**: `cancelAnimation(circleScaleSV)`, `cancelAnimation(iconScaleSV)`, `circleScaleSV.set(1)`, `iconScaleSV.set(1)`.
     - Circle color transition switches to a dry `120ms cubicBezier(0.23, 1, 0.32, 1)` (`CHECK_UNCHECK_DURATION = '120ms'`).
     - Haptic stays `triggerHaptic('light')` (already in place at `SetTable.tsx:2059` and `1277`).
   - **FlashList recycling safety**: Pass `setId: string` to `AnimatedCheckButton` and guard `useLayoutEffect` with `prevStateRef = useRef({ id: setId, done })` so recycled rows reset `circleScaleSV` and `iconScaleSV` to `1` without firing a phantom spring.
   - **Reduced motion**: When `reducedMotion` is true, skip all scale animations on both press and check; keep only color and opacity transitions (`150ms` check, `120ms` uncheck).

2. **Quick Mode (`QuickSetBar`) press and haptic alignment**:
   - Pass `reducedMotion: boolean` into `QuickSetBar` from `SetTable`.
   - Wrap `quickConfirmBtn` content inside an `Animated.View` using `pressStyles.transitionPress` / `pressStyles.transitionOpacity` (`120ms cubicBezier(0.23, 1, 0.32, 1)`, `scale(0.96)`, `opacity: 0.85`, reduced-motion safe) and `pressRetentionOffset={16}` on the `Pressable`.
   - In `handleConfirm`, fire `triggerHaptic(isDone ? 'light' : 'success')` so editing an already-completed set feels lighter than completing a pending set.

## Repo conventions to follow

- Existing timing constants at `src/ui/session/SetTable.tsx:77-81`:
  ```ts
  const PRESS_DURATION = '120ms';
  const CHECK_STATE_DURATION = '150ms';
  const ROW_STATE_DURATION = '150ms';
  const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
  const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);
  ```
- FlashList-safe `useLayoutEffect` + `useSharedValue` + `cancelAnimation` + `withSpring` exemplar already in this exact file at `src/ui/session/SetTable.tsx:1538-1584` (`prScaleSV` / `prOpacitySV` in `SetRow`).
- `Pressable` + `Animated.View` press style exemplar already in this exact file at `src/ui/session/SetTable.tsx:1956-1975` (`techniqueStartBtn`).

## Steps

1. At `src/ui/session/SetTable.tsx:77-81`, add the uncheck duration constant next to `CHECK_STATE_DURATION`:
   ```ts
   const CHECK_UNCHECK_DURATION = '120ms';
   ```

2. In `pressStyles` (`src/ui/session/SetTable.tsx:2073-2093`), add `transitionCheckUncheck`:
   ```ts
   transitionCheckUncheck: {
     transitionProperty: ['backgroundColor', 'opacity'],
     transitionDuration: CHECK_UNCHECK_DURATION,
     transitionTimingFunction: EASE_OUT_CSS,
   },
   ```

3. Update `AnimatedCheckButtonProps` and `AnimatedCheckButton` (`src/ui/session/SetTable.tsx:1415-1486`):
   - Add `setId: string;` to `AnimatedCheckButtonProps`.
   - Add `prevStateRef = useRef({ id: setId, done })`, `circleScaleSV = useSharedValue(1)`, and `iconScaleSV = useSharedValue(1)`.
   - Add `useLayoutEffect` mirroring `SetRow`'s `prScaleSV` pattern:
     - If `prev.id !== setId`: cancel both animations, set both to `1`, update `prevStateRef`, return.
     - If `!prev.done && done && !reducedMotion && !disableHeavyMotion`: cancel both, set `circleScaleSV.set(0.9)` → `withSpring(1, { duration: 240, dampingRatio: 0.72, reduceMotion: ReduceMotion.System })`, set `iconScaleSV.set(0.82)` → `withTiming(1, { duration: 150, easing: EASE_OUT })`.
     - If `prev.done && !done` (or `reducedMotion` / `disableHeavyMotion`): cancel both and set both to `1`.
     - Update `prevStateRef.current = { id: setId, done }`.
   - Create `circleConfirmStyle` (`useAnimatedStyle(() => ({ transform: [{ scale: circleScaleSV.get() }] }))`) and `iconConfirmStyle` (`useAnimatedStyle(() => ({ transform: [{ scale: iconScaleSV.get() }] }))`).
   - Apply `circleConfirmStyle` and `done ? pressStyles.transitionCheckState : pressStyles.transitionCheckUncheck` to the inner `checkCircle` `Animated.View`.
   - Wrap `<Check ... />` inside `<Animated.View style={iconConfirmStyle}>...</Animated.View>` (in the `!disableHeavyMotion` branch).
   - Pass `setId={set.id}` at both call sites of `<AnimatedCheckButton>` (`src/ui/session/SetTable.tsx:1927` and `2054`).

4. Update `QuickSetBar` (`src/ui/session/SetTable.tsx:770-806`, `1186-1254`, `1394-1408`):
   - Add `reducedMotion: boolean;` to `QuickSetBarProps` and pass `reducedMotion={reducedMotion}` where `<QuickSetBar>` is rendered (`SetTable.tsx:771`).
   - Change `handleConfirm` (`SetTable.tsx:1245-1248`) to:
     ```tsx
     const handleConfirm = () => {
       triggerHaptic(isDone ? 'light' : 'success');
       onConfirmStandard(set.id, weightText, repsText);
     };
     ```
   - Replace the `<Pressable>` for `quickConfirmBtn` (`SetTable.tsx:1394-1407`) so it renders an `Animated.View` using `pressStyles.transitionPress` / `pressStyles.transitionOpacity` and `pressed ? (reducedMotion ? pressStyles.pressedOpacityOnly : pressStyles.pressed) : pressStyles.idle` with `pressRetentionOffset={16}`:
     ```tsx
     <Pressable
       onPress={handleConfirm}
       hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
       pressRetentionOffset={16}
       accessibilityRole="button"
       accessibilityLabel={
         isDone ? `Salvar alterações da ${indicatorLabel}` : `Concluir ${indicatorLabel}`
       }
     >
       {({ pressed }) => (
         <Animated.View
           style={[
             s.quickConfirmBtn,
             reducedMotion
               ? pressStyles.transitionOpacity
               : pressStyles.transitionPress,
             pressed
               ? reducedMotion
                 ? pressStyles.pressedOpacityOnly
                 : pressStyles.pressed
               : pressStyles.idle,
           ]}
         >
           <Check size={20} color={colors.onPrimary} strokeWidth={2.8} />
         </Animated.View>
       )}
     </Pressable>
     ```

## Boundaries

- Do NOT modify `src/screens/ActiveSessionScreen.tsx` in this plan (handled in Plan 001).
- Do NOT touch `RowState` highlight layers (`highlightLayers` at `SetTable.tsx:1694-1709`) or `prScaleSV` (`SetTable.tsx:1538-1584`).
- Do NOT replace `lucide-react-native` `<Check>` with custom SVG paths.
- Do NOT add new dependencies.
- If `AnimatedCheckButton` or `QuickSetBar` has drifted since commit `ac9c427`, STOP and report instead of improvising.

## Verification

- **Mechanical** (user runs manually):
  - `npx tsc --noEmit` — zero TypeScript errors.
  - `npm test` — all existing unit tests pass.
- **Feel check** (real device or Expo dev build):
  - Tap a pending set check (`false → true`): verify a crisp, subtle spring confirmation on the green circle (`0.90 → 1`) + icon pop (`0.82 → 1`) that settles cleanly without cartoonish bounce.
  - Tap a completed set check (`true → false`): verify a dry, fast `120ms` color fade with **zero bounce** and a `light` haptic.
  - Spam-tap the check button 4–5 times rapidly: verify the spring cancels cleanly and never gets stuck scaled down or scaled up.
  - Scroll a 40+ set list (FlashList recycling): verify no phantom check spring fires on scrolled-in rows.
  - Switch to Modo Rápido (`logMode === 'quick'`): hold and release the confirm button (`quickConfirmBtn`) and verify smooth `120ms` ease-out press scale matching table mode; verify editing an already-done set fires `light` haptic instead of `success`.
  - Enable system Reduce Motion: verify press and check drop all scale transforms and keep only opacity/color feedback in both Table and Quick modes.
- **Done when**: Checking feels distinctly rewarding and springy, unchecking feels dry and immediate, Quick Mode press matches Table Mode, Reduce Motion drops movement while keeping state feedback, and typecheck + tests pass.
