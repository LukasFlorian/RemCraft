/**
 * TaskCraft pages (`#/tasks/...`): Inbox, Today, Upcoming, projects, labels.
 * Every view has user-configurable display options (layout list/board,
 * grouping, two sort levels, completed tasks, density, visible fields),
 * stored per view in the synced settings.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Trash2,
} from 'lucide-react';
import { dayKey } from '@core/habits/days';
import type {
  Task,
  TaskField,
  TaskGrouping,
  TaskLayout,
  TaskProject,
  TaskSortKey,
  TaskViewConfig,
} from '@core/model/types';
import {
  groupTasks,
  isDone,
  isDueByToday,
  sortTasks,
  upcomingDays,
  viewConfig,
} from '@core/tasks/tasks';
import {
  INBOX_ID,
  selectLabels,
  selectProjects,
  selectSections,
  selectTasks,
  selectTaskSettings,
} from '@data/services/tasks';
import { useApp, useNow, useSelector } from '../app/context';
import { useDialogs } from '../components/Confirm';
import { dayHeading, formatMinutes, openQuickAdd, priorityName, ProjectDot } from './common';
import { TaskDetail } from './TaskDetail';
import { TaskItem } from './TaskItem';
import { TodayAgenda } from './TodayAgenda';
import { FromDocumentsView } from './FromDocuments';
import { selectExamsAhead } from '@data/services/today';
import { t, tn } from '@core/i18n';

/** Which tasks a view shows. */
interface ViewSpec {
  /** Key of the stored display options. */
  key: string;
  title: ReactNode;
  /** Open tasks of the view. */
  select: (task: Task, today: string) => boolean;
  /** Defaults for new tasks added in the view. */
  addDefaults?: { projectId?: string; date?: string };
  /** Show empty groups for these keys (project sections, upcoming days). */
  emptyGroups?: string[];
  /** Project of the view (sections, manual order). */
  project?: TaskProject;
  /** Extra header controls. */
  headerExtra?: ReactNode;
  /** Shown above the task groups (the agenda of Today). */
  prelude?: ReactNode;
  /** Extra content in a group heading (exams on Upcoming days). */
  groupExtra?: (key: string) => ReactNode;
}

/** All TaskCraft routes. */
export function TasksPage(): ReactNode {
  const { view, id } = useParams();
  const start = useSelector((s) => selectTaskSettings(s).startPage ?? '/tasks/today');
  if (!view) return <Navigate to={start} replace />;
  switch (view) {
    case 'inbox':
      return <ProjectView projectId={INBOX_ID} />;
    case 'today':
      return <TodayView />;
    case 'upcoming':
      return <UpcomingView />;
    case 'project':
      return id ? <ProjectView projectId={id} /> : <Navigate to="/tasks" replace />;
    case 'label':
      return id ? <LabelView name={decodeURIComponent(id)} /> : <Navigate to="/tasks" replace />;
    case 'labels':
      return <LabelsPage />;
    case 'documents':
      return <FromDocumentsView />;
    default:
      return <Navigate to="/tasks" replace />;
  }
}

/** Today: overdue and due today. */
function TodayView(): ReactNode {
  const today = dayKey(useNow(60_000));
  return (
    <TaskView
      spec={{
        key: 'today',
        title: t('Today'),
        select: (task) => isDueByToday(task, today),
        addDefaults: { date: today },
        prelude: <TodayAgenda />,
      }}
    />
  );
}

/** Upcoming: the next two weeks day by day, then everything later. */
function UpcomingView(): ReactNode {
  const navigate = useNavigate();
  const today = dayKey(useNow(60_000));
  const days = upcomingDays(today, 14);
  const showExams = useSelector((s) => selectTaskSettings(s).examsInUpcoming !== false);
  const exams = useSelector((s) => selectExamsAhead(s, today, 14));
  return (
    <TaskView
      spec={{
        key: 'upcoming',
        title: t('Upcoming'),
        select: (task) => !isDone(task) && task.due !== undefined,
        emptyGroups: days,
        groupExtra: (key) =>
          showExams &&
          (exams.get(key) ?? []).map((e) => (
            <button
              key={e.id}
              className="exam-chip"
              onClick={() => navigate(`/flashcards/exams/${e.id}`)}
            >
              <GraduationCap size={12} /> {t('Exam: {name}', { name: e.name })}
            </button>
          )),
      }}
    />
  );
}

/** A project (or the Inbox) with its sections. */
function ProjectView({ projectId }: { projectId: string }): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const dialogs = useDialogs();
  const project = useSelector((s) => selectProjects(s).find((p) => p.id === projectId));
  const sections = useSelector((s) => selectSections(s, projectId));
  if (!project) return <Navigate to="/tasks" replace />;
  return (
    <TaskView
      spec={{
        key: `project:${projectId}`,
        title: (
          <>
            {!project.inbox && <ProjectDot color={project.color} size={12} />}{' '}
            {project.inbox ? t('Inbox') : project.name}
          </>
        ),
        project,
        select: (task) => task.projectId === projectId,
        addDefaults: { projectId },
        emptyGroups: ['', ...sections.map((s) => s.id)],
        headerExtra: (
          <>
            <button
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                const name = await dialogs.prompt({ title: t('New section') });
                if (name?.trim()) app.tasks.addSection(projectId, name);
              }}
            >
              <Plus size={14} /> {t('Section')}
            </button>
            {!project.inbox && (
              <button
                className="icon-btn"
                title={t('Delete project')}
                aria-label={t('Delete project')}
                onClick={async () => {
                  const ok = await dialogs.confirm({
                    title: t('Delete “{name}”?', { name: project.name }),
                    message: t('The project and all its tasks are deleted. Undo with ⌘Z.'),
                    danger: true,
                  });
                  if (ok) {
                    app.tasks.deleteProject(projectId);
                    navigate('/tasks');
                  }
                }}
              >
                <Trash2 size={16} />
              </button>
            )}
          </>
        ),
      }}
    />
  );
}

/** Tasks with a label. */
function LabelView({ name }: { name: string }): ReactNode {
  return (
    <TaskView
      spec={{
        key: `label:${name}`,
        title: (
          <>
            <Tag size={18} /> {name}
          </>
        ),
        select: (task) => task.labels.includes(name),
      }}
    />
  );
}

/** Labels with their task counts. */
function LabelsPage(): ReactNode {
  const navigate = useNavigate();
  const labels = useSelector((s) => selectLabels(s));
  const tasks = useSelector((s) => selectTasks(s));
  return (
    <div className="main-scroll">
      <div className="page tasks-page">
        <div className="page-header">
          <h1>{t('Filters & Labels')}</h1>
        </div>
        <h3 className="tasks-group-title">{t('Labels')}</h3>
        {labels.length === 0 && (
          <p className="faint">
            {t('Labels appear here once you use them, e.g. @1-2h in quick add.')}
          </p>
        )}
        <div className="labels-list">
          {labels.map((l) => (
            <button
              key={l.id}
              className="label-row"
              onClick={() => navigate(`/tasks/label/${encodeURIComponent(l.name)}`)}
            >
              <Tag size={15} color={l.color} /> {l.name}
              <span className="spacer" />
              <span className="faint">
                {tasks.filter((x) => !isDone(x) && x.labels.includes(l.name)).length}
              </span>
            </button>
          ))}
        </div>
        <p className="faint">{t('Saved filters with the Todoist query language follow soon.')}</p>
      </div>
    </div>
  );
}

/** Title of a group key. */
function useGroupTitle(grouping: TaskGrouping, today: string): (key: string) => ReactNode {
  const projects = useSelector((s) => selectProjects(s));
  const sections = useSelector((s) => [...s.all('taskSections')]);
  const settings = useSelector((s) => selectTaskSettings(s));
  return (key) => {
    if (grouping === 'none') return null;
    if (key === 'overdue') return t('Overdue');
    if (key === 'none') return grouping === 'label' ? t('No label') : t('No date');
    if (grouping === 'date' || grouping === 'deadline') return dayHeading(key, today);
    if (grouping === 'priority') return priorityName(Number(key.slice(1)) as 1, settings);
    if (grouping === 'label') return key.slice(1);
    if (grouping === 'project') {
      const p = projects.find((x) => x.id === key);
      return p ? (p.inbox ? t('Inbox') : p.name) : key;
    }
    if (grouping === 'section')
      return key ? (sections.find((s) => s.id === key)?.name ?? key) : t('(No section)');
    return key;
  };
}

/** A configurable task view. */
function TaskView({ spec }: { spec: ViewSpec }): ReactNode {
  const app = useApp();
  const now = useNow(60_000);
  const today = dayKey(now);
  const all = useSelector((s) => selectTasks(s));
  const own = useSelector((s) => selectTaskSettings(s).views?.[spec.key]);
  const cfg = viewConfig(spec.key, own);
  const projects = useSelector((s) => selectProjects(s));
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const sections = useSelector((s) => (spec.project ? selectSections(s, spec.project.id) : []));
  // The open task lives in the URL (`?task=<id>`), so search results and the
  // focus timer can link to it.
  const [params, setParams] = useSearchParams();
  const openId = params.get('task');
  const setOpenId = (id: string | null): void => {
    const next = new URLSearchParams(params);
    if (id) next.set('task', id);
    else next.delete('task');
    setParams(next, { replace: !id });
  };
  const [displayOpen, setDisplayOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const groupTitle = useGroupTitle(cfg.grouping, today);

  // Tasks of the view (top level; subtasks follow their parent in manual project views).
  const inView = all.filter(
    (task) => spec.select(task, today) && (cfg.showCompleted || !isDone(task)),
  );
  const ids = new Set(inView.map((x) => x.id));
  const nested = Boolean(spec.project) && cfg.sort[0]?.key === 'manual';
  const children = new Map<string, Task[]>();
  for (const task of inView)
    if (task.parentId && ids.has(task.parentId) && nested) {
      let c = children.get(task.parentId);
      if (!c) children.set(task.parentId, (c = []));
      c.push(task);
    }
  const top = inView.filter((x) => !(nested && x.parentId && ids.has(x.parentId)));
  const sorted = sortTasks(top, cfg.sort);
  let groups = groupTasks(sorted, cfg.grouping, today);
  // Empty groups the view wants to show (days, sections), in their order.
  if (spec.emptyGroups && (cfg.grouping === 'date' || cfg.grouping === 'section')) {
    const byKey = new Map(groups.map((g) => [g.key, g]));
    const wanted = spec.emptyGroups;
    const merged = wanted.map((k) => byKey.get(k) ?? { key: k, tasks: [] });
    const extra = groups.filter((g) => !wanted.includes(g.key));
    groups =
      cfg.grouping === 'date'
        ? [
            ...extra.filter((g) => g.key === 'overdue'),
            ...merged,
            ...extra.filter((g) => g.key !== 'overdue'),
          ]
        : [...merged, ...extra];
  }
  const open = inView.filter((x) => !isDone(x));
  const minutes = open.reduce((a, x) => a + (x.duration ?? 0), 0);
  const subCount = (id: string): number =>
    all.filter((x) => x.parentId === id && !isDone(x)).length;

  const renderTask = (task: Task, depth = 0): ReactNode => (
    <div key={task.id}>
      <TaskItem
        task={task}
        today={today}
        projects={projectMap}
        fields={cfg.fields}
        variant={cfg.layout === 'board' ? 'card' : 'row'}
        depth={depth}
        subtaskCount={nested ? 0 : subCount(task.id)}
        onOpen={setOpenId}
        onAddSubtask={(p) =>
          openQuickAdd({ projectId: p.projectId, sectionId: p.sectionId, parentId: p.id })
        }
        draggable={cfg.sort[0]?.key === 'manual'}
        onDropBefore={(dragged, before) => {
          const target = all.find((x) => x.id === before);
          if (target)
            app.tasks.move(dragged, {
              projectId: target.projectId,
              sectionId: target.sectionId,
              parentId: target.parentId,
              beforeId: before,
            });
        }}
      />
      {nested && (children.get(task.id) ?? []).map((c) => renderTask(c, depth + 1))}
    </div>
  );

  const addDefaultsFor = (key: string): Parameters<typeof openQuickAdd>[0] => {
    const d = { ...spec.addDefaults };
    if (cfg.grouping === 'section' && spec.project) return { ...d, sectionId: key || undefined };
    if (cfg.grouping === 'date' && /^\d{4}-/.test(key)) return { ...d, date: key };
    return d;
  };

  return (
    <div className="main-scroll">
      <div
        className={`page tasks-page density-${cfg.density}${cfg.layout === 'board' ? ' is-board' : ''}`}
      >
        <div className="page-header tasks-header">
          <div>
            <h1 className="tasks-title">{spec.title}</h1>
            <div className="faint tasks-sub">
              {tn('{n} task', '{n} tasks', open.length)}
              {minutes > 0 && ` · ${formatMinutes(minutes)}`}
            </div>
          </div>
          <span className="spacer" />
          {spec.headerExtra}
          <div className="display-anchor">
            <button
              className={`btn btn-sm${own ? ' is-custom' : ''}`}
              aria-expanded={displayOpen}
              onClick={() => setDisplayOpen(!displayOpen)}
            >
              <SlidersHorizontal size={14} /> {t('Display')}
            </button>
            {displayOpen && (
              <DisplayPanel
                view={spec.key}
                cfg={cfg}
                custom={Boolean(own)}
                hasSections={Boolean(spec.project)}
                onClose={() => setDisplayOpen(false)}
              />
            )}
          </div>
        </div>

        {spec.prelude}
        <div className={cfg.layout === 'board' ? 'task-board' : 'task-list'}>
          {groups.map((g) => {
            const isCollapsed = collapsed.has(g.key);
            const title = groupTitle(g.key);
            const section =
              cfg.grouping === 'section' ? sections.find((s) => s.id === g.key) : undefined;
            return (
              <section
                key={g.key || '_'}
                className={`task-group${g.key === 'overdue' ? ' is-overdue' : ''}`}
              >
                {title && (
                  <h3 className="tasks-group-title">
                    <button
                      className="icon-btn"
                      aria-label={isCollapsed ? t('Expand') : t('Collapse')}
                      onClick={() =>
                        setCollapsed((c) => {
                          const n = new Set(c);
                          if (n.has(g.key)) n.delete(g.key);
                          else n.add(g.key);
                          return n;
                        })
                      }
                    >
                      {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    </button>
                    <span>{title}</span>
                    <span className="faint">{g.tasks.length || ''}</span>
                    {spec.groupExtra?.(g.key)}
                    {g.key === 'overdue' && (
                      <button
                        className="btn btn-sm btn-ghost tasks-reschedule"
                        onClick={() =>
                          g.tasks.forEach((x) =>
                            app.tasks.update(x.id, { due: { ...x.due!, date: today } }),
                          )
                        }
                      >
                        <RotateCcw size={13} /> {t('Move to today')}
                      </button>
                    )}
                    {section && (
                      <button
                        className="icon-btn tasks-section-delete"
                        title={t('Delete section')}
                        aria-label={t('Delete section')}
                        onClick={() => app.tasks.deleteSection(section.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </h3>
                )}
                {!isCollapsed && (
                  <div className="task-group-items">
                    {g.tasks.map((task) => renderTask(task))}
                    {g.key !== 'overdue' && g.key !== 'none' && (
                      <button
                        className="task-add"
                        onClick={() => openQuickAdd(addDefaultsFor(g.key))}
                      >
                        <Plus size={16} /> {t('Add task')}
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
          {groups.every((g) => g.tasks.length === 0) && !spec.emptyGroups && (
            <div className="tasks-empty faint">
              {t('Nothing here. Enjoy the free time – or press Q to add a task.')}
            </div>
          )}
        </div>
      </div>
      {openId && <TaskDetail id={openId} onClose={() => setOpenId(null)} />}
      <button
        className="tasks-fab"
        aria-label={t('Add task')}
        onClick={() => openQuickAdd(spec.addDefaults ?? {})}
      >
        <Plus size={26} />
      </button>
    </div>
  );
}

/** Field names for the display panel. */
const FIELD_LABELS: [TaskField, () => string][] = [
  ['date', () => t('Date')],
  ['duration', () => t('Duration')],
  ['deadline', () => t('Deadline')],
  ['labels', () => t('Labels')],
  ['project', () => t('Project')],
  ['description', () => t('Description')],
  ['subtasks', () => t('Subtasks')],
  ['links', () => t('Links and focus time')],
];

/** The "Display" panel of a view. */
function DisplayPanel({
  view,
  cfg,
  custom,
  hasSections,
  onClose,
}: {
  view: string;
  cfg: ReturnType<typeof viewConfig>;
  custom: boolean;
  hasSections: boolean;
  onClose: () => void;
}): ReactNode {
  const app = useApp();
  const set = (patch: Partial<TaskViewConfig>): void => app.tasks.updateView(view, patch);
  const sortKeys: [TaskSortKey, string][] = [
    ['manual', t('Manual')],
    ['date', t('Date')],
    ['priority', t('Priority')],
    ['deadline', t('Deadline')],
    ['name', t('Name')],
    ['duration', t('Duration')],
    ['added', t('Date added')],
    ['project', t('Project')],
  ];
  const groupings: [TaskGrouping, string][] = [
    ['none', t('None')],
    ['date', t('Date')],
    ['priority', t('Priority')],
    ['label', t('Label')],
    ['deadline', t('Deadline')],
    ['project', t('Project')],
    ...(hasSections ? ([['section', t('Section')]] as [TaskGrouping, string][]) : []),
  ];
  const layouts: [TaskLayout, string][] = [
    ['list', t('List')],
    ['board', t('Board')],
  ];
  const sort = cfg.sort.length ? cfg.sort : [{ key: 'manual' as TaskSortKey, dir: 'asc' as const }];
  const second = sort[1];
  return (
    <>
      <div className="display-scrim" onClick={onClose} />
      <div className="display-panel" role="dialog" aria-label={t('Display options')}>
        <div className="display-row">
          <span className="display-label">{t('Layout')}</span>
          <div className="segmented">
            {layouts.map(([id, label]) => (
              <button
                key={id}
                className={cfg.layout === id ? 'active' : ''}
                onClick={() => set({ layout: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="display-row">
          <span className="display-label">{t('Grouping')}</span>
          <select
            className="input input-sm"
            value={cfg.grouping}
            onChange={(e) => set({ grouping: e.target.value as TaskGrouping })}
          >
            {groupings.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="display-row">
          <span className="display-label">{t('Sorting')}</span>
          <select
            className="input input-sm"
            value={sort[0]!.key}
            onChange={(e) =>
              set({
                sort: [{ key: e.target.value as TaskSortKey, dir: sort[0]!.dir }, ...sort.slice(1)],
              })
            }
          >
            {sortKeys.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="btn btn-sm btn-ghost"
            title={t('Direction')}
            onClick={() =>
              set({
                sort: [
                  { ...sort[0]!, dir: sort[0]!.dir === 'asc' ? 'desc' : 'asc' },
                  ...sort.slice(1),
                ],
              })
            }
          >
            {sort[0]!.dir === 'asc' ? '↑' : '↓'}
          </button>
        </div>
        <div className="display-row">
          <span className="display-label">{t('Then by')}</span>
          <select
            className="input input-sm"
            value={second?.key ?? ''}
            onChange={(e) =>
              set({
                sort: e.target.value
                  ? [sort[0]!, { key: e.target.value as TaskSortKey, dir: second?.dir ?? 'asc' }]
                  : [sort[0]!],
              })
            }
          >
            <option value="">{t('None')}</option>
            {sortKeys
              .filter(([id]) => id !== 'manual')
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
          {second && (
            <button
              className="btn btn-sm btn-ghost"
              title={t('Direction')}
              onClick={() =>
                set({ sort: [sort[0]!, { ...second, dir: second.dir === 'asc' ? 'desc' : 'asc' }] })
              }
            >
              {second.dir === 'asc' ? '↑' : '↓'}
            </button>
          )}
        </div>
        <label className="display-row">
          <span className="display-label">{t('Completed tasks')}</span>
          <input
            type="checkbox"
            checked={cfg.showCompleted}
            onChange={(e) => set({ showCompleted: e.target.checked })}
          />
        </label>
        <div className="display-row">
          <span className="display-label">{t('Density')}</span>
          <div className="segmented">
            <button
              className={cfg.density === 'compact' ? 'active' : ''}
              onClick={() => set({ density: 'compact' })}
            >
              {t('Compact')}
            </button>
            <button
              className={cfg.density === 'comfortable' ? 'active' : ''}
              onClick={() => set({ density: 'comfortable' })}
            >
              {t('Comfortable')}
            </button>
          </div>
        </div>
        <div className="display-fields">
          <span className="display-label">{t('Show on tasks')}</span>
          {FIELD_LABELS.map(([id, label]) => (
            <label key={id} className="display-check">
              <input
                type="checkbox"
                checked={cfg.fields.includes(id)}
                onChange={(e) =>
                  set({
                    fields: e.target.checked
                      ? [...cfg.fields, id]
                      : cfg.fields.filter((f) => f !== id),
                  })
                }
              />
              {label()}
            </label>
          ))}
        </div>
        {custom && (
          <button
            className="btn btn-sm btn-ghost display-reset"
            onClick={() => app.tasks.updateView(view, null)}
          >
            {t('Reset to default')}
          </button>
        )}
      </div>
    </>
  );
}
