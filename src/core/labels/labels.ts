/**
 * Rem labels: lightweight markers on Rems, independent of the text.
 *
 * Two built-in *origin* labels tell own notes and imported content apart and
 * are assigned automatically: a Rem counts as imported when it came from a
 * card file (`fokus` origin) or a file import, otherwise it is an own note.
 * The user can override the origin per Rem and add any number of custom
 * labels (name + colour, synced in the settings).
 */
import type { Rem, RemLabel, Settings } from '../model/types';
import { t } from '../i18n';

/** Id of the built-in label for the user's own notes. */
export const OWN = 'own';
/** Id of the built-in label for imported cards and notes. */
export const IMPORTED = 'imported';

/** Origin of a Rem. */
export type Origin = typeof OWN | typeof IMPORTED;

/** The built-in labels (names translated at call time). */
export function builtinLabels(): RemLabel[] {
  return [
    { id: OWN, name: t('Own notes'), color: 'green' },
    { id: IMPORTED, name: t('Imported'), color: 'blue' },
  ];
}

/**
 * All labels: the built-in ones (possibly renamed/recoloured in the settings)
 * followed by the custom ones; deleted custom labels are left out.
 *
 * @param settings Synced settings (only `remLabels` is read).
 */
export function allLabels(settings: Pick<Settings, 'remLabels'>): RemLabel[] {
  const stored = settings.remLabels ?? [];
  const byId = new Map(stored.map((l) => [l.id, l]));
  const builtins = builtinLabels().map((b) => {
    const s = byId.get(b.id);
    return s ? { ...b, name: s.name || b.name, color: s.color || b.color } : b;
  });
  const custom = stored.filter((l) => l.id !== OWN && l.id !== IMPORTED && !l.deleted);
  return [...builtins, ...custom];
}

/**
 * Origin of a Rem: an explicit origin label wins, otherwise it is derived
 * (cards from a card file are imported, everything else is an own note).
 */
export function originOf(rem: Pick<Rem, 'labels' | 'fokus'>): Origin {
  if (rem.labels?.includes(IMPORTED)) return IMPORTED;
  if (rem.labels?.includes(OWN)) return OWN;
  // Explanations and cards of a card file are imported; Fokus notes are the user's own.
  return rem.fokus ? IMPORTED : OWN;
}

/** Custom (non-origin) label ids of a Rem. */
export function customLabelsOf(rem: Pick<Rem, 'labels'>): string[] {
  return (rem.labels ?? []).filter((id) => id !== OWN && id !== IMPORTED);
}

/**
 * Label list after setting the origin of a Rem (custom labels are kept).
 * Returns `undefined` when nothing remains, so the field can be dropped.
 */
export function withOrigin(rem: Pick<Rem, 'labels'>, origin: Origin): string[] | undefined {
  const next = [origin, ...customLabelsOf(rem)];
  return next.length ? next : undefined;
}

/** Label list after toggling a custom label on a Rem. */
export function toggleLabel(rem: Pick<Rem, 'labels'>, id: string): string[] | undefined {
  const current = rem.labels ?? [];
  const next = current.includes(id) ? current.filter((l) => l !== id) : [...current, id];
  return next.length ? next : undefined;
}

/**
 * Splits Rems into own notes and imported ones, keeping their order.
 *
 * @returns `[own, imported]`.
 */
export function splitByOrigin<T extends Pick<Rem, 'labels' | 'fokus'>>(
  rems: readonly T[],
): [T[], T[]] {
  const own: T[] = [];
  const imported: T[] = [];
  for (const r of rems) (originOf(r) === IMPORTED ? imported : own).push(r);
  return [own, imported];
}

/**
 * Origin of a Rem including inherited ones: children of an imported card
 * (its answer options, list items) are imported too. The walk stops at
 * slides and documents, which are containers rather than content.
 *
 * @param rem The Rem.
 * @param parentOf Looks up the parent of a Rem.
 */
export function effectiveOrigin<T extends Pick<Rem, 'labels' | 'fokus' | 'slide' | 'isDocument'>>(
  rem: T,
  parentOf: (rem: T) => T | undefined,
): Origin {
  for (let cur: T | undefined = rem; cur; cur = parentOf(cur)) {
    if (cur.labels?.includes(IMPORTED) || cur.fokus) return IMPORTED;
    if (cur.labels?.includes(OWN) || cur.slide || cur.isDocument) return OWN;
  }
  return OWN;
}
