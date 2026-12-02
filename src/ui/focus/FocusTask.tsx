/**
 * TaskCraft tasks in the focus timer: choose the task to work on (today's
 * tasks first) and complete it from the timer.
 */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Check, ListTodo, X } from 'lucide-react';
import { dayKey } from '@core/habits/days';
import { isDueByToday } from '@core/tasks/tasks';
import { selectOpenTasks } from '@data/services/tasks';
import { useApp, useSelector } from '../app/context';
import { feature } from '../app/channel';
import { t } from '@core/i18n';

/** Open tasks for the picker: due by today first, then the rest (max 60). */
function useTaskChoices(): {
  today: { id: string; content: string }[];
  later: { id: string; content: string }[];
} {
  const open = useSelector((s) => selectOpenTasks(s));
  const today = dayKey(Date.now());
  const due = open.filter((x) => isDueByToday(x, today));
  const rest = open.filter((x) => !isDueByToday(x, today)).slice(0, 60);
  const pick = (x: { id: string; content: string }): { id: string; content: string } => ({
    id: x.id,
    content: x.content,
  });
  return { today: due.map(pick), later: rest.map(pick) };
}

/**
 * Select for the task a session is about.
 *
 * Args:
 *   value: Selected task id.
 *   onChange: Called with the task id (undefined: none) and its content.
 */
export function FocusTaskSelect({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (taskId: string | undefined, content?: string) => void;
}): ReactNode {
  const { today, later } = useTaskChoices();
  const selected = useSelector((s) => (value ? s.getRecord('tasks', value) : undefined));
  if (!feature('taskcraft')) return null;
  const all = [...today, ...later];
  return (
    <select
      className="input"
      aria-label={t('Task')}
      value={value ?? ''}
      onChange={(e) => {
        const id = e.target.value || undefined;
        onChange(id, all.find((x) => x.id === id)?.content);
      }}
    >
      <option value="">{t('No task')}</option>
      {selected && !all.some((x) => x.id === selected.id) && (
        <option value={selected.id}>{selected.content}</option>
      )}
      {today.length > 0 && (
        <optgroup label={t('Today')}>
          {today.map((x) => (
            <option key={x.id} value={x.id}>
              {x.content}
            </option>
          ))}
        </optgroup>
      )}
      {later.length > 0 && (
        <optgroup label={t('Other tasks')}>
          {later.map((x) => (
            <option key={x.id} value={x.id}>
              {x.content}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

/**
 * The linked task of the running timer: open it, complete it, unlink it.
 *
 * Args:
 *   taskId: The linked task.
 *   compact: Icon-only (status bar).
 */
export function FocusTaskChip({
  taskId,
  compact = false,
}: {
  taskId: string;
  compact?: boolean;
}): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const task = useSelector((s) => s.getRecord('tasks', taskId));
  if (!task || !feature('taskcraft')) return null;
  const done = task.completedAt !== undefined;
  if (compact)
    return done ? null : (
      <button
        className="icon-btn focus-bar-complete"
        title={t('Complete “{name}”', { name: task.content })}
        aria-label={t('Complete task')}
        onClick={() => app.tasks.complete(task.id)}
      >
        <Check size={16} />
      </button>
    );
  return (
    <div className="focus-linked" data-testid="focus-linked-task">
      <button
        className="btn btn-sm btn-ghost"
        onClick={() => navigate(`/tasks/today?task=${task.id}`)}
      >
        <ListTodo size={14} /> <span className={done ? 'done-text' : ''}>{task.content}</span>
      </button>
      {!done && (
        <button className="btn btn-sm" onClick={() => app.tasks.complete(task.id)}>
          <Check size={14} /> {t('Complete task')}
        </button>
      )}
      <button
        className="icon-btn"
        aria-label={t('Remove link')}
        onClick={() => app.focus.updateTimer({ taskId: undefined })}
      >
        <X size={14} />
      </button>
    </div>
  );
}
