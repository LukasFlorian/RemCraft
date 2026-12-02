/**
 * Rem labels in the outliner: chips next to a Rem and the label menu
 * (origin "Own notes"/"Imported" plus custom labels). See `core/labels`.
 */
import { useContext } from 'react';
import type { ReactNode } from 'react';
import { Check, Plus, Settings2 } from 'lucide-react';
import {
  IMPORTED,
  OWN,
  allLabels,
  customLabelsOf,
  effectiveOrigin,
  originOf,
  toggleLabel,
  withOrigin,
} from '@core/labels/labels';
import type { Rem, RemLabel } from '@core/model/types';
import { newId } from '@core/util/ids';
import type { RemCraftApp } from '@data/app';
import { selectSettings } from '@data/selectors';
import { feature } from '../app/channel';
import { useApp, useSelector } from '../app/context';
import { useDialogs } from '../components/Confirm';
import { Menu } from '../components/Menu';
import type { MenuEntry } from '../components/Menu';
import { REM_COLORS } from '../components/RemIcon';
import { useOpenSettings } from '../pages/settings/SettingsPage';
import { OutlinerContext, useController, useControllerState } from './controller';
import { t } from '@core/i18n';

/** Colours handed out to new labels in turn. */
const NEW_LABEL_COLORS = ['orange', 'purple', 'pink', 'teal', 'yellow', 'red', 'gray'];

/** All labels (built-in and custom), live. */
export function useLabels(): RemLabel[] {
  const stored = useSelector((s) => selectSettings(s).remLabels);
  return allLabels({ remLabels: stored });
}

/** CSS colour of a label. */
export function labelColor(label: Pick<RemLabel, 'color'>): string {
  return REM_COLORS[label.color] ?? REM_COLORS.gray!;
}

/**
 * Creates a custom label.
 *
 * @returns The new label.
 */
export function createLabel(app: RemCraftApp, name: string): RemLabel {
  const stored = app.settings.get().remLabels ?? [];
  const custom = stored.filter((l) => l.id !== OWN && l.id !== IMPORTED);
  const label: RemLabel = {
    id: newId(),
    name: name.trim(),
    color: NEW_LABEL_COLORS[custom.length % NEW_LABEL_COLORS.length]!,
  };
  app.settings.update({ remLabels: [...stored, label] });
  return label;
}

/** Small coloured chip of one label. */
function LabelChip({ label, onClick }: { label: RemLabel; onClick: () => void }): ReactNode {
  return (
    <button
      className="label-chip"
      style={{ ['--label-color' as string]: labelColor(label) }}
      title={t('Labels…')}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {label.name}
    </button>
  );
}

/**
 * Label chips of a Rem: its custom labels and - on the topmost Rem of an
 * imported subtree - the "Imported" label (own notes are the default and
 * carry no chip). In an outliner that already groups by origin the origin
 * chip of top-level Rems is left out.
 */
export function LabelChips({ rem, instance }: { rem: Rem; instance: string }): ReactNode {
  const app = useApp();
  const controller = useController();
  const labels = useLabels();
  const parent = useSelector((s) => (rem.parentId ? s.get(rem.parentId) : undefined));
  const outliner = useContext(OutlinerContext);
  if (!feature('remLabels')) return null;
  const parentOf = (r: Rem): Rem | undefined =>
    r.parentId ? app.store.get(r.parentId) : undefined;
  const imported = effectiveOrigin(rem, parentOf) === IMPORTED;
  const parentImported = parent ? effectiveOrigin(parent, parentOf) === IMPORTED : false;
  const groupedTop = Boolean(outliner?.grouped) && rem.parentId === outliner?.rootId;
  const shown: RemLabel[] = [];
  if (imported && !parentImported && !groupedTop) {
    const l = labels.find((x) => x.id === IMPORTED);
    if (l) shown.push(l);
  }
  for (const id of customLabelsOf(rem)) {
    const l = labels.find((x) => x.id === id);
    if (l) shown.push(l);
  }
  if (shown.length === 0) return null;
  const open = (): void => controller.setLabelMenu({ instance, remId: rem.id });
  return (
    <span className="label-chips">
      {shown.map((l) => (
        <LabelChip key={l.id} label={l} onClick={open} />
      ))}
    </span>
  );
}

/** The label menu of a Rem, shown while the controller says so. */
export function LabelMenu({
  rem,
  instance,
  anchor,
}: {
  rem: Rem;
  instance: string;
  anchor: HTMLElement | null;
}): ReactNode {
  const app = useApp();
  const controller = useController();
  const dialogs = useDialogs();
  const openSettings = useOpenSettings();
  const labels = useLabels();
  const open = useControllerState(
    (s) => s.labelMenu?.instance === instance && s.labelMenu.remId === rem.id,
  );
  if (!open || !anchor) return null;
  const close = (): void => controller.setLabelMenu(null);
  const origin = originOf(rem);
  const custom = customLabelsOf(rem);
  const dot = (l: RemLabel, checked: boolean): ReactNode => (
    <span className="label-dot" style={{ ['--label-color' as string]: labelColor(l) }}>
      {checked && <Check size={11} />}
    </span>
  );
  const entries: MenuEntry[] = [{ heading: t('Origin') }];
  for (const l of labels.filter((x) => x.id === OWN || x.id === IMPORTED))
    entries.push({
      label: l.name,
      icon: dot(l, origin === l.id),
      onSelect: () =>
        app.rems.update(rem.id, { labels: withOrigin(rem, l.id as typeof OWN | typeof IMPORTED) }),
    });
  const customLabels = labels.filter((x) => x.id !== OWN && x.id !== IMPORTED);
  entries.push({ heading: t('Labels') });
  for (const l of customLabels)
    entries.push({
      label: l.name,
      icon: dot(l, custom.includes(l.id)),
      onSelect: () => app.rems.update(rem.id, { labels: toggleLabel(rem, l.id) }),
    });
  entries.push(
    {
      label: t('New label…'),
      icon: <Plus size={15} />,
      onSelect: () =>
        void dialogs.prompt({ title: t('New label'), label: t('Name') }).then((name) => {
          if (!name?.trim()) return;
          const label = createLabel(app, name);
          const current = app.store.get(rem.id);
          if (current) app.rems.update(rem.id, { labels: toggleLabel(current, label.id) });
        }),
    },
    {
      label: t('Manage labels'),
      icon: <Settings2 size={15} />,
      onSelect: () => openSettings('labels'),
    },
  );
  return <Menu anchor={anchor} entries={entries} onClose={close} />;
}
