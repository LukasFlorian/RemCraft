/**
 * Quick add dialog (Q anywhere, "+ Add task"): one line with live
 * recognition of dates, recurrence, priority, #project, /section, @labels,
 * {deadline} and "for 30 min", highlighted in the input and shown as chips.
 * Enter adds the task and keeps the dialog open for the next one.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarDays, Clock, FileText, Flag, Hash, Repeat, Tag, Timer } from 'lucide-react';
import { toPlainText } from '@core/richtext/ops';
import { dayKey } from '@core/habits/days';
import type { QuickToken } from '@core/tasks/quickadd';
import { priorityColor } from '@core/tasks/tasks';
import { INBOX_ID, selectProjects, selectSections, selectTaskSettings } from '@data/services/tasks';
import { useApp, useSelector } from '../app/context';
import { Modal } from '../components/Modal';
import { feature } from '../app/channel';
import { dayLabel, formatMinutes, onQuickAdd, priorityName, ProjectDot } from './common';
import type { QuickAddDefaults } from './common';
import { t } from '@core/i18n';

/** Text with the recognised tokens highlighted (mirror behind the textarea). */
function Highlighted({ text, tokens }: { text: string; tokens: QuickToken[] }): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  tokens.forEach((tk, i) => {
    parts.push(text.slice(last, tk.start));
    parts.push(
      <mark key={i} className={`qa-token qa-${tk.kind}`}>
        {text.slice(tk.start, tk.end)}
      </mark>,
    );
    last = tk.end;
  });
  parts.push(text.slice(last));
  // A trailing newline/space must keep its height.
  return <>{parts}&#8203;</>;
}

/** The dialog (mounted once in the layout; opened through {@link openQuickAdd}). */
export function QuickAddHost(): ReactNode {
  const [defaults, setDefaults] = useState<QuickAddDefaults | null>(null);
  useEffect(() => onQuickAdd((d) => setDefaults(d)), []);
  // Q opens it anywhere (not while typing).
  useEffect(() => {
    if (!feature('taskcraft')) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'q' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('.modal-backdrop')) return;
      e.preventDefault();
      setDefaults({});
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!defaults) return null;
  return <QuickAddDialog defaults={defaults} onClose={() => setDefaults(null)} />;
}

/** Dialog contents. */
function QuickAddDialog({
  defaults,
  onClose,
}: {
  defaults: QuickAddDefaults;
  onClose: () => void;
}): ReactNode {
  const app = useApp();
  const settings = useSelector((s) => selectTaskSettings(s));
  const projects = useSelector((s) => selectProjects(s));
  const [text, setText] = useState(defaults.content ?? '');
  // Links stay for every task added in this dialog session.
  const links = defaults.links;
  const linkTitles = useSelector((s) =>
    (links ?? []).map((l) => (l.remId ? toPlainText(s.get(l.remId)?.text) : '')),
  );
  const [added, setAdded] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState(
    defaults.projectId ?? settings.quickAdd?.defaultProjectId ?? INBOX_ID,
  );
  const sections = useSelector((s) => selectSections(s, projectId));
  const [sectionId, setSectionId] = useState(defaults.sectionId);
  const ref = useRef<HTMLTextAreaElement>(null);
  const today = dayKey(Date.now());
  // Re-parse on every keystroke (names come from the store).
  const parsed = useMemo(() => app.tasks.parse(text), [app, text]);
  const project = projects.find((p) =>
    parsed.project ? p.name.toLowerCase() === parsed.project.toLowerCase() : p.id === projectId,
  );

  useEffect(() => ref.current?.focus(), []);

  const submit = (): void => {
    if (!parsed.content) return;
    const fields = app.tasks.fromParsed(parsed, {
      projectId,
      sectionId,
      parentId: defaults.parentId,
      ...(links?.length ? { links } : {}),
      ...(defaults.date && !parsed.due ? { due: { date: defaults.date } } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
    });
    app.tasks.add(fields);
    setAdded(fields.content);
    setText('');
    setDescription('');
    ref.current?.focus();
  };

  const chips: ReactNode[] = [];
  const due = parsed.due ?? (defaults.date ? { date: defaults.date } : undefined);
  if (due)
    chips.push(
      <span key="d" className="qa-chip qa-date">
        {due.rrule ? <Repeat size={13} /> : <CalendarDays size={13} />} {dayLabel(due.date, today)}
        {due.time ? ` ${due.time}` : ''}
        {due.rrule ? ` · ${due.text ?? ''}` : ''}
      </span>,
    );
  (links ?? []).forEach((l, i) => {
    if (l.remId)
      chips.push(
        <span key={`r${i}`} className="qa-chip qa-link">
          <FileText size={13} /> {linkTitles[i] || t('Untitled')}
        </span>,
      );
  });
  if (parsed.priority)
    chips.push(
      <span key="p" className="qa-chip" style={{ color: priorityColor(parsed.priority) }}>
        <Flag size={13} /> {priorityName(parsed.priority, settings)}
      </span>,
    );
  for (const l of parsed.labels)
    chips.push(
      <span key={`l${l}`} className="qa-chip qa-label">
        <Tag size={13} /> {l}
      </span>,
    );
  if (parsed.deadline)
    chips.push(
      <span key="dl" className="qa-chip qa-deadline">
        <Clock size={13} /> {t('Deadline {date}', { date: dayLabel(parsed.deadline, today) })}
      </span>,
    );
  if (parsed.duration)
    chips.push(
      <span key="du" className="qa-chip qa-duration">
        <Timer size={13} /> {formatMinutes(parsed.duration)}
      </span>,
    );

  return (
    <Modal title={t('Add task')} onClose={onClose}>
      <div className="quick-add">
        <div className="qa-input-wrap">
          <div className="qa-mirror" aria-hidden>
            <Highlighted text={text} tokens={parsed.tokens} />
          </div>
          <textarea
            ref={ref}
            className="qa-input"
            rows={1}
            value={text}
            placeholder={t('e.g. Exercise sheet 5 every friday 14:00 p1 #Uni @1-2h')}
            aria-label={t('Task')}
            onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <textarea
          className="qa-description"
          rows={2}
          value={description}
          placeholder={t('Description')}
          onChange={(e) => setDescription(e.target.value)}
        />
        {chips.length > 0 && <div className="qa-chips">{chips}</div>}
        {added && <p className="qa-added">{t('✓ Added “{name}”', { name: added })}</p>}
        <div className="qa-footer">
          <label className="qa-project">
            {project ? <ProjectDot color={project.color} /> : <Hash size={14} />}
            <select
              value={project?.id ?? projectId}
              aria-label={t('Project')}
              disabled={Boolean(parsed.project)}
              onChange={(e) => {
                setProjectId(e.target.value);
                setSectionId(undefined);
              }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.inbox ? t('Inbox') : p.name}
                </option>
              ))}
            </select>
          </label>
          {sections.length > 0 && !parsed.project && (
            <select
              className="qa-section"
              aria-label={t('Section')}
              value={sectionId ?? ''}
              onChange={(e) => setSectionId(e.target.value || undefined)}
            >
              <option value="">{t('No section')}</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn btn-primary" disabled={!parsed.content} onClick={submit}>
            {t('Add task')}
          </button>
        </div>
        <p className="qa-help faint">
          {t(
            'Recognised while typing: today, tomorrow, friday 14:00, 24.12., every weekday, jeden Mo und Fr, alle 2 Wochen, every! 3 days · p1–p4 · #project · /section · @label · {deadline} · for 30 min',
          )}
        </p>
      </div>
    </Modal>
  );
}
