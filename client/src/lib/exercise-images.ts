/**
 * Which exercises have a picture.
 *
 * Knowing up front what exists lets the way in to a picture simply not appear
 * for an exercise that has none, such as one somebody made themselves.
 *
 * Each is a loop of a figure doing the exercise, drawn by
 * scripts/exercise-loops/render.mjs, with a still of the same figure for when
 * it is not moving.
 *
 * Kept in step with `client/public/exercise-loops/` by a test, which also
 * checks the service worker precaches exactly these.
 *
 * These names are stored: someone who gave their own exercise a picture has
 * its name saved on their phone. Redraw them freely, but do not rename them.
 */
export const EXERCISE_IMAGE_SLUGS: readonly string[] = [
  '1-arm-curl-with-twist',
  '45-degree-leg-press',
  'abductor',
  'adductor',
  'adjustable-cable-crossover',
  'bar-curl',
  'bent-over-rear-deltoid',
  'body-squat',
  'cable-front-deltoid-raise',
  'close-grip-pulldown',
  'cross-leg-crunch',
  'crunch',
  'glute-machine',
  'high-pulley-kick-back',
  'jack-knife',
  'kick-back',
  'knee-raise',
  'lateral-raise',
  'lateral-raise-machine',
  'legs-up-vertical-crunch',
  'low-pulley-1-arm-curl',
  'low-pulley-straight-bar-curl',
  'pec-fly',
  'preacher-curl',
  'push-up',
  'reverse-crunch',
  'seated-back-extension',
  'seated-calf-raise',
  'seated-chest-press',
  'seated-dip',
  'seated-lateral-raise',
  'seated-leg-curl',
  'seated-leg-extension',
  'seated-leg-press',
  'seated-row',
  'seated-shoulder-press',
  'seated-shrug',
  'side-oblique-crunch',
  'side-oblique-knee-raise',
  'side-oblique-leg-raise',
  'standing-1-leg-calf-raise',
  'standing-barbell-shrug',
  'standing-calf-raise',
  'standing-shrug',
  'standing-wrist-curl-with-extension',
  'straight-bar-pushdown',
  'straight-leg-thrust',
  'v-bar-pushdown',
  'wide-grip-pulldown',
];

const SLUGS = new Set(EXERCISE_IMAGE_SLUGS);

export type Theme = 'light' | 'dark';

/**
 * Filename an exercise's photo would use.
 *
 * Lowercase, drop anything
 * parenthesised, hyphenate, strip the rest.
 */
export function slugForExercise(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

/** The picture an exercise uses, or null when it has none. */
export function exerciseImageSlug(name: string, explicitSlug?: string | null): string | null {
  const slug = explicitSlug ?? slugForExercise(name);
  return SLUGS.has(slug) ? slug : null;
}

/** Whether there is anything worth showing if the user taps this exercise. */
export function hasExerciseImage(name: string, explicitSlug?: string | null): boolean {
  return exerciseImageSlug(name, explicitSlug) !== null;
}

/**
 * The moving picture.
 *
 * Video has no transparency, so a loop is drawn once on the light card's
 * colour and once on the dark one's, and its still with it.
 */
export function loopSrc(slug: string, theme: Theme): string {
  return `/exercise-loops/${slug}-${theme}.mp4`;
}

/** The same picture, not moving. */
export function stillSrc(slug: string, theme: Theme): string {
  return `/exercise-loops/${slug}-${theme}.webp`;
}
