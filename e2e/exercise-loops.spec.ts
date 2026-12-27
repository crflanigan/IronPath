import { test, expect, type Page } from '@playwright/test';
import { waitForServiceWorker } from './helpers';

/**
 * The moving exercise pictures.
 *
 * "Playing" is checked by the clock on the video going up, because everything
 * short of that has a way of looking right: the still underneath is the same
 * pose as the first frame, so a video that never starts is invisible.
 */

// The workout changes by the day. This day's has a Seated Leg Extension, which
// is a loop, a V-Bar Pushdown, which is still a photo, and a Crunch.
const DAY = new Date('2026-12-16T10:00:00');

async function openWorkout(page: Page) {
  await page.clock.install({ time: DAY });
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
}

const video = (page: Page) => page.getByRole('dialog').locator('video');

async function expectMoving(page: Page) {
  await expect(video(page)).toHaveCSS('opacity', '1');
  const at = () => video(page).evaluate((v: HTMLVideoElement) => v.currentTime);
  const before = await at();
  await expect.poll(at).not.toBe(before);
}

const openPicture = (page: Page, name: string) =>
  page.getByRole('button', { name: `Show reference photo for ${name}` }).click();

test('a picture moves, and a tap stops and starts it', async ({ page }) => {
  await openWorkout(page);
  await openPicture(page, 'Seated Leg Extension');
  await expectMoving(page);

  await page.getByRole('button', { name: 'Pause Seated Leg Extension' }).click();
  await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

  await page.getByRole('button', { name: 'Play Seated Leg Extension' }).click();
  await expectMoving(page);
});

test('the picture is drawn for the theme it is shown in', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', r => loaded.push(new URL(r.url()).pathname));
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await openWorkout(page);
  await openPicture(page, 'Seated Leg Extension');
  await expectMoving(page);
  expect(loaded).toContain('/exercise-loops/seated-leg-extension-dark.mp4');
  await expect(page.getByAltText('How to do Seated Leg Extension')).toHaveAttribute('src', /-dark\.webp$/);
});

test('a core exercise with a picture shows it', async ({ page }) => {
  await openWorkout(page);
  await page.getByRole('button', { name: 'Show how to do Crunch', exact: true }).click();
  await expectMoving(page);
});

test('an exercise that only has a photo shows the photo', async ({ page }) => {
  await openWorkout(page);
  await openPicture(page, 'V-Bar Pushdown');
  const photo = page.getByAltText('Reference photo for V-Bar Pushdown');
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(video(page)).toHaveCount(0);
});

test('a phone that will not start the video shows the still, and a tap plays it', async ({ page }) => {
  // What an iPhone does in Low Power Mode: play() is refused until a tap.
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      return navigator.userActivation.isActive && document.querySelector('[aria-label^="Play "]:active, [data-tapped]')
        ? play.call(this)
        : Promise.reject(new DOMException('refused', 'NotAllowedError'));
    };
    addEventListener(
      'pointerdown',
      e => (e.target as Element).closest('[aria-label^="Play "]')?.setAttribute('data-tapped', ''),
      true,
    );
  });
  await openWorkout(page);
  await openPicture(page, 'Seated Leg Extension');

  const still = page.getByAltText('How to do Seated Leg Extension');
  await expect.poll(() => still.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(video(page)).toHaveCSS('opacity', '0');

  await page.getByRole('button', { name: 'Play Seated Leg Extension' }).click();
  await expectMoving(page);
});

test('someone who asks for less motion starts it themselves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWorkout(page);
  await openPicture(page, 'Seated Leg Extension');
  const start = page.getByRole('button', { name: 'Play Seated Leg Extension' });
  await expect(start).toBeEnabled();
  await expect(video(page)).toHaveCSS('opacity', '0');
  await start.click();
  await expectMoving(page);
});

test('a picture moves with no signal', async ({ page, context }) => {
  await openWorkout(page);
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await openPicture(page, 'Seated Leg Extension');
  await expectMoving(page);
  await context.setOffline(false);
});

test('your own exercise keeps the picture you gave it before they moved', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'ironpath_custom_exercises',
      JSON.stringify([{ id: 1, name: 'Belt Squat', block: 'main', equipment: 'both', region: 'Legs', imageSlug: 'body-squat', createdAt: '2026-10-01T00:00:00.000Z' }]),
    );
    localStorage.setItem('ironpath_builder_tour_seen', '1');
    localStorage.setItem('ironpath_template_tour_seen', '1');
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create or Edit Custom Workout' }).click();
  await page.getByRole('button', { name: /Create.*Workout/ }).last().click();
  await page.getByRole('button', { name: 'Belt Squat', exact: true }).click();
  await expectMoving(page);
});
