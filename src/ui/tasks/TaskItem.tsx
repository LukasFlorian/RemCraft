/**
 * One task as a row (list) or card (board), its context menu (order and
 * visibility configurable by the user) and the "customise menu" dialog.
 */
import { useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CalendarX,
  Check,
  Clock,
  Copy,
  Eye,
  FileText,
  EyeOff,
  Flag,
  FolderInput,
  ListTree,
  MoreHorizontal,
  Pencil,
  Repeat,
  Sun,
  Sunrise,
  Tag,
  Target,
  Timer,
  Trash2,
} from 'lucide-react';
import { addDays, dayKey, weekday } from '@core/habits/days';
import type { Task, TaskField, TaskPriority, TaskProject } from '@core/model/types';
import { isDone, moveItem, orderedItems, priorityColor } from '@core/tasks/tasks';
import { selectTaskSettings } from '@data/services/tasks';
import { selectFocusPerTask, selectTimer } from '@data/services/focus';
import { toPlainText } from '@core/richtext/ops';
import { useNavigate } from 'react-router';
import { useApp, useSelector } from '../app/context';
import { feature } from '../app/channel';
import { Menu } from '../components/Menu';
import type { MenuEntry } from '../components/Menu';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { unlockAudio } from '../focus/alarm';
import { dayLabel, dueClass, formatMinutes, priorityName, ProjectDot } from './common';
import { t } from '@core/i18n';

/** Ids of the task menu entries in their default order. */
export const TASK_MENU_DEFAULT = [
  'edit',
  'today',
  'tomorrow',
  'nextweek',
  'nodate',
  'priority',
  'move',
  'subtask',
  'duplicate',
  'focus',
  'delete',
] as const;

/** Label of a task menu entry (for the customise dialog). */
function menuLabel(id: string): string {
  switch (id) {
    case 'edit':
      return t('Edit');
    case 'today':
      return t('Today');
    case 'tomorrow':
      return t('Tomorrow');
    case 'nextweek':
      return t('Next week');
    case 'nodate':
      return t('No date');
    case 'priority':
      return t('Priority');
    case 'move':
      return t('Move to…');
    case 'subtask':
      return t('Add subtask');
    case 'duplicate':
      return t('Duplicate');
    case 'focus':
      return t('Start focus');
    default:
      return t('Delete');
  }
}

/** Props of {@link TaskItem}. */
export interface TaskItemProps {
  task: Task;
  today: string;
  projects: Map<string, TaskProject>;
  fields: TaskField[];
  variant: 'row' | 'card';
  depth?: number;
  subtaskCount?: number;
  onOpen: (id: string) => void;
  onAddSubtask?: (task: Task) => void;
  /** Drag & drop reordering (manual order only). */
  draggable?: boolean;
  onDropBefore?: (draggedId: string, beforeId: string) => void;
}

/** A task row or card. */
export function TaskItem({
  task,
  today,
  projects,
  fields,
  variant,
  depth = 0,
  subtaskCount = 0,
  onOpen,
  onAddSubtask,
  draggable,
  onDropBefore,
}: TaskItemProps): ReactNode {
  const app = useApp();
  const [menu, setMenu] = useState<{ x: number; y: number } | HTMLElement | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const navigate = useNavigate();
  const done = isDone(task);
  const project = projects.get(task.projectId);
  const show = (f: TaskField): boolean => fields.includes(f);
  // Links to RemCraft and the focus time spent on the task.
  const focusing = useSelector((s) => selectTimer(s)?.taskId === task.id);
  const focused = useSelector((s) => selectFocusPerTask(s).get(task.id));
  const linked = useSelector((s) =>
    (task.links ?? [])
      .map((l) => (l.remId ? s.get(l.remId) : undefined))
      .filter((r) => r !== undefined),
  );

  const dragProps = draggable
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.setData('text/x-task', task.id);
          e.dataTransfer.effectAllowed = 'move';
        },
        onDragOver: (e: DragEvent) => {
          if (!e.dataTransfer.types.includes('text/x-task')) return;
          e.preventDefault();
          setDropOver(true);
        },
        onDragLeave: () => setDropOver(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setDropOver(false);
          const id = e.dataTransfer.getData('text/x-task');
          if (id && id !== task.id) onDropBefore?.(id, task.id);
        },
      }
    : {};

  return (
    <div
      className={`task-item task-${variant}${done ? ' done' : ''}${dropOver ? ' drop-before' : ''}`}
      style={depth ? { marginLeft: depth * 28 } : undefined}
      data-testid="task-item"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      {...dragProps}
    >
      <button
        className={`task-check p${task.priority}${done ? ' checked' : ''}`}
        style={{ ['--prio' as string]: priorityColor(task.priority) }}
        aria-label={done ? t('Reopen task') : t('Complete task')}
        title={done ? t('Reopen task') : t('Complete task')}
        onClick={() => (done ? app.tasks.uncomplete(task.id) : app.tasks.complete(task.id))}
      >
        <Check size={11} strokeWidth={3} />
      </button>
      <div
        className="task-main"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(task.id)}
        onKeyDown={(e) => e.key === 'Enter' && onOpen(task.id)}
      >
        <div className="task-content">{task.content}</div>
        {show('description') && task.description && (
          <div className="task-desc faint">{task.description.split('\n')[0]}</div>
        )}
        <div className="task-meta">
          {show('date') && task.due && (
            <span className={`task-due ${done ? '' : dueClass(task.due, today)}`}>
              {task.due.rrule ? <Repeat size={12} /> : <CalendarDays size={12} />}
              {dayLabel(task.due.date, today)}
              {task.due.time ? ` ${task.due.time}` : ''}
            </span>
          )}
          {show('duration') && task.duration && (
            <span>
              <Timer size={12} /> {formatMinutes(task.duration)}
            </span>
          )}
          {show('deadline') && task.deadline && (
            <span className={task.deadline < today && !done ? 'overdue' : 'task-deadline'}>
              <Clock size={12} /> {dayLabel(task.deadline, today)}
            </span>
          )}
          {show('subtasks') && subtaskCount > 0 && (
            <span>
              <ListTree size={12} /> {subtaskCount}
            </span>
          )}
          {show('labels') &&
            task.labels.map((l) => (
              <span key={l} className="task-label">
                <Tag size={11} /> {l}
              </span>
            ))}
          {show('links') && focusing && (
            <span className="task-focusing">
              <Target size={12} /> {t('In focus')}
            </span>
          )}
          {show('links') && focused && focused.seconds >= 60 && (
            <span title={t('Focused time')}>
              <Target size={12} /> {formatMinutes(Math.round(focused.seconds / 60))}
              {task.duration ? ` / ${formatMinutes(task.duration)}` : ''}
            </span>
          )}
          {show('links') &&
            linked.map((r) => (
              <button
                key={r.id}
                className="task-link"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/rem/${r.id}`);
                }}
              >
                <FileText size={11} /> {toPlainText(r.text) || t('Untitled')}
              </button>
            ))}
          {show('project') && project && (
            <span className="task-project">
              {project.inbox ? t('Inbox') : project.name}{' '}
              <ProjectDot color={project.color} size={7} />
            </span>
          )}
        </div>
      </div>
      <button
        className="icon-btn task-more"
        aria-label={t('Task actions')}
        onClick={(e) => setMenu(e.currentTarget)}
      >
        <MoreHorizontal size={16} />
      </button>
      {menu && (
        <TaskMenu
          task={task}
          anchor={menu}
          onClose={() => setMenu(null)}
          onOpen={onOpen}
          onAddSubtask={onAddSubtask}
        />
      )}
    </div>
  );
}

/** The task context menu, in the user's order. */
function TaskMenu({
  task,
  anchor,
  onClose,
  onOpen,
  onAddSubtask,
}: {
  task: Task;
  anchor: { x: number; y: number } | HTMLElement;
  onClose: () => void;
  onOpen: (id: string) => void;
  onAddSubtask?: (task: Task) => void;
}): ReactNode {
  const app = useApp();
  const toast = useToast();
  const settings = useSelector((s) => selectTaskSettings(s));
  const [customising, setCustomising] = useState(false);
  const [moving, setMoving] = useState(false);
  const today = dayKey(Date.now());
  const setDate = (date: string | null): void =>
    app.tasks.update(task.id, {
      due: date ? { ...task.due, date, text: undefined, rrule: task.due?.rrule } : undefined,
    });
  const nextMonday = addDays(today, 7 - weekday(today));

  const build = (id: string): MenuEntry[] => {
    switch (id) {
      case 'edit':
        return [{ label: t('Edit'), icon: <Pencil size={15} />, onSelect: () => onOpen(task.id) }];
      case 'today':
        return [{ label: t('Today'), icon: <Sun size={15} />, onSelect: () => setDate(today) }];
      case 'tomorrow':
        return [
          {
            label: t('Tomorrow'),
            icon: <Sunrise size={15} />,
            onSelect: () => setDate(addDays(today, 1)),
          },
        ];
      case 'nextweek':
        return [
          {
            label: t('Next week'),
            icon: <CalendarDays size={15} />,
            onSelect: () => setDate(nextMonday),
          },
        ];
      case 'nodate':
        return task.due
          ? [{ label: t('No date'), icon: <CalendarX size={15} />, onSelect: () => setDate(null) }]
          : [];
      case 'priority':
        return ([1, 2, 3, 4] as TaskPriority[]).map((p) => ({
          label: priorityName(p, settings),
          icon: <Flag size={15} color={priorityColor(p)} />,
          hint: task.priority === p ? <Check size={14} /> : `p${p}`,
          onSelect: () => app.tasks.update(task.id, { priority: p }),
        }));
      case 'move':
        return [
          {
            label: t('Move to…'),
            icon: <FolderInput size={15} />,
            onSelect: () => setMoving(true),
          },
        ];
      case 'subtask':
        return onAddSubtask
          ? [
              {
                label: t('Add subtask'),
                icon: <ListTree size={15} />,
                onSelect: () => onAddSubtask(task),
              },
            ]
          : [];
      case 'duplicate':
        return [
          {
            label: t('Duplicate'),
            icon: <Copy size={15} />,
            onSelect: () => {
              const { id: _id, createdAt: _c, updatedAt: _u, order: _o, ...rest } = task;
              app.tasks.add({ ...rest, completedAt: undefined });
            },
          },
        ];
      case 'focus':
        return feature('focus')
          ? [
              {
                label: t('Start focus'),
                icon: <Target size={15} />,
                onSelect: () => {
                  unlockAudio();
                  app.focus.startTask(task.id);
                  toast(t('Focus started'));
                },
              },
            ]
          : [];
      default:
        return [
          {
            label: t('Delete'),
            icon: <Trash2 size={15} />,
            danger: true,
            onSelect: () => {
              app.tasks.delete(task.id);
              toast(t('Task deleted – undo with ⌘Z'));
            },
          },
        ];
    }
  };

  const items = orderedItems(TASK_MENU_DEFAULT, settings.taskMenu).filter((i) => !i.hidden);
  const entries: MenuEntry[] = [];
  for (const { id } of items) {
    const group = build(id);
    if (!group.length) continue;
    // Separate groups of several entries (priorities) from the rest.
    if (group.length > 1 && entries.length) entries.push({ separator: true });
    entries.push(...group);
    if (group.length > 1) entries.push({ separator: true });
  }
  entries.push(
    { separator: true },
    {
      label: t('Customise this menu…'),
      icon: <Pencil size={15} />,
      onSelect: () => setCustomising(true),
    },
  );

  if (customising)
    return (
      <CustomiseList
        title={t('Customise the task menu')}
        defaults={[...TASK_MENU_DEFAULT]}
        own={settings.taskMenu}
        label={menuLabel}
        onChange={(taskMenu) => app.tasks.updateSettings({ taskMenu })}
        onClose={onClose}
      />
    );
  if (moving) return <MoveDialog task={task} onClose={onClose} />;
  return <Menu anchor={anchor} entries={entries} onClose={onClose} />;
}

/** Choose a project (and section) for a task. */
function MoveDialog({ task, onClose }: { task: Task; onClose: () => void }): ReactNode {
  const app = useApp();
  const projects = useSelector((s) => [...s.all('taskProjects')]);
  const inboxStored = projects.some((p) => p.inbox);
  return (
    <Modal title={t('Move to…')} onClose={onClose}>
      <div className="col" style={{ gap: 4 }}>
        {!inboxStored && (
          <button
            className="menu-item"
            onClick={() => (app.tasks.move(task.id, { projectId: 'inbox' }), onClose())}
          >
            {t('Inbox')}
          </button>
        )}
        {projects
          .filter((p) => !p.archived)
          .sort((a, b) => (a.order < b.order ? -1 : 1))
          .map((p) => (
            <button
              key={p.id}
              className={`menu-item${p.id === task.projectId ? ' active' : ''}`}
              onClick={() => {
                app.tasks.move(task.id, { projectId: p.id });
                onClose();
              }}
            >
              <ProjectDot color={p.color} /> {p.inbox ? t('Inbox') : p.name}
            </button>
          ))}
      </div>
    </Modal>
  );
}

/**
 * Dialog to reorder and hide entries of a configurable list (sidebar,
 * menus): arrows move, the eye hides; "Reset" restores the defaults.
 */
export function CustomiseList({
  title,
  defaults,
  own,
  label,
  onChange,
  onClose,
  hint,
}: {
  title: string;
  defaults: string[];
  own: { order?: string[]; hidden?: string[] } | undefined;
  label: (id: string) => string;
  onChange: (value: { order: string[]; hidden: string[] } | undefined) => void;
  onClose: () => void;
  hint?: string;
}): ReactNode {
  const items = orderedItems(defaults, own);
  const ids = items.map((i) => i.id);
  const hidden = items.filter((i) => i.hidden).map((i) => i.id);
  const save = (order: string[], h: string[]): void => onChange({ order, hidden: h });
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => onChange(undefined)}>
            {t('Reset to default')}
          </button>
          <span className="spacer" />
          <button className="btn btn-primary" onClick={onClose}>
            {t('Done')}
          </button>
        </>
      }
    >
      {hint && (
        <p className="faint" style={{ marginTop: 0 }}>
          {hint}
        </p>
      )}
      <div className="customise-list">
        {items.map((item, i) => (
          <div key={item.id} className={`customise-row${item.hidden ? ' is-hidden' : ''}`}>
            <span className="customise-label">{label(item.id)}</span>
            <button
              className="icon-btn"
              aria-label={t('Move up')}
              disabled={i === 0}
              onClick={() => save(moveItem(ids, item.id, ids[i - 1]!), hidden)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              className="icon-btn"
              aria-label={t('Move down')}
              disabled={i === items.length - 1}
              onClick={() => save(moveItem(ids, item.id, ids[i + 2] ?? null), hidden)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              className="icon-btn"
              aria-label={item.hidden ? t('Show') : t('Hide')}
              title={item.hidden ? t('Show') : t('Hide')}
              onClick={() =>
                save(ids, item.hidden ? hidden.filter((h) => h !== item.id) : [...hidden, item.id])
              }
            >
              {item.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
