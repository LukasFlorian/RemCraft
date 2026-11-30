import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickadd';
import { nextDue, nextOccurrence, parseRule } from './recurrence';

// Monday 30 November 2026.
const today = '2026-11-30';
const ctx = {
  today,
  projects: ['Uni · TIK24', 'Privat', 'DHBW General'],
  sections: ['Datenbanksysteme 2'],
  labels: ['15-30 min', '1-2h', 'Next Up'],
};
const q = (s: string) => parseQuickAdd(s, ctx);

describe('quick add: single dates', () => {
  it.each([
    ['Mail schreiben heute', '2026-11-30'],
    ['Mail schreiben morgen', '2026-12-01'],
    ['Call mom tomorrow', '2026-12-01'],
    ['Abgabe übermorgen', '2026-12-02'],
    ['Report next friday', '2026-12-04'],
    ['Report friday', '2026-12-04'],
    ['Bericht Freitag', '2026-12-04'],
    ['Bericht am Fr', '2026-12-04'],
    ['Bericht nächsten Montag', '2026-12-07'],
    ['Plan next week', '2026-12-07'],
    ['Sport in 3 Tagen', '2026-12-03'],
    ['Sport in 2 weeks', '2026-12-14'],
    ['Geschenk 24.12.', '2026-12-24'],
    ['Steuer 31.5.2027', '2027-05-31'],
    ['Party 24. Dezember', '2026-12-24'],
    ['Party Dec 24', '2026-12-24'],
    ['Party 24 dec', '2026-12-24'],
    ['Altes Datum 3.1.', '2027-01-03'],
    ['ISO 2026-12-15', '2026-12-15'],
  ])('%s → %s', (input, date) => {
    expect(q(input).due?.date).toBe(date);
  });

  it('keeps ordinary words: "do", "so", "mi", "Morgenroutine"', () => {
    expect(q('Do homework').due).toBeUndefined();
    expect(q('Do homework').content).toBe('Do homework');
    expect(q('So wichtig').due).toBeUndefined();
    expect(q('Morgenroutine planen').due).toBeUndefined();
    expect(q('Wochenende planen').due).toBeUndefined();
  });

  it('reads times after dates and alone', () => {
    expect(q('Meeting morgen 14:30').due).toMatchObject({ date: '2026-12-01', time: '14:30' });
    expect(q('Meeting morgen um 9').due).toMatchObject({ date: '2026-12-01', time: '09:00' });
    expect(q('Meeting friday at 5pm').due).toMatchObject({ date: '2026-12-04', time: '17:00' });
    expect(q('Meeting um 14 Uhr').due).toMatchObject({ date: today, time: '14:00' });
    expect(q('Kapitel 3 lesen').due).toBeUndefined();
    expect(q('Kapitel 3 lesen').content).toBe('Kapitel 3 lesen');
  });

  it('can be switched off', () => {
    expect(parseQuickAdd('Mail morgen', { today, smartDates: false }).due).toBeUndefined();
  });
});

describe('quick add: recurring', () => {
  it.each([
    ['Karten every day', 'FREQ=DAILY', today],
    ['Karten täglich', 'FREQ=DAILY', today],
    ['Karten jeden Tag', 'FREQ=DAILY', today],
    ['Standup every weekday', 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR', today],
    ['Standup werktags', 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR', today],
    ['Sport jeden Mo, Mi und Fr', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', today],
    ['Sport every tue and thu', 'FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-01'],
    ['Blatt jeden Freitag', 'FREQ=WEEKLY;BYDAY=FR', '2026-12-04'],
    ['Review every other friday', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR', '2026-12-04'],
    ['Gießen alle 3 Tage', 'FREQ=DAILY;INTERVAL=3', today],
    ['Putzen alle 2 Wochen', 'FREQ=WEEKLY;INTERVAL=2', today],
    ['Miete jeden 1.', 'FREQ=MONTHLY;BYMONTHDAY=1', '2026-12-01'],
    ['Miete every 15th', 'FREQ=MONTHLY;BYMONTHDAY=15', '2026-12-15'],
    ['Abrechnung every last day', 'FREQ=MONTHLY;BYMONTHDAY=-1', today],
    ['Steuer jährlich', 'FREQ=YEARLY', today],
  ])('%s → %s from %s', (input, rrule, date) => {
    const r = q(input);
    expect(r.due?.rrule).toBe(rrule);
    expect(r.due?.date).toBe(date);
  });

  it('every! counts from completion and keeps the time', () => {
    const r = q('Haare schneiden every! 4 weeks at 10am');
    expect(r.due).toMatchObject({
      rrule: 'FREQ=WEEKLY;INTERVAL=4',
      fromCompletion: true,
      time: '10:00',
    });
    expect(r.content).toBe('Haare schneiden');
  });
});

describe('quick add: tokens', () => {
  it('reads priority, project, section, labels, deadline and duration', () => {
    const r = q(
      'Übungsblatt 5 jeden Freitag 14 Uhr p1 #Uni · TIK24 /Datenbanksysteme 2 @1-2h @Next Up {18.12.} for 90min',
    );
    expect(r.content).toBe('Übungsblatt 5');
    expect(r.due).toMatchObject({
      date: '2026-12-04',
      time: '14:00',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
    });
    expect(r.priority).toBe(1);
    expect(r.project).toBe('Uni · TIK24');
    expect(r.section).toBe('Datenbanksysteme 2');
    expect(r.labels).toEqual(['1-2h', 'Next Up']);
    expect(r.deadline).toBe('2026-12-18');
    expect(r.duration).toBe(90);
    expect(r.tokens.map((t) => t.kind)).toEqual([
      'date',
      'priority',
      'project',
      'section',
      'label',
      'label',
      'deadline',
      'duration',
    ]);
  });

  it('unknown names take one word; durations in hours', () => {
    const r = q('Lesen #Neu @wichtig für 1,5 h');
    expect(r.project).toBe('Neu');
    expect(r.labels).toEqual(['wichtig']);
    expect(r.duration).toBe(90);
    expect(r.content).toBe('Lesen');
  });

  it('does not treat a URL slash or e-mail @ as tokens', () => {
    const r = q('Read https://x.org/a mail a@b.de');
    expect(r.section).toBeUndefined();
    expect(r.labels).toEqual([]);
  });
});

describe('recurrence', () => {
  it('weekly on several days', () => {
    const rule = parseRule('FREQ=WEEKLY;BYDAY=MO,WE,FR')!;
    expect(nextOccurrence(rule, '2026-11-30', '2026-11-30')).toBe('2026-12-02');
    expect(nextOccurrence(rule, '2026-11-30', '2026-12-04')).toBe('2026-12-07');
  });
  it('every other week keeps the rhythm of the anchor', () => {
    const rule = parseRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=FR')!;
    expect(nextOccurrence(rule, '2026-12-04', '2026-12-04')).toBe('2026-12-18');
    expect(nextOccurrence(rule, '2026-12-04', '2026-12-10')).toBe('2026-12-18');
  });
  it('monthly clamps to short months', () => {
    const rule = parseRule('FREQ=MONTHLY;BYMONTHDAY=31')!;
    expect(nextOccurrence(rule, '2027-01-31', '2027-01-31')).toBe('2027-02-28');
    const last = parseRule('FREQ=MONTHLY;BYMONTHDAY=-1')!;
    expect(nextOccurrence(last, '2026-11-30', '2026-11-30')).toBe('2026-12-31');
  });
  it('completing an overdue task skips to after today; every! counts from today', () => {
    const daily = parseRule('FREQ=DAILY')!;
    expect(nextDue(daily, '2026-11-25', '2026-11-30')).toBe('2026-12-01');
    const every3 = parseRule('FREQ=DAILY;INTERVAL=3')!;
    expect(nextDue(every3, '2026-11-24', '2026-11-30')).toBe('2026-12-03');
    expect(nextDue(every3, '2026-11-24', '2026-11-30', true)).toBe('2026-12-03');
    const weekdays = parseRule('FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR')!;
    expect(nextDue(weekdays, '2026-12-04', '2026-12-04')).toBe('2026-12-07');
  });
});
