import { test, expect, type Page } from '@playwright/test';

/**
 * The superset example, and Chest Day's retirement.
 *
 * Someone asked whether IronPath does supersets. It did, through a custom
 * workout, but nothing said so. The example is a built-in workout you can put
 * on any day, with a how-to beside it; the rotation never schedules it.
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

test('the example can be put on a day, explains itself, and labels its pairs', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Superset Example', exact: true }).click();
  await expect(page.getByTestId('selected-workout-type')).toContainText('Superset Example');

  // Before starting: how it works, and how to make your own.
  const guide = page.getByTestId('superset-guide');
  await expect(guide).toContainText('How a superset works');
  await expect(guide).toContainText('Straight into one set of the second');
  await expect(guide).toContainText('tick the two exercises of each pair one after the other');

  const contents = page.getByTestId('workout-contents');
  await expect(contents).toContainText('3 supersets · 6 exercises · cardio');
  await contents.getByText("What's in it").click();
  await expect(contents.getByRole('listitem')).toHaveText([
    'Superset 11Low-Pulley Straight Bar Curl',
    '2Straight Bar Pushdown',
    'Superset 23Low-Pulley 1-Arm Curl',
    '4High-Pulley Kick Back',
    'Superset 35Bar Curl',
    '6Kick Back',
  ]);

  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);

  // While doing it: the steps again, and the pairs labelled.
  await expect(page.getByTestId('superset-guide')).toContainText('No rest in between');
  await expect(page.getByTestId('superset-label')).toHaveText(['Superset 1', 'Superset 2', 'Superset 3']);

  // Both of the pair you are on are "now", since you go back and forth.
  const now = (i: number) => cards(page).nth(i).getByText('Now', { exact: true });
  await expect(now(0)).toBeVisible();
  await expect(now(1)).toBeVisible();
  await expect(now(2)).toHaveCount(0);

  // Back and forth through the first pair: curl, pushdown, curl, pushdown...
  for (let set = 1; set <= 3; set++) {
    await cards(page).nth(0).getByRole('button', { name: `Mark set ${set} complete` }).click();
    await cards(page).nth(1).getByRole('button', { name: `Mark set ${set} complete` }).click();
  }
  // ...and the second pair is up.
  await expect(now(2)).toBeVisible();
  await expect(now(3)).toBeVisible();
  await expect(now(0)).toHaveCount(0);
});

test('the guide can be folded away during the workout', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Superset Example', exact: true }).click();
  await page.getByRole('button', { name: "Start Today's Workout" }).click();

  const guide = page.getByTestId('superset-guide');
  await expect(guide.getByText('No rest in between')).toBeVisible();
  await guide.getByText('How a superset works').click();
  await expect(guide.getByText('No rest in between')).toBeHidden();
});

test('other workouts are not paired', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Legs', exact: true }).click();
  await page.getByRole('button', { name: "Start Today's Workout" }).click();

  await expect(page.getByTestId('superset-guide')).toHaveCount(0);
  await expect(page.getByTestId('superset-label')).toHaveCount(0);
  await expect(cards(page).getByText('Now', { exact: true })).toHaveCount(1);
});

/**
 * What the guide tells people to do to build their own: the builder lists
 * exercises by muscle, biceps above triceps, but saves them in the order they
 * were ticked. So ticking a triceps move first puts it first.
 */
test('a custom workout keeps its exercises in the order they were ticked', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Create Custom Workout' }).first().click();

  await page.getByRole('checkbox', { name: 'Straight Bar Pushdown', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Low-Pulley Straight Bar Curl', exact: true }).click();
  await page.getByRole('checkbox', { name: 'V-Bar Pushdown', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Preacher Curl', exact: true }).click();
  await page.getByLabel('Workout name').fill('My Arms Superset');
  await page.getByRole('button', { name: 'Save Workout' }).click();

  await page.getByRole('button', { name: 'My Arms Superset', exact: true }).click();
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(cards(page).getByRole('heading')).toHaveText([
    'Straight Bar Pushdown',
    'Low-Pulley Straight Bar Curl',
    'V-Bar Pushdown',
    'Preacher Curl',
  ]);
});

test('Chest Day is retired, and neither it nor the example is in the rotation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await expect(page.getByRole('button', { name: 'Chest Day', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Superset Example', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Customize Auto-Schedule' }).click();
  await expect(page.getByRole('checkbox', { name: 'Chest & Triceps', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Chest Day', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Superset Example', exact: true })).toHaveCount(0);
});

/**
 * The library of exercises the builder offers is read off the built-in
 * workouts. Four were only ever in Chest Day, and must not leave with it.
 */
test("Chest Day's own exercises can still be picked for a new workout", async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: 'Create Custom Workout' }).first().click();
  for (const name of ['Pec Fly', 'Lateral Raise', 'Lateral Raise Machine', 'Seated Dip']) {
    await expect(page.getByRole('checkbox', { name, exact: true })).toHaveCount(1);
  }
});
