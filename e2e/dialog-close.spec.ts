import { test, expect, type Page } from '@playwright/test';

/**
 * The close button every dialog shares.
 *
 * It was the library's stock close: a thin 16px X at 70% opacity, which
 * looked like a stray mark and was a 16px target on a phone. It is now a
 * 36px filled circle, like the rest timer's dismiss button, with a 44px hit
 * area.
 *
 * Making it bigger is what could break: it sits in the title's row, so it
 * must line up with the title and never cover the description. Two dialogs
 * got that wrong on the way. Their `space-y-4` pushed the button 16px below
 * the title, and their 18px titles let the description run under it.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ironpath_tour_seen', '1');
    localStorage.setItem('ironpath_template_tour_seen', '1');
    localStorage.setItem('ironpath_first_workout_tip_dismissed', '1');
  });
});

const DIALOGS: [string, (page: Page) => Promise<void>][] = [
  ['the workout picker', page => page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click()],
  ['Customize Auto-Schedule', page => page.getByRole('button', { name: 'Customize Auto-Schedule' }).click()],
  ['Training days', page => page.getByRole('button', { name: /^Training days/ }).click()],
];

for (const [name, open] of DIALOGS) {
  test(`in ${name}, the close button is a proper target, level with the title and clear of the text`, async ({ page }) => {
    await page.goto('/');
    await open(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300); // the zoom-in

    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    const c = (await close.boundingBox())!;
    expect(Math.round(c.width)).toBeGreaterThanOrEqual(36);
    expect(Math.round(c.height)).toBeGreaterThanOrEqual(36);

    // Level with the title's first line.
    const title = await dialog.locator('h2').first().evaluate(el => {
      const r = el.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      return { firstLineMiddle: r.top + lineHeight / 2, right: r.right - parseFloat(getComputedStyle(el).paddingRight) };
    });
    expect(Math.abs(c.y + c.height / 2 - title.firstLineMiddle)).toBeLessThanOrEqual(5);
    // The title's text stops short of the button.
    expect(title.right).toBeLessThanOrEqual(c.x);

    // The description starts below it, so no line of it runs underneath.
    const description = (await dialog.locator('p').first().boundingBox())!;
    expect(description.y).toBeGreaterThanOrEqual(c.y + c.height);
  });
}

test('the close button can be hit a little outside the circle', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(300);

  const c = (await dialog.getByRole('button', { name: 'Close', exact: true }).boundingBox())!;
  // 3px below the circle: outside what is drawn, inside the 44px area.
  await page.mouse.click(c.x + c.width / 2, c.y + c.height + 3);
  await expect(dialog).toBeHidden();
});
