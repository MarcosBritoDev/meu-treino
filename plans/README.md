# Animation Plans

| # | Title | Severity | Status | Dependencies |
| --- | --- | --- | --- | --- |
| [001](001-optimistic-set-check-commit.md) | Make set check state updates optimistic and defer SQLite/PR work | HIGH | TODO | None |
| [002](002-asymmetric-set-check-spring-and-quick-mode-press.md) | Asymmetric spring confirmation on set check and Quick Mode press alignment | HIGH | DONE | Recommended after `001` |

## Recommended Execution Order

1. **001** — Eliminate JS-thread SQLite/PR lag before the visual check state commits so haptic and animation fire on the same beat.
2. **002** — Add asymmetric spring confirmation (`false → true`), dry `120ms` uncheck (`true → false`), FlashList recycling guard, and Quick Mode `quickConfirmBtn` press + `useReducedMotion()` alignment.
