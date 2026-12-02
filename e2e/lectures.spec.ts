/**
 * End-to-end tests of the lecture features (Fokus port) and sharing:
 * demo course → live lecture → analysis, and sharing a course as a file
 * that is imported again as an independent copy.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/lectures');
  await page.getByRole('button', { name: 'Create demo course' }).click();
  // The demo opens its slide deck in lecture mode.
  await expect(page.getByRole('button', { name: 'Start lecture' })).toBeVisible({
    timeout: 20_000,
  });
});

test('runs a lecture on the demo deck and shows the analysis', async ({ page }) => {
  await expect(
    page.locator('[data-w="current"] canvas, [data-w="current"] img').first(),
  ).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-w="current"] .widget-title')).toHaveText('Slide 2');
  await page.getByRole('button', { name: 'Start lecture' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Start/ }).click();
  await page.keyboard.press('w');
  await expect(page.getByRole('button', { name: 'Important', exact: true })).toHaveClass(
    /active|btn-primary/,
  );
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Time per slide' })).toBeVisible();
  await expect(page.getByText('Drift noticed').first()).toBeVisible();
});

test('shares a course as a file and imports it as a copy', async ({ page }) => {
  await page
    .getByRole('treeitem', { name: /Demo-Kurs/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Flashcards only' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'As file' }).click(),
  ]);
  const file = await download.path();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Import' }).first().click();
  await page.getByRole('button', { name: /Share \(/ }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Choose file/ }).click(),
  ]);
  await chooser.setFiles({
    name: 'kurs.remcraft.json',
    mimeType: 'application/json',
    buffer: readFileSync(file!),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click();
  // Two independent course folders now exist.
  await expect(page.getByRole('treeitem', { name: /Demo-Kurs/ })).toHaveCount(2);
});

test('text boxes keep their text, can be deselected and move in one undo step', async ({
  page,
}) => {
  const slide = page.locator('[data-w="current"] .boxes-layer');
  const box = (n: number) => slide.locator('.text-box').nth(n);
  await page.getByTitle('Textfeld (T)').click();
  const area = await slide.boundingBox();
  if (!area) throw new Error('no slide');

  // First box: type, then create a second box elsewhere - the text must stay.
  await page.mouse.click(area.x + area.width * 0.2, area.y + area.height * 0.2);
  await expect(slide.locator('textarea')).toBeFocused();
  await page.keyboard.type('Erstes');
  await page.mouse.click(area.x + area.width * 0.2, area.y + area.height * 0.6);
  await expect(slide.locator('textarea')).toBeFocused();
  await page.keyboard.type('Zweites');
  await page.getByTitle('Select / highlight text (Esc)').click();
  await expect(box(0)).toHaveText('Erstes');
  await expect(box(1)).toHaveText('Zweites');

  // Select, then click on an empty spot: the box is deselected.
  await box(0).click();
  await expect(box(0)).toHaveClass(/selected/);
  await page.mouse.click(area.x + area.width * 0.8, area.y + area.height * 0.9);
  await expect(box(0)).not.toHaveClass(/selected/);

  // Drag in many steps; a single undo restores the start position.
  const before = await box(0).boundingBox();
  await page.mouse.move(before!.x + 10, before!.y + 10);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(before!.x + 10 + i * 15, before!.y + 10);
  await page.mouse.up();
  const after = await box(0).boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x + 100);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => Math.round((await box(0).boundingBox())!.x))
    .toBe(Math.round(before!.x));
});

test('a share link shows the slides as images with their notes', async ({ page }) => {
  // Export the demo course as a snapshot file (with the slide PDF embedded) ...
  await page
    .getByRole('treeitem', { name: /Demo-Kurs/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Share' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'As file' }).click(),
  ]);
  const snapshot = JSON.parse(readFileSync((await download.path())!, 'utf8')) as {
    files: { id: string; mimeType: string; data?: string }[];
  };
  expect(snapshot.files.length).toBeGreaterThan(0);

  // ... and serve it from a mocked Supabase as a published share.
  const files = new Map(snapshot.files.map((f) => [f.id, f] as const));
  await page.route('https://share.mock.test/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/rpc/get_share'))
      return route.fulfill({
        json: { ...snapshot, files: snapshot.files.map(({ data: _, ...f }) => f) },
      });
    const file = files.get(url.pathname.split('/').pop()!);
    if (url.pathname.includes('/storage/') && file?.data)
      return route.fulfill({
        body: Buffer.from(file.data, 'base64'),
        contentType: file.mimeType,
      });
    return route.fulfill({ json: {} });
  });
  await page.evaluate(() => localStorage.setItem('remcraft.whatsNewSeen', '9999'));
  await page.evaluate(() =>
    localStorage.setItem(
      'remcraft.backend',
      JSON.stringify({ supabaseUrl: 'https://share.mock.test', supabaseAnonKey: 'anon' }),
    ),
  );
  // The backend configuration is read at start-up.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/s/tok123');
  await page.reload();
  await expect(page.getByRole('button', { name: /Clone into my knowledge base/ })).toBeVisible();
  const firstSlide = page.locator('.snap-slide').first();
  await expect(firstSlide.locator('img')).toBeVisible({ timeout: 15_000 });
  expect(
    await firstSlide
      .locator('img')
      .evaluate((img) => (img as { naturalWidth: number }).naturalWidth),
  ).toBeGreaterThan(100);
  await page.screenshot({ path: 'test-results/share-mobile.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: 'test-results/share-desktop.png' });
});

test('looking at a card’s slide does not restart the practice session', async ({ page }) => {
  await page.goto('/#/practice?scope=global');
  const progress = page.locator('.practice-top .col div').last();
  // Answer one card, then find a card that came from a slide.
  await page.keyboard.press('Space');
  await page.keyboard.press('4');
  const slideLink = page.getByRole('button', { name: /Slide \d+/ });
  for (let i = 0; i < 15 && !(await slideLink.isVisible()); i++) {
    await page.keyboard.press('Space');
    await page.keyboard.press('4');
  }
  await expect(slideLink).toBeVisible();
  const before = await progress.textContent();
  await slideLink.click();
  await page.getByRole('button', { name: 'Continue practice' }).click();
  await expect(progress).toHaveText(before!);
});

test('a card can be edited right in the lecture cards widget', async ({ page }) => {
  const widget = page.locator('.slide-cards');
  await widget.getByRole('button', { name: 'Edit card' }).click();
  const editor = page.getByTestId('slide-card-editor');
  await expect(editor).toBeVisible();
  // Append to the front of the card (first line of the embedded outliner).
  // The outliner shows text until a Rem is clicked; then the editor opens there.
  await editor.locator('.rem-row').first().click();
  await expect(editor.locator('.ProseMirror').first()).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' (bearbeitet)');
  await editor.getByRole('button', { name: 'Done' }).click();
  // The edited text is on the card (front or back, so reveal it).
  // Some card types have their own reveal button; the widget's own is the last one.
  await widget.getByRole('button', { name: 'Reveal', exact: true }).last().click();
  await expect(widget.locator('.mini-card')).toContainText('(bearbeitet)');
});

test('dialogs cover the resize edges of the lecture widgets', async ({ page }) => {
  await page.getByRole('button', { name: 'Start lecture' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // At the centre of every widget edge, the topmost element belongs to the dialog layer.
  const onTop = await page.evaluate<
    boolean[]
  >(`[...document.querySelectorAll('.widget-edge, .split-sash')].map((edge) => {
    const r = edge.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return true;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(top && top.closest('.modal-backdrop'));
  })`);
  expect(onTop.length).toBeGreaterThan(0);
  expect(onTop.every(Boolean)).toBe(true);
});

test('slide notes show own notes first and imported cards below; labels can change', async ({
  page,
}) => {
  const notes = page.locator('[data-w="notes"]');
  await expect(notes.getByTestId('notes-group-own')).toBeVisible();
  await expect(notes.getByTestId('notes-group-imported')).toBeVisible();
  // The own note comes before the imported group header.
  const own = notes.getByText('Analogie: im Nebel bergab gehen');
  const ownBox = await own.boundingBox();
  const headBox = await notes.getByTestId('notes-group-imported').boundingBox();
  expect(ownBox!.y).toBeLessThan(headBox!.y);

  // Mark the own note as imported via the command menu: the own group disappears.
  await own.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' /labels');
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Imported' }).click();
  await expect(notes.getByTestId('notes-group-own')).toHaveCount(0);
});

test('split layout: dropping a widget near an edge splits that pane, borders resize', async ({
  page,
}) => {
  const notes = page.locator('[data-w="notes"]');
  const current = page.locator('[data-w="current"]');
  const box = (await current.boundingBox())!;
  // Drag the notes header onto the lower part of the current slide.
  const head = (await notes.locator('.widget-head').boundingBox())!;
  await page.mouse.move(head.x + 40, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(head.x + 60, head.y + 20, { steps: 3 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.92, { steps: 10 });
  await expect(page.locator('.split-drop-preview')).toBeVisible();
  await page.mouse.up();
  // Notes now sit directly below the slide, in the same column, sharing its width.
  const n = (await notes.boundingBox())!;
  const c = (await current.boundingBox())!;
  expect(Math.abs(n.x - c.x)).toBeLessThan(2);
  expect(Math.abs(n.width - c.width)).toBeLessThan(2);
  expect(n.y).toBeGreaterThan(c.y + c.height - 2);

  // The border between them moves smoothly (by pixels, not grid steps).
  const between = (await page.locator('.split-col > .split-sash').evaluateAll((els, y) => {
    const hit = els
      .map((el) => el.getBoundingClientRect())
      .find((r) => Math.abs(r.top - (y as number)) < 12);
    return hit ? { x: hit.left + hit.width / 2, y: hit.top + hit.height / 2 } : null;
  }, n.y))!;
  expect(between).not.toBeNull();
  await page.mouse.move(between.x, between.y);
  await page.mouse.down();
  await page.mouse.move(between.x, between.y - 37, { steps: 5 });
  await page.mouse.up();
  const after = (await notes.boundingBox())!;
  expect(Math.round(n.y - after.y)).toBeGreaterThanOrEqual(35);
  expect(Math.round(n.y - after.y)).toBeLessThanOrEqual(39);
});
