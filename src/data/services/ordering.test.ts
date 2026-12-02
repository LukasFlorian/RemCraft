/**
 * Sibling order robustness: Rems sharing an order key (older card imports,
 * concurrent edits) must still move, insert and paste exactly where asked.
 */
import { describe, expect, it } from 'vitest';
import { toPlainText, rt } from '@core/richtext/ops';
import { MemoryAdapter } from '../persistence/memory';
import { RemCraftApp } from '../app';

/** Fresh app without seed data or backend. */
async function makeApp(): Promise<RemCraftApp> {
  return RemCraftApp.create({ persistence: new MemoryAdapter(), backend: null, seed: false });
}

/** Titles of the children of a Rem in display order. */
const titles = (app: RemCraftApp, parentId: string): string[] =>
  app.store.children(parentId).map((r) => toPlainText(r.text));

/** A document with children a..d that all share one order key. */
async function tiedDoc(): Promise<{ app: RemCraftApp; doc: string; ids: string[] }> {
  const app = await makeApp();
  const doc = app.rems.createDocument(null, 'D').id;
  const ids = ['a', 'b', 'c', 'd'].map(
    (t) => app.rems.create({ parentId: doc }, { text: rt(t) }).id,
  );
  app.store.transact((tx) => ids.forEach((id) => tx.update('rems', id, { order: 'a0' })));
  return { app, doc, ids };
}

describe('sibling order keys', () => {
  it('moves a Rem up among siblings with equal keys', async () => {
    const { app, doc } = await tiedDoc();
    const visible = titles(app, doc);
    const last = app.store.children(doc).at(-1)!;
    expect(app.rems.moveUp(last.id)).toBe(true);
    const expected = [...visible];
    expected.splice(visible.length - 2, 0, expected.pop()!);
    expect(titles(app, doc)).toEqual(expected);
  });

  it('inserts and pastes right after the given sibling', async () => {
    const { app, doc } = await tiedDoc();
    const first = app.store.children(doc)[0]!;
    app.rems.create({ parentId: doc, afterId: first.id }, { text: rt('new') });
    expect(titles(app, doc)[1]).toBe('new');
    app.io.pasteAt({ parentId: doc, afterId: first.id }, '- p1\n- p2\n');
    expect(titles(app, doc).slice(0, 3)).toEqual([toPlainText(first.text), 'p1', 'p2']);
  });

  it('copies only the given Rems when a filter is passed', async () => {
    const app = await makeApp();
    const doc = app.rems.createDocument(null, 'D').id;
    const parent = app.rems.create({ parentId: doc }, { text: rt('parent') });
    const child = app.rems.create({ parentId: parent.id }, { text: rt('child') });
    expect(app.io.exportMarkdown([parent.id], true, new Set([parent.id]))).toBe('- parent\n');
    expect(app.io.exportMarkdown([parent.id], true, new Set([parent.id, child.id]))).toBe(
      '- parent\n    - child\n',
    );
    expect(app.io.exportMarkdown([parent.id])).toBe('- parent\n    - child\n');
  });
});
