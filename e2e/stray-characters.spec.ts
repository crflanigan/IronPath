import { test, expect, type Page } from '@playwright/test';

/**
 * Nothing typed into a workout may make it disappear.
 *
 * The reps field for a core exercise parsed whatever it was given. The phone's
 * number pad has a "." key, "." parsed to NaN, NaN is stored as null, and a
 * workout with a null in it could not be read back: "Workout not found", and
 * the day on the calendar looked as if nothing had been done.
 */

// A day whose workout has core exercises measured in reps.
const NOW = new Date('2026-12-13T18:00:00');

async function startWorkout(page: Page) {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
}

test('a stray dot in core reps is ignored, and the workout is still there afterwards', async ({ page }) => {
  await startWorkout(page);
  const reps = page.getByRole('textbox', { name: /^Reps for / }).first();
  const before = await reps.inputValue();

  await reps.click();
  await page.keyboard.type('.');
  await expect(reps).toHaveValue(before);

  await page.getByRole('button', { name: 'Mark set 1 complete' }).first().click();
  await page.getByRole('button', { name: 'Save Workout' }).click();
  await page.reload();

  await expect(page.getByRole('button', { name: 'Mark set 1 incomplete' })).toHaveCount(1);
});

test('a workout already lost that way comes back on the next open', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.addInitScript(() => {
    if (localStorage.getItem('ironpath_quarantined_workouts')) return;
    localStorage.setItem('ironpath_quarantined_workouts', JSON.stringify([{
      quarantinedAt: '2026-12-13T12:00:00Z',
      reason: 'abs.0.reps: Expected number, received null',
      record: {
        id: 1, date: '2026-12-13', type: 'Legs', completed: true, duration: 50,
        abs: [{ name: 'Crunches', reps: null, completed: true }],
        cardio: null,
        exercises: [{
          machine: 'Seated Leg Press', equipment: 'machine', region: 'Legs', feel: 'Medium', completed: true,
          sets: [{ weight: 300, reps: 10, rest: '1:00', completed: true }],
        }],
      },
    }]));
  });
  await page.goto('/');

  await expect(page.getByText('A missing workout is back').first()).toBeVisible();
  await expect(page.getByTestId('selected-workout-type')).toContainText('Legs');
  await expect(page.getByRole('button', { name: 'View Details' })).toBeVisible();
});
