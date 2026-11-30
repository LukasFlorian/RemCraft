# ADR-001: Tasks as own collections, record-level LWW, shared logic

**Status:** accepted (2026-11-30)

## Context

TaskCraft needs Todoist parity (sections, boards, filters, recurrence, comments), two-way
calendar sync and an MCP server that writes from Supabase Edge Functions. RemCraft already has
Rems (outline nodes with rich text and card generation) and a generic synced `records` table
with last-writer-wins per record.

## Decision

1. Tasks, projects, sections, labels, filters, comments, reminders and activity are **own
   collections** in the generic `records` table (no SQL migration; Dexie v5 locally). Tasks link
   to Rems (`links`) instead of being Rems.
2. Conflicts stay **record-level last-writer-wins**. Records are kept small: comments, reminders
   and activity are separate records, so concurrent writers (app on two devices, MCP, calendar
   sync) rarely touch the same record. Server writers re-read a record and write only after
   applying their change to the latest version.
3. All task logic (quick-add parser, RRULE subset, completion, sorting, grouping, ordered
   item lists) lives in **pure TypeScript in `src/core/tasks/`** without dependencies, so Deno
   edge functions can import it unchanged.
4. User configuration (sidebar, menus, views) is stored in `settings.tasks` as
   `OrderedItems` (order + hidden ids) and `TaskViewConfig` per view key; unknown/new ids keep
   their default position, so updates never lose entries.

## Consequences

- Rem todos (`[]`) are not tasks; a later view shows them separately (WP9.4).
- Field-level merges are not possible; acceptable for single-user use, revisit for shared
  projects (M8).
