import { test, expect, type Page } from '@playwright/test';

/**
 * The header, the tab bar and the rest timer stay where they belong.
 *
 * Reported from real use, on an iPhone home-screen app: halfway through a
 * workout the tab bar was floating over the Cardio Block, drifting as the
 * page scrolled, sometimes off the top, and the header had gone. That is an
 * iOS bug (WebKit 297779): once the keyboard has been up, things fixed to the
 * screen are placed against a viewport that is no longer where the screen is,
 * and it lasts until the app is closed.
 *
 * The fix is structural, so these tests check the structure: the document
 * never scrolls, the app scrolls inside #app-scroll, and the bars sit in a
 * frame that does not move. Chromium does not have the iOS bug, so nothing
 * here reproduces it. Whether the bar stays put on an iPhone has to be seen on
 * an iPhone.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ironpath_tour_seen', '1');
    localStorage.setItem('ironpath_first_workout_tip_dismissed', '1');
  });
});

const tabBar = (page: Page) => page.locator('nav').filter({ has: page.getByRole('button', { name: 'History' }) });

/** Where things are, and whether the document itself has moved. */
function frame(page: Page) {
  return page.evaluate(() => {
    const nav = Array.from(document.querySelectorAll('nav')).find(n => n.textContent?.includes('History'));
    const timer = document.querySelector('[data-testid="rest-timer"]');
    const scroller = document.getElementById('app-scroll')!;
    return {
      documentScroll: window.scrollY + (document.scrollingElement?.scrollTop ?? 0),
      documentOverflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      appScroll: scroller.scrollTop,
      appScrollMax: scroller.scrollHeight - scroller.clientHeight,
      viewport: window.innerHeight,
      headerTop: document.querySelector('header')!.getBoundingClientRect().top,
      navBottom: nav ? nav.getBoundingClientRect().bottom : null,
      timerBottom: timer ? timer.getBoundingClientRect().bottom : null,
    };
  });
}

const scrollApp = (page: Page, to: number) =>
  page.evaluate(y => { document.getElementById('app-scroll')!.scrollTop = y; }, to);

test('the page scrolls inside the app, and the header and tab bar stay put', async ({ page }) => {
  await page.goto('/');
  await expect(tabBar(page)).toBeVisible();

  const start = await frame(page);
  expect(start.appScrollMax, 'the calendar should be long enough to scroll').toBeGreaterThan(100);

  for (const to of [0, start.appScrollMax / 2, start.appScrollMax, 0]) {
    await scrollApp(page, to);
    await page.waitForTimeout(100);
    const f = await frame(page);
    expect(Math.round(f.appScroll)).toBe(Math.round(to));
    expect(f.documentScroll, 'the document itself must never scroll').toBe(0);
    expect(f.documentOverflow, 'nothing may make the document scrollable').toBeLessThanOrEqual(0);
    expect(f.headerTop, `header at the top, scrolled to ${to}`).toBe(0);
    expect(f.navBottom, `tab bar on the bottom edge, scrolled to ${to}`).toBe(f.viewport);
  }
});

test('a real scroll gesture moves the app, not the document', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse wheel is a desktop gesture');
  await page.goto('/');
  await expect(tabBar(page)).toBeVisible();

  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await frame(page)).appScroll).toBeGreaterThan(0);
  const f = await frame(page);
  expect(f.documentScroll).toBe(0);
  expect(f.navBottom).toBe(f.viewport);
});

test('History scrolls the same way', async ({ page }) => {
  await page.goto('/history');
  await expect(tabBar(page)).toBeVisible();
  const { appScrollMax } = await frame(page);
  for (const to of [0, appScrollMax]) {
    await scrollApp(page, to);
    await page.waitForTimeout(100);
    const f = await frame(page);
    expect(f.documentScroll).toBe(0);
    expect(f.headerTop).toBe(0);
    expect(f.navBottom).toBe(f.viewport);
  }
});

test('there is no tab bar during a workout, and it is back when you leave', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Main Workout' })).toBeVisible();
  await expect(tabBar(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(tabBar(page)).toBeVisible();
  await expect(tabBar(page).getByRole('button', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
});

test('the rest timer sits on the bottom edge, stays there, and clears the last button', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ironpath_rest_timer', '1'));
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);

  await page.getByRole('button', { name: /^Mark set \d+ complete$/ }).first().click();
  const timer = page.getByTestId('rest-timer');
  await expect(timer).toBeVisible();

  const { appScrollMax, viewport } = await frame(page);
  for (const to of [0, appScrollMax / 2, appScrollMax]) {
    await scrollApp(page, to);
    await page.waitForTimeout(100);
    const f = await frame(page);
    expect(f.documentScroll).toBe(0);
    // 12px up from the edge, where the tab bar's pill sits on other pages.
    expect(f.timerBottom, `rest timer on the bottom edge, scrolled to ${to}`).toBe(viewport - 12);
  }

  // At the very end of the page, the timer does not cover Complete Workout.
  const complete = (await page.getByRole('button', { name: 'Complete Workout' }).boundingBox())!;
  const pill = (await timer.locator('> div').boundingBox())!;
  expect(complete.y + complete.height).toBeLessThan(pill.y);
});

test('the keyboard opening and closing leaves everything where it was', async ({ page }) => {
  // A regression guard, not a reproduction: Chromium has no on-screen keyboard
  // and no iOS bug. It shows the frame survives the viewport shrinking under a
  // focused field and growing back, which is what the keyboard does.
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);

  const size = page.viewportSize()!;
  const weight = page.getByLabel(/Weight/).first();
  await weight.click();
  await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.6) });
  await page.waitForTimeout(150);
  await weight.blur();
  await page.setViewportSize(size);
  await page.waitForTimeout(500);

  let f = await frame(page);
  expect(f.documentScroll).toBe(0);
  expect(f.headerTop).toBe(0);

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(tabBar(page)).toBeVisible();
  for (const to of [0, 400, 0]) {
    await scrollApp(page, to);
    await page.waitForTimeout(100);
    f = await frame(page);
    expect(f.documentScroll).toBe(0);
    expect(f.headerTop).toBe(0);
    expect(f.navBottom).toBe(f.viewport);
  }
});
