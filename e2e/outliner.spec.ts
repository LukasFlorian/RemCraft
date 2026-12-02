/**
 * Outliner editing: selecting several Rems by dragging, copying only the
 * selected Rems and pasting at the caret.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Creates a document with the Rems a, b (child c) and d. */
async function setup(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Documents & Folders' })).toBeVisible();
  await page.getByRole('button', { name: 'Create', exact: true }).first().click();
  await page.keyboard.type('Outliner test');
  await page.keyboard.press('Enter');
  for (const [text, tab] of [
    ['alpha', ''],
    ['beta', ''],
    ['gamma', 'Tab'],
    ['delta', 'Shift+Tab'],
  ] as const) {
    if (tab) await page.keyboard.press(tab);
    await page.keyboard.type(text);
    if (text !== 'delta') await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
}

/** Row element of the Rem with the given text. */
const row = (page: Page, text: string) =>
  page.locator('.rem-row', { has: page.getByText(text, { exact: true }) });

test('dragging from one Rem onto others selects whole blocks', async ({ page }) => {
  await setup(page);
  const from = await row(page, 'alpha').locator('.rem-main').boundingBox();
  const to = await row(page, 'gamma').locator('.rem-main').boundingBox();
  await page.mouse.move(from!.x + 10, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + 30, from!.y + from!.height / 2, { steps: 3 });
  await page.mouse.move(to!.x + 20, to!.y + to!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.rem-row.is-selected')).toHaveCount(3);
  await expect(row(page, 'delta')).not.toHaveClass(/is-selected/);
});

test('copies only the selected Rem and pastes it at the caret', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(page);
  // Select "beta" (which has the child "gamma") as a block and copy it.
  await row(page, 'beta').locator('.rem-main').click();
  await page.keyboard.press('Escape');
  await expect(row(page, 'beta')).toHaveClass(/is-selected/);
  await page.keyboard.press('Control+c');
  await expect.poll(() => page.evaluate<string>('navigator.clipboard.readText()')).toBe('- beta\n');
  // Paste into "alpha": the copy lands directly below it, not at the end.
  await row(page, 'alpha').locator('.rem-main').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Escape');
  const texts = await page.locator('.outliner .rem-row .rem-main').allInnerTexts();
  expect(texts.map((t) => t.trim())).toEqual(['alpha', 'beta', 'beta', 'gamma', 'delta']);
});
