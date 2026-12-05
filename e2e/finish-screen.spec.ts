import { test, expect, type Page } from '@playwright/test';
import { setNumericValue } from './helpers';

/**
 * The end of a workout, and the moment inside one when a record falls.
 *
 * Both are driven from a seeded history so the numbers on screen can be
 * checked against arithmetic rather than against whatever the app says.
 */

function exercise(machine: string, weight: number, done: boolean) {
  return {
    machine,
    equipment: 'machine',
    region: 'Chest',
    feel: 'Medium',
    sets: [
      { weight, reps: 10, rest: '1:00', completed: done },
      { weight, reps: 10, rest: '1:00', completed: done },
    ],
    completed: done,
  };
}

function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Last week: Press 100, Fly 50, both finished. Today: the same, untouched. */
async function seed(page: Page) {
  await page.goto('/');
  await page.evaluate(
    ({ workouts }) => {
      localStorage.setItem('ironpath_workouts', JSON.stringify(workouts));
      localStorage.setItem('ironpath_current_id', '3');
    },
    {
      workouts: [
        {
          id: 1,
          date: day(7),
          type: 'Chest Day',
          exercises: [exercise('Seated Chest Press', 100, true), exercise('Pec Fly', 50, true)],
          abs: [],
          completed: true,
          duration: 40,
        },
        {
          id: 2,
          date: day(0),
          type: 'Chest Day',
          exercises: [exercise('Seated Chest Press', 100, false), exercise('Pec Fly', 50, false)],
          abs: [],
          completed: false,
          duration: null,
        },
      ],
    },
  );
  await page.goto('/workout/2');
  await expect(page.getByRole('heading', { name: 'Chest Day' })).toBeVisible();
}

const tick = (page: Page) =>
  page.getByRole('button', { name: /^Mark set \d complete$/ }).first().click();

test('a set that beats your best says so on the row, once', async ({ page }) => {
  await seed(page);

  // Heavier than last week's 100.
  await setNumericValue(page.getByLabel('Weight, set 1').first(), '105');
  await expect(page.getByTestId('set-record')).toHaveCount(0);

  await tick(page);
  await expect(page.getByTestId('set-record')).toHaveCount(1);

  // Matching the new mark on the next set is not a second record.
  await setNumericValue(page.getByLabel('Weight, set 2').first(), '105');
  await tick(page);
  await expect(page.getByTestId('set-record')).toHaveCount(1);
});

test('matching last time is not a record', async ({ page }) => {
  await seed(page);
  await tick(page);
  await tick(page);
  await expect(page.getByTestId('set-record')).toHaveCount(0);
});

test('finishing shows what the session amounted to, and waits for you', async ({ page }) => {
  await seed(page);

  await setNumericValue(page.getByLabel('Weight, set 1').first(), '105');
  for (let i = 0; i < 4; i++) await tick(page);

  await page.getByRole('button', { name: 'Complete Workout' }).click();

  const finish = page.getByTestId('workout-finish');
  await expect(finish).toBeVisible();

  await expect(finish.getByTestId('finish-sets')).toHaveText('4');
  await expect(finish.getByTestId('finish-streak')).toHaveText('1');
  // No "N lbs more than last time": it measured ticking, not strength. And
  // no total either: 3,050 lbs is a number with nothing to do about it.
  await expect(finish).not.toContainText('more than your last');
  await expect(finish.getByTestId('finish-volume')).toHaveCount(0);
  await expect(finish).not.toContainText('Weight moved');

  const bests = finish.getByTestId('finish-bests');
  await expect(bests).toContainText('New personal best');
  await expect(bests).toContainText('Seated Chest Press');
  await expect(bests).toContainText('105 lbs × 10');
  await expect(bests).toContainText('+5 lbs');
  // The old figure carries its date, so a wrong one can be traced.
  await expect(bests).toContainText(/was 100 lbs × 10 · \d{1,2} \w{3} \d{4}|was 100 lbs × 10 · \w{3} \d{1,2}, \d{4}/);
  await expect(bests).not.toContainText('Pec Fly');

  // Each exercise's best set today, beside last week's.
  await expect(finish.getByTestId('finish-best-set')).toHaveText([
    /Seated Chest Press\s*105 lbs × 10\s*last time 100 lbs × 10/,
    /Pec Fly\s*50 lbs × 10\s*last time 50 lbs × 10/,
  ]);

  // Still here: nothing dismisses it but you.
  await page.waitForTimeout(2500);
  await expect(finish).toBeVisible();

  await finish.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('ironpath_workouts')!)[1].completed),
  ).toBe(true);
});

test('a session with no records shows no trophy section', async ({ page }) => {
  await seed(page);
  for (let i = 0; i < 4; i++) await tick(page);
  await page.getByRole('button', { name: 'Complete Workout' }).click();

  const finish = page.getByTestId('workout-finish');
  await expect(finish.getByTestId('finish-sets')).toHaveText('4');
  await expect(finish.getByTestId('finish-bests')).toHaveCount(0);
});

test('a long workout lists every exercise, and Done stays in reach', async ({ page }) => {
  const machines = [
    'Seated Leg Press', '45 Degree Leg Press', 'Body Squat', 'Seated Leg Curl', 'Seated Leg Extension',
    'Adductor', 'Abductor', 'Glute Machine', 'Seated Calf Raise', 'Standing Calf Raise (1-DB)',
  ];
  await page.goto('/');
  await page.evaluate(
    ({ workouts }) => {
      localStorage.setItem('ironpath_workouts', JSON.stringify(workouts));
      localStorage.setItem('ironpath_current_id', '3');
    },
    {
      workouts: [
        // Only the first exercise has been done before.
        { id: 1, date: day(7), type: 'Legs', exercises: [exercise(machines[0], 140, true)], abs: [], completed: true, duration: 40 },
        {
          id: 2, date: day(0), type: 'Legs', abs: [], completed: false, duration: null,
          exercises: machines.map((m, i) => exercise(m, m === 'Body Squat' ? 0 : 100 + i * 5, false)),
        },
      ],
    },
  );
  await page.goto('/workout/2');
  for (let i = 0; i < machines.length * 2; i++) await tick(page);
  await page.getByRole('button', { name: 'Complete Workout' }).click();

  const finish = page.getByTestId('workout-finish');
  const rows = finish.getByTestId('finish-best-set');
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(0)).toHaveText(/Seated Leg Press\s*100 lbs × 10\s*last time 140 lbs × 10/);
  await expect(rows.nth(1)).toHaveText(/45 Degree Leg Press\s*105 lbs × 10\s*first time/);
  // A bodyweight move logged at 0 reads as reps, not "0 lbs".
  await expect(rows.nth(2)).toHaveText(/Body Squat\s*10 reps\s*first time/);

  // The list runs well past the fold, and Done is still on screen.
  await expect(rows.nth(9)).not.toBeInViewport();
  await expect(finish.getByRole('button', { name: 'Done' })).toBeInViewport();
});
