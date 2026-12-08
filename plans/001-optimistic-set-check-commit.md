# 001 — Make set check state updates optimistic and defer SQLite/PR work

- **Status**: TODO
- **Commit**: ac9c427
- **Severity**: HIGH
- **Category**: Performance / Interruptibility
- **Estimated scope**: 1 file (`src/screens/ActiveSessionScreen.tsx`), ~120 lines changed

## Problem

When the user taps the check button on a set, `SetTable.tsx:2059` fires `triggerHaptic(done ? 'light' : 'success')` synchronously on the tap, then calls `onToggle(set.id)` → `handleToggleSetCheck`. Inside `handleToggleSetCheck` (and `handleQuickConfirmSet` in Quick Mode), synchronous SQLite calls (`rawDb.getAllSync` inside `evaluateSetPR` and `rawDb.runSync` for `UPDATE sets`) execute **before** `setExercises(...)`. When an exercise has a non-trivial set history, the JS thread blocks between the haptic and React's state commit, creating perceptible input lag where the phone vibrates before the check animation even begins.

```tsx
// src/screens/ActiveSessionScreen.tsx:885-964 — current
  const handleToggleSetCheck = (exercise: ActiveExerciseItem, setItem: SetItem) => {
    const rawDb = getSessionDb();
    const isAlreadyCompleted = setItem.completedAt !== null;

    if (isAlreadyCompleted) {
      // Desmarca a série (haptic leve disparado no toque em SetTable)
      rawDb.runSync(
        `UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
        [setItem.id]
      );
      ...
      setExercises((prev) => ...);
    } else {
      // Conclui a série imediatamente (sem RPE realizado)
      const completedTime = Date.now();
      const { isPrWeight: isPrW, isPrVolume: isPrV } = evaluateSetPR(
        rawDb,
        exercise.exerciseId,
        setItem,
        setItem.weight,
        setItem.reps
      );

      rawDb.runSync(
        `UPDATE sets 
         SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ?
         WHERE id = ?`,
        [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setItem.id]
      );

      // Haptic de confirmação ('success') já disparado sincronamente no toque em SetTable
      const hasPR = isPrW || isPrV;
      const prSummary = `Novo recorde: ${formatWeight(setItem.weight, unit)} ${unit} × ${setItem.reps}`;

      setExercises((prev) => ...);
```

The same synchronous blocking pattern exists in `handleQuickConfirmSet` at `src/screens/ActiveSessionScreen.tsx:1409-1445`:

```tsx
// src/screens/ActiveSessionScreen.tsx:1409-1445 — current
    const completedTime = Date.now();
    const { isPrWeight: isPrW, isPrVolume: isPrV } = evaluateSetPR(
      rawDb,
      exercise.exerciseId,
      updatedSetItem,
      finalWeightKg,
      finalReps
    );

    rawDb.runSync(
      `UPDATE sets SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
      [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setId]
    );
    ...
    setExercises((prev) => ...);
```

## Target

1. **Optimistic UI commit on the tap frame**: `setExercises(...)` updates `completedAt` (and clears `isPrWeight`/`isPrVolume` on uncheck, or sets `completedAt: completedTime` on check) **immediately**, before any SQLite read/write.
2. **Deferred persistence and PR evaluation**: SQLite writes (`rawDb.runSync`) and PR history queries (`evaluateSetPR`) run inside a `requestAnimationFrame(() => { ... })` callback (falling back to `setTimeout(..., 0)` only if `requestAnimationFrame` is unavailable in a test environment), so the visual check transition and row highlight begin on the very next frame in sync with the haptic.
3. **Rapid-toggle race guard**: A `useRef<Map<string, number>>(new Map())` (`setToggleSeqRef`) tracks a monotonic sequence number per `setId`. If the user rapidly toggles the same set `check → uncheck` before the deferred callback runs, the stale callback checks `setToggleSeqRef.current.get(setId) !== seq` and aborts without writing stale `completed_at` / PR flags to SQLite or React state.
4. **Identical UX semantics**: Rest timer startup, drop-set / superset pair-skip logic, auto-expanding the next exercise, and PR toast/badge updates still work identically — when a PR is detected in the deferred callback, it updates `isPrWeight`/`isPrVolume` on that set (triggering the existing `prScaleSV` spring in `SetRow`) and updates/shows the PR toast message.

## Repo conventions to follow

- `ActiveSessionScreen.tsx` already uses `useRef` for mutable guards and `setExercises((prev) => ...)` functional updates throughout (`src/screens/ActiveSessionScreen.tsx:904-922`).
- `SetRow` in `src/ui/session/SetTable.tsx:1542-1579` already animates the PR badge cleanly when `isPr` flips from `false` → `true` on a subsequent render (`useLayoutEffect` on `isPrActive`), so updating `isPrWeight`/`isPrVolume` one frame later integrates seamlessly with the existing PR badge spring.

## Steps

1. In `src/screens/ActiveSessionScreen.tsx`, add a ref near the other session refs (above `handleToggleSetCheck`):
   ```tsx
   const setToggleSeqRef = useRef<Map<string, number>>(new Map());
   const scheduleDeferredDb = useCallback((task: () => void) => {
     if (typeof requestAnimationFrame === 'function') {
       requestAnimationFrame(() => {
         task();
       });
     } else {
       setTimeout(task, 0);
     }
   }, []);
   ```
   Also add a helper right below it:
   ```tsx
   const nextSetToggleSeq = useCallback((setId: string) => {
     const next = (setToggleSeqRef.current.get(setId) ?? 0) + 1;
     setToggleSeqRef.current.set(setId, next);
     return next;
   }, []);
   ```

2. Refactor `handleToggleSetCheck` (`src/screens/ActiveSessionScreen.tsx:885-1048`):
   - Compute `const seq = nextSetToggleSeq(setItem.id);` at the start.
   - **Branch `if (isAlreadyCompleted)` (uncheck)**:
     - First, stop the rest timer if `restActive && restTriggeredBySetId === setItem.id` and call `setExercises(...)` immediately with `completedAt: null, isPrWeight: false, isPrVolume: false`.
     - Then call `scheduleDeferredDb(() => { ... })`:
       - If `setToggleSeqRef.current.get(setItem.id) !== seq`, return early.
       - Run `getSessionDb().runSync('UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?', [setItem.id])`.
   - **Branch `else` (check / complete)**:
     - Compute `const completedTime = Date.now();`.
     - Call `setExercises(...)` **immediately** with `completedAt: completedTime, isPrWeight: false, isPrVolume: false`.
     - Compute `nextSet`, `pairSkip`, rest timer start / drop-set / pair-skip toast (non-PR wording initially), and `allOtherCompleted` auto-expand **immediately** so rest timer and exercise navigation respond with zero delay.
     - Then call `scheduleDeferredDb(() => { ... })`:
       - If `setToggleSeqRef.current.get(setItem.id) !== seq`, return early.
       - Run `evaluateSetPR(rawDb, exercise.exerciseId, setItem, setItem.weight, setItem.reps)` and `rawDb.runSync('UPDATE sets SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ? WHERE id = ?', [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setItem.id])`.
       - If `isPrW || isPrV`, update `setExercises` for `setItem.id` (only if `s.completedAt === completedTime`) with `isPrWeight: isPrW, isPrVolume: isPrV`, and show/upgrade the toast message (`Novo recorde! Sem descanso — reduza a carga para o Drop` / `Novo recorde! Sem descanso — vá para ...` / `Novo recorde: ...`).

3. Apply the same optimistic-first + `scheduleDeferredDb` + `nextSetToggleSeq(setId)` pattern to the pending-set completion branch of `handleQuickConfirmSet` (`src/screens/ActiveSessionScreen.tsx:1408-1525`):
   - Immediately update `setExercises` with `weight: finalWeightKg, reps: finalReps, completedAt: completedTime, isPrWeight: false, isPrVolume: false`, plus rest timer / drop / pairSkip / auto-expand.
   - Defer `evaluateSetPR`, `UPDATE sets SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`, and PR state/toast upgrade inside `scheduleDeferredDb` guarded by `setToggleSeqRef.current.get(setId) !== seq`.
   - For the `if (wasAlreadyCompleted)` branch (`src/screens/ActiveSessionScreen.tsx:1379-1406`), update `reps` in `setExercises` immediately and defer `evaluateSetPR` + `UPDATE sets` guarded by `seq`.

## Boundaries

- Do NOT modify `src/ui/session/SetTable.tsx` in this plan (handled in Plan 002).
- Do NOT change SQLite schema, PR detection logic (`detectarPR`), or rest timer math (`sessionMath.ts`).
- Do NOT add new dependencies.
- If `handleToggleSetCheck` or `handleQuickConfirmSet` has drifted since commit `ac9c427`, STOP and report instead of improvising.

## Verification

- **Mechanical** (user runs manually):
  - `npx tsc --noEmit` — zero TypeScript errors.
  - `npm test` — all existing unit tests pass.
- **Feel check** (real device or Expo dev build):
  - Open an active session for an exercise with 20+ historical sets and tap the check circle: verify the green fill + spring starts on the exact same beat as the `success` haptic (no perceptible lag between vibration and color change).
  - Rapidly double-tap a set (`check → uncheck` within 100ms): verify the set ends unchecked, stays unchecked after reloading the session, and never flashes a stale PR badge or toast.
  - Log a weight/reps combination that triggers a PR: verify the check completes immediately and the gold PR trophy badge pops in smoothly one frame later with the PR toast.
- **Done when**: Both `handleToggleSetCheck` and `handleQuickConfirmSet` commit visual state before any `getAllSync`/`runSync` call, rapid toggles cannot leave inconsistent DB state, and typecheck + tests pass.
