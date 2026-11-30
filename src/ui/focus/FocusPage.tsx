/**
 * Focus timer (`#/focus`, after FocusKit): Pomodoro routines with breaks,
 * ±5 minutes, alarm, categories and "lights down" (timer tab), every session
 * by day (`#/focus/timeline`) and statistics for week, month, year or all
 * time (`#/focus/stats`).
 */
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import {
  ListTodo,
  BellOff,
  ChevronLeft,
  ChevronRight,
  Coffee,
  FileText,
  Moon,
  Pencil,
  Pause,
  Play,
  Plus,
  Settings2,
  SkipForward,
  Square,
  Timer as TimerIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  allRoutines,
  cycleMinutes,
  focusStats,
  focusStreaks,
  formatDuration,
  isRunning,
  progress,
  rangeBounds,
  secondsPerDay,
  shiftAnchor,
} from '@core/focus/focus';
import type { FocusRange } from '@core/focus/focus';
import { dayKey } from '@core/habits/days';
import type { FocusCategory, FocusPhase, FocusRoutine, FocusSession } from '@core/model/types';
import {
  selectFocusCategories,
  selectFocusSessions,
  selectFocusSettings,
  selectRoutine,
} from '@data/services/focus';
import { toPlainText } from '@core/richtext/ops';
import { useApp, useSelector } from '../app/context';
import { BarChart, StatTile } from '../components/Charts';
import { ProgressBar } from '../components/Controls';
import { useHotkeys } from '../hooks/useHotkeys';
import { useLocalState } from '../hooks/useLocalState';
import { requestNotifications, unlockAudio } from './alarm';
import { FocusSettingsDialog } from './FocusSettings';
import { FocusTaskChip, FocusTaskSelect } from './FocusTask';
import { clockText, phaseName, silence, useClock, useFocusTimer, useRinging } from './useFocus';
import { locale, t, tn } from '@core/i18n';

/** Tabs of the page. */
type Tab = 'timer' | 'timeline' | 'stats';

/** The focus page. */
export function FocusPage(): ReactNode {
  const location = useLocation();
  const tab: Tab = location.pathname.endsWith('/timeline')
    ? 'timeline'
    : location.pathname.endsWith('/stats')
      ? 'stats'
      : 'timer';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const tabs: { id: Tab; to: string; label: string }[] = [
    { id: 'timer', to: '/focus', label: t('Timer') },
    { id: 'timeline', to: '/focus/timeline', label: t('Timeline') },
    { id: 'stats', to: '/focus/stats', label: t('Statistics') },
  ];
  return (
    <div className="main-scroll">
      <div className="page focus-page">
        <div className="page-header">
          <h1>{t('Focus')}</h1>
          <span className="spacer" />
          <button
            className="icon-btn"
            title={t('Focus settings')}
            aria-label={t('Focus settings')}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={18} />
          </button>
        </div>
        <nav className="tabs" style={{ marginBottom: 22 }}>
          {tabs.map((x) => (
            <NavLink
              key={x.id}
              to={x.to}
              end
              className={() => `tab${tab === x.id ? ' active' : ''}`}
            >
              {x.label}
            </NavLink>
          ))}
        </nav>
        {tab === 'timer' && <TimerTab />}
        {tab === 'timeline' && <TimelineTab />}
        {tab === 'stats' && <StatsTab />}
        {settingsOpen && <FocusSettingsDialog onClose={() => setSettingsOpen(false)} />}
      </div>
    </div>
  );
}

/** "25/5/15 min · 4 focus sessions". */
function routineSummary(r: FocusRoutine): string {
  return t('{focus}/{short}/{long} min · {rounds} focus sessions', {
    focus: r.focus,
    short: r.short,
    long: r.long,
    rounds: r.rounds,
  });
}

/** Colour of a phase. */
export function phaseColor(phase: FocusPhase, category?: FocusCategory): string {
  if (phase !== 'focus') return 'var(--success)';
  return category?.color ?? 'var(--accent)';
}

// ---------------------------------------------------------------------------
// Timer
// ---------------------------------------------------------------------------

/** Clock, routine picker, controls and today's numbers. */
function TimerTab(): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const timer = useFocusTimer();
  const settings = useSelector((s) => selectFocusSettings(s));
  const selected = useSelector((s) => selectRoutine(s));
  const categories = useSelector((s) => selectFocusCategories(s));
  const sessions = useSelector((s) => selectFocusSessions(s));
  const ringing = useRinging();
  const running = Boolean(timer && isRunning(timer));
  const now = useClock(Boolean(timer), 250);
  const routine = timer?.routine ?? selected;
  const routines = allRoutines(settings.routines);
  const [stopwatch, setStopwatch] = useLocalState('focus.stopwatch', false);
  const [draftNote, setDraftNote] = useState('');
  const [draftTask, setDraftTask] = useState<string | undefined>(undefined);
  const [draftCategory, setDraftCategory] = useState<string | undefined>(
    settings.defaultCategoryId,
  );
  const categoryId = timer ? timer.categoryId : draftCategory;
  const category = categories.find((c) => c.id === categoryId);
  const linked = useSelector((s) => (timer?.remId ? s.get(timer.remId) : undefined));

  // Lights down: dim everything around the clock while a focus block runs
  // and the pointer rests; any movement lifts it.
  const [idle, setIdle] = useState(false);
  const dim = settings.lightsDown && running && timer?.phase === 'focus' && idle;
  useEffect(() => {
    if (!settings.lightsDown || !running) return setIdle(false);
    let id = window.setTimeout(() => setIdle(true), 4000);
    const wake = (): void => {
      setIdle(false);
      window.clearTimeout(id);
      id = window.setTimeout(() => setIdle(true), 4000);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [settings.lightsDown, running]);

  const start = (): void => {
    unlockAudio();
    if (settings.notify) requestNotifications();
    app.focus.start({
      mode: stopwatch ? 'stopwatch' : 'pomodoro',
      categoryId: draftCategory,
      note: draftNote.trim() || undefined,
      taskId: draftTask,
    });
    setDraftNote('');
    setDraftTask(undefined);
  };
  const toggle = (): void => {
    silence();
    unlockAudio();
    if (timer) app.focus.toggle();
    else start();
  };

  useHotkeys({
    ' ': (e) => {
      e.preventDefault();
      toggle();
    },
    arrowup: (e) => {
      e.preventDefault();
      app.focus.adjust(5);
    },
    arrowdown: (e) => {
      e.preventDefault();
      app.focus.adjust(-5);
    },
    n: () => timer && app.focus.skip(),
  });

  const today = dayKey(now);
  const perDay = useMemo(() => secondsPerDay(sessions), [sessions]);
  const todaySeconds = perDay.get(today) ?? 0;
  const todayBlocks = sessions.filter(
    (s) => s.phase === 'focus' && dayKey(s.start) === today,
  ).length;
  const streak = focusStreaks(perDay, today);
  const goal = settings.dailyGoalMinutes;
  const p = timer ? progress(timer, now) : 0;
  const color = phaseColor(timer?.phase ?? 'focus', category);
  const isStopwatch = timer ? timer.mode === 'stopwatch' : stopwatch;

  return (
    <div className={`focus-timer-tab${dim ? ' lights-down' : ''}`}>
      <div className="focus-routines" role="radiogroup" aria-label={t('Routine')}>
        {routines.map((r) => (
          <button
            key={r.id}
            role="radio"
            aria-checked={!isStopwatch && routine.id === r.id}
            className={`focus-chip${!isStopwatch && routine.id === r.id ? ' active' : ''}`}
            disabled={Boolean(timer)}
            title={routineSummary(r)}
            onClick={() => {
              setStopwatch(false);
              app.focus.updateSettings({ routineId: r.id });
            }}
          >
            {r.name}
          </button>
        ))}
        <button
          role="radio"
          aria-checked={isStopwatch}
          className={`focus-chip${isStopwatch ? ' active' : ''}`}
          disabled={Boolean(timer)}
          title={t('Counts up until you stop')}
          onClick={() => setStopwatch(true)}
        >
          <TimerIcon size={13} /> {t('Stopwatch')}
        </button>
      </div>

      <div className="focus-stage">
        <div className="focus-clock-row">
          <button
            className="btn btn-ghost focus-adjust"
            disabled={!timer || isStopwatch || timer.waiting}
            onClick={() => app.focus.adjust(-5)}
            title={t('5 minutes less (↓)')}
          >
            −5
          </button>
          <div className="focus-clock" style={{ ['--focus-color' as string]: color }}>
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle className="focus-ring-bg" cx="50" cy="50" r="46" />
              <circle
                className="focus-ring"
                cx="50"
                cy="50"
                r="46"
                pathLength={100}
                strokeDasharray={`${(1 - p) * 100} 100`}
              />
            </svg>
            <div className="focus-clock-text">
              <div className="focus-phase">
                {timer?.phase && timer.phase !== 'focus' && <Coffee size={14} />}
                {phaseName(timer?.phase ?? 'focus')}
              </div>
              <div className="focus-time" data-testid="focus-time">
                {timer
                  ? clockText(timer, now)
                  : isStopwatch
                    ? '00:00'
                    : clockText(
                        { ...dummyTimer, durationMs: routine.focus * 60_000, waiting: true },
                        now,
                      )}
              </div>
              {!isStopwatch && (
                <div className="focus-round faint">
                  {t('Session {n} of {total}', {
                    n: timer?.round ?? 1,
                    total: routine.rounds,
                  })}
                </div>
              )}
            </div>
          </div>
          <button
            className="btn btn-ghost focus-adjust"
            disabled={!timer || isStopwatch || timer.waiting}
            onClick={() => app.focus.adjust(5)}
            title={t('5 minutes more (↑)')}
          >
            +5
          </button>
        </div>

        {!isStopwatch && (
          <div className="focus-dots" aria-hidden>
            {Array.from({ length: routine.rounds }, (_, i) => {
              const r = i + 1;
              const done = timer
                ? r < timer.round || (r === timer.round && timer.phase !== 'focus')
                : false;
              return (
                <span
                  key={i}
                  className={`focus-dot${done ? ' done' : ''}${timer?.round === r && timer.phase === 'focus' ? ' current' : ''}`}
                />
              );
            })}
          </div>
        )}

        <div className="focus-controls">
          {ringing && (
            <button className="btn btn-danger" onClick={silence}>
              <BellOff size={16} /> {t('Stop alarm')}
            </button>
          )}
          <button className="btn btn-primary focus-main-btn" onClick={toggle}>
            {!timer ? (
              <>
                <Play size={16} /> {t('Start')}
              </>
            ) : timer.waiting ? (
              <>
                <Play size={16} /> {timer.phase === 'focus' ? t('Start focus') : t('Start break')}
              </>
            ) : running ? (
              <>
                <Pause size={16} /> {t('Pause')}
              </>
            ) : (
              <>
                <Play size={16} /> {t('Resume')}
              </>
            )}
          </button>
          {timer && !isStopwatch && (
            <button
              className="btn"
              onClick={() => (silence(), app.focus.skip())}
              title={t('Skip (N)')}
            >
              <SkipForward size={16} /> {t('Skip')}
            </button>
          )}
          {timer && (
            <button className="btn" onClick={() => (silence(), app.focus.stop())}>
              <Square size={14} /> {t('Stop')}
            </button>
          )}
          <button
            className={`icon-btn${settings.lightsDown ? ' active' : ''}`}
            title={t('Lights down: dim everything around the timer during focus')}
            aria-label={t('Lights down')}
            aria-pressed={settings.lightsDown}
            onClick={() => app.focus.updateSettings({ lightsDown: !settings.lightsDown })}
          >
            <Moon size={17} />
          </button>
        </div>

        <div className="focus-what">
          <input
            className="input"
            placeholder={t('What are you working on?')}
            value={timer ? (timer.note ?? '') : draftNote}
            onChange={(e) =>
              timer ? app.focus.updateTimer({ note: e.target.value }) : setDraftNote(e.target.value)
            }
            onKeyDown={(e) => e.stopPropagation()}
          />
          <select
            className="input"
            aria-label={t('Category')}
            value={categoryId ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '__new') {
                const name = window.prompt(t('Name of the new category'));
                if (!name?.trim()) return;
                const c = app.focus.createCategory(name);
                return timer ? app.focus.updateTimer({ categoryId: c.id }) : setDraftCategory(c.id);
              }
              if (timer) app.focus.updateTimer({ categoryId: v || undefined });
              else setDraftCategory(v || undefined);
            }}
          >
            <option value="">{t('No category')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__new">{t('New category…')}</option>
          </select>
          {!timer?.taskId && (
            <FocusTaskSelect
              value={timer ? timer.taskId : draftTask}
              onChange={(taskId, content) => {
                if (timer) app.focus.updateTimer({ taskId, ...(content ? { note: content } : {}) });
                else {
                  setDraftTask(taskId);
                  if (content) setDraftNote(content);
                }
              }}
            />
          )}
        </div>
        {timer?.taskId && <FocusTaskChip taskId={timer.taskId} />}
        {linked && (
          <div className="focus-linked">
            <button className="btn btn-sm btn-ghost" onClick={() => navigate(`/rem/${linked.id}`)}>
              <FileText size={14} /> {toPlainText(linked.text) || t('Untitled')}
            </button>
            <button
              className="icon-btn"
              aria-label={t('Remove link')}
              onClick={() => app.focus.updateTimer({ remId: undefined })}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="focus-facts">
        <div className="card">
          <div className="faint">{t('Focus block')}</div>
          <strong>{isStopwatch ? '∞' : `${routine.focus} min`}</strong>
        </div>
        <div className="card">
          <div className="faint">{t('Break rhythm')}</div>
          <strong>{isStopwatch ? '–' : `${routine.short} / ${routine.long} min`}</strong>
        </div>
        <div className="card">
          <div className="faint">{t('Whole cycle')}</div>
          <strong>{isStopwatch ? '–' : formatDuration(cycleMinutes(routine) * 60)}</strong>
        </div>
      </div>

      <div className="stat-grid focus-today">
        <StatTile
          label={t('Focus today')}
          value={formatDuration(todaySeconds)}
          hint={goal > 0 ? <ProgressBar value={todaySeconds / (goal * 60)} /> : undefined}
        />
        <StatTile label={t('Sessions today')} value={todayBlocks} />
        <StatTile
          label={t('Streak')}
          value={tn('{n} day', '{n} days', streak.current)}
          hint={t('Longest: {n}', { n: streak.longest })}
        />
        {goal > 0 && (
          <StatTile
            label={t('Daily goal')}
            value={formatDuration(goal * 60)}
            hint={
              todaySeconds >= goal * 60
                ? t('Reached 🎉')
                : t('{time} to go', { time: formatDuration(goal * 60 - todaySeconds) })
            }
          />
        )}
      </div>
      <p className="faint focus-keys">{t('Space: start / pause · ↑ ↓: ±5 minutes · N: skip')}</p>
    </div>
  );
}

/** A timer shape used to format the idle clock. */
const dummyTimer = {
  id: '',
  runId: '',
  mode: 'pomodoro' as const,
  routine: { id: '', name: '', focus: 25, short: 5, long: 15, rounds: 4 },
  phase: 'focus' as const,
  round: 1,
  step: 0,
  durationMs: 0,
  phaseStart: 0,
  elapsedMs: 0,
  updatedAt: 0,
};

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

/** Cards reviewed between two times (from the review logs). */
function useReviewTimes(): number[] {
  return useSelector((s) =>
    s.memo('reviewTimes', [s.collectionVersion('logs')], () =>
      [...s.all('logs')].map((l) => l.reviewedAt).sort((a, b) => a - b),
    ),
  );
}

/** Number of sorted times within [from, to]. */
function countBetween(times: number[], from: number, to: number): number {
  const lower = (x: number): number => {
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return lower(to + 1) - lower(from);
}

/** All sessions by day, with filters, editing and manual entries. */
function TimelineTab(): ReactNode {
  const app = useApp();
  const sessions = useSelector((s) => selectFocusSessions(s));
  const categories = useSelector((s) => selectFocusCategories(s, true));
  const reviews = useReviewTimes();
  const [cat, setCat] = useLocalState<string>('focus.timeline.category', '*');
  const [kind, setKind] = useLocalState<'focus' | 'all'>('focus.timeline.kind', 'focus');
  const [limit, setLimit] = useState(60);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const list = sessions.filter(
    (s) => (kind === 'all' || s.phase === 'focus') && (cat === '*' || (s.categoryId ?? '') === cat),
  );
  const days: { day: string; items: FocusSession[] }[] = [];
  for (const s of list.slice(0, limit)) {
    const d = dayKey(s.start);
    if (days[days.length - 1]?.day !== d) days.push({ day: d, items: [] });
    days[days.length - 1]!.items.push(s);
  }
  const byId = new Map(categories.map((c) => [c.id, c]));
  const time = (ts: number): string =>
    new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row focus-filters">
        <select
          className="input"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          aria-label={t('Category')}
        >
          <option value="*">{t('All categories')}</option>
          <option value="">{t('No category')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="segmented">
          <button className={kind === 'focus' ? 'active' : ''} onClick={() => setKind('focus')}>
            {t('Focus')}
          </button>
          <button className={kind === 'all' ? 'active' : ''} onClick={() => setKind('all')}>
            {t('With breaks')}
          </button>
        </div>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => setAdding(true)}>
          <Plus size={14} /> {t('Add session')}
        </button>
      </div>
      {adding && <AddSession onClose={() => setAdding(false)} />}
      {days.length === 0 && (
        <div className="card muted">
          {t('No sessions yet. Start the timer to fill your timeline.')}
        </div>
      )}
      {days.map(({ day, items }) => {
        const total = items.filter((s) => s.phase === 'focus').reduce((a, s) => a + s.seconds, 0);
        return (
          <section key={day} className="focus-day">
            <h3 className="focus-day-head">
              <span>
                {new Date(`${day}T12:00`).toLocaleDateString(locale(), {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              </span>
              <span className="faint">{formatDuration(total)}</span>
            </h3>
            {items.map((s) => {
              const c = s.categoryId ? byId.get(s.categoryId) : undefined;
              const cards = countBetween(reviews, s.start, s.end);
              return (
                <div key={s.id} className={`focus-session phase-${s.phase}`}>
                  <span
                    className="focus-session-bar"
                    style={{ background: phaseColor(s.phase, c) }}
                  />
                  <div className="focus-session-main">
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <strong>{formatDuration(s.seconds)}</strong>
                      <span className="faint">
                        {time(s.start)} – {time(s.end)}
                      </span>
                      <span className="muted">{phaseName(s.phase)}</span>
                      {!s.completed && <span className="badge">{t('stopped early')}</span>}
                      {s.remId && <RemLink id={s.remId} />}
                      {s.taskId && <TaskLink id={s.taskId} />}
                      {cards > 0 && (
                        <span className="badge">
                          {tn('{n} card reviewed', '{n} cards reviewed', cards)}
                        </span>
                      )}
                    </div>
                    {(c || s.note) && editing !== s.id && (
                      <div className="row focus-session-meta">
                        {c && (
                          <span className="focus-bar-category">
                            <span className="focus-cat-dot" style={{ background: c.color }} />
                            {c.name}
                          </span>
                        )}
                        {s.note && <span className="muted">{s.note}</span>}
                      </div>
                    )}
                    {s.phase === 'focus' && editing === s.id && (
                      <div className="row focus-session-edit">
                        <select
                          className="input input-sm"
                          aria-label={t('Category')}
                          value={s.categoryId ?? ''}
                          onChange={(e) =>
                            app.focus.updateSession(s.id, {
                              categoryId: e.target.value || undefined,
                            })
                          }
                        >
                          <option value="">{t('No category')}</option>
                          {categories.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input input-sm"
                          placeholder={t('Note')}
                          defaultValue={s.note ?? ''}
                          onBlur={(e) =>
                            e.target.value !== (s.note ?? '') &&
                            app.focus.updateSession(s.id, {
                              note: e.target.value.trim() || undefined,
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                  {s.phase === 'focus' && (
                    <button
                      className={`icon-btn${editing === s.id ? ' active' : ''}`}
                      title={t('Edit')}
                      aria-label={t('Edit session')}
                      onClick={() => setEditing(editing === s.id ? null : s.id)}
                    >
                      <Pencil size={15} />
                    </button>
                  )}
                  <button
                    className="icon-btn"
                    title={t('Delete session')}
                    aria-label={t('Delete session')}
                    onClick={() => app.focus.deleteSession(s.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </section>
        );
      })}
      {list.length > limit && (
        <button
          className="btn"
          style={{ alignSelf: 'center' }}
          onClick={() => setLimit(limit + 100)}
        >
          {t('Show more')}
        </button>
      )}
    </div>
  );
}

/** Form for a session that was not timed. */
function AddSession({ onClose }: { onClose: () => void }): ReactNode {
  const app = useApp();
  const categories = useSelector((s) => selectFocusCategories(s));
  const pad = (n: number): string => String(n).padStart(2, '0');
  const d = new Date(Date.now() - 60 * 60_000);
  const [when, setWhen] = useState(
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
  );
  const [minutes, setMinutes] = useState(25);
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="card row focus-add">
      <input
        className="input"
        type="datetime-local"
        aria-label={t('Start')}
        value={when}
        onChange={(e) => setWhen(e.target.value)}
      />
      <label className="row" style={{ gap: 6 }}>
        <input
          className="input"
          type="number"
          min={1}
          style={{ width: 80 }}
          aria-label={t('Minutes')}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
        />
        {t('min')}
      </label>
      <select
        className="input"
        aria-label={t('Category')}
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">{t('No category')}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input
        className="input"
        placeholder={t('Note')}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button
        className="btn btn-primary"
        disabled={!(minutes > 0) || !when}
        onClick={() => {
          app.focus.addSession(new Date(when).getTime(), minutes, {
            categoryId: categoryId || undefined,
            note: note.trim() || undefined,
          });
          onClose();
        }}
      >
        {t('Add')}
      </button>
      <button className="btn btn-ghost" onClick={onClose}>
        {t('Cancel')}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

/** Focus time, sessions, averages, streaks, goal days, categories and hours. */
function StatsTab(): ReactNode {
  const sessions = useSelector((s) => selectFocusSessions(s));
  const categories = useSelector((s) => selectFocusCategories(s, true));
  const goal = useSelector((s) => selectFocusSettings(s).dailyGoalMinutes);
  const [range, setRange] = useLocalState<FocusRange>('focus.stats.range', 'week');
  const [cat, setCat] = useLocalState<string>('focus.stats.category', '*');
  const today = dayKey(Date.now());
  const [anchor, setAnchor] = useState(today);
  const catFilter = cat === '*' ? undefined : cat;
  const st = useMemo(
    () => focusStats(sessions, range, anchor, today, goal, catFilter),
    [sessions, range, anchor, today, goal, catFilter],
  );
  const streak = useMemo(
    () =>
      focusStreaks(
        secondsPerDay(
          sessions.filter((s) => catFilter === undefined || (s.categoryId ?? '') === catFilter),
        ),
        today,
      ),
    [sessions, catFilter, today],
  );
  const byId = new Map(categories.map((c) => [c.id, c]));

  // Bars: days (week, month), months (year, all).
  const monthly = range === 'year' || range === 'all';
  const bars = useMemo(() => {
    if (!monthly) {
      return st.days.map((d) => ({
        label:
          range === 'week'
            ? new Date(`${d.day}T12:00`).toLocaleDateString(locale(), { weekday: 'short' })
            : String(Number(d.day.slice(8))),
        value: Math.round(d.seconds / 60),
      }));
    }
    const months = new Map<string, number>();
    for (const d of st.days)
      months.set(d.day.slice(0, 7), (months.get(d.day.slice(0, 7)) ?? 0) + d.seconds);
    return [...months.entries()].map(([m, secs]) => ({
      label: new Date(`${m}-15T12:00`).toLocaleDateString(locale(), {
        month: 'short',
        ...(range === 'all' ? { year: '2-digit' } : {}),
      }),
      value: Math.round((secs / 3600) * 10) / 10,
    }));
  }, [st, range, monthly]);

  const [from, to] = rangeBounds(range, anchor, st.from);
  const title =
    range === 'week'
      ? `${new Date(`${from}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} – ${new Date(`${to}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}`
      : range === 'month'
        ? new Date(`${from}T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
        : range === 'year'
          ? from.slice(0, 4)
          : t('All time');

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="row focus-filters">
        <div className="segmented">
          {(['week', 'month', 'year', 'all'] as FocusRange[]).map((r) => (
            <button
              key={r}
              className={range === r ? 'active' : ''}
              onClick={() => (setRange(r), setAnchor(today))}
            >
              {r === 'week'
                ? t('Week')
                : r === 'month'
                  ? t('Month')
                  : r === 'year'
                    ? t('Year')
                    : t('All')}
            </button>
          ))}
        </div>
        <select
          className="input"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          aria-label={t('Category')}
        >
          <option value="*">{t('All categories')}</option>
          <option value="">{t('No category')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row focus-period">
        {range !== 'all' && (
          <button
            className="icon-btn"
            aria-label={t('Previous')}
            onClick={() => setAnchor(shiftAnchor(range, anchor, -1))}
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <strong>{title}</strong>
        {range !== 'all' && (
          <button
            className="icon-btn"
            aria-label={t('Next')}
            disabled={to >= today}
            onClick={() => setAnchor(shiftAnchor(range, anchor, 1))}
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>
      <div className="stat-grid">
        <StatTile label={t('Focus time')} value={formatDuration(st.seconds)} />
        <StatTile
          label={t('Focus sessions')}
          value={st.sessions}
          hint={t('{n} completed', { n: st.completed })}
        />
        <StatTile label={t('Daily average')} value={formatDuration(st.dailyAverage)} />
        <StatTile
          label={t('Streak')}
          value={tn('{n} day', '{n} days', streak.current)}
          hint={t('Longest: {n}', { n: streak.longest })}
        />
        {goal > 0 && (
          <StatTile
            label={t('Goal reached')}
            value={tn('{n} day', '{n} days', st.goalDays)}
            hint={t('Goal: {time} a day', { time: formatDuration(goal * 60) })}
          />
        )}
      </div>
      <div className="card">
        <h3 className="focus-chart-title">
          {monthly ? t('Focus hours per month') : t('Focus minutes per day')}
        </h3>
        <BarChart
          labels={bars.map((b) => b.label)}
          series={[
            {
              name: monthly ? t('Hours') : t('Minutes'),
              color: 'var(--series-1)',
              values: bars.map((b) => b.value),
            },
          ]}
          goal={!monthly && goal > 0 ? goal : undefined}
          labelEvery={range === 'month' ? 5 : 1}
          ariaLabel={t('Focus time per period')}
        />
      </div>
      <div className="focus-two">
        <div className="card">
          <h3 className="focus-chart-title">{t('Categories')}</h3>
          {st.categories.length === 0 && (
            <p className="faint">{t('No focus time in this period.')}</p>
          )}
          {st.categories.map((c) => {
            const info = byId.get(c.id);
            return (
              <div key={c.id || 'none'} className="focus-cat-row">
                <span
                  className="focus-cat-dot"
                  style={{ background: info?.color ?? 'var(--text-faint)' }}
                />
                <span className="focus-cat-name">{info?.name ?? t('No category')}</span>
                <span className="faint">
                  {Math.round((c.seconds / Math.max(1, st.seconds)) * 100)}%
                </span>
                <strong>{formatDuration(c.seconds)}</strong>
                <div className="focus-cat-bar">
                  <div
                    style={{
                      width: `${(c.seconds / Math.max(1, st.categories[0]!.seconds)) * 100}%`,
                      background: info?.color ?? 'var(--text-faint)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="card">
          <h3 className="focus-chart-title">{t('Time of day')}</h3>
          <BarChart
            labels={st.hours.map((_, h) => String(h))}
            series={[
              {
                name: t('Minutes'),
                color: 'var(--series-3)',
                values: st.hours.map((s) => Math.round(s / 60)),
              },
            ]}
            labelEvery={3}
            height={130}
            ariaLabel={t('Focus minutes per hour of the day')}
          />
        </div>
      </div>
    </div>
  );
}

/** Link to the document a session was about. */
function RemLink({ id }: { id: string }): ReactNode {
  const navigate = useNavigate();
  const rem = useSelector((st) => st.get(id));
  if (!rem) return null;
  return (
    <button className="btn btn-sm btn-ghost focus-remlink" onClick={() => navigate(`/rem/${id}`)}>
      <FileText size={13} /> {toPlainText(rem.text) || t('Untitled')}
    </button>
  );
}

/** Link to the TaskCraft task of a session. */
function TaskLink({ id }: { id: string }): ReactNode {
  const navigate = useNavigate();
  const task = useSelector((st) => st.getRecord('tasks', id));
  if (!task) return null;
  return (
    <button
      className="btn btn-sm btn-ghost focus-remlink"
      onClick={() => navigate(`/tasks/today?task=${id}`)}
    >
      <ListTodo size={13} /> {task.content}
    </button>
  );
}
