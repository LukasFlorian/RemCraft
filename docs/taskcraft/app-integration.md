# Integration of RemCraft, TaskCraft, habits and focus

RemCraft hosts four apps on one account, one store and one sync: the knowledge base
with flashcards and lectures (**RemCraft**), the task manager (**TaskCraft**), **habits**
and the **focus** timer. This page lists every connection between them: what is built
and what is still open. All of it sits behind the beta flags of the apps involved
(`taskcraft`, `habits`, `focus`); nothing needs a server change (new optional fields only).

## Map

| #   | From → to            | Integration                                                                                                                                                                                                                      | Status |
| --- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | TaskCraft → focus    | "Start focus" on a task (menu, detail) links the task: `taskId` on timer and sessions, the task as note, the task's first linked document as `remId`, focus category = project name. A running timer is relinked, not restarted. | built  |
| 2   | Focus → TaskCraft    | Choose the task in the focus timer (Today's tasks first); the linked task shows with "Complete task"; the status bar has a ✓ that completes it; the timeline links sessions to their task.                                       | built  |
| 3   | Focus → TaskCraft    | Focused time per task (`selectFocusPerTask`): in the task detail ("1 h 20 min focused in 3 sessions · planned 2 h") and on task rows ("45 min / 2 h"), "In focus" marker on the task being worked on.                            | built  |
| 4   | TaskCraft → habits   | Habit tracking `tasks`: done when that many tasks are completed on the day, optionally only one project (from the activity log; reopening takes a completion back; every occurrence of a recurring task counts).                 | built  |
| 5   | Focus → habits       | Focus habits can count only one focus category ("30 min Math a day").                                                                                                                                                            | built  |
| 6   | Habits → TaskCraft   | Today's habits in the agenda of Today, ticked off there (same check button as the habits page; week/month goals already reached are marked).                                                                                     | built  |
| 7   | RemCraft → TaskCraft | Study block in Today: one entry per course from the real flashcard queue (cards, estimated minutes, exams), click = practise that course, target = focus on it. Replaces the Todoist daily-task integration inside the app.      | built  |
| 8   | RemCraft → TaskCraft | Exams: in the agenda (next 14 days, countdown) and as chips on their day in Upcoming (switchable).                                                                                                                               | built  |
| 9   | All → TaskCraft      | Day summary in Today: focus minutes vs. daily goal, card goal, tasks done, habits done. The agenda blocks are ordered/hidden by the user ("Customise agenda").                                                                   | built  |
| 10  | TaskCraft ⇄ RemCraft | Task links to documents and exams (picker in the task detail, chips on rows, open with one click).                                                                                                                               | built  |
| 11  | RemCraft → TaskCraft | "Add a task for this document" (document header), "Add as task (TaskCraft)" in the Rem command menu: quick add opens with the text and a link to the document.                                                                   | built  |
| 12  | TaskCraft → RemCraft | Tasks strip below a document title: open tasks linked to it; daily notes also show the tasks due that day; tick off or open in TaskCraft.                                                                                        | built  |
| 13  | RemCraft → TaskCraft | "From documents": all to-do Rems (`[]`) grouped by document, tick off there, copy into TaskCraft with a link.                                                                                                                    | built  |
| 14  | TaskCraft → search   | ⌘K finds open tasks (title and description) below the Rems and opens them (`/tasks/…?task=<id>` deep links).                                                                                                                     | built  |
| 15  | Navigation           | TaskCraft sidebar: Focus, Habits, From documents (configurable like all entries).                                                                                                                                                | built  |
| 16  | Lectures → TaskCraft | After a lecture: "Review lecture X (3 unclear slides)" in the agenda; done when the review page was worked through.                                                                                                              | open   |
| 17  | Flashcards → focus   | Practice time counted as focus automatically (option), category per course.                                                                                                                                                      | open   |
| 18  | Focus → TaskCraft    | Stopping a session on a task asks "Done?"; remaining planned time shown in the timer.                                                                                                                                            | open   |
| 19  | TaskCraft → focus    | Statistics of focus time per project/label (focus stats grouped by task project).                                                                                                                                                | open   |
| 20  | Habits → TaskCraft   | Habit reminders as TaskCraft reminders (one notification system, M6).                                                                                                                                                            | open   |
| 21  | Calendar             | Focus sessions and study blocks in the calendar sync (M4); exams as calendar events.                                                                                                                                             | open   |
| 22  | MCP                  | Tools `start-focus`, `find-due-cards`, `find-exams`, `link-rem`, habits tools (M5, WP5.3).                                                                                                                                       | open   |
| 23  | Widgets              | Today agenda as a home-screen widget (M10).                                                                                                                                                                                      | open   |

## Where it lives

- Data: `src/data/services/today.ts` (study per course via `forecastDailyPlans`, card goal, habits of
  the day, day summary, exams ahead), `selectFocusPerTask` and `FocusService.startTask` in
  `src/data/services/focus.ts`, `selectTasksDonePerDay` in `src/data/services/habits.ts`,
  `completionsPerDay` in `src/core/tasks/tasks.ts`.
- UI: `src/ui/tasks/TodayAgenda.tsx`, `DocTasks.tsx`, `FromDocuments.tsx`, `LinkPicker.tsx`,
  `src/ui/focus/FocusTask.tsx`, the search dialog and the habit editor.
- Settings: `settings.tasks.agenda` (order/visibility of the agenda blocks),
  `settings.tasks.examsInUpcoming`; habits `focusCategoryId`, `taskProjectId`; focus timer and
  sessions `taskId`.
- Tests: `src/data/services/integrationLinks.test.ts`, `e2e/integrations.spec.ts`.
