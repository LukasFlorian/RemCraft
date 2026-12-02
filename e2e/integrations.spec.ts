/**
 * Integration of the apps (beta): the agenda of Today, focus on a task
 * (completed from the status bar), tasks linked to documents, and tasks in
 * the global search.
 */
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Documents & Folders' })).toBeVisible();
});

test('Today shows the agenda; focus on a task and complete it from the bar', async ({ page }) => {
  await page.goto('/#/tasks/today');
  const agenda = page.getByTestId('today-agenda');
  await expect(agenda).toBeVisible();
  await expect(agenda.getByText('Tasks done')).toBeVisible();

  // Hide the summary block through "Customise agenda".
  await agenda.getByRole('button', { name: 'Customise agenda' }).click();
  await page
    .locator('.customise-row')
    .filter({ hasText: 'Day summary' })
    .getByRole('button', { name: 'Hide' })
    .click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(agenda.getByText('Tasks done')).toHaveCount(0);

  await page.keyboard.press('q');
  const input = page.getByRole('textbox', { name: 'Task' });
  await input.fill('Write summary today');
  await input.press('Enter');
  await page.keyboard.press('Escape');
  const item = page.getByTestId('task-item').filter({ hasText: 'Write summary' });
  await expect(item).toHaveCount(1);

  await item.getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('menuitem', { name: 'Start focus' }).click();
  const bar = page.getByTestId('focus-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Write summary');
  await expect(item).toContainText('In focus');

  await bar.getByRole('button', { name: 'Complete task' }).click();
  await expect(item).toHaveCount(0);
  await bar.getByRole('button', { name: 'Stop focus session' }).click();
});

test('a task added from a document shows there and is found by the search', async ({ page }) => {
  await page
    .locator('.doc-row')
    .filter({ has: page.locator('.icon-doc') })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/rem\//);
  await page.getByRole('button', { name: 'Add a task for this document' }).click();
  const input = page.getByRole('textbox', { name: 'Task' });
  await expect(page.locator('.qa-chip.qa-link')).toBeVisible();
  await input.fill('Revise this chapter');
  await input.press('Enter');
  await page.keyboard.press('Escape');
  const strip = page.getByTestId('doc-tasks');
  await expect(strip).toContainText('Revise this chapter');

  // ⌘K finds the task and opens it in TaskCraft.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder(/Search Rems/).fill('revise chapter');
  await page.getByTestId('search-task').first().click();
  await expect(page).toHaveURL(/tasks\/today\?task=/);
  await expect(page.getByRole('dialog', { name: 'Task' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Task' }).locator('.task-detail-link')).toHaveCount(
    1,
  );
});
