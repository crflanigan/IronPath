/**
 * Which exercises have a picture, and what kind.
 *
 * Knowing up front what exists lets the way in to a picture simply not appear
 * for an exercise that has none.
 *
 * Most are loops: a figure doing the exercise, drawn by
 * scripts/exercise-loops/render.mjs, with a still of the same figure for when
 * it is not moving. The rest are photos that no loop has replaced yet.
 *
 * Kept in step with `client/public/exercise-loops/` and
 * `client/public/exercise-images/` by a test, which also checks the service
 * worker precaches exactly these.
 *
 * These names are stored: someone who gave their own exercise a picture has
 * its name saved on their phone. Redraw them freely, but do not rename them.
 */
export const EXERCISE_LOOP_SLUGS: readonly string[] = [
  '1-arm-curl-with-twist',
  '45-degree-leg-press',
  'abductor',
  'adductor',
  'adjustable-cable-crossover',
  'bar-curl',
  'bent-over-rear-deltoid',
  'body-squat',
  'cable-front-deltoid-raise',
  'crunch',
  'glute-machine',
  'jack-knife',
  'kick-back',
  'lateral-raise',
  'lateral-raise-machine',
  'low-pulley-straight-bar-curl',
  'pec-fly',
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
  'standing-1-leg-calf-raise',
  'standing-barbell-shrug',
  'standing-shrug',
  'straight-bar-pushdown',
  'wide-grip-pulldown',
];

export const EXERCISE_PHOTO_SLUGS: readonly string[] = [
  'close-grip-pulldown',
  'high-pulley-kick-back',
  'low-pulley-1-arm-curl',
  'preacher-curl',
  'standing-calf-raise',
  'standing-wrist-curl-with-extension',
  'v-bar-pushdown',
];

/** Every picture there is, in the order the picture picker shows them. */
export const EXERCISE_IMAGE_SLUGS: readonly string[] = [
  ...EXERCISE_LOOP_SLUGS,
  ...EXERCISE_PHOTO_SLUGS,
].sort();

const LOOPS = new Set(EXERCISE_LOOP_SLUGS);
const ALL = new Set(EXERCISE_IMAGE_SLUGS);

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
  return ALL.has(slug) ? slug : null;
}

/** Whether there is anything worth showing if the user taps this exercise. */
export function hasExerciseImage(name: string, explicitSlug?: string | null): boolean {
  return exerciseImageSlug(name, explicitSlug) !== null;
}

/** Whether a picture moves. The ones that do not are photos. */
export function hasLoop(slug: string): boolean {
  return LOOPS.has(slug);
}

export function photoSrc(slug: string): string {
  return `/exercise-images/${slug}.jpg`;
}

/**
 * Video has no transparency, so a loop is drawn once on the light card's
 * colour and once on the dark one's, and its still with it.
 */
export function loopSrc(slug: string, theme: Theme): string {
  return `/exercise-loops/${slug}-${theme}.mp4`;
}

/** A picture that does not move: the loop's still, or the photo. */
export function stillSrc(slug: string, theme: Theme): string {
  return hasLoop(slug) ? `/exercise-loops/${slug}-${theme}.webp` : photoSrc(slug);
}
