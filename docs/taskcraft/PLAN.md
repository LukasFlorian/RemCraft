# TaskCraft – plan

TaskCraft is a task manager inside RemCraft that replaces Todoist for the owner: the same
account, data and sync as RemCraft, its own sidebar (app switcher at the top), calendar sync
with Google Calendar, and a remote MCP server that gives Claude every tool the Todoist
connector offers. Built over several sessions; this file is the source of truth for the
plan. **Tick work packages here** (`- [x]`) in the commit that finishes them, and add notes
under "Log" at the end.

Mockups: [`mockups/`](mockups/) (Today with day plan, quick add, phone, account menu and app
switcher). The owner's Todoist screenshots (Upcoming week grid with "Plan" panel, Filters &
Labels, project board, Today board with display options) define the target look.

## 1. Goals and non-goals

**Goals**

1. Everything the owner uses in Todoist daily works in TaskCraft (see the parity list, §4).
2. Two-way sync with Google Calendar, so tasks with a time appear in the calendar and
   calendar events appear in TaskCraft (Today "Events" lane, Upcoming all-day row).
3. A remote MCP server with the same tools as the Todoist connector, so Claude (claude.ai,
   Claude Code, Cowork) can read and change tasks, and skills such as `scheduling` keep
   working with only the tool names changed.
4. Full migration of the Todoist account (open and completed tasks, projects, sections,
   labels, filters, comments, reminders, recurrence), verifiable, repeatable until switch-over.
5. Deep links to RemCraft: tasks reference documents, slides, lectures, exams; the focus timer
   starts from a task; study tasks can complete themselves (flashcard goal reached, lecture
   reviewed).
6. Runs on the free Supabase plan and GitHub Pages; works offline like RemCraft.

**Non-goals (for now)**

- Team features beyond what the owner uses (BELLA workspace: shared projects, assignment) are
  a late milestone (M8); no billing, no admin roles.
- Location reminders, email-to-inbox, voice input ("Ramble"), Todoist Automations, AI assist
  inside the task editor (Claude via MCP covers it).
- A native app (widgets, Live Activities) is a separate track (M10, TestFlight), not needed
  for the web version.

## 1a. Principle: the user configures what matters

Wherever it adds value, the owner decides how TaskCraft looks and behaves instead of a fixed
design. Settings are synced (`settings.tasks`) and editable in place (drag, menus), with
"Reset to default" everywhere.

| Configurable                        | How                                                                                                                                                                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar                             | Order and visibility of the nav entries (Inbox, Today, Upcoming, …), sections (Favorites, Projects) and counts; drag to reorder, eye icon to hide.                                                                                           |
| Views                               | Per view: layout (list/board/calendar/table), grouping, sorting (2 levels), filters, completed tasks, density (compact/comfortable), which task fields show (date, duration, deadline, labels, project, description preview, comment count). |
| Task menus                          | Order and visibility of the actions in the task context menu and the detail panel's field list.                                                                                                                                              |
| Quick add                           | Which chips show, default project, default priority, default reminder, smart date recognition on/off.                                                                                                                                        |
| Start page, week start, time format | Settings → TaskCraft.                                                                                                                                                                                                                        |
| Priorities and duration presets     | Names/colours of p1–p4; duration presets (e.g. the owner's 15–30 min … >8 h labels).                                                                                                                                                         |
| Calendar sync                       | Which calendars show, target calendar, what happens to completed tasks (keep with ✓ / delete).                                                                                                                                               |

Not configurable (no value): keyboard shortcuts of core editing, colours of the app theme beyond
the existing theme setting, layout of dialogs.

## 2. Architecture and technologies

| Area                    | Decision                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                     | Part of the RemCraft SPA (React 19, TypeScript, Vite). Second "app" with its own routes (`#/tasks/...`) and sidebar; app switcher in the sidebar header. Beta flag `taskcraft` (`src/core/release/features.ts`).                                                                                                                              |
| Data                    | New synced collections in the existing generic `records` table (no SQL migration needed): `tasks`, `taskProjects`, `taskSections`, `taskLabels`, `taskFilters`, `taskComments`, `taskReminders`, `taskEvents` (activity log). Dexie version 5.                                                                                                |
| Why not Rems as tasks   | Todoist parity (sections, boards, filters, recurrence, comments, MCP, calendar) needs flat, queryable records; Rems carry rich text, card generation and tree semantics. Tasks _link_ to Rems instead; Rem todos (`[]`) can appear in a "From documents" view (M9).                                                                           |
| Conflicts               | Record-level last-writer-wins (existing sync). Keep records small (comments, reminders, activity are their own records) so concurrent edits from app, MCP and calendar rarely collide. Server writers use the same hybrid clock format.                                                                                                       |
| Shared logic            | Pure TypeScript in `src/core/tasks/` (model helpers, recurrence, date parsing, filter language, queries). Imported by the app **and** by Deno edge functions (`supabase/functions/_shared/`, as `todoist.ts` already is), so MCP and app behave identically.                                                                                  |
| Natural language dates  | `chrono-node` (has English and German parsers) for dates and times, wrapped by our own grammar for Todoist tokens (`p1`, `#Project`, `/Section`, `@label`, `{deadline}`, `!reminder`, durations, "every …"). Pin an exact version.                                                                                                            |
| Recurrence              | Store an RRULE (RFC 5545) plus the original text. `rrule` library for occurrences; our parser turns "every weekday", "jeden 2. Di", "every! 3 days" (from completion), "every last day" into RRULEs.                                                                                                                                          |
| Filter language         | Own parser (Pratt/recursive descent) for the Todoist filter syntax: `&`, `\|`, `!`, `()`, `,` (separate lists), `today`, `overdue`, `no date`, `p1`–`p4`, `#`/`##project`, `/section`, `@label`, `due before: +3 days`, `deadline`, `recurring`, `subtask`, `assigned to:`, `created before:`, `search:`. Compiles to a predicate over tasks. |
| Calendar                | Google Calendar API v3 via Supabase Edge Functions (Deno). OAuth with offline access; tokens in Supabase Vault/private table. TaskCraft writes timed tasks to a dedicated "TaskCraft" calendar and reads the owner's calendars (incremental sync with `syncToken`). Fallback/extra: read-only ICS feed URL for any calendar app.              |
| Scheduler on the server | `pg_cron` + `pg_net` (available on the free plan) call edge functions: calendar sync every 2–5 min, reminder dispatch every minute, daily maintenance.                                                                                                                                                                                        |
| Notifications           | Web Push (VAPID) from an edge function; on iPhone only for the installed home-screen app (iOS 16.4+). Local notifications while the app is open as today. Native app later (M10).                                                                                                                                                             |
| MCP server              | Supabase Edge Function `taskcraft-mcp` using the official MCP TypeScript SDK (Streamable HTTP transport). Auth: Supabase Auth **OAuth 2.1 server** (beta, free during beta) with dynamic client registration for claude.ai; fallback: personal access token if the connector flow fails.                                                      |
| Tests                   | Vitest for all core logic (parser, recurrence, filters, queries, migration mapping, MCP tool handlers against the fake server), Playwright for screens (desktop and 390 px), contract tests that compare MCP tool schemas with the Todoist list in §6.                                                                                        |

### Data model (first version)

```ts
interface Task {
  id: string;
  content: string; // title, Markdown inline (links, [[rem refs]])
  description?: string; // Markdown
  projectId: string; // Inbox is a project with `inbox: true`
  sectionId?: string;
  parentId?: string; // subtask
  order: string; // fractional index within parent/section
  dayOrder?: string; // manual order in Today/Upcoming
  priority: 1 | 2 | 3 | 4; // 1 = highest (UI shows p1 red … p4 none)
  labels: string[]; // label names, as Todoist
  due?: {
    date: string;
    time?: string;
    timezone?: string;
    text: string;
    rrule?: string;
    fromCompletion?: boolean;
  };
  duration?: { amount: number; unit: 'minute' | 'day' };
  deadline?: string; // YYYY-MM-DD
  completedAt?: number; // non-recurring: done; recurring: last completion
  links?: { remId?: string; examId?: string; deckId?: string; slideId?: string }[];
  assigneeId?: string; // M8
  calendar?: { eventId: string; calendarId: string; etag?: string }; // M4
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}
interface TaskProject {
  id;
  name;
  color;
  parentId?;
  folderId?;
  workspaceId?;
  view: 'list' | 'board' | 'calendar';
  favorite?;
  archived?;
  inbox?;
  order;
  description?;
}
interface TaskSection {
  id;
  projectId;
  name;
  order;
  archived?;
}
interface TaskLabel {
  id;
  name;
  color;
  order;
  favorite?;
}
interface TaskFilter {
  id;
  name;
  query;
  color;
  order;
  favorite?;
}
interface TaskComment {
  id;
  taskId?;
  projectId?;
  content;
  attachment?: StoredFileRef;
  postedAt;
}
interface TaskReminder {
  id;
  taskId;
  type: 'relative' | 'absolute';
  minuteOffset?;
  at?;
}
interface TaskEvent {
  id;
  objectType;
  objectId;
  type: 'added' | 'completed' | 'uncompleted' | 'updated' | 'deleted' | 'moved';
  at;
  extra?;
} // activity, stats
```

Display options per view (layout, grouping, sorting, filters, completed shown) live in synced
settings (`settings.tasks.views[viewKey]`), as Todoist keeps them per view.

## 3. Screens

| #   | Screen                   | Content (from the Todoist screenshots and mockups)                                                                                                                                                                                                                                                                                 |
| --- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Shell                    | App switcher (RemCraft ⇄ TaskCraft) in the sidebar header; account menu at the bottom (settings, sync, backup, beta, legal, log out); TaskCraft sidebar: Add task, Search, Inbox, Today, Upcoming, Filters & Labels, Reporting, Favorites, My Projects (folders, sub-projects), workspaces, Browse all projects. Counts per entry. |
| S2  | Quick add (Q, anywhere)  | One line with live token highlighting (date, recurrence, priority, project/section, labels, duration, deadline, reminder) and chips below; description; "link to document"; keeps open with ⇧⏎ for several tasks.                                                                                                                  |
| S3  | List view                | Sections with collapse, subtasks indented, drag & drop (reorder, nest, move between sections), inline add per section, multi-select with bulk actions, completed tasks toggle.                                                                                                                                                     |
| S4  | Board view               | Columns = sections (projects) or groups (priority/date/label for Today etc.), cards with date, duration, deadline, labels, project path, comment count; drag between columns.                                                                                                                                                      |
| S5  | Calendar view / Upcoming | Week (1–7 days, "Display: n") and month; all-day row with "n more"; time grid with tasks and Google events side by side; drag to schedule, resize to set duration; right "Plan" panel with unscheduled tasks (filter by project/label) to drag onto the grid; now line.                                                            |
| S6  | Table view               | Columns: task, project, date, deadline, duration, priority, labels; sortable; inline edit.                                                                                                                                                                                                                                         |
| S7  | Today                    | "n tasks · total duration"; Overdue (with "Reschedule"), Today; Events lane from the calendar; any layout (list, board, calendar, table).                                                                                                                                                                                          |
| S8  | Task detail              | Side panel (desktop) / sheet (phone): content, description, subtasks, comments (Markdown, attachments), activity; right column: project, date + recurrence, deadline, duration, priority, labels, reminders, links to RemCraft, "▶ Focus".                                                                                         |
| S9  | Display menu             | Layout, completed tasks, grouping, sorting (2 levels), direction, filters (assignee, deadline, created, priority, label, workspace), Reset all – stored per view.                                                                                                                                                                  |
| S10 | Filters & Labels         | Saved filters (query editor with live result count and syntax help), labels with colours and counts, favourites.                                                                                                                                                                                                                   |
| S11 | Search                   | Tasks, projects, comments; integrated in RemCraft ⌘K (results grouped by app).                                                                                                                                                                                                                                                     |
| S12 | Reporting                | Completed per day/week, goals (daily/weekly), streaks, per project; activity log with filters.                                                                                                                                                                                                                                     |
| S13 | Settings → TaskCraft     | Start page, week start, time zone, default reminder, smart date recognition on/off, Google Calendar connection (calendars to show, target calendar, sync options), ICS feed URL, MCP access (connector URL, tokens), Todoist import.                                                                                               |
| S14 | Phone                    | Bottom quick-add button, swipe actions (date, complete), week strip in Upcoming, detail as sheet; focus status bar stays usable.                                                                                                                                                                                                   |

## 4. Todoist feature parity

Legend: **M1…M10** = milestone that delivers it.

- Tasks: content, description, priority, labels, due date/time, duration, deadline, subtasks
  (unlimited depth), reorder, move, duplicate, complete/uncomplete, delete, archive — **M1**
- Recurring due dates incl. "every!" (from completion) and German phrases — **M1**
- Projects (colour, favourite, sub-projects, archive, list/board/calendar view), sections,
  folders, Inbox — **M1/M2**
- Labels, saved filters with the Todoist query language — **M2**
- Views: list, board, calendar, table; display options per view — **M2**
- Comments with attachments, activity log — **M3**
- Reminders (relative/absolute) with push — **M6**
- Calendar sync (Google), events inside TaskCraft — **M4**
- Search — **M2**; Reporting/productivity stats, goals, streaks — **M7**
- Project templates (export/import, Todoist CSV) — **M7**
- Workspaces, shared projects, collaborators, assignment, project health/insights — **M8**
- Keyboard shortcuts (Q, ⌘K, tab/shift-tab indent, multi-select, `d`, `p1`…, `y` …) — **M1/M2**
- Offline, undo — inherited from RemCraft — **M1**

## 5. Calendar sync (detail)

1. **Connect**: Settings → TaskCraft → "Connect Google Calendar" → OAuth (offline access) via
   an edge function; refresh token stored server-side only (never synced to clients).
2. **Write (TaskCraft → Google)**: tasks with a time (or all-day, optional) become events in a
   calendar "TaskCraft" (created by the app). Title = content, description = link back
   (`…/#/tasks/task/<id>`), duration from the task (default 30 min), colour by priority or
   project. Completed tasks: keep the event with "✓" prefix or delete (setting).
3. **Read (Google → TaskCraft)**: selected calendars are pulled incrementally (`syncToken`)
   every few minutes by `pg_cron`, stored as `calendarEvents` (read-only collection, kept for
   a rolling window of −7…+60 days), shown in Today/Upcoming and used by the planner and by
   MCP (`find-tasks-by-date` can return events like Todoist's overview).
4. **Two-way edits**: moving/resizing a TaskCraft event in Google updates the task's due/
   duration on the next pull (compare `etag`/`updated`); deleting it removes the date.
5. **ICS feed** (any calendar app, read-only): secret URL per user, edge function renders
   tasks as VEVENTs. Google refreshes subscribed feeds only every few hours, so this is the
   fallback, not the main path.
6. **Google OAuth app**: own Google Cloud project. The calendar scopes are "sensitive": in
   publishing status _Testing_, refresh tokens expire after 7 days, so the app must be
   switched to _In production_. Unverified production apps show a warning screen and are
   limited to 100 users, which is fine for the owner and friends. Use the narrowest scopes
   (check `calendar.app.created` + `calendar.events.readonly`/`calendar.readonly` in the
   consent screen classification during the spike, WP4.1).
7. The `scheduling` skill keeps reading free/busy from Google Calendar and now also sees the
   TaskCraft calendar, exactly as with the Todoist calendar integration today.

## 6. MCP server: tool parity with the Todoist connector

Endpoint: `https://<project>.supabase.co/functions/v1/taskcraft-mcp` (Streamable HTTP).
Tools keep Todoist's names and argument shapes where possible, so prompts and skills port
with a search & replace of the connector name. Every tool is implemented on top of
`src/core/tasks/` (shared with the app) and writes through the same record format.

| Todoist tool                                                                                                                                      | TaskCraft                                                                                                   | Milestone |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------- |
| `add-tasks`, `update-tasks`, `complete-tasks`, `uncomplete-tasks`, `reschedule-tasks`, `find-tasks`, `find-tasks-by-date`, `find-completed-tasks` | same                                                                                                        | M5        |
| `add-projects`, `update-projects`, `find-projects`, `project-management` (archive/unarchive), `project-move`                                      | same                                                                                                        | M5        |
| `add-sections`, `update-sections`, `find-sections`                                                                                                | same                                                                                                        | M5        |
| `add-labels`, `update-labels`, `find-labels`                                                                                                      | same                                                                                                        | M5        |
| `add-filters`, `update-filters`, `find-filters`                                                                                                   | same (filter query language from M2)                                                                        | M5        |
| `add-folders`, `update-folders`, `find-folders`                                                                                                   | same                                                                                                        | M5        |
| `add-comments`, `update-comments`, `find-comments`, `view-attachment`                                                                             | same                                                                                                        | M5        |
| `add-reminders`, `update-reminders`, `find-reminders`                                                                                             | same                                                                                                        | M6        |
| `delete-object`, `fetch-object`, `fetch`, `search`, `reorder-objects`                                                                             | same                                                                                                        | M5        |
| `get-overview`, `user-info`, `get-user-status`, `set-user-status`                                                                                 | same (status = focus timer / "busy")                                                                        | M5        |
| `find-activity`, `get-productivity-stats`, `get-project-activity-stats`                                                                           | same (from `taskEvents`)                                                                                    | M7        |
| `find-templates`, `add-template`, `update-template`, `export-project`, `import-into-project`                                                      | same (Todoist CSV + JSON)                                                                                   | M7        |
| `list-workspaces`, `find-project-collaborators`, `manage-assignments`, `get-workspace-insights`, `get-project-health`, `analyze-project-health`   | same (workspaces = RemCraft spaces)                                                                         | M8        |
| —                                                                                                                                                 | **Extra**: `find-events` (calendar), `link-rem`, `find-rems`, `start-focus`, `find-due-cards`, `find-exams` | M5/M9     |

Auth: Supabase OAuth 2.1 server (dynamic client registration on, consent page in the app at
`#/oauth/consent`); tokens are Supabase user JWTs, so row-level security applies unchanged.
Claude connector callback: `https://claude.ai/api/mcp/auth_callback`. Fallback if the flow
fails: personal access tokens (Settings → TaskCraft → MCP access) checked by the function.

## 7. Migration from Todoist

1. Export with the Todoist tools (this Claude environment has them) or the Todoist API with a
   personal token: projects, folders, sections, tasks (incl. subtasks, recurrence text, duration,
   deadline), labels, filters, comments (+ attachments), reminders, completed tasks (history
   for stats).
2. Map to a `taskcraft-import.json` (versioned format, documented in `docs/taskcraft/import.md`),
   keeping Todoist ids in `externalIds` so a re-import updates instead of duplicating.
3. Import in Settings → TaskCraft (preview with counts and warnings: unsupported filter
   syntax, recurrence phrases that could not be parsed).
4. Verification report: counts per project, every open task's due date compared, filters
   evaluated in both systems (via MCP on both sides).
5. Parallel run ≥ 2 weeks; then switch the `todoist-daily` integration off and cancel Todoist.

## 8. Milestones and work packages

Estimates in sessions (≈ one 5 h block each). Each WP ends with typecheck, lint, unit and e2e
tests green, 390 px checked, release note if user-visible (only when promoted from beta).

### M0 – Foundations (≈ 1)

- [x] WP0.1 Sidebar: app switcher (RemCraft/TaskCraft) in the header, account menu at the bottom (settings, sync now, backup, what's new, beta switch, legal, log out). Mockup `mockups/mockup-account.png`.
- [x] WP0.2 Feature flag `taskcraft`, routes `#/tasks/*`, empty TaskCraft shell and sidebar.
- [x] WP0.3 Data model + collections + Dexie v5 + backup; `src/core/tasks/tasks.ts` with tests.
- [x] WP0.4 ADRs in this folder: tasks as own collections, LWW granularity, server writers.
- [ ] WP0.5 Spikes (≤ 1 h each, result in Log): Supabase OAuth server + claude.ai connector with a "hello" MCP tool; Google OAuth scopes classification; chrono-node German coverage.

### M1 – Core tasks (≈ 3)

- [x] WP1.1 Task service: create/update/complete/uncomplete/delete/move/duplicate, subtasks, ordering, Inbox, activity events; tests incl. two devices.
- [ ] WP1.2 Quick-add parser (EN/DE): dates, times, priority, project/section, labels, duration, deadline, reminder tokens; highlighting; 150+ test phrases. _Done except reminder tokens; ~45 test phrases so far (extend with the owner's real tasks in M3)._
- [x] WP1.3 Recurrence: phrase → RRULE, next occurrence on completion, "every!", skipped/overdue handling, completion history.
- [ ] WP1.4 Projects, sections, folders, sub-projects, favourites, archive; sidebar counts. _Done: projects (create, delete, drag to reorder, auto-created from #name), sections, counts. Open: folders, sub-projects, favourites, archive, rename/colour UI._
- [ ] WP1.5 List view (S3) with drag & drop, inline add, multi-select + bulk actions, keyboard shortcuts. _Done: list, drag & drop reorder (manual sort), add per group, subtasks nested, context menu. Open: multi-select, bulk actions, keyboard navigation._
- [x] WP1.6 Task detail panel (S8) without comments; Today (S7, list layout) and Inbox.
- [ ] WP1.7 Phone layouts (S14): quick-add button, swipe actions, detail sheet. _Done: add button, 390 px checked. Open: swipe actions, detail as sheet._

### M2 – Views, filters, search (≈ 3)

- [ ] WP2.1 Display options (S9) per view: grouping, sorting, filters, completed; stored in settings. _Done: layout, grouping, 2 sort levels with direction, completed, density, visible fields, reset. Open: filters (needs WP2.5)._
- [x] WP2.2 Board view (S4) – basic: groups as columns; drag between columns follows with M2.
- [ ] WP2.3 Upcoming / calendar view (S5): week grid, all-day row, month, drag to schedule, resize, Plan panel.
- [ ] WP2.4 Table view (S6).
- [ ] WP2.5 Filter language parser + saved filters + labels page (S10); tests against Todoist examples.
- [ ] WP2.6 Search (S11) and ⌘K integration. _Done: ⌘K finds open tasks. Open: own search page, projects, comments._

### M3 – Comments, activity, migration (≈ 2)

- [ ] WP3.1 Comments with Markdown and attachments (existing file storage), project comments.
- [ ] WP3.2 Activity log per task/project.
- [ ] WP3.3 Import format + importer UI + re-import by external ids.
- [ ] WP3.4 Todoist export script (Claude-run with the Todoist tools, or edge function with API token) + verification report; first full trial import.

### M4 – Calendar (≈ 2–3)

- [ ] WP4.1 Google Cloud project + OAuth (owner does the console steps with a guide), token storage, connect/disconnect UI.
- [ ] WP4.2 Write path: TaskCraft calendar, create/update/delete events from tasks (edge function + cron + on-change trigger).
- [ ] WP4.3 Read path: incremental sync of selected calendars into `calendarEvents`; events in Today/Upcoming.
- [ ] WP4.4 Two-way edits from Google; conflict rules; tests with recorded API responses.
- [ ] WP4.5 ICS feed (secret URL).

### M5 – MCP server (≈ 2–3)

- [ ] WP5.1 `taskcraft-mcp` edge function skeleton, auth (OAuth server or tokens), connector setup guide for claude.ai/Claude Code.
- [ ] WP5.2 Tools: tasks, projects, sections, labels, filters, folders, comments, overview, search, fetch, delete, reorder (§6, M5 rows) with Todoist-compatible schemas.
- [ ] WP5.3 Extra tools: events, RemCraft links, focus, due cards, exams.
- [ ] WP5.4 Contract tests (schemas, examples) + end-to-end test with the MCP SDK client against the fake server.
- [ ] WP5.5 Port the `scheduling` skill (tool names, TaskCraft calendar) and test it on a real week.

### M6 – Reminders and notifications (≈ 1–2)

- [ ] WP6.1 Reminder model + UI (relative/absolute, default reminder).
- [ ] WP6.2 Web Push: VAPID keys, subscription per device, dispatcher edge function every minute, iPhone home-screen setup guide.
- [ ] WP6.3 MCP reminder tools.

### M7 – Reporting, templates (≈ 1–2)

- [ ] WP7.1 Reporting page: completed per day/week, goals, streaks, per project; productivity stats tools.
- [ ] WP7.2 Templates: export/import project (Todoist CSV + JSON), template tools.

### M8 – Workspaces and sharing (≈ 2)

- [ ] WP8.1 Shared projects via RemCraft spaces; collaborators; assignment ("assigned to:" filters).
- [ ] WP8.2 Workspace grouping in the sidebar, project health/insights, related MCP tools.

### M9 – RemCraft integration (≈ 1–2)

Full map of the connections (built and open): [app-integration.md](app-integration.md).

- [ ] WP9.1 Links: task ↔ document/slide/lecture/exam pickers; backlinks in RemCraft documents. _Done: documents and exams (picker, row chips, tasks strip in documents, daily notes show the day's tasks, "Add as task" from Rems). Open: slide/lecture targets._
- [x] WP9.2 "▶ Focus" from tasks; focus sessions credited to tasks.
- [ ] WP9.3 Automatic tasks: daily flashcard goal, lecture follow-up, exam plan; auto-complete when reached. _Done as the agenda of Today (study per course from the real queue, exams, habits, day summary; configurable) instead of stored tasks. Open: lecture follow-up._
- [x] WP9.4 Rem todos (`[]` in documents) in a "From documents" view.

### M10 – Native app (optional, separate track, ≈ 4)

- [ ] WP10.1 Capacitor wrapper + TestFlight pipeline (Apple Developer Program, owner's Mac).
- [ ] WP10.2 Local notifications (reminders, focus alarm).
- [ ] WP10.3 Widgets (Today tasks, due cards, habits, focus) and Live Activity for the focus timer.

**Switch-over** (after M1–M5 and M6): parallel run, verification, cancel Todoist.

## 9. Risks and open decisions

| Risk / question                                                     | Mitigation / decision needed                                                                 |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Push on iPhone only for the installed home-screen app               | Guide in WP6.2; native app (M10) if not reliable enough.                                     |
| Supabase OAuth server is beta (pricing after beta unknown)          | Token fallback (WP5.1); keep auth code isolated.                                             |
| Google sensitive scopes, unverified app warning, 100 users          | Fine for owner + friends; verification only if ever public.                                  |
| Record-level LWW: concurrent edits of one task (app + MCP + Google) | Small records, server writes only changed fields after re-reading; conflict log in activity. |
| Free plan: project pauses after 7 days without activity             | Daily cron/calendar sync keeps it active.                                                    |
| Maintenance only through Claude sessions                            | This plan, ADRs, tests and docs in the repo; every session starts by reading this file.      |
| Natural language date parsing in German                             | Large test corpus from the owner's real tasks (export in M3).                                |
| Start page of TaskCraft                                             | Configurable (default Today).                                                                |
| Completed tasks in Google Calendar                                  | Configurable (default keep with ✓).                                                          |
| Account switching (several accounts per device)                     | Later (after M2); WP0.1 has log out only.                                                    |

## 10. Log

- 2026-11-30: Plan created (mockups, parity list, MCP tool list from the Todoist connector).
- 2026-11-30: Added the configurability principle (§1a); open decisions resolved as configurable defaults.
- 2026-11-30: Session 1 of the build. M0 done except the spikes (WP0.5). Account menu + app
  switcher (legal link kept visible in the footer: German Impressum rules). Collections `tasks`,
  `taskProjects`, `taskSections`, `taskLabels`, `taskFilters`, `taskComments`, `taskReminders`,
  `taskEvents` (Dexie v5). Own quick-add parser and RRULE subset instead of chrono-node/rrule
  (smaller, deterministic, shared with Deno later; German short weekdays like "do"/"so" only
  with a lead word or dot). Configurable: sidebar entries (order/visibility), task menu
  (order/visibility), display options per view. ADR-001 in `adr-001-collections.md`.
  Next: WP0.5 spikes, finish WP1.4/1.5/1.7, then M2 (Upcoming calendar grid, filters, search).
- 2026-11-30: Appearance per app (`settings.appearance`: colour profile, mode, accent, contrast,
  backdrop, corners, font, text size; RemCraft and TaskCraft separately or shared). TaskCraft
  defaults to the Todoist charcoal profile with red accent and accent-tinted active navigation.
  Settings are an overlay (`?settings=<section>` on any route, search, groups General /
  RemCraft / TaskCraft); new TaskCraft section (start page, quick add, priority names, resets).
- 2026-11-30: Integration of the four apps (map in `app-integration.md`): focus on tasks (taskId on
  timer/sessions, focused time per task, complete from the status bar), habits from completed
  tasks (per project) and focus minutes per category, agenda of Today (study per course,
  habits, exams, day summary; blocks configurable), exams in Upcoming, task ↔ document links
  with a tasks strip in documents, "From documents" view of Rem to-dos, tasks in ⌘K.
  Task details open via `?task=<id>` on any TaskCraft view.
