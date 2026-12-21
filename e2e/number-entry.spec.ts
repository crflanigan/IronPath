import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';

// Pinned: today's workout depends on the date.
const NOW = new Date('2026-12-13T18:00:00');

async function startWorkout(page: Page) {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
}

const weight = (page: Page) => page.getByRole('textbox', { name: 'Weight, set 1' }).first();

/** Key by key, the way a person types: `fill` would never show a half-typed "22.". */
async function type(page: Page, text: string) {
  await weight(page).click();
  await weight(page).press('Control+a');
  await expect(async () => {
    await weight(page).press('Control+a');
    await weight(page).press('Delete');
    await expect(weight(page)).toHaveValue('');
  }).toPass();
  await page.keyboard.type(text);
}

test('22.5 is logged as 22.5, not 225', async ({ page }) => {
  await startWorkout(page);
  await type(page, '22.5');
  await expect(weight(page)).toHaveValue('22.5');

  await page.getByRole('button', { name: 'Save Workout' }).click();
  await page.reload();
  await expect(weight(page)).toHaveValue('22.5');
});

test('an unfinished decimal settles to the number it means', async ({ page }) => {
  await startWorkout(page);
  await type(page, '45.');
  await expect(weight(page)).toHaveValue('45.');
  await page.getByRole('textbox', { name: 'Reps, set 1' }).first().click();
  await expect(weight(page)).toHaveValue('45');
});

test.describe('in the evening, when UTC is already on tomorrow', () => {
  test.use({ timezoneId: 'America/Chicago' });

  test('resetting a personal best counts from today', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-14T01:00:00Z') });
    await page.addInitScript(() => {
      localStorage.setItem('ironpath_current_id', '3');
      const workout = (id: number, date: string, done: boolean) => ({
        id, date, type: 'Legs', completed: done, duration: null, abs: [], cardio: null,
        exercises: [{
          machine: 'Seated Leg Press', equipment: 'machine', region: 'Legs', feel: 'Medium', completed: done,
          sets: [{ weight: 300, reps: 10, rest: '1:00', completed: done }],
        }],
      });
      localStorage.setItem('ironpath_workouts', JSON.stringify([workout(1, '2026-12-01', true), workout(2, '2026-12-13', false)]));
    });
    await page.goto('/workout/2');
    await page.getByRole('button', { name: /BEST:/ }).click();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();

    const resets = await page.evaluate(() => JSON.parse(localStorage.getItem('ironpath_personal_best_resets')!));
    expect(resets).toEqual([{ machine: 'Seated Leg Press', resetOn: '2026-12-13' }]);
  });
});

test('the CSV keeps each workout in its own columns', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ironpath_workouts', JSON.stringify([
      { id: 1, date: '2026-03-10', type: 'Chest, Shoulders & Legs', completed: true, duration: 50, abs: [], exercises: [] },
    ]));
  });
  await page.goto('/history');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to CSV' }).click();

  const lines = readFileSync(await (await download).path(), 'utf8').split('\r\n');
  expect(lines).toEqual(['id,date,type,completed,duration', '1,2026-03-10,"Chest, Shoulders & Legs",true,50']);
});

test('Weight Progress leaves out sets that were never ticked', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.addInitScript(() => {
    const workout = (id: number, date: string, weight: number, ticked: boolean) => ({
      id, date, type: 'Legs', completed: true, duration: null, abs: [], cardio: null,
      exercises: [{
        machine: 'Seated Leg Press', equipment: 'machine', region: 'Legs', feel: 'Medium', completed: ticked,
        sets: [{ weight, reps: 10, rest: '1:00', completed: ticked }],
      }],
    });
    localStorage.setItem('ironpath_workouts', JSON.stringify([
      workout(1, '2026-12-01', 100, true), workout(2, '2026-12-05', 300, false),
    ]));
  });
  await page.goto('/history');
  await expect(page.getByText('Your lifts')).toBeVisible();
  await expect(page.getByText('+200 lbs')).toHaveCount(0);
});

test('every home-screen shortcut opens a real page', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.json')).json();
  // "/workout" is what the first shortcut pointed at until December 2026.
  const urls = [...manifest.shortcuts.map((s: { url: string }) => s.url), '/workout'];
  for (const url of urls) {
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Calendar', exact: true })).toBeVisible();
    await expect(page.getByText('Page not found')).toHaveCount(0);
  }
});
