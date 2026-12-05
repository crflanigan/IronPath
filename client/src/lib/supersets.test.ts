import { describe, expect, it } from 'vitest';
import {
  addExercise,
  blocksFrom,
  endsSuperset,
  joinWithNext,
  moveBlock,
  removeExercise,
  splitBlock,
  startsSuperset,
  supersetCount,
  supersetLabels,
  supersetNumbers,
} from './supersets';

const ex = (machine: string, superset?: number) => ({ machine, superset });

describe('supersetLabels', () => {
  it('numbers supersets down the workout, whatever numbers they were saved with', () => {
    const workout = [ex('A'), ex('B', 7), ex('C', 7), ex('D'), ex('E', 2), ex('F', 2), ex('G', 2)];
    expect(supersetLabels(workout)).toEqual([undefined, 1, 1, undefined, 2, 2, 2]);
    expect(supersetCount(workout)).toBe(2);
  });

  it('reads a superset of one as an exercise on its own', () => {
    expect(supersetLabels([ex('A', 1), ex('B'), ex('C', 1)])).toEqual([undefined, undefined, undefined]);
    expect(supersetCount([ex('A', 1)])).toBe(0);
  });

  it('treats two neighbouring supersets with different numbers as two', () => {
    expect(supersetLabels([ex('A', 1), ex('B', 1), ex('C', 2), ex('D', 2)])).toEqual([1, 1, 2, 2]);
  });

  it('leaves workouts saved before supersets alone', () => {
    expect(supersetLabels([ex('A'), ex('B')])).toEqual([undefined, undefined]);
    expect(supersetCount([])).toBe(0);
  });

  it('knows where each superset starts and ends', () => {
    const labels = supersetLabels([ex('A'), ex('B', 1), ex('C', 1), ex('D', 1)]);
    expect([0, 1, 2, 3].map(i => startsSuperset(labels, i))).toEqual([false, true, false, false]);
    expect([0, 1, 2, 3].map(i => endsSuperset(labels, i))).toEqual([false, false, false, true]);
  });
});

describe("the builder's blocks", () => {
  it('round-trips a saved workout', () => {
    const blocks = blocksFrom([ex('A'), ex('B', 1), ex('C', 1), ex('D')]);
    expect(blocks).toEqual([['A'], ['B', 'C'], ['D']]);
    expect(Object.fromEntries(supersetNumbers(blocks))).toEqual({ B: 1, C: 1 });
  });

  it('adds a picked exercise to the end, on its own', () => {
    expect(addExercise([['A', 'B']], 'C')).toEqual([['A', 'B'], ['C']]);
  });

  it('joins two blocks into a superset, and a third onto it', () => {
    const paired = joinWithNext([['A'], ['B'], ['C']], 0);
    expect(paired).toEqual([['A', 'B'], ['C']]);
    expect(joinWithNext(paired, 0)).toEqual([['A', 'B', 'C']]);
    expect(joinWithNext(paired, 1)).toBe(paired); // nothing after the last
  });

  it('moves a superset as a whole, past a single exercise', () => {
    const blocks = [['A'], ['B', 'C'], ['D']];
    expect(moveBlock(blocks, 1, -1)).toEqual([['B', 'C'], ['A'], ['D']]);
    expect(moveBlock(blocks, 1, 1)).toEqual([['A'], ['D'], ['B', 'C']]);
    expect(moveBlock(blocks, 0, -1)).toBe(blocks);
    expect(moveBlock(blocks, 2, 1)).toBe(blocks);
  });

  it('splits a superset back into single exercises, in place', () => {
    expect(splitBlock([['A'], ['B', 'C', 'D'], ['E']], 1)).toEqual([['A'], ['B'], ['C'], ['D'], ['E']]);
  });

  it('unpicking one of a pair leaves the other on its own, not in a superset of one', () => {
    const blocks = removeExercise([['A', 'B'], ['C']], 'A');
    expect(blocks).toEqual([['B'], ['C']]);
    expect(supersetNumbers(blocks).size).toBe(0);
  });

  it('numbers supersets 1, 2, 3 in order when saving', () => {
    const numbers = supersetNumbers([['A', 'B'], ['C'], ['D', 'E'], ['F', 'G', 'H']]);
    expect(Object.fromEntries(numbers)).toEqual({ A: 1, B: 1, D: 2, E: 2, F: 3, G: 3, H: 3 });
  });
});

describe('stored supersets', () => {
  /*
   * Stored workouts are checked against the schema on every read, and the
   * check drops fields it does not know. Leaving `superset` off the schema
   * would lose every superset the first time a workout was read back.
   */
  it('survive being saved and read back', async () => {
    const { LocalWorkoutStorage } = await import('./storage');
    localStorage.clear();
    const storage = new LocalWorkoutStorage();
    const set = { weight: 50, reps: 10, rest: '1:00', completed: false };
    const exercise = (machine: string, superset?: number) => ({
      machine, region: 'Biceps', equipment: 'machine' as const, feel: 'Medium' as const,
      completed: false, sets: [set], ...(superset && { superset }),
    });
    const saved = await storage.createWorkout({
      date: '2026-12-05',
      type: 'Arms',
      exercises: [exercise('Preacher Curl', 1), exercise('V-Bar Pushdown', 1), exercise('Seated Calf Raise')],
      abs: [],
      completed: false,
    } as never);

    const [read] = await new LocalWorkoutStorage().getAllWorkouts();
    expect(read.id).toBe(saved.id);
    expect(read.exercises.map(e => e.superset)).toEqual([1, 1, undefined]);
    expect(supersetLabels(read.exercises)).toEqual([1, 1, undefined]);
  });
});
