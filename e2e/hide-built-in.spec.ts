import { test, expect, type Page } from '@playwright/test';

/**
 * Hiding the built-in workouts you don't use.
 *
 * This used to be reachable only by unticking a workout in Auto-Schedule and
 * answering a second question on Save, and every hidden workout came back at
 * one tap of a Settings row, with no confirmation. Now it is on the ⋮ beside
 * each built-in workout, next to Clone; a hidden workout is never scheduled;
 * and each comes back on its own, from Hidden at the end of the list.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ironpath_tour_seen', '1');
    localStorage.setItem('ironpath_template_tour_seen', '1');
  });
});

const list = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Select Workout Template' });

async function openList(page: Page) {
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await expect(list(page)).toBeVisible();
}

async function closeList(page: Page) {
  await list(page).getByRole('button', { name: 'Close' }).click();
  await expect(list(page)).toHaveCount(0);
}

async function hideFromList(page: Page, name: string) {
  await list(page).getByRole('button', { name: `Options for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Hide workout' }).click();
}

const row = (page: Page, name: string) => list(page).getByRole('button', { name, exact: true });

/** What the calendar has on the first fourteen days of the month: a whole rotation. */
async function fortnight(page: Page): Promise<string[]> {
  const types: string[] = [];
  for (let day = 1; day <= 14; day++) {
    // The month's own days come before next month's trailing 1, 2, ...
    await page.getByRole('button', { name: String(day), exact: true }).first().click();
    const text = (await page.getByTestId('selected-workout-type').textContent()) ?? '';
    types.push(text.replace("Selected Day's Workout:", '').trim());
  }
  return types;
}

async function openAutoSchedule(page: Page) {
  await page.getByRole('button', { name: 'Customize Auto-Schedule' }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Customize Auto-Schedule' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('a built-in workout is hidden from its ⋮ menu, and shown again from Hidden', async ({ page }) => {
  await page.goto('/');
  await openList(page);

  await hideFromList(page, 'Legs');
  await expect(row(page, 'Legs')).toHaveCount(0);
  const notice = list(page).getByTestId('hide-notice');
  await expect(notice).toContainText('Legs hidden.');
  await expect(notice).toContainText("It won't be scheduled.");

  // Folded away at the end of the list, and still there after closing.
  await closeList(page);
  await openList(page);
  await expect(row(page, 'Legs')).toHaveCount(0);
  const hidden = list(page).getByRole('button', { name: /^Hidden · 1/ });
  await expect(hidden).toHaveAttribute('aria-expanded', 'false');
  await expect(list(page).getByRole('button', { name: 'Show Legs' })).toHaveCount(0);

  await hidden.click();
  await list(page).getByRole('button', { name: 'Show Legs' }).click();
  await expect(row(page, 'Legs')).toBeVisible();
  await expect(list(page).getByRole('button', { name: /^Hidden/ })).toHaveCount(0);
});

test('Undo on the toast brings it straight back', async ({ page }) => {
  await page.goto('/');
  await openList(page);
  await hideFromList(page, 'Chest & Shoulders');
  await expect(row(page, 'Chest & Shoulders')).toHaveCount(0);

  await list(page).getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Chest & Shoulders')).toBeVisible();
  await expect(list(page).getByRole('button', { name: /^Hidden/ })).toHaveCount(0);
});

test('a hidden workout leaves the calendar, and comes back when shown', async ({ page }) => {
  await page.goto('/');
  const before = await fortnight(page);
  expect(before, 'the default rotation schedules Legs within any fortnight').toContain('Legs');

  await openList(page);
  await hideFromList(page, 'Legs');
  await closeList(page);

  const after = await fortnight(page);
  expect(after).not.toContain('Legs');
  expect(after.every(Boolean), 'every day still has a workout').toBe(true);

  await openList(page);
  await list(page).getByRole('button', { name: /^Hidden/ }).click();
  await list(page).getByRole('button', { name: 'Show Legs' }).click();
  await closeList(page);
  expect(await fortnight(page)).toEqual(before);
});

test('the last workout in the rotation cannot be hidden', async ({ page }) => {
  await page.goto('/');
  const schedule = await openAutoSchedule(page);
  for (const name of ['Back & Biceps', 'Back, Biceps & Legs', 'Chest & Triceps', 'Chest & Shoulders', 'Chest, Shoulders & Legs']) {
    await schedule.getByRole('checkbox', { name, exact: true }).click();
  }
  await expect(schedule.getByRole('checkbox', { name: 'Legs', exact: true })).toBeChecked();
  await schedule.getByRole('button', { name: 'Save' }).click();
  await expect(schedule).toHaveCount(0);

  await openList(page);
  await hideFromList(page, 'Legs');
  await expect(list(page).getByTestId('hide-notice')).toContainText("Legs can't be hidden.");
  await expect(list(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect(row(page, 'Legs')).toBeVisible();
});

test('Auto-Schedule only chooses the rotation, and names what is hidden', async ({ page }) => {
  await page.goto('/');
  await openList(page);
  await hideFromList(page, 'Back & Biceps');
  await closeList(page);

  const schedule = await openAutoSchedule(page);
  await expect(schedule.getByRole('checkbox', { name: 'Back & Biceps', exact: true })).toHaveCount(0);
  await expect(schedule.getByTestId('hidden-note')).toContainText('Back & Biceps is hidden, so not scheduled');

  // Unticking a built-in workout saves, and asks nothing more.
  await schedule.getByRole('checkbox', { name: 'Legs', exact: true }).click();
  await schedule.getByRole('button', { name: 'Save' }).click();
  await expect(schedule).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // Shown again, it is back in the rotation with its tick, as it was.
  await openList(page);
  await list(page).getByRole('button', { name: /^Hidden/ }).click();
  await list(page).getByRole('button', { name: 'Show Back & Biceps' }).click();
  await closeList(page);
  const again = await openAutoSchedule(page);
  await expect(again.getByRole('checkbox', { name: 'Back & Biceps', exact: true })).toBeChecked();
  await expect(again.getByRole('checkbox', { name: 'Legs', exact: true })).not.toBeChecked();
});

test('Settings no longer shows every hidden workout at a tap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog').filter({ hasText: 'Settings' })).toBeVisible();
  await expect(page.getByText('Show Hidden Workout Presets')).toHaveCount(0);
});
