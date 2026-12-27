import { test, expect } from '@playwright/test';

/**
 * The template picker's rows, and the way in to a core exercise's picture.
 *
 * Some core exercises have a picture and some do not. Nothing must offer one
 * that does not exist. (e2e/exercise-loops.spec.ts opens one that does.)
 */

test('a core exercise with no picture offers none', async ({ page }) => {
  // The workout changes by the day; this day's has some of each.
  await page.clock.install({ time: new Date('2026-12-16T10:00:00') });
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
  await expect(page.getByText('Core Block')).toBeVisible();
  await expect(page.getByText('Side Oblique Crunch', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show how to do Side Oblique Crunch' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show how to do Crunch', exact: true })).toBeVisible();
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
