/**
 * The agenda above the tasks of Today: what the other apps ask of the day.
 * Blocks (order and visibility configurable, like the sidebar):
 *
 * - summary: focus minutes, cards, completed tasks and habits of today;
 * - study: one entry per course from the real flashcard queue (practice or
 *   focus on it), done when the course has no cards left;
 * - habits: today's habits, tick them off here;
 * - exams: exams of the next two weeks.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  ListChecks,
  Pencil,
  Repeat2,
  Target,
} from 'lucide-react';
import { dayKey, daysBetween } from '@core/habits/days';
import { orderedItems } from '@core/tasks/tasks';
import { selectTaskSettings } from '@data/services/tasks';
import {
  selectCardGoal,
  selectDaySummary,
  selectExamsAhead,
  selectHabitsToday,
  selectStudyToday,
} from '@data/services/today';
import { useApp, useNow, useSelector } from '../app/context';
import { feature } from '../app/channel';
import { ProgressBar } from '../components/Controls';
import { unlockAudio } from '../focus/alarm';
import { CheckButton, HabitBadge, useHabitData } from '../habits/common';
import type { AgendaHabit } from '@data/services/today';
import { CustomiseList } from './TaskItem';
import { dayHeading, formatMinutes } from './common';
import { t, tn } from '@core/i18n';

/** Ids of the agenda blocks in their default order. */
export const AGENDA_DEFAULT = ['summary', 'study', 'habits', 'exams'] as const;

/** Name of an agenda block. */
function blockLabel(id: string): string {
  switch (id) {
    case 'summary':
      return t('Day summary');
    case 'study':
      return t('Study (flashcards)');
    case 'habits':
      return t('Habits');
    default:
      return t('Exams');
  }
}

/** Whether a block's app is available. */
function available(id: string): boolean {
  return id !== 'habits' || feature('habits');
}

/** The agenda (renders the visible blocks in the user's order). */
export function TodayAgenda(): ReactNode {
  const app = useApp();
  const own = useSelector((s) => selectTaskSettings(s).agenda);
  const [customising, setCustomising] = useState(false);
  const blocks = orderedItems(AGENDA_DEFAULT, own).filter((b) => !b.hidden && available(b.id));
  return (
    <div className="agenda" data-testid="today-agenda">
      {blocks.map(({ id }) => {
        switch (id) {
          case 'summary':
            return <SummaryBlock key={id} />;
          case 'study':
            return <StudyBlock key={id} />;
          case 'habits':
            return <HabitsBlock key={id} />;
          default:
            return <ExamsBlock key={id} />;
        }
      })}
      <button
        className="btn btn-sm btn-ghost agenda-customise"
        onClick={() => setCustomising(true)}
      >
        <Pencil size={13} /> {t('Customise agenda')}
      </button>
      {customising && (
        <CustomiseList
          title={t('Customise the agenda')}
          hint={t('Blocks above the tasks of Today. Hide what you do not need.')}
          defaults={AGENDA_DEFAULT.filter(available)}
          own={own}
          label={blockLabel}
          onChange={(agenda) => app.tasks.updateSettings({ agenda })}
          onClose={() => setCustomising(false)}
        />
      )}
    </div>
  );
}

/** Focus, cards, tasks and habits of today as small tiles. */
function SummaryBlock(): ReactNode {
  const now = useNow(60_000);
  const today = dayKey(now);
  const sum = useSelector((s) => selectDaySummary(s, today));
  const goal = useSelector((s) => selectCardGoal(s, now));
  const tiles: { icon: ReactNode; label: string; value: string; progress?: number }[] = [
    {
      icon: <Layers size={15} />,
      label: t('Cards'),
      value: `${goal.done} / ${goal.target}`,
      progress: goal.target ? goal.done / goal.target : 1,
    },
    {
      icon: <ListChecks size={15} />,
      label: t('Tasks done'),
      value: String(sum.tasksDone),
    },
  ];
  if (feature('focus'))
    tiles.unshift({
      icon: <Target size={15} />,
      label: t('Focus'),
      value: sum.focusGoal
        ? `${formatMinutes(sum.focusMinutes)} / ${formatMinutes(sum.focusGoal)}`
        : formatMinutes(sum.focusMinutes),
      progress: sum.focusGoal ? sum.focusMinutes / sum.focusGoal : undefined,
    });
  if (feature('habits') && sum.habitsTotal > 0)
    tiles.push({
      icon: <Repeat2 size={15} />,
      label: t('Habits'),
      value: `${sum.habitsDone} / ${sum.habitsTotal}`,
      progress: sum.habitsDone / sum.habitsTotal,
    });
  return (
    <div className="agenda-summary">
      {tiles.map((x) => (
        <div key={x.label} className="agenda-tile">
          <div className="agenda-tile-label faint">
            {x.icon} {x.label}
          </div>
          <strong>{x.value}</strong>
          {x.progress !== undefined && <ProgressBar value={Math.min(1, x.progress)} />}
        </div>
      ))}
    </div>
  );
}

/** One entry per course with cards due today. */
function StudyBlock(): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const now = useNow(60_000);
  const study = useSelector((s) => selectStudyToday(s, now));
  const goal = useSelector((s) => selectCardGoal(s, now));
  const timer = useSelector((s) => s.getRecord('focusTimers', 'current'));
  return (
    <section className="agenda-block">
      <h3 className="tasks-group-title">
        <BookOpen size={15} /> <span>{t('Study')}</span>
        <span className="faint">{study.length || ''}</span>
      </h3>
      {study.length === 0 ? (
        <p className="agenda-empty faint">
          <CheckCircle2 size={14} />{' '}
          {goal.target > 0 ? t('All cards for today are done.') : t('No cards due today.')}
        </p>
      ) : (
        study.map((s) => (
          <div key={s.key} className="agenda-row" data-testid="agenda-study">
            <button
              className="agenda-main"
              onClick={() => navigate(`/practice?scope=${s.key}&mode=srs`)}
              title={t('Practice now')}
            >
              <Layers size={15} className="agenda-icon" />
              <span className="ellipsis">{s.course}</span>
              <span className="faint agenda-meta">
                {tn('{n} card', '{n} cards', s.reviews + s.newCards)} · ~
                {formatMinutes(Math.max(1, s.minutes))}
                {s.exams.length > 0 && ` · ${t('Exam: {name}', { name: s.exams.join(', ') })}`}
              </span>
            </button>
            {feature('focus') && (
              <button
                className={`icon-btn${timer?.remId === s.key ? ' active' : ''}`}
                title={t('Focus on it')}
                aria-label={t('Focus on {name}', { name: s.course })}
                onClick={() => {
                  unlockAudio();
                  if (timer) app.focus.updateTimer({ remId: s.key, note: s.course });
                  else app.focus.start({ remId: s.key, note: s.course });
                }}
              >
                <Target size={15} />
              </button>
            )}
          </div>
        ))
      )}
    </section>
  );
}

/** One habit with its check button. */
function HabitRow({ item }: { item: AgendaHabit }): ReactNode {
  const navigate = useNavigate();
  const data = useHabitData(item.habit);
  const today = dayKey(Date.now());
  return (
    <div className={`agenda-row${item.done ? ' done' : ''}`} data-testid="agenda-habit">
      <button className="agenda-main" onClick={() => navigate(`/habits/${item.habit.id}`)}>
        <HabitBadge habit={item.habit} size={22} />
        <span className="ellipsis">{item.habit.name}</span>
        {item.periodReached && <span className="faint agenda-meta">{t('goal reached')}</span>}
      </button>
      <CheckButton data={data} day={today} size={28} />
    </div>
  );
}

/** Today's habits. */
function HabitsBlock(): ReactNode {
  const today = dayKey(useNow(60_000));
  const habits = useSelector((s) => selectHabitsToday(s, today));
  if (habits.length === 0) return null;
  const done = habits.filter((h) => h.done).length;
  return (
    <section className="agenda-block">
      <h3 className="tasks-group-title">
        <Repeat2 size={15} /> <span>{t('Habits')}</span>
        <span className="faint">
          {done}/{habits.length}
        </span>
      </h3>
      {habits.map((h) => (
        <HabitRow key={h.habit.id} item={h} />
      ))}
    </section>
  );
}

/** Exams of the next 14 days. */
function ExamsBlock(): ReactNode {
  const navigate = useNavigate();
  const today = dayKey(useNow(60_000));
  const ahead = useSelector((s) => selectExamsAhead(s, today, 14));
  if (ahead.size === 0) return null;
  const entries = [...ahead.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  return (
    <section className="agenda-block">
      <h3 className="tasks-group-title">
        <GraduationCap size={15} /> <span>{t('Exams')}</span>
      </h3>
      {entries.flatMap(([day, exams]) =>
        exams.map((e) => (
          <div key={e.id} className="agenda-row">
            <button className="agenda-main" onClick={() => navigate(`/flashcards/exams/${e.id}`)}>
              <GraduationCap size={15} className="agenda-icon" />
              <span className="ellipsis">{e.name}</span>
              <span className={`faint agenda-meta${day === today ? ' overdue' : ''}`}>
                {dayHeading(day, today)}
                {day !== today && ` · ${tn('in {n} day', 'in {n} days', daysBetween(today, day))}`}
              </span>
            </button>
          </div>
        )),
      )}
    </section>
  );
}
