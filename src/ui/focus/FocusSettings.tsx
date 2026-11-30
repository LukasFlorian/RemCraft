/**
 * Settings of the focus timer: daily goal, alarm sound and volume, automatic
 * starts, notifications, tab title, own routines and categories.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Archive, ArchiveRestore, Bell, Pencil, Plus, Trash2 } from 'lucide-react';
import { cycleMinutes, formatDuration } from '@core/focus/focus';
import type { FocusRoutine, FocusSettings } from '@core/model/types';
import { newId } from '@core/util/ids';
import { FOCUS_COLORS, selectFocusCategories, selectFocusSettings } from '@data/services/focus';
import { useApp, useSelector } from '../app/context';
import { Field, Switch } from '../components/Controls';
import { Modal } from '../components/Modal';
import { playAlarm, requestNotifications, unlockAudio } from './alarm';
import { ring, silence } from './useFocus';
import { t } from '@core/i18n';

/** The settings dialog. */
export function FocusSettingsDialog({ onClose }: { onClose: () => void }): ReactNode {
  const app = useApp();
  const s = useSelector((st) => selectFocusSettings(st));
  const categories = useSelector((st) => selectFocusCategories(st, true));
  const [routine, setRoutine] = useState<FocusRoutine | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const set = (patch: Partial<FocusSettings>): void => app.focus.updateSettings(patch);

  return (
    <Modal title={t('Focus settings')} onClose={onClose} wide>
      <div className="col focus-settings" style={{ gap: 18 }}>
        <Field
          label={t('Daily goal')}
          hint={t('Shown on the timer and in the statistics; 0 turns it off.')}
        >
          <label className="row" style={{ gap: 6 }}>
            <input
              className="input"
              type="number"
              min={0}
              step={15}
              style={{ width: 90 }}
              value={s.dailyGoalMinutes}
              onChange={(e) => set({ dailyGoalMinutes: Math.max(0, Number(e.target.value) || 0) })}
            />
            {t('minutes per day')}
          </label>
        </Field>

        <Field label={t('Alarm')} hint={t('Rings like an alarm clock when a block or break ends.')}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <select
              className="input"
              aria-label={t('Alarm sound')}
              value={s.sound}
              onChange={(e) => set({ sound: e.target.value as FocusSettings['sound'] })}
            >
              <option value="bell">{t('Alarm clock')}</option>
              <option value="digital">{t('Digital')}</option>
              <option value="soft">{t('Soft chime')}</option>
              <option value="none">{t('Silent')}</option>
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              aria-label={t('Volume')}
              value={s.volume}
              onChange={(e) => set({ volume: Number(e.target.value) })}
            />
            <button
              className="btn btn-sm"
              onClick={() => {
                unlockAudio();
                ring(playAlarm(s.sound, s.volume, 3));
                window.setTimeout(silence, 3000);
              }}
            >
              <Bell size={14} /> {t('Test alarm')}
            </button>
          </div>
        </Field>

        <div className="col" style={{ gap: 10 }}>
          <Switch
            checked={s.autoStartBreaks}
            onChange={(v) => set({ autoStartBreaks: v })}
            label={t('Start breaks automatically')}
          />
          <Switch
            checked={s.autoStartFocus}
            onChange={(v) => set({ autoStartFocus: v })}
            label={t('Start the next focus block automatically')}
          />
          <Switch
            checked={s.notify}
            onChange={(v) => {
              if (v) requestNotifications();
              set({ notify: v });
            }}
            label={t('System notification when a phase ends')}
          />
          <Switch
            checked={s.tabTitle}
            onChange={(v) => set({ tabTitle: v })}
            label={t('Countdown in the browser tab')}
          />
          <Switch
            checked={s.lightsDown}
            onChange={(v) => set({ lightsDown: v })}
            label={t('Lights down: dim everything around the timer during focus')}
          />
        </div>

        <Field group label={t('Own routines')}>
          <div className="col" style={{ gap: 6 }}>
            {s.routines.length === 0 && (
              <span className="faint">{t('Create routines with your own durations.')}</span>
            )}
            {s.routines.map((r) => (
              <div key={r.id} className="row focus-settings-row">
                <strong>{r.name}</strong>
                <span className="faint">
                  {r.focus}/{r.short}/{r.long} · {r.rounds}× ·{' '}
                  {formatDuration(cycleMinutes(r) * 60)}
                </span>
                <span className="spacer" />
                <button className="icon-btn" aria-label={t('Edit')} onClick={() => setRoutine(r)}>
                  <Pencil size={14} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={t('Delete')}
                  onClick={() => app.focus.deleteRoutine(r.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {routine ? (
              <RoutineForm
                routine={routine}
                onSave={(r) => (app.focus.saveRoutine(r), setRoutine(null))}
                onCancel={() => setRoutine(null)}
              />
            ) : (
              <button
                className="btn btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() =>
                  setRoutine({ id: newId(), name: '', focus: 30, short: 5, long: 20, rounds: 4 })
                }
              >
                <Plus size={14} /> {t('New routine')}
              </button>
            )}
          </div>
        </Field>

        <Field group label={t('Categories')}>
          <div className="col" style={{ gap: 6 }}>
            {categories.map((c) => (
              <div key={c.id} className={`row focus-settings-row${c.archived ? ' faint' : ''}`}>
                <select
                  className="focus-color-select"
                  aria-label={t('Colour')}
                  value={c.color}
                  style={{ background: c.color }}
                  onChange={(e) => app.focus.updateCategory(c.id, { color: e.target.value })}
                >
                  {FOCUS_COLORS.map((col) => (
                    <option key={col} value={col} style={{ background: col }}>
                      {col}
                    </option>
                  ))}
                </select>
                <input
                  className="input input-sm"
                  defaultValue={c.name}
                  aria-label={t('Name')}
                  onBlur={(e) =>
                    e.target.value.trim() &&
                    e.target.value !== c.name &&
                    app.focus.updateCategory(c.id, { name: e.target.value.trim() })
                  }
                />
                <label className="row faint" style={{ gap: 4 }}>
                  <input
                    type="radio"
                    name="focus-default-category"
                    checked={s.defaultCategoryId === c.id}
                    onChange={() => set({ defaultCategoryId: c.id })}
                  />
                  {t('Default')}
                </label>
                <button
                  className="icon-btn"
                  aria-label={c.archived ? t('Restore') : t('Archive')}
                  title={c.archived ? t('Restore') : t('Archive')}
                  onClick={() =>
                    app.focus.updateCategory(c.id, { archived: c.archived ? undefined : true })
                  }
                >
                  {c.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                </button>
              </div>
            ))}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newCategory.trim()) return;
                app.focus.createCategory(newCategory);
                setNewCategory('');
              }}
            >
              <input
                className="input input-sm"
                placeholder={t('New category, e.g. a course')}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
              <button className="btn btn-sm" type="submit" disabled={!newCategory.trim()}>
                <Plus size={14} /> {t('Add')}
              </button>
            </form>
            {s.defaultCategoryId && (
              <button
                className="btn btn-sm btn-ghost"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => set({ defaultCategoryId: undefined })}
              >
                {t('No default category')}
              </button>
            )}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

/** Editor of one routine. */
function RoutineForm({
  routine,
  onSave,
  onCancel,
}: {
  routine: FocusRoutine;
  onSave: (r: FocusRoutine) => void;
  onCancel: () => void;
}): ReactNode {
  const [r, setR] = useState(routine);
  const num = (
    key: 'focus' | 'short' | 'long' | 'rounds',
    label: string,
    max: number,
  ): ReactNode => (
    <label className="col focus-num" style={{ gap: 2 }}>
      <span className="faint">{label}</span>
      <input
        className="input input-sm"
        type="number"
        min={1}
        max={max}
        value={r[key]}
        onChange={(e) =>
          setR({ ...r, [key]: Math.min(max, Math.max(1, Number(e.target.value) || 1)) })
        }
      />
    </label>
  );
  return (
    <div className="card col" style={{ gap: 10 }}>
      <input
        className="input"
        placeholder={t('Name of the routine')}
        value={r.name}
        onChange={(e) => setR({ ...r, name: e.target.value })}
      />
      <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {num('focus', t('Focus (min)'), 240)}
        {num('short', t('Short break (min)'), 60)}
        {num('long', t('Long break (min)'), 120)}
        {num('rounds', t('Focus blocks'), 12)}
      </div>
      <span className="faint">
        {t('Whole cycle')}: {formatDuration(cycleMinutes(r) * 60)}
      </span>
      <div className="row">
        <button
          className="btn btn-primary btn-sm"
          disabled={!r.name.trim()}
          onClick={() => onSave({ ...r, name: r.name.trim() })}
        >
          {t('Save')}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>
          {t('Cancel')}
        </button>
      </div>
    </div>
  );
}
