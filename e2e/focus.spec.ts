/**
 * Focus timer (beta): start a Pomodoro, the status bar docks to every screen
 * edge, pause/stop, record a session afterwards and see it in the statistics.
 */
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/focus');
  await expect(page.getByRole('heading', { name: 'Focus', exact: true })).toBeVisible();
});

test('a running session shows a status bar that docks to all four edges', async ({ page }) => {
  await page.getByPlaceholder('What are you working on?').fill('Normalformen');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const bar = page.getByTestId('focus-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Normalformen');
  await expect(page.getByTestId('focus-bar-time')).toHaveText(/^2[45]:\d\d$/);

  // Keyboard: the grip moves the bar to the edge of the arrow key.
  const grip = page.getByRole('button', { name: 'Move status bar' });
  const vp = page.viewportSize()!;
  for (const [key, check] of [
    ['ArrowUp', (b: { x: number; y: number; width: number; height: number }) => b.y === 0],
    [
      'ArrowLeft',
      (b: { x: number; y: number; width: number; height: number }) =>
        b.x === 0 && b.height === vp.height,
    ],
    [
      'ArrowRight',
      (b: { x: number; y: number; width: number; height: number }) =>
        Math.round(b.x + b.width) === vp.width,
    ],
    [
      'ArrowDown',
      (b: { x: number; y: number; width: number; height: number }) =>
        Math.round(b.y + b.height) === vp.height,
    ],
  ] as const) {
    await grip.focus();
    await page.keyboard.press(key);
    await expect.poll(async () => check((await bar.boundingBox())!)).toBe(true);
  }

  // Dragging works too: drop near the top edge.
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + 5, g.y + 5);
  await page.mouse.down();
  await page.mouse.move(vp.width / 2, 10, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await bar.boundingBox())!.y).toBe(0);

  // The bar takes its own space: the sidebar starts below it.
  const sidebar = (await page.locator('.sidebar').boundingBox())!;
  expect(sidebar.y).toBeGreaterThanOrEqual((await bar.boundingBox())!.height - 1);

  // Pause, then stop: the bar disappears.
  await bar.getByRole('button', { name: 'Pause' }).click();
  await expect(bar.getByRole('button', { name: 'Resume' })).toBeVisible();
  await bar.getByRole('button', { name: 'Stop focus session' }).click();
  await expect(bar).toHaveCount(0);
});

test('sessions added afterwards appear in the timeline and statistics', async ({ page }) => {
  await page.getByRole('button', { name: 'Focus settings' }).click();
  await page.getByPlaceholder('New category, e.g. a course').fill('DBS 2');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Timeline' }).click();
  await page.getByRole('button', { name: 'Add session' }).click();
  const form = page.locator('.focus-add');
  await form.getByLabel('Minutes').fill('50');
  await form.getByLabel('Category').selectOption({ label: 'DBS 2' });
  await form.getByPlaceholder('Note').fill('Übungsblatt 3');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.focus-session')).toContainText('50m');
  await expect(page.locator('.focus-session')).toContainText('Übungsblatt 3');

  await page.getByRole('link', { name: 'Statistics' }).click();
  await expect(page.locator('.stat-tile').filter({ hasText: 'Focus time' })).toContainText('50m');
  await expect(page.locator('.focus-cat-row')).toContainText('DBS 2');
});
