import { test, expect } from '@playwright/test';

/**
 * The template picker's rows, and the way in to an exercise's picture.
 */

test('an exercise with no picture offers none', async ({ page }) => {
  // Every built-in exercise has one, so this takes two somebody made.
  await page.addInitScript(() => {
    const set = { weight: 50, reps: 10, rest: '1:00', completed: false };
    localStorage.setItem(
      'ironpath_workouts',
      JSON.stringify([
        {
          id: 1,
          date: '2026-12-16',
          type: 'Mine',
          exercises: [
            { code: 'N/A', machine: 'Sled Push', region: 'Legs', feel: 'Medium', sets: [set], completed: false },
            { code: 'N/A', machine: 'Push Up', region: 'Chest', feel: 'Medium', sets: [set], completed: false },
          ],
          abs: [
            { name: 'Bear Crawl', reps: 20, completed: false },
            { name: 'Crunch', reps: 20, completed: false },
          ],
          cardio: null,
          completed: false,
        },
      ]),
    );
  });
  await page.goto('/workout/1');
  await expect(page.getByText('Bear Crawl', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sled Push' })).toBeVisible();

  const pictures = page.getByRole('button', { name: /^Show how to do / });
  await expect(pictures).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Show how to do Push Up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show how to do Crunch' })).toBeVisible();
});

test('a template row says how many exercises it has, and nothing that gets cut off', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  const row = page.getByRole('button', { name: 'Legs', exact: true });
  await expect(row).toContainText(/^Legs\d+ exercises$/);
  // The example says what it is.
  await expect(page.getByRole('button', { name: 'Superset Example', exact: true })).toContainText(
    'Superset Example3 supersets · 6 exercises',
  );
});
