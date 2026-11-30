# Focus timer (beta)

A Pomodoro timer after FocusKit (sidebar → **Fokus**, only in the beta app until the feature is
promoted, see [development.md](development.md#beta-channel)).

## Features

| Feature     | How it works                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Routines    | Classic Pomodoro 25/5/15 ×4, Deep Work 50/10/30 ×2, Flow State 45/15/30 ×3, Quick Sprint 15/5/10 ×4, 52/17, 90/20 Ultradian, plus own routines.                    |
| Stopwatch   | Counts up until you stop (no breaks).                                                                                                                              |
| Cycle       | Focus → short break → … → last focus block → long break; breaks (and optionally the next block) start automatically, otherwise the phase waits.                    |
| Controls    | Start / pause (Space), ±5 minutes (buttons, ↑ ↓), skip (N), stop. Phases under a minute are not recorded when skipped or stopped.                                  |
| Alarm       | Synthesised alarm clock, digital beep or soft chime (Web Audio), volume, "Test alarm"; rings up to 20 s. System notification when the tab is hidden.               |
| Status bar  | While a timer exists: phase, countdown, round, category, note and controls. Drag the grip (or press an arrow key on it) to dock it to any edge.                    |
| Lights down | Dims everything around the clock during focus blocks after a few seconds without input.                                                                            |
| Categories  | Name, colour, default category, archive. Each session also keeps a note and an optional linked document (target button in the document header).                    |
| Timeline    | Sessions by day with totals, filter by category and focus/breaks, edit category and note, delete, add sessions afterwards, cards reviewed meanwhile.               |
| Statistics  | Week, month, year or all time (with paging): focus time, sessions, daily average, streak, goal days, chart, categories, time of day.                               |
| Habits      | Habits can track _Fokuszeit_: a day is done when the timer counted the target minutes (optionally only one category).                                              |
| Tasks       | Pick a TaskCraft task (or "Start focus" on a task): sessions are credited to it, the bar completes it with ✓. See [app integration](taskcraft/app-integration.md). |
| Sync        | Timer, sessions and categories are synced, so every device shows the same countdown; the countdown also appears in the browser tab.                                |

Not possible in a web app: Live Activities, widgets, Apple Watch, app blocking; a closed tab
cannot ring.

## Data

- `FocusTimer` (`focusTimers`, one record `current`): routine, phase, round, wall-clock start,
  counted time before the running stretch. Time always comes from the clock, so background tabs
  and sleeping devices stay exact.
- `FocusSession` (`focusSessions`): id `<run>:<step>`, so two devices finishing the same phase
  write the same record. `FocusCategory` (`focusCategories`). Preferences in `settings.focus`.
- Logic: `src/core/focus/focus.ts` (timer state machine, statistics, streaks).
- Service: `src/data/services/focus.ts`; UI: `src/ui/focus/` (page, settings, status bar, alarm).
- The status bar edge is stored per device (`localStorage` `focus.barEdge`). The layout wraps the
  app in `.focus-frame`; with a bar, `.app-shell` gets a transform so fixed elements of the app
  (mobile sidebar, toolbars) stay inside the remaining area.
