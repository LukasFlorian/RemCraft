/**
 * Recurring due dates: a small RRULE subset (RFC 5545) that covers what
 * people type in Todoist - daily, weekly on given weekdays, monthly on a day,
 * yearly, each with an interval - and the next occurrence after a date.
 *
 * Rules are stored as RRULE bodies, e.g. "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR".
 */
import { addDays, dayKey, daysBetween, weekday } from '../habits/days';
import type { DayKey } from '../habits/days';

/** Weekday codes, Monday first (index = `weekday()`). */
export const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

/** Frequency of a rule. */
export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

/** A parsed rule. */
export interface Rule {
  freq: Freq;
  interval: number;
  /** Weekdays (0 = Monday) for WEEKLY (or DAILY restricted to weekdays). */
  byDay?: number[];
  /** Day of month (1..31, -1 = last day) for MONTHLY. */
  byMonthDay?: number;
}

/**
 * Parses an RRULE body.
 *
 * Args:
 *   text: e.g. "FREQ=WEEKLY;BYDAY=MO,FR".
 *
 * Returns:
 *   The rule, or null when it is not understood.
 */
export function parseRule(text: string): Rule | null {
  const parts = new Map(
    text
      .split(';')
      .map((p) => p.split('=') as [string, string])
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]),
  );
  const freq = parts.get('FREQ') as Freq | undefined;
  if (!freq || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  const interval = Math.max(1, Number(parts.get('INTERVAL') ?? 1) || 1);
  const rule: Rule = { freq, interval };
  const byDay = parts.get('BYDAY');
  if (byDay) {
    const days = byDay
      .split(',')
      .map((d) => WEEKDAY_CODES.indexOf(d as (typeof WEEKDAY_CODES)[number]))
      .filter((d) => d >= 0);
    if (days.length) rule.byDay = [...new Set(days)].sort((a, b) => a - b);
  }
  const byMonthDay = parts.get('BYMONTHDAY');
  if (byMonthDay) rule.byMonthDay = Number(byMonthDay);
  return rule;
}

/** Serialises a rule (inverse of {@link parseRule}). */
export function formatRule(rule: Rule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay?.length) parts.push(`BYDAY=${rule.byDay.map((d) => WEEKDAY_CODES[d]).join(',')}`);
  if (rule.byMonthDay !== undefined) parts.push(`BYMONTHDAY=${rule.byMonthDay}`);
  return parts.join(';');
}

/** Year, month (1-based) and day of a key. */
function ymd(day: DayKey): [number, number, number] {
  return day.split('-').map(Number) as [number, number, number];
}

/** Key of a date given by parts (month 1-based; overflow normalised). */
function key(y: number, m: number, d: number): DayKey {
  return dayKey(new Date(y, m - 1, d));
}

/** Days in a month (month 1-based). */
function monthLength(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

/** Day of month for a MONTHLY rule (clamped to the month, -1 = last). */
function monthDay(y: number, m: number, d: number): DayKey {
  const len = monthLength(y, m);
  return key(y, m, d < 0 ? len : Math.min(d, len));
}

/**
 * Next occurrence strictly after `after`, counting intervals from `anchor`.
 *
 * Args:
 *   rule: The rule.
 *   anchor: Start of the series (the current due date).
 *   after: Result must be later than this day.
 *
 * Returns:
 *   The next due day.
 */
export function nextOccurrence(rule: Rule, anchor: DayKey, after: DayKey): DayKey {
  const n = rule.interval;
  const start = after >= anchor ? addDays(after, 1) : anchor;
  if (rule.freq === 'DAILY') {
    if (rule.byDay?.length) {
      // "every weekday": the next allowed weekday (interval ignored).
      let d = start;
      while (!rule.byDay.includes(weekday(d))) d = addDays(d, 1);
      return d;
    }
    const gap = daysBetween(anchor, start);
    return addDays(anchor, Math.ceil(gap / n) * n);
  }
  if (rule.freq === 'WEEKLY') {
    const days = rule.byDay?.length ? rule.byDay : [weekday(anchor)];
    const anchorMonday = addDays(anchor, -weekday(anchor));
    // First week (in steps of the interval) that can contain the result.
    const weeks = Math.max(0, Math.floor(daysBetween(anchorMonday, start) / 7));
    let monday = addDays(anchorMonday, Math.floor(weeks / n) * n * 7);
    for (let i = 0; i < 1000; i++) {
      for (const wd of days) {
        const d = addDays(monday, wd);
        if (d >= start) return d;
      }
      monday = addDays(monday, 7 * n);
    }
    return start;
  }
  const [ay, am, ad] = ymd(anchor);
  if (rule.freq === 'MONTHLY') {
    const day = rule.byMonthDay ?? ad;
    for (let i = 0; i < 5000; i++) {
      const total = am - 1 + i * n;
      const d = monthDay(ay + Math.floor(total / 12), (total % 12) + 1, day);
      if (d >= start) return d;
    }
    return start;
  }
  for (let i = 0; i < 1000; i++) {
    const y = ay + i * n;
    const d = key(y, am, Math.min(ad, monthLength(y, am)));
    if (d >= start) return d;
  }
  return start;
}

/**
 * Next due day of a recurring task when it is completed.
 *
 * Todoist semantics: "every" continues the series after today (overdue
 * occurrences are skipped); "every!" counts from the completion day.
 *
 * Args:
 *   rule: The rule.
 *   due: Current due day.
 *   today: Completion day.
 *   fromCompletion: "every!" semantics.
 */
export function nextDue(rule: Rule, due: DayKey, today: DayKey, fromCompletion = false): DayKey {
  if (fromCompletion) return nextOccurrence(rule, today, today);
  return nextOccurrence(rule, due, due > today ? due : today);
}
