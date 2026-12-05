import { test, expect, type Page } from '@playwright/test';

/**
 * The README's screenshots, from a believable history.
 *
 * Three months of training on four custom workouts (one of them supersets),
 * Monday to Friday with a couple of missed days, and lifts that go up. The
 * clock is fixed, so the calendar, the streak and every date read the same
 * on every run. Writes light and dark versions of each into docs/images.
 *
 * Run with `npm run screenshots`.
 */

const NOW = new Date('2026-11-19T18:30:00'); // a Thursday
const FIRST_DAY = new Date('2026-09-01T12:00:00');
const MISSED = new Set(['2026-09-25', '2026-10-23']);
const OUT = 'docs/images';

type Info = { equipment: string; region: string; base: number; gain: number };
const EXERCISES: Record<string, Info> = {
  'Seated Chest Press': { equipment: 'machine', region: 'Chest', base: 110, gain: 30 },
  'Pec Fly': { equipment: 'machine', region: 'Outer Pecs', base: 70, gain: 20 },
  'Seated Shoulder Press': { equipment: 'both', region: 'Shoulders', base: 60, gain: 15 },
  'Straight Bar Pushdown': { equipment: 'machine', region: 'Triceps', base: 70, gain: 15 },
  'Wide Grip Pulldown': { equipment: 'machine', region: 'Back', base: 120, gain: 25 },
  'Seated Row': { equipment: 'machine', region: 'Back', base: 100, gain: 25 },
  'Preacher Curl': { equipment: 'freeweight', region: 'Biceps', base: 45, gain: 15 },
  'Seated Shrug': { equipment: 'freeweight', region: 'Traps', base: 50, gain: 15 },
  'Seated Leg Press': { equipment: 'machine', region: 'Quads', base: 180, gain: 50 },
  'Seated Leg Extension': { equipment: 'machine', region: 'Quads', base: 90, gain: 25 },
  'Seated Leg Curl': { equipment: 'machine', region: 'Hamstrings', base: 80, gain: 20 },
  'Seated Calf Raise': { equipment: 'machine', region: 'Calves', base: 90, gain: 25 },
  'V-Bar Pushdown': { equipment: 'machine', region: 'Triceps', base: 60, gain: 15 },
  'Low-Pulley Straight Bar Curl': { equipment: 'machine', region: 'Biceps', base: 50, gain: 15 },
  'Standing Wrist Curl with Extension': { equipment: 'freeweight', region: 'Forearms', base: 20, gain: 5 },
};

/** Each workout's exercises, with the superset each belongs to, if any. */
const TEMPLATES: Record<string, [string, number?][]> = {
  'Push Day': [['Seated Chest Press'], ['Pec Fly'], ['Seated Shoulder Press'], ['Straight Bar Pushdown']],
  'Pull Day': [['Wide Grip Pulldown'], ['Seated Row'], ['Preacher Curl'], ['Seated Shrug']],
  'Leg Day': [['Seated Leg Press'], ['Seated Leg Extension'], ['Seated Leg Curl'], ['Seated Calf Raise']],
  'Arms Supersets': [
    ['Preacher Curl', 1],
    ['V-Bar Pushdown', 1],
    ['Low-Pulley Straight Bar Curl', 2],
    ['Straight Bar Pushdown', 2],
    ['Standing Wrist Curl with Extension'],
  ],
};
const ROTATION = ['Push Day', 'Pull Day', 'Leg Day', 'Arms Supersets'];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function trainingDates(): string[] {
  const dates: string[] = [];
  for (const d = new Date(FIRST_DAY); iso(d) < iso(NOW); d.setDate(d.getDate() + 1)) {
    const weekday = d.getDay();
    if (weekday === 0 || weekday === 6 || MISSED.has(iso(d))) continue;
    dates.push(iso(d));
  }
  return dates;
}

type Set = { weight: number; reps: number; rest: string; completed: boolean };
const sets = (weight: number, ticked: number, count = 3): Set[] =>
  Array.from({ length: count }, (_, i) => ({ weight, reps: 10, rest: '1:00', completed: i < ticked }));

function exercise(machine: string, weight: number, ticked: number, superset?: number) {
  const { equipment, region } = EXERCISES[machine];
  return {
    machine,
    equipment,
    region,
    feel: 'Medium',
    sets: sets(weight, ticked),
    completed: ticked >= 3,
    ...(superset && { superset }),
  };
}

/** The history, and each lift's latest weight. */
function history() {
  const dates = trainingDates();
  const plan = dates.map((date, i) => ({ date, type: ROTATION[i % ROTATION.length] }));
  const sessions: Record<string, number> = {};
  for (const { type } of plan) for (const [m] of TEMPLATES[type]) sessions[m] = (sessions[m] ?? 0) + 1;

  const seen: Record<string, number> = {};
  const last: Record<string, number> = {};
  const workouts = plan.map(({ date, type }, i) => ({
    id: i + 1,
    date,
    type,
    exercises: TEMPLATES[type].map(([machine, superset]) => {
      const k = seen[machine] ?? 0;
      seen[machine] = k + 1;
      const { base, gain } = EXERCISES[machine];
      const n = Math.max(1, sessions[machine] - 1);
      const weight = base + 5 * Math.round(((gain / 5) * k) / n);
      last[machine] = weight;
      return exercise(machine, weight, 3, superset);
    }),
    abs: [],
    cardio: null,
    completed: true,
    duration: 44 + ((i * 7) % 17),
  }));
  return { workouts, last };
}

const templates = () =>
  Object.entries(TEMPLATES).map(([name, list], i) => ({
    id: i + 1,
    name,
    includeInAutoSchedule: true,
    abs: [],
    exercises: list.map(([machine, superset]) => ({ ...exercise(machine, 0, 0, superset), sets: sets(0, 0).map(s => ({ ...s, weight: undefined, reps: undefined, rest: '' })) })),
  }));

type Today = (last: Record<string, number>, id: number) => object;

/** Seeds everything, then opens `path`; `today` is the day's workout, if any. */
async function open(page: Page, theme: string, today: Today | null, path: string | ((id: number) => string)) {
  const { workouts, last } = history();
  const id = workouts.length + 1;
  const all = today ? [...workouts, today(last, id)] : workouts;
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ({ theme, all, templates }) => {
      if (localStorage.getItem('readme_seeded')) return;
      localStorage.setItem('readme_seeded', '1');
      localStorage.setItem('theme', theme);
      for (const key of [
        'ironpath_tour_seen',
        'ironpath_template_tour_seen',
        'ironpath_builder_tour_seen',
        'ironpath_first_workout_tip_dismissed',
        'ironpath_install_dismissed',
      ]) {
        localStorage.setItem(key, '1');
      }
      localStorage.setItem('ironpath_streak_days', JSON.stringify([1, 2, 3, 4, 5]));
      localStorage.setItem('ironpath_custom_templates', JSON.stringify(templates));
      localStorage.setItem('ironpath_auto_schedule_workouts', JSON.stringify(templates.map(t => t.name)));
      localStorage.setItem('ironpath_exercise_notes', JSON.stringify({ 'Low-Pulley Straight Bar Curl': 'Pin 2 on the low pulley. Squeeze at the top.' }));
      localStorage.setItem('ironpath_workouts', JSON.stringify(all));
      localStorage.setItem('ironpath_current_id', String(all.length + 1));
    },
    { theme, all, templates: templates() },
  );
  await page.goto(typeof path === 'string' ? path : path(id));
  await page.waitForTimeout(1200);
}

const workoutPage = (id: number) => `/workout/${id}`;

// JPEG at 90 reads the same as PNG on these screens at a third of the size,
// and Playwright writes it directly, so nothing else is needed to make them.
const shot = (page: Page, name: string, theme: string) =>
  page.screenshot({ path: `${OUT}/${name}-${theme}.jpg`, type: 'jpeg', quality: 90 });

for (const theme of ['light', 'dark']) {
  test(`calendar, ${theme}`, async ({ page }) => {
    await open(page, theme, (last, id) => ({
      id,
      date: iso(NOW),
      type: 'Arms Supersets',
      exercises: TEMPLATES['Arms Supersets'].map(([m, s]) => exercise(m, last[m], 0, s)),
      abs: [],
      cardio: null,
      completed: false,
      duration: null,
    }), '/');
    await expect(page.getByTestId('workout-contents')).toContainText('2 supersets');
    await page.getByTestId('workout-contents').getByText("What's in it").click();
    // The month's name just under the header, then as much of the day as fits.
    const month = (await page.getByText('November 2026', { exact: true }).first().boundingBox())!;
    await page.evaluate(y => window.scrollBy(0, y), month.y - 76);
    await page.waitForTimeout(300);
    await shot(page, 'calendar', theme);
  });

  test(`workout, ${theme}`, async ({ page }) => {
    const started = new Date(NOW.getTime() - 24 * 60_000);
    await open(page, theme, (last, id) => ({
      id,
      date: iso(NOW),
      type: 'Arms Supersets',
      startedAt: started.toISOString(),
      exercises: [
        exercise('Preacher Curl', last['Preacher Curl'] + 5, 3, 1),
        exercise('V-Bar Pushdown', last['V-Bar Pushdown'], 3, 1),
        exercise('Low-Pulley Straight Bar Curl', last['Low-Pulley Straight Bar Curl'], 1, 2),
        exercise('Straight Bar Pushdown', last['Straight Bar Pushdown'], 0, 2),
        exercise('Standing Wrist Curl with Extension', last['Standing Wrist Curl with Extension'], 0),
      ],
      abs: [],
      cardio: null,
      completed: false,
      duration: null,
    }), workoutPage);
    await page.getByTestId('superset-label').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -60));
    await page.waitForTimeout(300);
    await shot(page, 'workout', theme);
  });

  test(`finish, ${theme}`, async ({ page }) => {
    const started = new Date(NOW.getTime() - 52 * 60_000);
    await open(page, theme, (last, id) => ({
      id,
      date: iso(NOW),
      type: 'Push Day',
      startedAt: started.toISOString(),
      exercises: [
        exercise('Seated Chest Press', last['Seated Chest Press'] + 5, 3),
        exercise('Pec Fly', last['Pec Fly'] + 5, 3),
        exercise('Seated Shoulder Press', last['Seated Shoulder Press'], 3),
        exercise('Straight Bar Pushdown', last['Straight Bar Pushdown'], 3),
      ],
      abs: [],
      cardio: null,
      completed: false,
      duration: null,
    }), workoutPage);
    await page.getByRole('button', { name: 'Complete Workout' }).click();
    await expect(page.getByTestId('workout-finish')).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, 'finish', theme);
  });

  test(`progress, ${theme}`, async ({ page }) => {
    await open(page, theme, null, '/history');
    const heading = (await page.getByText('Your lifts', { exact: true }).boundingBox())!;
    await page.evaluate(y => window.scrollBy(0, y), heading.y - 110);
    await page.waitForTimeout(300);
    await shot(page, 'progress', theme);
  });
}
