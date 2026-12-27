import { describe, expect, it } from 'vitest';
import {
  EXERCISE_IMAGE_SLUGS,
  EXERCISE_LOOP_SLUGS,
  EXERCISE_PHOTO_SLUGS,
  exerciseImageSlug,
  hasExerciseImage,
  hasLoop,
  loopSrc,
  slugForExercise,
  stillSrc,
} from './exercise-images';
import { readFileSync } from 'fs';
import path from 'path';
import { exerciseLibrary } from './exercise-library';

const PHOTO_FILES = import.meta.glob('../../public/exercise-images/*', { eager: false });
const LOOP_FILES = import.meta.glob('../../public/exercise-loops/*', { eager: false });

const names = (files: Record<string, unknown>) =>
  Object.keys(files)
    .map(path => path.split('/').pop() as string)
    .sort();

describe('the lists match what is actually shipped', () => {
  it('lists every photo', () => {
    expect(EXERCISE_PHOTO_SLUGS.map(slug => `${slug}.jpg`).sort()).toEqual(
      names(PHOTO_FILES).filter(name => name !== 'placeholder.svg'),
    );
  });

  it('lists every loop, and each has a video and a still in light and dark', () => {
    const expected = EXERCISE_LOOP_SLUGS.flatMap(slug =>
      ['light', 'dark'].flatMap(theme => [`${slug}-${theme}.mp4`, `${slug}-${theme}.webp`]),
    );
    expect(expected.sort()).toEqual(names(LOOP_FILES));
  });

  // Without these labels Safari's engine shows the video's background grey
  // instead of the card's colour, while Chrome looks right. Nothing else here
  // would notice. In order: BT.709 primaries, sRGB transfer, BT.709 matrix,
  // limited range.
  it('labels the colours of every video', () => {
    const label = Buffer.concat([Buffer.from('colrnclx'), Buffer.from([0, 1, 0, 13, 0, 1, 0])]);
    const folder = path.resolve(__dirname, '../../public/exercise-loops');
    const unlabelled = names(LOOP_FILES).filter(
      name => name.endsWith('.mp4') && !readFileSync(path.join(folder, name)).includes(label),
    );
    expect(unlabelled).toEqual([]);
  });

  it('gives an exercise one picture, not two', () => {
    expect(new Set(EXERCISE_IMAGE_SLUGS).size).toBe(EXERCISE_IMAGE_SLUGS.length);
  });

  // A custom exercise stores the name of the picture it was given. These are
  // the names people have been able to choose since that feature shipped, so
  // losing one takes the picture off somebody's exercise.
  it('still has every picture a custom exercise could already be using', () => {
    const offered = [
      '1-arm-curl-with-twist', '45-degree-leg-press', 'abductor', 'adductor',
      'adjustable-cable-crossover', 'bar-curl', 'bent-over-rear-deltoid', 'body-squat',
      'cable-front-deltoid-raise', 'close-grip-pulldown', 'glute-machine',
      'high-pulley-kick-back', 'kick-back', 'lateral-raise', 'lateral-raise-machine',
      'low-pulley-1-arm-curl', 'low-pulley-straight-bar-curl', 'pec-fly', 'preacher-curl',
      'push-up', 'seated-back-extension', 'seated-chest-press', 'seated-dip',
      'seated-lateral-raise', 'seated-leg-curl', 'seated-leg-extension', 'seated-leg-press',
      'seated-row', 'seated-shoulder-press', 'seated-shrug', 'standing-1-leg-calf-raise',
      'standing-barbell-shrug', 'standing-calf-raise', 'standing-shrug',
      'standing-wrist-curl-with-extension', 'straight-bar-pushdown', 'v-bar-pushdown',
      'wide-grip-pulldown',
    ];
    expect(offered.filter(slug => !EXERCISE_IMAGE_SLUGS.includes(slug))).toEqual([]);
  });
});

describe('slugForExercise', () => {
  it('matches the naming the files already use', () => {
    expect(slugForExercise('Seated Chest Press')).toBe('seated-chest-press');
    expect(slugForExercise('45 Degree Leg Press')).toBe('45-degree-leg-press');
  });

  it('drops parenthesised qualifiers, as the files do', () => {
    expect(slugForExercise('Standing Calf Raise (1-DB)')).toBe('standing-calf-raise');
  });

  it('survives punctuation and stray spacing', () => {
    expect(slugForExercise('  Bear   Crawl!  ')).toBe('bear-crawl');
  });
});

describe('image availability', () => {
  it('finds a loop, in the colours of the theme', () => {
    expect(exerciseImageSlug('Seated Row')).toBe('seated-row');
    expect(hasLoop('seated-row')).toBe(true);
    expect(loopSrc('seated-row', 'dark')).toBe('/exercise-loops/seated-row-dark.mp4');
    expect(stillSrc('seated-row', 'light')).toBe('/exercise-loops/seated-row-light.webp');
  });

  it('finds a photo, which has no loop', () => {
    expect(exerciseImageSlug('V-Bar Pushdown')).toBe('v-bar-pushdown');
    expect(hasLoop('v-bar-pushdown')).toBe(false);
    expect(stillSrc('v-bar-pushdown', 'dark')).toBe('/exercise-images/v-bar-pushdown.jpg');
  });

  it('reports nothing for an exercise with no picture', () => {
    expect(exerciseImageSlug('Bear Crawl')).toBeNull();
    expect(hasExerciseImage('Bear Crawl')).toBe(false);
  });

  it('honours an explicitly chosen picture', () => {
    expect(exerciseImageSlug('Bear Crawl', 'push-up')).toBe('push-up');
    expect(hasExerciseImage('Bear Crawl', 'push-up')).toBe(true);
  });

  it('reports nothing when the chosen picture does not exist', () => {
    expect(hasExerciseImage('Bear Crawl', 'not-a-real-photo')).toBe(false);
  });

  it('covers most of the built-in library', () => {
    const withPhotos = exerciseLibrary.filter(e => hasExerciseImage(e.machine));
    expect(withPhotos.length).toBeGreaterThan(exerciseLibrary.length * 0.8);
  });
});
