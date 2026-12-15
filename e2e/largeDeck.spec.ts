/**
 * Large slide decks on a phone: the deck page must not render every slide at
 * once (hundreds of canvases crashed iOS browsers); thumbnails appear as they
 * scroll into view.
 */
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Builds a PDF with one 16:9 slide per page.
 *
 * Args:
 *   pages: Number of pages.
 *
 * Returns:
 *   The PDF bytes.
 */
async function slidesPdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([960, 540]);
    page.drawText(`Thema ${i + 1}`, { x: 40, y: 470, size: 32, font });
    page.drawText(`Stichpunkt zu Folie ${i + 1}`, { x: 40, y: 400, size: 18, font });
  }
  return Buffer.from(await doc.save());
}

test.use({ deviceScaleFactor: 3 });

test('a deck page renders only the slides near the screen', async ({ page }) => {
  test.setTimeout(90_000);
  // Counts canvases the page creates (slide renders, ink layers).
  // A string: the e2e project has no DOM types.
  await page.addInitScript(`(() => {
    window.canvases = 0;
    const create = Document.prototype.createElement;
    Document.prototype.createElement = function (tag, ...rest) {
      if (String(tag).toLowerCase() === 'canvas') window.canvases++;
      return create.call(this, tag, ...rest);
    };
  })()`);
  await page.goto('/');
  await page.getByRole('button', { name: 'Import' }).first().click();
  await page.getByRole('button', { name: /Slide deck \(PDF\)/ }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Choose files/ }).click(),
  ]);
  await chooser.setFiles({
    name: 'Skript.pdf',
    mimeType: 'application/pdf',
    buffer: await slidesPdf(120),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByLabel('Title')).toHaveText('Skript', { timeout: 30_000 });
  // Imported on the desktop layout; the deck is opened afresh at phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1000); // the import is written to IndexedDB
  await page.reload();
  await expect(page.getByLabel('Title')).toHaveText('Skript', { timeout: 30_000 });

  const strip = page.locator('.deck-strip');
  await expect(strip.locator('.deck-strip-item')).toHaveCount(120);
  await expect(strip.locator('img').first()).toBeVisible({ timeout: 20_000 });
  // Only a handful of the 120 slides (strip and outline) were rendered.
  const rendered = await page.locator('.slide-view img').count();
  expect(rendered).toBeGreaterThan(0);
  expect(rendered).toBeLessThan(25);
  expect(await page.evaluate<number>('window.canvases')).toBeLessThan(30);

  // Scrolling the strip to its end renders the last slides.
  await strip.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(strip.locator('.deck-strip-item').last().locator('img')).toBeVisible({
    timeout: 20_000,
  });
});
