import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from './exercise-library';
import { supersetLabels } from './supersets';
import {
  SUPERSET_EXAMPLE,
  defaultWorkoutCycle,
  scheduleForDate,
  workoutTemplates,
} from './workout-data';

/**
 * Every exercise a built-in workout has used, as of December 2026.
 *
 * The library is read off the built-in workouts, and it is the list the
 * builder offers. Retiring a workout must not quietly take exercises out of
 * it: people pick these for their own workouts. Add to this list, never take
 * from it.
 */
const EVERY_BUILT_IN_EXERCISE = [
  '1-Arm Curl with Twist', '45 Degree Leg Press', 'Abductor', 'Adductor',
  'Adjustable Cable Crossover', 'Bar Curl', 'Bent Over Rear Deltoid', 'Body Squat',
  'Cable Front Deltoid Raise', 'Close Grip Pulldown', 'Glute Machine', 'High-Pulley Kick Back',
  'Kick Back', 'Lateral Raise', 'Lateral Raise Machine', 'Low-Pulley 1-Arm Curl',
  'Low-Pulley Straight Bar Curl', 'Pec Fly', 'Preacher Curl', 'Push Up',
  'Seated Back Extension', 'Seated Calf Raise', 'Seated Chest Press', 'Seated Dip',
  'Seated Lateral Raise', 'Seated Leg Curl', 'Seated Leg Extension', 'Seated Leg Press',
  'Seated Row', 'Seated Shoulder Press', 'Seated Shrug', 'Standing 1 Leg (1-DB) Calf Raise',
  'Standing Barbell Shrug', 'Standing Calf Raise (1-DB)', 'Standing Shrug',
  'Standing Wrist Curl with Extension', 'Straight Bar Pushdown', 'V-Bar Pushdown',
  'Wide Grip Pulldown',
];

describe('the exercise library', () => {
  it('still has every exercise a built-in workout has ever used', () => {
    const library = new Set(exerciseLibrary.map(e => e.machine));
    expect(EVERY_BUILT_IN_EXERCISE.filter(name => !library.has(name))).toEqual([]);
  });

  it('keeps what Chest Day alone used, as Chest Day had it', () => {
    const byName = new Map(exerciseLibrary.map(e => [e.machine, e]));
    expect(byName.get('Pec Fly')).toEqual({ machine: 'Pec Fly', region: 'Outer Pecs', equipment: 'machine' });
    expect(byName.get('Seated Dip')).toEqual({ machine: 'Seated Dip', region: 'Outer Triceps', equipment: 'machine' });
  });
});

describe('Chest Day, retired', () => {
  it('is no longer a built-in workout or in the rotation', () => {
    expect(Object.keys(workoutTemplates)).not.toContain('Chest Day');
    expect(defaultWorkoutCycle).not.toContain('Chest Day');
  });

  it('gave its day to Chest & Triceps, so the rotation is still 14 days and nothing else moved', () => {
    expect(defaultWorkoutCycle).toHaveLength(14);
    expect(defaultWorkoutCycle[5]).toBe('Chest & Triceps');
  });
});

describe('the superset example', () => {
  const example = workoutTemplates[SUPERSET_EXAMPLE]!;

  it('is a built-in workout that the rotation never schedules', () => {
    expect(example).toBeDefined();
    expect(defaultWorkoutCycle).not.toContain(SUPERSET_EXAMPLE);
    const everyDay = [0, 1, 2, 3, 4, 5, 6];
    for (let d = 0; d < 28; d++) {
      const date = new Date(2026, 11, 1 + d);
      expect(scheduleForDate(date, defaultWorkoutCycle, everyDay).type).not.toBe(SUPERSET_EXAMPLE);
    }
  });

  it('goes in pairs, biceps then triceps', () => {
    expect(example.exercises.length % 2).toBe(0);
    example.exercises.forEach((e, i) => {
      expect(e.region, e.machine).toBe(i % 2 === 0 ? 'Biceps' : 'Triceps');
    });
  });

  it('only uses exercises from the library, so it can be cloned and edited', () => {
    const library = new Set(exerciseLibrary.map(e => e.machine));
    expect(example.exercises.filter(e => !library.has(e.machine))).toEqual([]);
  });

  it('is three supersets of two, and no other built-in workout has any', () => {
    expect(supersetLabels(example.exercises)).toEqual([1, 1, 2, 2, 3, 3]);
    for (const [name, template] of Object.entries(workoutTemplates)) {
      if (name === SUPERSET_EXAMPLE) continue;
      expect(template.exercises.filter(e => e.superset !== undefined), name).toEqual([]);
    }
  });
});
