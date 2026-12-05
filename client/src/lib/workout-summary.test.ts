import { describe, expect, it } from 'vitest';
import type { Exercise, Workout } from '@shared/schema';
import {
  completedSetCount,
  newPersonalBests,
  formatElapsed,
  recordSetIndex,
  sessionBestSets,
  workoutBegun,
} from './workout-summary';

const exercise = (machine: string, sets: [number, number, boolean][]): Exercise =>
  ({
    machine,
    equipment: 'machine',
    region: 'Chest',
    feel: 'Medium',
    completed: sets.every(s => s[2]),
    sets: sets.map(([weight, reps, completed]) => ({ weight, reps, rest: '1:00', completed })),
  }) as Exercise;

const workout = (id: number, date: string, type: string, exercises: Exercise[], completed = true) =>
  ({ id, date, type, exercises, abs: [], completed }) as unknown as Workout;

describe('the sets counted in a session', () => {
  it('counts completed sets only', () => {
    const w = workout(1, '2026-01-01', 'Chest', [
      exercise('Press', [[100, 10, true], [100, 8, true], [120, 5, false]]),
      exercise('Fly', [[50, 12, true]]),
    ]);
    expect(completedSetCount(w)).toBe(3);
  });
});

describe('the best set on each exercise, beside last time', () => {
  const today = (exercises: Exercise[]) => workout(9, '2026-03-10', 'Arms', exercises, false);

  it('is the heaviest completed set, and a heavier unticked one does not count', () => {
    const rows = sessionBestSets(
      today([exercise('Press', [[100, 10, true], [110, 6, true], [150, 5, false]])]),
      [],
    );
    expect(rows).toEqual([{ machine: 'Press', weight: 110, reps: 6, previous: undefined }]);
  });

  it('takes last time from the latest earlier session of that exercise, whatever the workout', () => {
    const history = [
      workout(1, '2026-03-01', 'Chest', [exercise('Press', [[90, 10, true]])]),
      workout(2, '2026-03-05', 'Push', [exercise('Press', [[95, 8, true], [95, 10, true]])]),
      // Opened but never ticked: not a session.
      workout(3, '2026-03-07', 'Chest', [exercise('Press', [[200, 10, false]])]),
    ];
    const [row] = sessionBestSets(today([exercise('Press', [[100, 10, true]])]), history);
    expect(row.previous).toEqual({ date: '2026-03-05', weight: 95, reps: 10 });
  });

  it('never compares a session with itself or with a later one', () => {
    const current = today([exercise('Press', [[100, 10, true]])]);
    const history = [
      { ...current, completed: true },
      workout(4, '2026-03-12', 'Chest', [exercise('Press', [[120, 10, true]])]),
    ];
    expect(sessionBestSets(current, history)[0].previous).toBeUndefined();
  });

  it('keeps workout order, lists each exercise once, and leaves out what was not ticked', () => {
    const rows = sessionBestSets(
      today([
        exercise('Row', [[80, 10, true]]),
        exercise('Curl', [[30, 10, false]]),
        exercise('Press', [[100, 10, true]]),
        exercise('Row', [[85, 10, true]]),
      ]),
      [],
    );
    expect(rows.map(r => [r.machine, r.weight])).toEqual([['Row', 85], ['Press', 100]]);
  });

  it('forgets sessions a reset hid, as the progress chart does', () => {
    const history = [workout(1, '2026-03-01', 'Chest', [exercise('Press', [[1, 4, true]])])];
    const resets = [{ machine: 'Press', resetOn: '2026-03-02' }];
    const [row] = sessionBestSets(today([exercise('Press', [[100, 10, true]])]), history, resets);
    expect(row.previous).toBeUndefined();
  });
});

describe('which set is a personal best', () => {
  const best = { weight: 80, reps: 10 };

  it('is the heavier set', () => {
    expect(recordSetIndex(exercise('Press', [[75, 10, true], [85, 6, true]]), best)).toBe(1);
  });

  it('is more reps at the same weight', () => {
    expect(recordSetIndex(exercise('Press', [[80, 12, true]]), best)).toBe(0);
  });

  it('is claimed once, by the first set to reach it', () => {
    expect(
      recordSetIndex(exercise('Press', [[85, 10, true], [85, 10, true], [85, 10, true]]), best),
    ).toBe(0);
  });

  it('is not a set that has numbers but was never ticked', () => {
    expect(recordSetIndex(exercise('Press', [[200, 10, false]]), best)).toBe(-1);
  });

  it('is not merely matching the old best', () => {
    expect(recordSetIndex(exercise('Press', [[80, 10, true]]), best)).toBe(-1);
  });

  it('is never the first time an exercise is logged', () => {
    expect(recordSetIndex(exercise('Press', [[300, 10, true]]), undefined)).toBe(-1);
  });
});

describe('the personal bests in a finished workout', () => {
  it('lists each exercise that beat its previous best, with what it beat', () => {
    const bests = new Map([
      ['Press', { weight: 80, reps: 10, date: '2026-01-01' }],
      ['Fly', { weight: 50, reps: 12, date: '2026-01-01' }],
    ]);
    const w = workout(2, '2026-01-08', 'Chest', [
      exercise('Press', [[85, 10, true]]),
      exercise('Fly', [[50, 12, true]]),
      exercise('Dip', [[40, 10, true]]),
    ]);
    expect(newPersonalBests(w, bests)).toEqual([
      { machine: 'Press', weight: 85, reps: 10, previous: bests.get('Press') },
    ]);
  });
});

describe('whether a workout has begun', () => {
  it('is false for a fresh record, and true from the first tick of anything', () => {
    const fresh = workout(1, '2026-02-01', 'Legs', [exercise('Leg Press', [[100, 10, false]])]);
    expect(workoutBegun(fresh)).toBe(false);
    expect(workoutBegun(workout(2, '2026-02-01', 'Legs', [exercise('Leg Press', [[100, 10, true]])]))).toBe(true);
    expect(workoutBegun({ ...fresh, abs: [{ name: 'Crunch', reps: 30, completed: true }] } as Workout)).toBe(true);
  });
});

describe('the elapsed clock', () => {
  it('reads minutes and seconds, then hours once there are any', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(247)).toBe('4:07');
    expect(formatElapsed(3599)).toBe('59:59');
    expect(formatElapsed(3600 + 247)).toBe('1:04:07');
    expect(formatElapsed(-5)).toBe('0:00');
  });
});
