/**
 * "From documents": the to-dos written in RemCraft documents (Rems with a
 * check box) in one list, grouped by document. Ticking one here ticks it in
 * the document; "Add as task" copies it into TaskCraft with a link back.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Check, FileText, ListPlus } from 'lucide-react';
import type { Rem, RemId } from '@core/model/types';
import { toPlainText } from '@core/richtext/ops';
import { useApp, useSelector } from '../app/context';
import { openQuickAdd } from './common';
import { t, tn } from '@core/i18n';

/** To-do Rems grouped by their document (documents in title order). */
function useDocumentTodos(showDone: boolean): { doc: Rem | undefined; todos: Rem[] }[] {
  const app = useApp();
  const todos = useSelector((s) =>
    s.memo(`remTodos:${showDone}`, [s.collectionVersion('rems')], () =>
      s.all('rems').filter((r) => r.todo === 'unfinished' || (showDone && r.todo === 'finished')),
    ),
  );
  const groups = new Map<RemId | '', Rem[]>();
  for (const r of todos) {
    const doc = r.isDocument ? r : [...app.rems.path(r.id)].reverse().find((x) => x.isDocument);
    const key = doc?.id ?? '';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([id, list]) => ({ doc: id ? app.store.get(id) : undefined, todos: list }))
    .sort((a, b) =>
      toPlainText(a.doc?.text).localeCompare(toPlainText(b.doc?.text), undefined, {
        sensitivity: 'base',
      }),
    );
}

/** The page. */
export function FromDocumentsView(): ReactNode {
  const app = useApp();
  const navigate = useNavigate();
  const [showDone, setShowDone] = useState(false);
  const groups = useDocumentTodos(showDone);
  const open = groups.reduce(
    (n, g) => n + g.todos.filter((r) => r.todo === 'unfinished').length,
    0,
  );
  return (
    <div className="main-scroll">
      <div className="page tasks-page">
        <div className="page-header tasks-header">
          <div>
            <h1 className="tasks-title">{t('From documents')}</h1>
            <div className="faint tasks-sub">{tn('{n} open to-do', '{n} open to-dos', open)}</div>
          </div>
          <span className="spacer" />
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
            />
            {t('Show done')}
          </label>
        </div>
        {groups.length === 0 && (
          <div className="tasks-empty faint">
            {t('No to-dos in your documents. Type [] at the start of a Rem to make one.')}
          </div>
        )}
        {groups.map(({ doc, todos }) => (
          <section key={doc?.id ?? '_'} className="task-group">
            <h3 className="tasks-group-title">
              <FileText size={15} />
              <button className="doc-task-name" onClick={() => doc && navigate(`/rem/${doc.id}`)}>
                {doc ? toPlainText(doc.text) || t('Untitled') : t('Without document')}
              </button>
              <span className="faint">{todos.length}</span>
            </h3>
            <div className="task-group-items">
              {todos.map((r) => {
                const done = r.todo === 'finished';
                return (
                  <div
                    key={r.id}
                    className={`task-item task-row${done ? ' done' : ''}`}
                    data-testid="doc-todo"
                  >
                    <button
                      className={`task-check p4${done ? ' checked' : ''}`}
                      style={{ ['--prio' as string]: 'var(--text-faint)' }}
                      aria-label={done ? t('Reopen task') : t('Complete task')}
                      onClick={() =>
                        app.rems.update(r.id, { todo: done ? 'unfinished' : 'finished' })
                      }
                    >
                      <Check size={11} strokeWidth={3} />
                    </button>
                    <div
                      className="task-main"
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        doc &&
                        navigate(doc.id === r.id ? `/rem/${r.id}` : `/rem/${doc.id}?focus=${r.id}`)
                      }
                    >
                      <div className="task-content">{toPlainText(r.text) || t('Untitled')}</div>
                    </div>
                    <button
                      className="icon-btn task-more"
                      title={t('Add as task')}
                      aria-label={t('Add as task')}
                      onClick={() =>
                        openQuickAdd({
                          content: toPlainText(r.text),
                          links: [{ remId: doc?.id ?? r.id }],
                        })
                      }
                    >
                      <ListPlus size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
