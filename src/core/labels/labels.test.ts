import { describe, expect, it } from 'vitest';
import type { SlideInfo } from '../model/types';
import {
  IMPORTED,
  OWN,
  allLabels,
  customLabelsOf,
  effectiveOrigin,
  originOf,
  splitByOrigin,
  toggleLabel,
  withOrigin,
} from './labels';

describe('rem labels', () => {
  it('derives the origin from card-file imports unless set explicitly', () => {
    expect(originOf({})).toBe(OWN);
    expect(originOf({ fokus: { file: 'a', key: 'k' } })).toBe(IMPORTED);
    expect(originOf({ fokus: { file: 'a', key: 'k' }, labels: [OWN] })).toBe(OWN);
    expect(originOf({ labels: [IMPORTED, 'x'] })).toBe(IMPORTED);
  });

  it('sets the origin and toggles custom labels', () => {
    expect(withOrigin({ labels: ['x', OWN] }, IMPORTED)).toEqual([IMPORTED, 'x']);
    expect(toggleLabel({ labels: ['x'] }, 'x')).toBeUndefined();
    expect(toggleLabel({}, 'x')).toEqual(['x']);
    expect(customLabelsOf({ labels: [OWN, 'x'] })).toEqual(['x']);
  });

  it('merges built-in and custom labels from the settings', () => {
    const labels = allLabels({
      remLabels: [
        { id: OWN, name: 'Mine', color: 'red' },
        { id: 'x', name: 'Exam', color: 'orange' },
        { id: 'y', name: 'Gone', color: 'gray', deleted: true },
      ],
    });
    expect(labels.map((l) => l.name)).toEqual(['Mine', 'Imported', 'Exam']);
    expect(labels[0]!.color).toBe('red');
  });

  it('splits Rems by origin keeping their order', () => {
    const rems = [{ id: 1 }, { id: 2, fokus: { file: 'f', key: 'k' } }, { id: 3 }];
    const [own, imported] = splitByOrigin(rems);
    expect(own.map((r) => r.id)).toEqual([1, 3]);
    expect(imported.map((r) => r.id)).toEqual([2]);
  });
});

describe('effectiveOrigin', () => {
  it('inherits the origin from imported ancestors up to the slide', () => {
    type R = {
      id: string;
      parent?: string;
      labels?: string[];
      fokus?: { file: string; key: string };
      slide?: SlideInfo;
      isDocument: boolean;
    };
    const rems: Record<string, R> = {
      slide: { id: 'slide', isDocument: false, slide: { page: 1 } as SlideInfo },
      card: { id: 'card', parent: 'slide', isDocument: false, fokus: { file: 'f', key: 'k' } },
      option: { id: 'option', parent: 'card', isDocument: false },
      mine: { id: 'mine', parent: 'card', isDocument: false, labels: [OWN] },
      note: { id: 'note', parent: 'slide', isDocument: false },
    };
    const parentOf = (r: R): R | undefined => (r.parent ? rems[r.parent] : undefined);
    const origin = (id: string): string => effectiveOrigin(rems[id]!, parentOf as never);
    expect(origin('option')).toBe(IMPORTED);
    expect(origin('mine')).toBe(OWN);
    expect(origin('note')).toBe(OWN);
  });
});
