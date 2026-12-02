/**
 * Rem labels: rename and recolour the built-in origin labels ("Own notes",
 * "Imported"), add, edit and delete custom labels.
 */
import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { IMPORTED, OWN, builtinLabels } from '@core/labels/labels';
import type { RemLabel } from '@core/model/types';
import { selectSettings } from '@data/selectors';
import { useApp, useSelector } from '../../app/context';
import { useDialogs } from '../../components/Confirm';
import { REM_COLORS } from '../../components/RemIcon';
import { createLabel, useLabels } from '../../editor/labels';
import { t } from '@core/i18n';

/** Label settings. */
export function LabelsSection(): ReactNode {
  const app = useApp();
  const dialogs = useDialogs();
  const labels = useLabels();
  const stored = useSelector((s) => selectSettings(s).remLabels) ?? [];

  /** Stores a change of one label (built-in labels get an override entry). */
  const save = (id: string, patch: Partial<RemLabel>): void => {
    const base = stored.find((l) => l.id === id) ??
      builtinLabels().find((l) => l.id === id) ?? { id, name: '', color: 'gray' };
    const next = { ...base, ...patch };
    app.settings.update({
      remLabels: stored.some((l) => l.id === id)
        ? stored.map((l) => (l.id === id ? next : l))
        : [...stored, next],
    });
  };

  return (
    <div className="card col" style={{ gap: 12 }}>
      <h2 className="card-title">{t('Labels')}</h2>
      <p className="faint" style={{ margin: 0 }}>
        {t(
          'Imported cards get the label "Imported" automatically, everything you write is an own note. Add your own labels with Labels… in the command menu of a Rem.',
        )}
      </p>
      {labels.map((l) => {
        const builtin = l.id === OWN || l.id === IMPORTED;
        return (
          <div key={l.id} className="row label-row" data-testid="label-row">
            <select
              className="select"
              aria-label={t('Colour')}
              value={l.color}
              style={{ color: REM_COLORS[l.color] }}
              onChange={(e) => save(l.id, { color: e.target.value })}
            >
              {Object.keys(REM_COLORS).map((c) => (
                <option key={c} value={c} style={{ color: REM_COLORS[c] }}>
                  ● {c}
                </option>
              ))}
            </select>
            <input
              className="input"
              aria-label={t('Name')}
              value={l.name}
              onChange={(e) => save(l.id, { name: e.target.value })}
            />
            {!builtin && (
              <button
                className="icon-btn"
                aria-label={t('Delete label {name}', { name: l.name })}
                onClick={() =>
                  void dialogs
                    .confirm({
                      title: t('Delete label {name}?', { name: l.name }),
                      message: t('Rems keep their content; only the label disappears.'),
                      danger: true,
                    })
                    .then((ok) => ok && save(l.id, { deleted: true }))
                }
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        );
      })}
      <div>
        <button
          className="btn"
          onClick={() =>
            void dialogs
              .prompt({ title: t('New label'), label: t('Name') })
              .then((name) => name?.trim() && createLabel(app, name))
          }
        >
          <Plus size={15} /> {t('New label')}
        </button>
      </div>
    </div>
  );
}
