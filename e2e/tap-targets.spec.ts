import { test, expect, type ElementHandle, type Locator, type Page } from '@playwright/test';

async function startTodaysWorkout(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: "Start Today's Workout" }).click();
  await expect(page).toHaveURL(/\/workout\/\d+$/);
  await page.waitForTimeout(1200);
}

/** The icon on an exercise card. A core exercise opens its picture by its name. */
const pictureIcon = (page: Page) =>
  page.locator('[data-exercise-card]').getByRole('button', { name: /^Show how to do / }).first();

/**
 * The button that opens an exercise's picture is a 20x20 icon on the screen
 * used one-handed, in a gym, between sets. Its hit area is expanded to 44x44 with an absolutely
 * positioned pseudo-element rather than by growing the button, because growing
 * every undersized control on this page would add ~400px to a page that is
 * already 4472px on an 839px screen.
 *
 * Two things therefore have to hold, and the second is the one that would make
 * this a bad trade:
 *
 *   1. the tap area really is bigger, and the row height really is unchanged
 *   2. the bigger area does not swallow taps meant for the control beside it
 */

test.describe('the button that opens a picture', () => {
  test('is tappable well outside the 20px icon, without moving anything', async ({ page }) => {
    await startTodaysWorkout(page);

    const photo = pictureIcon(page);
    await expect(photo).toBeVisible();

    // The workout page is ~4500px tall, so this button starts below the fold.
    // Without scrolling it into view, boundingBox() gives coordinates outside
    // the viewport and the click lands on nothing — which looks exactly like
    // the hit area not working.
    await photo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);

    const pageHeight = () => page.evaluate(() => document.getElementById('app-scroll')!.scrollHeight);
    const pageHeightBefore = await pageHeight();
    const box = (await photo.boundingBox())!;

    // The drawn control is still small — this fix must not change the layout.
    expect(Math.round(box.width)).toBeLessThanOrEqual(24);
    expect(Math.round(box.height)).toBeLessThanOrEqual(24);

    // Tap 16px above the centre. That is outside the icon entirely, and inside
    // the 44px zone (which reaches 22px from the centre).
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 16);

    await expect(page.getByRole('dialog')).toBeVisible();

    // Nothing reflowed as a result of the larger target.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await pageHeight()).toBe(pageHeightBefore);
  });

  test('does not steal the tap meant for the control next to it', async ({ page }) => {
    await startTodaysWorkout(page);

    const photo = pictureIcon(page);
    await photo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const photoBox = (await photo.boundingBox())!;

    // Find the nearest other control and click its centre. If the expanded
    // zone overlapped it, this would open the photo dialog instead.
    const neighbour = await page.evaluate(({ cx, cy }) => {
      const controls = Array.from(document.querySelectorAll('button, input'))
        .map(el => {
          const b = el.getBoundingClientRect();
          return { el, x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height,
                   label: (el.getAttribute('aria-label') || el.textContent || '').trim() };
        })
        .filter(c => c.w > 0 && c.h > 0 && !/^Show how to do /.test(c.label));

      let best = null as null | typeof controls[0];
      let bestD = Infinity;
      for (const c of controls) {
        const d = Math.hypot(c.x - cx, c.y - cy);
        if (d < bestD) { bestD = d; best = c; }
      }
      return best ? { x: best.x, y: best.y, label: best.label, distance: Math.round(bestD) } : null;
    }, { cx: photoBox.x + photoBox.width / 2, cy: photoBox.y + photoBox.height / 2 });

    expect(neighbour, 'no neighbouring control found').not.toBeNull();

    await page.mouse.click(neighbour!.x, neighbour!.y);
    await page.waitForTimeout(300);

    // The photo dialog must not have opened. Whatever the neighbour does is
    // its own business; what matters is that the photo button did not win.
    const dialogs = page.getByRole('dialog').filter({ hasText: /reference|photo/i });
    await expect(dialogs).toHaveCount(0);
  });
});

/**
 * Where a tap really lands, measured rather than read off the CSS.
 *
 * From the control's centre, walk outward in each direction and ask the
 * browser what a tap at each point would hit, to a quarter of a pixel. That
 * counts invisible tap areas (the `tap-target` utility, pseudo-elements), and
 * it counts a neighbour that overlaps and wins: the area is only what
 * actually reaches this control.
 */
type TapArea = { width: number; height: number; top: number; bottom: number; centre: number };

/** Runs in the page. Self-contained, because Playwright sends its source. */
function probe(el: Element): TapArea | null {
  const owns = (hit: Element | null) => !!hit && (hit === el || el.contains(hit));
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  if (!owns(document.elementFromPoint(cx, cy))) return null;
  const reach = (dx: number, dy: number) => {
    let lo = 0;
    let hi = 60;
    while (hi - lo > 0.25) {
      const mid = (lo + hi) / 2;
      const x = cx + dx * mid;
      const y = cy + dy * mid;
      const inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && owns(document.elementFromPoint(x, y));
      if (inside) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const up = reach(0, -1);
  const down = reach(0, 1);
  // The app scrolls inside #app-scroll, not the document.
  const scrollY = document.getElementById('app-scroll')!.scrollTop;
  return {
    width: reach(-1, 0) + reach(1, 0),
    height: up + down,
    top: cy - up + scrollY,
    bottom: cy + down + scrollY,
    centre: cy + scrollY,
  };
}

const tapArea = (el: ElementHandle) => el.evaluate(probe);

/**
 * Every control on the workout page can be hit across at least 44×44: the
 * minimum for a screen used one-handed between sets. Measured with a set
 * ticked, the rest timer counting, and a finished exercise folded, so the
 * controls those bring are in it too.
 *
 * The date is pinned because today's workout depends on it. Unpinned, this
 * failed on three days in every fourteen: the smallest workout in the
 * rotation has 87 controls, under the floor below. That floor is there to
 * prove the page was actually found. This date lands on the largest, 146
 * controls. Every workout in the rotation was measured passing when this was
 * pinned.
 */
test('every control on the workout page has a tap area of at least 44×44', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-13T18:00:00') });
  await page.addInitScript(() => localStorage.setItem('ironpath_rest_timer', '1'));
  await startTodaysWorkout(page);
  const tick = (n: number) => page.getByRole('button', { name: `Mark set ${n} complete` }).first().click();
  await tick(1); await tick(2); await tick(3);
  await page.reload();
  await page.waitForTimeout(1200);
  await tick(1);
  await expect(page.getByTestId('rest-timer')).toBeVisible();
  await expect(page.locator('[aria-expanded=false][aria-label^="Show "]')).toHaveCount(1);

  const controls = await page.locator('main button, main input, main [role=combobox], header button, [data-testid=rest-timer] button').elementHandles();
  const short: string[] = [];
  for (const el of controls) {
    if (!(await el.isVisible())) continue;
    const name = (await el.getAttribute('aria-label')) ?? (await el.textContent())?.trim() ?? '?';
    const area = await tapArea(el);
    if (!area) { short.push(`${name}: covered`); continue; }
    if (area.width < 43.5 || area.height < 43.5) short.push(`${name}: ${area.width.toFixed(1)}×${area.height.toFixed(1)}`);
  }
  expect(controls.length).toBeGreaterThan(100);
  expect(short).toEqual([]);
});

/**
 * The Core Block's ticks sit in a column, and they are the controls that got
 * mis-tapped: reaching for one and unchecking the row above. That was fixed
 * with separation, not size. Later each tick's tap area grew to 44px, with its
 * row, so the separation is unchanged where it counts: a tap has to miss a
 * tick's centre by 42px to land on the next one, as before.
 */
test('the Core Block ticks are full-size targets that keep their distance', async ({ page }) => {
  await startTodaysWorkout(page);

  const ticks = await page.locator('button[aria-label^="Mark "]').elementHandles();
  const areas: TapArea[] = [];
  for (const el of ticks) {
    const label = (await el.getAttribute('aria-label'))!;
    if (/set \d|cardio/i.test(label)) continue;
    const area = await tapArea(el);
    expect(area, `${label} is covered`).not.toBeNull();
    areas.push(area!);
  }
  areas.sort((a, b) => a.centre - b.centre);
  expect(areas.length, 'expected a column of Core Block ticks').toBeGreaterThan(2);

  for (let i = 0; i < areas.length; i++) {
    expect(areas[i].height).toBeGreaterThanOrEqual(43.5);
    if (i === 0) continue;
    // How far a tap aimed at this tick must stray to land on the one above.
    expect(areas[i].centre - areas[i - 1].bottom).toBeGreaterThanOrEqual(41.5);
    // Real dead space between them, where a stray tap does nothing.
    expect(areas[i].top - areas[i - 1].bottom).toBeGreaterThanOrEqual(16);
  }
});

/**
 * A set row needed about 345px, so a 320px phone, or an iPhone with Safari's
 * text size at 125%, which leaves about 312px, scrolled sideways and pushed
 * the tick off the edge. The fields now give way, never below 44px, and every
 * row gives way alike, so the columns stay under their heads.
 */
for (const width of [320, 312]) {
  test(`a workout fits a ${width}px screen, with its columns lined up`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await startTodaysWorkout(page);
    await page.getByRole('button', { name: /^Mark set 1 complete$/ }).first().click();

    // The page scrolls inside #app-scroll, so that is what would scroll sideways.
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.getElementById('app-scroll')!.scrollWidth,
      clientWidth: document.getElementById('app-scroll')!.clientWidth,
    }));
    expect(scrollWidth).toBe(clientWidth);

    // In the first exercise, each field sits under its head in every row,
    // ticked or not, and none has shrunk below the touch minimum.
    const card = page.locator('[data-exercise-card]').first();
    const centreX = async (l: Locator) => {
      const b = (await l.boundingBox())!;
      return b.x + b.width / 2;
    };
    const heads = card.locator('.eyebrow[aria-hidden=true] > span');
    for (const [head, field] of [[1, 'Weight'], [3, 'Reps'], [4, 'Rest']] as const) {
      const x = await centreX(heads.nth(head));
      for (const n of [1, 2, 3]) {
        const input = card.getByLabel(`${field}, set ${n}`, { exact: true });
        expect(Math.abs((await centreX(input)) - x), `${field}, set ${n}`).toBeLessThanOrEqual(2);
        expect((await input.boundingBox())!.width).toBeGreaterThanOrEqual(44);
      }
    }
  });
}
