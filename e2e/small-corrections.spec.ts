import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';

// Pinned: today's workout depends on the date.
const NOW = new Date('2026-12-13T18:00:00');

test('the number pads for weight and reps have no "." key', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();

  // Whole numbers only. The field drops a ".", so a pad that offered one let
  // 22.5 be typed and logged as 225.
  for (const name of ['Weight, set 1', 'Reps, set 1']) {
    await expect(page.getByRole('textbox', { name }).first()).toHaveAttribute('inputmode', 'numeric');
  }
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
