/**
 * Picks RemCraft content for a task link: documents (incl. slide decks) and
 * exams, filtered by a search line.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { GraduationCap } from 'lucide-react';
import type { TaskLink } from '@core/model/types';
import { toPlainText } from '@core/richtext/ops';
import { fold } from '@core/search/search';
import { selectExams } from '@data/selectors';
import { useApp, useSelector } from '../app/context';
import { Modal } from '../components/Modal';
import { RemIcon } from '../components/RemIcon';
import { t } from '@core/i18n';

/**
 * The picker dialog.
 *
 * Args:
 *   onPick: Called with the chosen link.
 *   onClose: Closes the dialog.
 */
export function LinkPicker({
  onPick,
  onClose,
}: {
  onPick: (link: TaskLink) => void;
  onClose: () => void;
}): ReactNode {
  const app = useApp();
  const [query, setQuery] = useState('');
  const docs = useSelector((s) =>
    s.memo('linkTargets', [s.collectionVersion('rems')], () =>
      s.all('rems').filter((r) => r.isDocument && !r.isTemplate),
    ),
  );
  const exams = useSelector((s) => selectExams(s));
  const q = fold(query.trim());
  const docHits = docs.filter((d) => fold(toPlainText(d.text)).includes(q)).slice(0, 40);
  const examHits = exams.filter((e) => fold(e.name).includes(q)).slice(0, 10);
  const pick = (link: TaskLink): void => {
    onPick(link);
    onClose();
  };
  return (
    <Modal title={t('Link to RemCraft')} onClose={onClose}>
      <input
        className="input"
        autoFocus
        placeholder={t('Search documents and exams')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="search-results">
        {examHits.map((e) => (
          <button key={e.id} className="menu-item" onClick={() => pick({ examId: e.id })}>
            <GraduationCap size={16} />
            <span className="ellipsis">{t('Exam: {name}', { name: e.name })}</span>
          </button>
        ))}
        {docHits.map((d) => (
          <button key={d.id} className="menu-item" onClick={() => pick({ remId: d.id })}>
            <RemIcon rem={d} size={16} />
            <span className="ellipsis">{app.rems.title(d.id) || t('Untitled')}</span>
          </button>
        ))}
        {docHits.length + examHits.length === 0 && <p className="faint">{t('Nothing found.')}</p>}
      </div>
    </Modal>
  );
}
