import { test, expect, type Page } from '@playwright/test';

/**
 * A logged workout is the only copy there is.
 *
 * Picking a workout for a day replaced whatever was on it, and building a new
 * custom workout did the same, both without a word. So finishing Legs and then
 * building next week's session deleted Legs.
 */

const TODAY = '2026-03-10';

type StoredWorkout = { id: number; type: string; completed: boolean };

async function openOnDay(page: Page, { completed, ticked }: { completed: boolean; ticked: boolean }) {
  await page.clock.install({ time: new Date(`${TODAY}T18:00:00`) });
  await page.addInitScript(
    ([date, done, tick]) => {
      if (localStorage.getItem('ironpath_workouts')) return;
      const set = { weight: 300, reps: 10, rest: '1:00', completed: tick };
      localStorage.setItem('ironpath_template_tour_seen', '1');
      localStorage.setItem('ironpath_builder_tour_seen', '1');
      localStorage.setItem('ironpath_current_id', '2');
      localStorage.setItem('ironpath_workouts', JSON.stringify([{
        id: 1, date, type: 'Legs', completed: done, duration: null, abs: [], cardio: null,
        exercises: [{
          machine: 'Seated Leg Press', equipment: 'machine', region: 'Legs', feel: 'Medium',
          completed: tick, sets: [set, set],
        }],
      }]));
    },
    [TODAY, completed, ticked] as const,
  );
  await page.goto('/');
}

const stored = (page: Page): Promise<StoredWorkout[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('ironpath_workouts') ?? '[]'));

const list = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Select Workout Template' });

async function pick(page: Page, name: string) {
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await list(page).getByRole('button', { name, exact: true }).click();
}

test('picking a workout for a day already logged asks first, and keeping it changes nothing', async ({ page }) => {
  await openOnDay(page, { completed: true, ticked: true });
  await pick(page, 'Back & Biceps');

  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('You logged 2 sets of Legs on Tuesday, March 10.');
  await ask.getByRole('button', { name: 'Keep it' }).click();

  await expect(ask).toHaveCount(0);
  await expect(list(page)).toBeVisible();
  expect(await stored(page)).toMatchObject([{ id: 1, type: 'Legs', completed: true }]);
});

test('replacing it is still possible, once asked', async ({ page }) => {
  await openOnDay(page, { completed: true, ticked: true });
  await pick(page, 'Back & Biceps');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();

  await expect(page.getByTestId('selected-workout-type')).toContainText('Back & Biceps');
  expect(await stored(page)).toMatchObject([{ type: 'Back & Biceps', completed: false }]);
});

test('a workout under way counts as logged', async ({ page }) => {
  await openOnDay(page, { completed: false, ticked: true });
  await pick(page, 'Back & Biceps');
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('a workout only planned is swapped without a question', async ({ page }) => {
  await openOnDay(page, { completed: false, ticked: false });
  await pick(page, 'Back & Biceps');

  await expect(page.getByTestId('selected-workout-type')).toContainText('Back & Biceps');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(await stored(page)).toHaveLength(1);
});

test('building a workout after training saves it and keeps the session', async ({ page }) => {
  await openOnDay(page, { completed: true, ticked: true });
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await list(page).getByRole('button', { name: /Create Custom Workout/ }).click();
  const builder = page.getByTestId('custom-workout-builder');
  await builder.getByRole('textbox').first().fill('Next Week');
  await builder.getByRole('button', { name: /^(Save|Create)/ }).first().click();

  await expect(list(page).getByRole('button', { name: 'Next Week', exact: true })).toBeVisible();
  await expect(page.getByText('Tuesday, March 10 keeps the workout you logged.').first()).toBeVisible();
  expect(await stored(page)).toMatchObject([{ id: 1, type: 'Legs', completed: true }]);
});
