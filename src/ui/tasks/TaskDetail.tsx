/**
 * Task details: content, description, project/section, date (typed in
 * words, e.g. "jeden Fr 14 Uhr"), priority, labels, duration, deadline,
 * subtasks; complete and delete.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { dayKey } from '@core/habits/days';
import type { Task, TaskPriority } from '@core/model/types';
import { parseQuickAdd } from '@core/tasks/quickadd';
import { isDone, priorityColor } from '@core/tasks/tasks';
import {
  selectLabels,
  selectProjects,
  selectSections,
  selectTaskSettings,
} from '@data/services/tasks';
import { useApp, useSelector } from '../app/context';
import { Modal } from '../components/Modal';
import { dayLabel, priorityName } from './common';
import { t } from '@core/i18n';

/** The detail dialog of one task. */
export function TaskDetail({ id, onClose }: { id: string; onClose: () => void }): ReactNode {
  const app = useApp();
  const task = useSelector((s) => s.getRecord('tasks', id));
  const subtasks = useSelector((s) =>
    s.memo(`subtasks:${id}`, [s.collectionVersion('tasks')], () =>
      [...s.all('tasks')]
        .filter((x) => x.parentId === id)
        .sort((a, b) => (a.order < b.order ? -1 : 1)),
    ),
  );
  const projects = useSelector((s) => selectProjects(s));
  const sections = useSelector((s) => (task ? selectSections(s, task.projectId) : []));
  const labels = useSelector((s) => selectLabels(s));
  const settings = useSelector((s) => selectTaskSettings(s));
  const [dateText, setDateText] = useState('');
  const [newSub, setNewSub] = useState('');
  if (!task) return null;
  const today = dayKey(Date.now());
  const set = (patch: Partial<Task>): void => app.tasks.update(task.id, patch);
  const done = isDone(task);

  const applyDate = (): void => {
    const text = dateText.trim();
    if (!text) return;
    const parsed = parseQuickAdd(text, { today });
    if (parsed.due) set({ due: parsed.due });
    setDateText('');
  };

  return (
    <Modal
      title={t('Task')}
      onClose={onClose}
      wide
      footer={
        <>
          <button
            className="btn btn-danger"
            onClick={() => {
              app.tasks.delete(task.id);
              onClose();
            }}
          >
            <Trash2 size={15} /> {t('Delete')}
          </button>
          <span className="spacer" />
          <button
            className="btn btn-primary"
            onClick={() => {
              if (done) app.tasks.uncomplete(task.id);
              else app.tasks.complete(task.id);
              if (!task.due?.rrule) onClose();
            }}
          >
            <Check size={15} /> {done ? t('Reopen task') : t('Complete task')}
          </button>
        </>
      }
    >
      <div className="task-detail">
        <div className="task-detail-main">
          <input
            className="task-detail-title"
            defaultValue={task.content}
            aria-label={t('Task')}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== task.content &&
              set({ content: e.target.value.trim() })
            }
          />
          <textarea
            className="input task-detail-desc"
            rows={4}
            defaultValue={task.description ?? ''}
            placeholder={t('Description')}
            onBlur={(e) =>
              e.target.value !== (task.description ?? '') &&
              set({ description: e.target.value || undefined })
            }
          />
          <div className="task-detail-subs">
            <div className="faint">{t('Subtasks')}</div>
            {subtasks.map((s) => (
              <label key={s.id} className={`task-sub${isDone(s) ? ' done' : ''}`}>
                <input
                  type="checkbox"
                  checked={isDone(s)}
                  onChange={() =>
                    isDone(s) ? app.tasks.uncomplete(s.id) : app.tasks.complete(s.id)
                  }
                />
                {s.content}
              </label>
            ))}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSub.trim()) return;
                const parsed = app.tasks.parse(newSub);
                app.tasks.add(
                  app.tasks.fromParsed(parsed, {
                    projectId: task.projectId,
                    sectionId: task.sectionId,
                    parentId: task.id,
                  }),
                );
                setNewSub('');
              }}
            >
              <Plus size={15} className="faint" />
              <input
                className="input input-sm"
                placeholder={t('Add subtask')}
                value={newSub}
                onChange={(e) => setNewSub(e.target.value)}
              />
            </form>
          </div>
        </div>
        <div className="task-detail-side">
          <label className="task-field">
            <span>{t('Project')}</span>
            <select
              className="input"
              value={task.projectId}
              onChange={(e) => app.tasks.move(task.id, { projectId: e.target.value })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.inbox ? t('Inbox') : p.name}
                </option>
              ))}
            </select>
          </label>
          {sections.length > 0 && (
            <label className="task-field">
              <span>{t('Section')}</span>
              <select
                className="input"
                value={task.sectionId ?? ''}
                onChange={(e) => set({ sectionId: e.target.value || undefined })}
              >
                <option value="">{t('No section')}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="task-field">
            <span>{t('Date')}</span>
            {task.due && (
              <div className="row" style={{ gap: 6 }}>
                <strong>
                  {dayLabel(task.due.date, today)}
                  {task.due.time ? ` ${task.due.time}` : ''}
                </strong>
                {task.due.rrule && <span className="faint">↻ {task.due.text}</span>}
                <span className="spacer" />
                <button className="btn btn-sm btn-ghost" onClick={() => set({ due: undefined })}>
                  {t('Remove')}
                </button>
              </div>
            )}
            <input
              className="input"
              placeholder={t('e.g. tomorrow 9:00, every monday')}
              value={dateText}
              onChange={(e) => setDateText(e.target.value)}
              onBlur={applyDate}
              onKeyDown={(e) => e.key === 'Enter' && applyDate()}
            />
          </div>
          <label className="task-field">
            <span>{t('Priority')}</span>
            <select
              className="input"
              value={task.priority}
              style={{ color: priorityColor(task.priority) }}
              onChange={(e) => set({ priority: Number(e.target.value) as TaskPriority })}
            >
              {([1, 2, 3, 4] as TaskPriority[]).map((p) => (
                <option key={p} value={p}>
                  {priorityName(p, settings)}
                </option>
              ))}
            </select>
          </label>
          <label className="task-field">
            <span>{t('Labels')}</span>
            <input
              className="input"
              list="task-label-list"
              defaultValue={task.labels.join(', ')}
              placeholder={t('Comma separated')}
              onBlur={(e) => {
                const next = e.target.value
                  .split(',')
                  .map((l) => l.trim())
                  .filter(Boolean);
                next.forEach((l) => app.tasks.ensureLabel(l));
                if (next.join() !== task.labels.join()) set({ labels: next });
              }}
            />
            <datalist id="task-label-list">
              {labels.map((l) => (
                <option key={l.id} value={l.name} />
              ))}
            </datalist>
          </label>
          <label className="task-field">
            <span>{t('Duration (minutes)')}</span>
            <input
              className="input"
              type="number"
              min={0}
              step={5}
              defaultValue={task.duration ?? ''}
              onBlur={(e) =>
                set({ duration: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })
              }
            />
          </label>
          <label className="task-field">
            <span>{t('Deadline')}</span>
            <input
              className="input"
              type="date"
              value={task.deadline ?? ''}
              onChange={(e) => set({ deadline: e.target.value || undefined })}
            />
          </label>
        </div>
      </div>
    </Modal>
  );
}
