/**
 * TaskCraft (beta): app switcher, account menu, quick add with date
 * recognition, Today, completing, display options and a customised sidebar.
 */
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Documents & Folders' })).toBeVisible();
});

test('the account menu holds settings and the legal notice stays visible', async ({ page }) => {
  await page.getByRole('button', { name: 'Account and settings' }).click();
  await expect(page.getByRole('menuitem', { name: 'Export backup' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/settings=/);
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  // Escape closes the overlay (retried: under load the key can arrive before its handler).
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole('button', { name: 'Legal notice & privacy' })).toBeVisible();
});

test('switch to TaskCraft, add tasks in words, complete one, change the view', async ({ page }) => {
  await page.getByRole('button', { name: /Switch app/ }).click();
  await page.getByRole('menuitem', { name: /TaskCraft/ }).click();
  await expect(page).toHaveURL(/#\/tasks\/today/);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

  // Quick add with Q: date, priority, new project and label are recognised.
  await page.keyboard.press('q');
  const input = page.getByRole('textbox', { name: 'Task' });
  await input.fill('Übungsblatt 5 heute 14 Uhr p1 #Uni @1-2h');
  await expect(page.locator('.qa-chip').first()).toContainText('Today 14:00');
  await input.press('Enter');
  await input.fill('Karteikarten täglich');
  await input.press('Enter');
  await page.keyboard.press('Escape');

  const items = page.getByTestId('task-item');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('Übungsblatt 5');
  await expect(items.first()).toContainText('1-2h');
  await expect(page.getByRole('button', { name: /^Uni/ })).toBeVisible();

  // Completing the recurring task moves it to tomorrow (it leaves Today).
  await items
    .filter({ hasText: 'Karteikarten' })
    .getByRole('button', { name: 'Complete task' })
    .click();
  await expect(items).toHaveCount(1);

  // Display options: board layout, remembered per view.
  await page.getByRole('button', { name: 'Display' }).click();
  await page
    .getByRole('dialog', { name: 'Display options' })
    .getByRole('button', { name: 'Board' })
    .click();
  await expect(page.locator('.task-board')).toBeVisible();
  // Let the debounced IndexedDB write finish (an instant reload can drop it).
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.task-board')).toBeVisible();

  // Customise the sidebar: hide "Upcoming".
  await page.getByRole('button', { name: 'Customise the sidebar' }).click();
  const row = page.locator('.customise-row').filter({ hasText: 'Upcoming' });
  await row.getByRole('button', { name: 'Hide' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.sidebar').getByRole('button', { name: 'Upcoming' })).toHaveCount(0);

  // Phone width: nothing scrolls sideways, the add button is there.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator('.tasks-fab')).toBeVisible();
  const overflow = await page
    .locator('.main-scroll')
    .first()
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
