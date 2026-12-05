import { test, expect, type Page } from '@playwright/test';

/**
 * Making your own supersets.
 *
 * The builder shows the workout in order under "Your workout". Each exercise
 * moves up and down, "Superset" between two joins them, and a superset moves
 * as one and splits back apart. Whatever is built here has to come out the
 * other end: on the workout list, on the day, and in the workout itself.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ironpath_tour_seen', '1');
    localStorage.setItem('ironpath_template_tour_seen', '1');
    localStorage.setItem('ironpath_builder_tour_seen', '1');
    localStorage.setItem('ironpath_first_workout_tip_dismissed', '1');
  });
});

const cards = (page: Page) => page.locator('[data-exercise-card]');
const order = (page: Page) => page.getByTestId('workout-order');

async function openBuilder(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Create Custom Workout' }).first().click();
}

async function pick(page: Page, ...names: string[]) {
  for (const name of names) await page.getByRole('checkbox', { name, exact: true }).click();
}

/** Chest press, a curl/pushdown superset, calf raise; then the superset moved to the top. */
async function buildArmsFirst(page: Page) {
  await openBuilder(page);
  await pick(page, 'Seated Chest Press', 'Preacher Curl', 'V-Bar Pushdown', 'Seated Calf Raise');
  await page.getByRole('button', { name: 'Superset Preacher Curl with V-Bar Pushdown' }).click();
  await page.getByRole('button', { name: 'Move superset 1 up' }).click();
  await page.getByLabel('Workout name').fill('Arms First');
  await page.getByRole('button', { name: 'Save Workout' }).click();
}

test('a superset built in the builder carries through to the day and the workout', async ({ page }) => {
  await openBuilder(page);
  await pick(page, 'Seated Chest Press', 'Preacher Curl', 'V-Bar Pushdown', 'Seated Calf Raise');

  // In order, one row each, and nothing joined yet.
  await expect(order(page).getByTestId('order-single')).toHaveCount(4);
  await expect(order(page)).toContainText('tap Superset between them');

  await page.getByRole('button', { name: 'Superset Preacher Curl with V-Bar Pushdown' }).click();
  const superset = order(page).getByTestId('order-superset');
  await expect(superset).toHaveCount(1);
  await expect(superset).toContainText('Superset 1');
  await expect(superset).toContainText('Preacher Curl');
  await expect(superset).toContainText('V-Bar Pushdown');
  await expect(order(page).getByTestId('order-single')).toHaveCount(2);

  // It moves as one, past the chest press.
  await page.getByRole('button', { name: 'Move superset 1 up' }).click();
  await expect(page.getByRole('button', { name: 'Move superset 1 up' })).toBeDisabled();

  await page.getByLabel('Workout name').fill('Arms First');
  await page.getByRole('button', { name: 'Save Workout' }).click();

  // The workout list says so.
  const row = page.getByRole('button', { name: 'Arms First', exact: true });
  await expect(row).toContainText('1 superset · 4 exercises');
  await row.click();

  // So does the day.
  const contents = page.getByTestId('workout-contents');
  await expect(contents).toContainText('1 superset · 4 exercises · cardio');
  await contents.getByText("What's in it").click();
  await expect(contents.getByRole('listitem')).toHaveText([
    'Superset 11Preacher Curl',
    '2V-Bar Pushdown',
    '3Seated Chest Press',
    '4Seated Calf Raise',
  ]);
  // The how-to is for the example. Whoever built this has been through it.
  await expect(page.getByTestId('superset-guide')).toHaveCount(0);

  // And the workout: in that order, labelled, both of the pair "now".
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
  await expect(cards(page).getByRole('heading')).toHaveText([
    'Preacher Curl',
    'V-Bar Pushdown',
    'Seated Chest Press',
    'Seated Calf Raise',
  ]);
  await expect(page.getByTestId('superset-label')).toHaveText(['Superset 1']);
  const now = (i: number) => cards(page).nth(i).getByText('Now', { exact: true });
  await expect(now(0)).toBeVisible();
  await expect(now(1)).toBeVisible();
  await expect(now(2)).toHaveCount(0);
});

test('editing keeps the superset, and Split takes it apart', async ({ page }) => {
  await buildArmsFirst(page);

  await page.getByRole('button', { name: 'Options for Arms First' }).click();
  await page.getByRole('menuitem', { name: 'Edit workout' }).click();
  const superset = order(page).getByTestId('order-superset');
  await expect(superset).toHaveCount(1);
  await expect(superset).toContainText('Preacher Curl');

  await page.getByRole('button', { name: 'Split superset 1' }).click();
  await expect(superset).toHaveCount(0);
  // Split where they stood: still first and second.
  await expect(page.getByRole('button', { name: 'Move Preacher Curl up' })).toBeDisabled();
  await page.getByRole('button', { name: 'Update Workout' }).click();

  await expect(page.getByRole('button', { name: 'Arms First', exact: true })).toContainText(/^Arms First4 exercises$/);
});

test('unpicking one of a pair leaves the other on its own', async ({ page }) => {
  await openBuilder(page);
  await pick(page, 'Preacher Curl', 'V-Bar Pushdown');
  await page.getByRole('button', { name: 'Superset Preacher Curl with V-Bar Pushdown' }).click();
  await expect(order(page).getByTestId('order-superset')).toHaveCount(1);

  await pick(page, 'Preacher Curl');
  await expect(order(page).getByTestId('order-superset')).toHaveCount(0);
  await expect(order(page).getByTestId('order-single')).toHaveText([/V-Bar Pushdown/]);
});

test('joining a third onto a superset makes a tri-set', async ({ page }) => {
  await openBuilder(page);
  await pick(page, 'Preacher Curl', 'V-Bar Pushdown', 'Bar Curl');
  await page.getByRole('button', { name: 'Superset Preacher Curl with V-Bar Pushdown' }).click();
  await page.getByRole('button', { name: 'Superset V-Bar Pushdown with Bar Curl' }).click();
  const superset = order(page).getByTestId('order-superset');
  await expect(superset).toHaveCount(1);
  await expect(superset.getByRole('listitem')).toHaveText(['1Preacher Curl', '2V-Bar Pushdown', '3Bar Curl']);
});

test('cloning the example keeps its supersets', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Options for Superset Example' }).click();
  await page.getByRole('menuitem', { name: 'Clone as custom' }).click();

  await expect(order(page).getByTestId('order-superset')).toHaveCount(3);
  await page.getByLabel('Workout name').fill('My Supersets');
  await page.getByRole('button', { name: 'Save Workout' }).click();
  await expect(page.getByRole('button', { name: 'My Supersets', exact: true })).toContainText('3 supersets · 6 exercises');
});

/**
 * The rest timer is off unless turned on. When it is on, it should not start
 * between the two halves of a superset: that is the whole point of one.
 */
test('with the rest timer on, the rest comes after each round of a superset, not inside it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ironpath_rest_timer', '1'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Superset Example', exact: true }).click();
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  const timer = page.getByTestId('rest-timer');

  // The curl: straight on to the pushdown, no rest.
  await cards(page).nth(0).getByRole('button', { name: 'Mark set 1 complete' }).click();
  await expect(timer).toHaveCount(0);

  // The pushdown ends the round: now rest.
  await cards(page).nth(1).getByRole('button', { name: 'Mark set 1 complete' }).click();
  await expect(timer).toBeVisible();

  // Starting the next round ends the rest.
  await cards(page).nth(0).getByRole('button', { name: 'Mark set 2 complete' }).click();
  await expect(timer).toHaveCount(0);
});

/**
 * The core exercises are part of the workout, and the first part of it, so
 * "Your workout" lists them too: on top, in their own order, as the workout
 * will run them. They move up and down but never join a superset.
 */
test('the core exercises are in "Your workout" too, first, and can be reordered', async ({ page }) => {
  await openBuilder(page);
  await pick(page, 'Preacher Curl', 'V-Bar Pushdown', 'Crunch', 'Knee Raise');

  const warmup = order(page).getByTestId('order-warmup');
  await expect(order(page).getByRole('heading', { name: 'Warm-up' })).toBeVisible();
  await expect(order(page).getByRole('heading', { name: 'Main workout' })).toBeVisible();
  await expect(warmup).toHaveText(['Crunch', 'Knee Raise']);
  await expect(page.getByRole('button', { name: /Superset (Crunch|Knee Raise)/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Move Knee Raise up' }).click();
  await expect(warmup).toHaveText(['Knee Raise', 'Crunch']);

  await page.getByLabel('Workout name').fill('Core First');
  await page.getByRole('button', { name: 'Save Workout' }).click();
  await page.getByRole('button', { name: 'Core First', exact: true }).click();
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);

  // The workout's Core Block runs in that order.
  const ticks = page.getByRole('button', { name: /^Mark (Knee Raise|Crunch) complete$/ });
  await expect(ticks).toHaveCount(2);
  await expect(ticks.first()).toHaveAccessibleName('Mark Knee Raise complete');

  // And editing shows it the same way.
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Options for Core First' }).click();
  await page.getByRole('menuitem', { name: 'Edit workout' }).click();
  await expect(order(page).getByTestId('order-warmup')).toHaveText(['Knee Raise', 'Crunch']);
});

test('a workout of only core exercises still lists them, without headings', async ({ page }) => {
  await openBuilder(page);
  await pick(page, 'Crunch', 'Knee Raise');
  await expect(order(page).getByTestId('order-warmup')).toHaveText(['Crunch', 'Knee Raise']);
  await expect(order(page).getByRole('heading')).toHaveCount(0);

  await pick(page, 'Crunch');
  await expect(order(page).getByTestId('order-warmup')).toHaveText(['Knee Raise']);
});
