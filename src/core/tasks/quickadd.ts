/**
 * Quick add: turns one line like
 * "Übungsblatt 5 jeden Freitag 14 Uhr p1 #Uni /DBS @1-2h {18.12.} for 90min"
 * into a task - content, due date (with time and recurrence), priority,
 * project, section, labels, deadline and duration - in English and German,
 * after Todoist's quick add. The recognised parts are returned as tokens so
 * the input can highlight them.
 */
import { addDays, dayKey, weekday } from '../habits/days';
import type { DayKey } from '../habits/days';
import type { TaskDue, TaskPriority } from '../model/types';
import { formatRule, nextOccurrence } from './recurrence';
import type { Rule } from './recurrence';

/** Kind of a recognised part. */
export type TokenKind =
  'date' | 'priority' | 'project' | 'section' | 'label' | 'deadline' | 'duration';

/** A recognised part of the input (character range). */
export interface QuickToken {
  kind: TokenKind;
  start: number;
  end: number;
  text: string;
}

/** Names the parser can match (names may contain spaces). */
export interface QuickContext {
  today: DayKey;
  projects?: string[];
  sections?: string[];
  labels?: string[];
  /** Recognise dates in the text (Todoist "smart date recognition"). */
  smartDates?: boolean;
}

/** Result of parsing. */
export interface QuickTask {
  content: string;
  due?: TaskDue;
  priority?: TaskPriority;
  project?: string;
  section?: string;
  labels: string[];
  deadline?: string;
  duration?: number;
  tokens: QuickToken[];
}

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

/** Weekday words (Monday = 0), English and German, long and short. */
const WEEKDAYS: [RegExp, number][] = [
  [/^(mon(day)?|mo(ntag)?)$/, 0],
  [/^(tue(s(day)?)?|di(enstag)?)$/, 1],
  [/^(wed(nesday)?|mi(ttwoch)?)$/, 2],
  [/^(thu(rs(day)?)?|do(nnerstag)?)$/, 3],
  [/^(fri(day)?|fr(eitag)?)$/, 4],
  [/^(sat(urday)?|sa(mstag)?)$/, 5],
  [/^(sun(day)?|so(nntag)?)$/, 6],
];
const WEEKDAY_WORD =
  'monday|mon|montag|mo|tuesday|tues|tue|dienstag|di|wednesday|wed|mittwoch|mi|thursday|thurs|thu|donnerstag|do|friday|fri|freitag|fr|saturday|sat|samstag|sa|sunday|sun|sonntag|so';

/** Month words (January = 1). */
const MONTHS: [RegExp, number][] = [
  [/^(jan(uary|uar)?|jän(ner)?)$/, 1],
  [/^(feb(ruary|ruar)?)$/, 2],
  [/^(mar(ch)?|mär(z)?|maerz)$/, 3],
  [/^(apr(il)?)$/, 4],
  [/^(may|mai)$/, 5],
  [/^(jun(e|i)?)$/, 6],
  [/^(jul(y|i)?)$/, 7],
  [/^(aug(ust)?)$/, 8],
  [/^(sep(t(ember)?)?)$/, 9],
  [/^(oct(ober)?|okt(ober)?)$/, 10],
  [/^(nov(ember)?)$/, 11],
  [/^(dec(ember)?|dez(ember)?)$/, 12],
];
const MONTH_WORD =
  'january|januar|jan|jänner|jän|february|februar|feb|march|märz|maerz|mar|mär|april|apr|may|mai|june|juni|jun|july|juli|jul|august|aug|september|sept|sep|october|oktober|oct|okt|november|nov|december|dezember|dec|dez';

/** Weekday index of a word (or -1). */
function weekdayOf(word: string): number {
  return WEEKDAYS.find(([re]) => re.test(word))?.[1] ?? -1;
}

/** Month of a word (or 0). */
function monthOf(word: string): number {
  return MONTHS.find(([re]) => re.test(word.replace(/\.$/, '')))?.[1] ?? 0;
}

/** "two"/"zwei" … as numbers in "every two weeks". */
const NUMBER_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  other: 2,
  zweite: 2,
  zweiten: 2,
  zweites: 2,
  dritte: 3,
  dritten: 3,
};

/** A number from digits or a number word. */
function num(text: string | undefined): number {
  if (!text) return 1;
  return Number(text) || NUMBER_WORDS[text] || 1;
}

// ---------------------------------------------------------------------------
// Date expressions
// ---------------------------------------------------------------------------

/** A matched date expression. */
interface DateMatch {
  /** Length of the match in the lowercased input. */
  length: number;
  date?: DayKey;
  time?: string;
  rule?: Rule;
  fromCompletion?: boolean;
}

/** Day of an explicit date; dates in the past without a year mean next year. */
function explicitDate(today: DayKey, d: number, m: number, y?: number): DayKey | undefined {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return undefined;
  const year = y ? (y < 100 ? 2000 + y : y) : Number(today.slice(0, 4));
  let key = dayKey(new Date(year, m - 1, d));
  if (!y && key < today) key = dayKey(new Date(year + 1, m - 1, d));
  return key;
}

/** Next day with the given weekday, strictly after `from`. */
function nextWeekday(from: DayKey, wd: number): DayKey {
  let d = addDays(from, 1);
  while (weekday(d) !== wd) d = addDays(d, 1);
  return d;
}

/** Patterns tried at a word start; each returns a match or null. */
type Matcher = (rest: string, today: DayKey) => DateMatch | null;

/** Builds a matcher from a sticky regex. */
function m(
  re: RegExp,
  build: (g: RegExpExecArray, today: DayKey) => Omit<DateMatch, 'length'> | null,
): Matcher {
  const sticky = new RegExp(re.source, 'yu');
  return (rest, today) => {
    sticky.lastIndex = 0;
    const g = sticky.exec(rest);
    if (!g) return null;
    const r = build(g, today);
    return r ? { ...r, length: g[0].length } : null;
  };
}

const EVERY = '(every!?|each|jede[nrs]?!?|alle!?)';

/** Recurring and single date patterns (longest match wins). */
const DATE_MATCHERS: Matcher[] = [
  // --- recurring ---
  m(new RegExp(`(?:${EVERY}\\s+(?:day|tag)|daily|täglich)`), (g) => ({
    rule: { freq: 'DAILY', interval: 1 },
    fromCompletion: g[1]?.endsWith('!'),
  })),
  m(new RegExp(`(?:${EVERY}\\s+(?:weekday|workday|werktag)|werktags)`), (g) => ({
    rule: { freq: 'DAILY', interval: 1, byDay: [0, 1, 2, 3, 4] },
    fromCompletion: g[1]?.endsWith('!'),
  })),
  m(new RegExp(`${EVERY}\\s+(?:weekend|wochenende)`), (g) => ({
    rule: { freq: 'WEEKLY', interval: 1, byDay: [5, 6] },
    fromCompletion: g[1]!.endsWith('!'),
  })),
  m(
    new RegExp(
      `${EVERY}\\s+(\\d+|other|two|three|four|zwei|drei|vier|zweite[nr]?|dritte[nr]?)\\s*(days?|tage?n?|weeks?|wochen?|months?|monate?n?|years?|jahre?n?)`,
    ),
    (g) => {
      const unit = g[3]!;
      const freq: Rule['freq'] = /^(day|tag)/.test(unit)
        ? 'DAILY'
        : /^(week|woche)/.test(unit)
          ? 'WEEKLY'
          : /^(month|monat)/.test(unit)
            ? 'MONTHLY'
            : 'YEARLY';
      return { rule: { freq, interval: num(g[2]) }, fromCompletion: g[1]!.endsWith('!') };
    },
  ),
  m(new RegExp(`(?:${EVERY}\\s+(?:week|woche)|weekly|wöchentlich)`), (g) => ({
    rule: { freq: 'WEEKLY', interval: 1 },
    fromCompletion: g[1]?.endsWith('!'),
  })),
  m(new RegExp(`(?:${EVERY}\\s+(?:month|monat)|monthly|monatlich)`), (g) => ({
    rule: { freq: 'MONTHLY', interval: 1 },
    fromCompletion: g[1]?.endsWith('!'),
  })),
  m(new RegExp(`(?:${EVERY}\\s+(?:year|jahr)|yearly|annually|jährlich)`), (g) => ({
    rule: { freq: 'YEARLY', interval: 1 },
    fromCompletion: g[1]?.endsWith('!'),
  })),
  m(
    new RegExp(
      `${EVERY}\\s+(?:(other|zweite[nr]?)\\s+)?((?:${WEEKDAY_WORD})\\.?(?:\\s*(?:,|and|und|&)\\s*(?:${WEEKDAY_WORD})\\.?)*)(?![\\p{L}])`,
    ),
    (g) => {
      const days = g[3]!
        .split(/\s*(?:,|and|und|&)\s*/)
        .map((w) => weekdayOf(w.replace(/\.$/, '')))
        .filter((d) => d >= 0);
      if (!days.length) return null;
      return {
        rule: { freq: 'WEEKLY', interval: g[2] ? 2 : 1, byDay: [...new Set(days)].sort() },
        fromCompletion: g[1]!.endsWith('!'),
      };
    },
  ),
  m(
    new RegExp(`${EVERY}\\s+(?:last day|letzten tag)(?:\\s+(?:of the month|des monats|im monat))?`),
    (g) => ({
      rule: { freq: 'MONTHLY', interval: 1, byMonthDay: -1 },
      fromCompletion: g[1]!.endsWith('!'),
    }),
  ),
  m(new RegExp(`${EVERY}\\s+(\\d{1,2})(?:st|nd|rd|th|\\.)(?![\\d.])`), (g) => {
    const day = Number(g[2]);
    if (day < 1 || day > 31) return null;
    return {
      rule: { freq: 'MONTHLY', interval: 1, byMonthDay: day },
      fromCompletion: g[1]!.endsWith('!'),
    };
  }),
  // --- single days ---
  m(/(?:today|heute)/, (_, today) => ({ date: today })),
  m(/(?:tomorrow|morgen|tmr)/, (_, today) => ({ date: addDays(today, 1) })),
  m(/(?:day after tomorrow|übermorgen|uebermorgen)/, (_, today) => ({ date: addDays(today, 2) })),
  m(/(?:yesterday|gestern)/, (_, today) => ({ date: addDays(today, -1) })),
  m(/(?:next week|nächste woche|naechste woche)/, (_, today) => ({ date: nextWeekday(today, 0) })),
  m(/(?:this weekend|dieses wochenende|am wochenende)/, (_, today) => ({
    date: weekday(today) === 5 ? today : nextWeekday(today, 5),
  })),
  m(/(?:next month|nächsten monat|naechsten monat)/, (_, today) => {
    const [y, mo] = today.split('-').map(Number) as [number, number];
    return { date: dayKey(new Date(y, mo, 1)) };
  }),
  m(
    /in\s+(\d+|einem|einer|a|one|zwei|two|drei|three)\s*(days?|tage?n?|weeks?|wochen?|months?|monate?n?)/,
    (g, today) => {
      const n =
        g[1] === 'einem' || g[1] === 'einer' || g[1] === 'a' || g[1] === 'one' ? 1 : num(g[1]);
      const unit = g[2]!;
      if (/^(day|tag)/.test(unit)) return { date: addDays(today, n) };
      if (/^(week|woche)/.test(unit)) return { date: addDays(today, 7 * n) };
      const [y, mo, d] = today.split('-').map(Number) as [number, number, number];
      return { date: dayKey(new Date(y, mo - 1 + n, d)) };
    },
  ),
  // Weekday with a lead word ("next friday", "am Fr", "nächsten Mo") or with a dot ("Fr.").
  m(
    new RegExp(
      `(?:next|nächste[nmr]?|naechste[nmr]?|kommende[nmr]?|on|am|this|diese[nmr]?)\\s+(${WEEKDAY_WORD})\\.?(?![\\p{L}])`,
    ),
    (g, today) => {
      const wd = weekdayOf(g[1]!);
      return wd < 0 ? null : { date: nextWeekday(today, wd) };
    },
  ),
  // A bare weekday only as a full name ("friday", "Freitag") or abbreviated with a dot:
  // short forms like "do", "so", "mi" are ordinary words.
  m(
    /(monday|tuesday|wednesday|thursday|friday|saturday|sunday|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|(?:mon|tue|wed|thu|fri|sat|sun|mo|di|mi|do|fr|sa|so)\.)(?![\p{L}])/u,
    (g, today) => {
      const wd = weekdayOf(g[1]!.replace(/\.$/, ''));
      return wd < 0 ? null : { date: nextWeekday(today, wd) };
    },
  ),
  // ISO 2026-12-24
  m(/(\d{4})-(\d{1,2})-(\d{1,2})/, (g, today) => {
    const date = explicitDate(today, Number(g[3]), Number(g[2]), Number(g[1]));
    return date ? { date } : null;
  }),
  // German 24.12. / 24.12.2026 / 24.12
  m(/(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?!\d)/, (g, today) => {
    const date = explicitDate(today, Number(g[1]), Number(g[2]), g[3] ? Number(g[3]) : undefined);
    return date ? { date } : null;
  }),
  // 24. Dezember 2026 / 24 dec / 24th december
  m(
    new RegExp(
      `(?:am\\s+|on\\s+)?(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s*(${MONTH_WORD})\\.?(?:\\s+(\\d{4}))?(?![\\p{L}])`,
    ),
    (g, today) => {
      const date = explicitDate(
        today,
        Number(g[1]),
        monthOf(g[2]!),
        g[3] ? Number(g[3]) : undefined,
      );
      return date ? { date } : null;
    },
  ),
  // Dec 24 / December 24th 2026
  m(
    new RegExp(
      `(?:on\\s+)?(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?![\\d])`,
    ),
    (g, today) => {
      const date = explicitDate(
        today,
        Number(g[2]),
        monthOf(g[1]!),
        g[3] ? Number(g[3]) : undefined,
      );
      return date ? { date } : null;
    },
  ),
];

/** Time after a date ("14:30", "um 9", "at 5pm", "14 Uhr"). */
const TIME_RE = /\s*(?:(?:at|um|ab)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|uhr)?(?![\p{L}\d:.])/uy;

/**
 * Reads a time at the start of `rest`; without "at/um", a colon or a unit
 * plain numbers are not times.
 */
function matchTime(rest: string): { time: string; length: number } | null {
  TIME_RE.lastIndex = 0;
  const g = TIME_RE.exec(rest);
  if (!g) return null;
  const explicit = /(?:at|um|ab)\s/.test(g[0]) || g[2] !== undefined || g[3] !== undefined;
  if (!explicit) return null;
  let h = Number(g[1]);
  const min = Number(g[2] ?? 0);
  if (g[3] === 'pm' && h < 12) h += 12;
  if (g[3] === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return {
    time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    length: g[0].length,
  };
}

/**
 * Longest date expression at `pos` (a word start), with an optional time.
 *
 * Args:
 *   lower: Lowercased input.
 *   pos: Start index.
 *   today: Today.
 */
function matchDate(lower: string, pos: number, today: DayKey): DateMatch | null {
  const rest = lower.slice(pos);
  let best: DateMatch | null = null;
  for (const matcher of DATE_MATCHERS) {
    const r = matcher(rest, today);
    if (!r) continue;
    // Must end at a word boundary.
    const next = rest[r.length];
    if (next && /[\p{L}\d]/u.test(next)) continue;
    if (!best || r.length > best.length) best = r;
  }
  if (best) {
    const t = matchTime(rest.slice(best.length));
    if (t) best = { ...best, time: t.time, length: best.length + t.length };
    return best;
  }
  // A time alone ("um 14 Uhr", "at 9am") means today.
  const t = matchTime(rest);
  if (t && /^\s*(at|um|ab)\s/.test(rest)) return { date: today, time: t.time, length: t.length };
  if (t && /(am|pm|uhr)/.test(rest.slice(0, t.length)))
    return { date: today, time: t.time, length: t.length };
  return null;
}

/** Turns a date match into a due date. */
function dueOf(dm: DateMatch, text: string, today: DayKey): TaskDue {
  if (dm.rule) {
    const rule = dm.rule;
    // First occurrence: today if it fits the rule, else the next one.
    const first = nextOccurrence(rule, today, addDays(today, -1));
    return {
      date: first,
      ...(dm.time ? { time: dm.time } : {}),
      text: text.trim(),
      rrule: formatRule(rule),
      ...(dm.fromCompletion ? { fromCompletion: true } : {}),
    };
  }
  return { date: dm.date ?? today, ...(dm.time ? { time: dm.time } : {}), text: text.trim() };
}

// ---------------------------------------------------------------------------
// Names (#project, /section, @label)
// ---------------------------------------------------------------------------

/**
 * Name after a sigil: the longest known name that fits, else one word.
 *
 * Args:
 *   input: Original input.
 *   pos: Index after the sigil.
 *   known: Known names.
 */
function matchName(
  input: string,
  pos: number,
  known: string[] = [],
): { name: string; length: number } | null {
  const rest = input.slice(pos);
  const lower = rest.toLowerCase();
  const hit = [...known]
    .sort((a, b) => b.length - a.length)
    .find((n) => lower.startsWith(n.toLowerCase()) && !/[\p{L}\d]/u.test(rest[n.length] ?? ' '));
  if (hit) return { name: hit, length: hit.length };
  const word = /^[^\s#@/{}]+/.exec(rest)?.[0];
  return word ? { name: word, length: word.length } : null;
}

/** Duration "for 45min", "für 1,5 h", "for 2 hours". */
const DURATION_RE =
  /(?:for|für)\s+(\d+(?:[.,]\d+)?)\s*(min(?:utes?|uten)?|m|h|hrs?|hours?|std\.?|stunden?)(?![\p{L}])/uy;

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parses a quick add line.
 *
 * Args:
 *   input: What the user typed.
 *   ctx: Today and known names.
 *
 * Returns:
 *   The task fields and the recognised tokens (in input order).
 */
export function parseQuickAdd(input: string, ctx: QuickContext): QuickTask {
  const lower = input.toLowerCase();
  const tokens: QuickToken[] = [];
  const out: QuickTask = { content: '', labels: [], tokens };
  const smart = ctx.smartDates !== false;
  let i = 0;
  while (i < input.length) {
    const prev = i === 0 ? ' ' : input[i - 1]!;
    const atWordStart = /\s/.test(prev);
    if (!atWordStart) {
      i++;
      continue;
    }
    const ch = input[i]!;
    const add = (kind: TokenKind, length: number): void => {
      tokens.push({ kind, start: i, end: i + length, text: input.slice(i, i + length) });
      i += length;
    };
    // Priority p1–p4.
    const prio = /^p([1-4])(?![\p{L}\d])/u.exec(lower.slice(i));
    if (prio) {
      out.priority = Number(prio[1]) as TaskPriority;
      add('priority', 2);
      continue;
    }
    if (ch === '#' || ch === '@' || (ch === '/' && i > 0)) {
      const known = ch === '#' ? ctx.projects : ch === '@' ? ctx.labels : ctx.sections;
      const name = matchName(input, i + 1, known);
      if (name) {
        if (ch === '#') out.project = name.name;
        else if (ch === '@') out.labels.push(name.name);
        else out.section = name.name;
        add(ch === '#' ? 'project' : ch === '@' ? 'label' : 'section', name.length + 1);
        continue;
      }
    }
    // Deadline {date}.
    if (ch === '{') {
      const close = input.indexOf('}', i);
      if (close > i) {
        const inner = lower.slice(i + 1, close).trim();
        const dm = matchDate(inner, 0, ctx.today);
        if (dm?.date || dm?.rule) {
          out.deadline = dm.date ?? dueOf(dm, inner, ctx.today).date;
          add('deadline', close - i + 1);
          continue;
        }
      }
    }
    DURATION_RE.lastIndex = 0;
    const dur = DURATION_RE.exec(lower.slice(i));
    if (dur) {
      const value = Number(dur[1]!.replace(',', '.'));
      out.duration = Math.round(/^m/.test(dur[2]!) ? value : value * 60);
      add('duration', dur[0].length);
      continue;
    }
    if (smart && !out.due) {
      const dm = matchDate(lower, i, ctx.today);
      if (dm) {
        out.due = dueOf(dm, input.slice(i, i + dm.length), ctx.today);
        add('date', dm.length);
        continue;
      }
    }
    i++;
  }
  // Content: the input without the tokens.
  let content = '';
  let last = 0;
  for (const tk of tokens) {
    content += input.slice(last, tk.start);
    last = tk.end;
  }
  content += input.slice(last);
  out.content = content.replace(/\s+/g, ' ').trim();
  return out;
}
