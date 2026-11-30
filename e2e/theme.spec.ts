/**
 * Settings overlay and themes: colour profile, accent and corners per app,
 * TaskCraft looks like Todoist by default, one shared scheme for both.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** A CSS variable of `<html>`. */
const cssVar = (page: Page, name: string): Promise<string> =>
  page.evaluate(
    `getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim()`,
  );

test('settings open as an overlay above the page and can be searched', async ({ page }) => {
  await page.goto('/#/flashcards');
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeVisible();
  await page.keyboard.press('Control+,');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  // The page stays underneath.
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeAttached();
  await dialog.getByRole('textbox', { name: 'Search settings' }).fill('accent');
  await expect(dialog.locator('.settings-item')).toHaveCount(1);
  await dialog.locator('.settings-item').click();
  await expect(dialog.getByRole('heading', { name: 'Theme' })).toBeVisible();
  // Old links still work.
  await page.goto('/#/settings/general');
  await expect(
    page.getByRole('dialog', { name: 'Settings' }).getByRole('heading', { name: 'General' }),
  ).toBeVisible();
});

test('each app has its own scheme, or one for both', async ({ page }) => {
  await page.goto('/#/tasks/today');
  // TaskCraft: Todoist charcoal and red by default.
  await expect.poll(() => cssVar(page, '--bg')).toBe('#1e1e1e');
  await expect.poll(() => cssVar(page, '--accent')).toBe('#dc4c3e');
  await page.goto('/#/?settings=theme');
  await expect.poll(() => cssVar(page, '--bg')).toBe('#1f2030');

  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('radio', { name: 'RemCraft' }).click();
  await dialog.getByRole('button', { name: /Nord/ }).click();
  await dialog.getByRole('radio', { name: 'Round' }).click();
  await expect.poll(() => cssVar(page, '--bg')).toBe('#2e3440');
  await expect.poll(() => cssVar(page, '--radius')).toBe('14px');

  // One scheme for both: TaskCraft follows RemCraft.
  await dialog.getByText('Use the same scheme for both apps').click();
  await page.keyboard.press('Escape');
  await page.goto('/#/tasks/today');
  await expect.poll(() => cssVar(page, '--bg')).toBe('#2e3440');
});
