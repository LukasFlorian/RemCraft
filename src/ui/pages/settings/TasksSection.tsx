/**
 * TaskCraft settings: start page, quick add (smart dates, default project),
 * names of the priorities, and resetting the customised sidebar and menu.
 */
import type { ReactNode } from 'react';
import type { TaskPriority } from '@core/model/types';
import { INBOX_ID, selectProjects, selectTaskSettings } from '@data/services/tasks';
import { useApp, useSelector } from '../../app/context';
import { Field, Switch } from '../../components/Controls';
import { priorityName } from '../../tasks/common';
import { t } from '@core/i18n';

/** The TaskCraft section. */
export function TasksSection(): ReactNode {
  const app = useApp();
  const s = useSelector((st) => selectTaskSettings(st));
  const projects = useSelector((st) => selectProjects(st));
  const names = s.priorityNames ?? ['', '', '', ''];
  return (
    <div className="col" style={{ gap: 18 }}>
      <Field label={t('Start page')}>
        <select
          className="input"
          style={{ maxWidth: 280 }}
          value={s.startPage ?? '/tasks/today'}
          onChange={(e) => app.tasks.updateSettings({ startPage: e.target.value })}
        >
          <option value="/tasks/today">{t('Today')}</option>
          <option value="/tasks/upcoming">{t('Upcoming')}</option>
          <option value="/tasks/inbox">{t('Inbox')}</option>
          {projects
            .filter((p) => !p.inbox)
            .map((p) => (
              <option key={p.id} value={`/tasks/project/${p.id}`}>
                {p.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label={t('Quick add')}>
        <div className="col" style={{ gap: 10 }}>
          <Switch
            checked={s.quickAdd?.smartDates !== false}
            onChange={(v) =>
              app.tasks.updateSettings({ quickAdd: { ...s.quickAdd, smartDates: v } })
            }
            label={t('Recognise dates while typing')}
          />
          <label className="row" style={{ gap: 8 }}>
            {t('Default project')}
            <select
              className="input"
              style={{ maxWidth: 240 }}
              value={s.quickAdd?.defaultProjectId ?? INBOX_ID}
              onChange={(e) =>
                app.tasks.updateSettings({
                  quickAdd: { ...s.quickAdd, defaultProjectId: e.target.value },
                })
              }
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.inbox ? t('Inbox') : p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Field>
      <Field label={t('Other apps in TaskCraft')}>
        <div className="col" style={{ gap: 10 }}>
          <Switch
            checked={s.examsInUpcoming !== false}
            onChange={(v) => app.tasks.updateSettings({ examsInUpcoming: v })}
            label={t('Show exams on their day in Upcoming')}
          />
          <p className="faint" style={{ margin: 0 }}>
            {t(
              'The agenda of Today (study, habits, exams, summary) is customised on the Today page.',
            )}
          </p>
        </div>
      </Field>
      <Field label={t('Names of the priorities')} hint={t('Empty: “Priority 1” … “Priority 4”.')}>
        <div className="priority-names">
          {([1, 2, 3, 4] as TaskPriority[]).map((p) => (
            <input
              key={p}
              className="input"
              placeholder={priorityName(p)}
              defaultValue={names[p - 1]}
              aria-label={t('Name of priority {n}', { n: p })}
              onBlur={(e) => {
                const next = [...names] as [string, string, string, string];
                next[p - 1] = e.target.value.trim();
                app.tasks.updateSettings({ priorityNames: next });
              }}
            />
          ))}
        </div>
      </Field>
      <Field label={t('Customisations')}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            className="btn btn-sm"
            onClick={() => app.tasks.updateSettings({ sidebar: undefined })}
          >
            {t('Reset the sidebar')}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => app.tasks.updateSettings({ taskMenu: undefined })}
          >
            {t('Reset the task menu')}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => app.tasks.updateSettings({ agenda: undefined })}
          >
            {t('Reset the agenda')}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => app.tasks.updateSettings({ views: undefined })}
          >
            {t('Reset all views')}
          </button>
        </div>
      </Field>
    </div>
  );
}
