import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InsertWorkout } from '@shared/schema';
import { LocalWorkoutStorage, StorageWriteError, type IronPathBackup } from './storage';

/**
 * The phone holds the only copy of someone's training. Each of these was a way
 * to lose it, found by reproducing it against the code before this file existed.
 */

const workout = (date: string): InsertWorkout => ({
  date,
  type: 'Legs',
  completed: true,
  abs: [],
  exercises: [
    {
      machine: 'Seated Leg Press',
      equipment: 'machine',
      region: 'Legs',
      feel: 'Medium',
      completed: true,
      sets: [{ weight: 300, reps: 10, rest: '1:00', completed: true }],
    },
  ],
});

const onDisk = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

/** Refuse writes to the keys `refuses` picks, the way a full browser does. */
function refuseWrites(refuses: (key: string) => boolean = () => true) {
  const real = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (refuses(key)) throw new DOMException('full', 'QuotaExceededError');
    real.call(this, key, value);
  });
}

/** A backup as it comes back out of a file. */
async function backupOf(storage: LocalWorkoutStorage): Promise<IronPathBackup> {
  return JSON.parse(JSON.stringify(await storage.exportData()));
}

let storage: LocalWorkoutStorage;

beforeEach(() => {
  localStorage.clear();
  storage = new LocalWorkoutStorage();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe('after one refused write', () => {
  it('everything else is still there', async () => {
    await storage.createWorkout(workout('2026-01-01'));
    await storage.addCustomTemplate({ name: 'Mine', exercises: [] });

    refuseWrites();
    storage.saveExerciseNote('Seated Leg Press', 'seat 4');

    expect(await storage.getAllWorkouts()).toHaveLength(1);
    expect(await storage.getCustomTemplates()).toHaveLength(1);
    expect(storage.getExerciseNotes()).toEqual({ 'Seated Leg Press': 'seat 4' });
  });

  it('later workouts are stored, beside the earlier ones', async () => {
    await storage.createWorkout(workout('2026-01-01'));
    const refused = refuseWrites();
    storage.saveExerciseNote('Seated Leg Press', 'seat 4');
    refused.mockRestore();

    const second = await storage.createWorkout(workout('2026-01-02'));

    expect(second.id).toBe(2);
    expect(onDisk('ironpath_workouts')).toHaveLength(2);
  });

  it('a value held in memory reaches the disk on its next save', async () => {
    const created = await storage.createWorkout(workout('2026-01-01'));
    const refused = refuseWrites();
    await expect(storage.updateWorkout(created.id, { duration: 40 })).rejects.toBeInstanceOf(StorageWriteError);
    refused.mockRestore();

    await storage.updateWorkout(created.id, { completed: true });

    expect(onDisk('ironpath_workouts')[0].duration).toBe(40);
  });
});

describe('stored text that is not readable', () => {
  it.each(['ironpath_workouts', 'ironpath_custom_templates', 'ironpath_exercise_history'])(
    '%s is set aside before anything is written over it',
    async key => {
      const damaged = '[{"id":1,"date":"2026-01-01"';
      localStorage.setItem(key, damaged);

      const created = await storage.createWorkout(workout('2026-01-02'));
      await storage.updateWorkout(created.id, { exercises: created.exercises });
      await storage.addCustomTemplate({ name: 'Mine', exercises: [] });

      expect(storage.getQuarantinedWorkouts().map(q => q.record)).toEqual([damaged]);
      expect((await backupOf(storage)).quarantined.map(q => q.record)).toEqual([damaged]);
    },
  );
});

describe('a backup', () => {
  it('carries personal-best resets and switches', async () => {
    const reset = { machine: 'Seated Leg Press', resetOn: '2026-01-01', manual: { weight: 200, reps: 8 } };
    storage.savePersonalBestReset(reset);
    localStorage.setItem('ironpath_rest_timer', '1');
    localStorage.setItem('theme', 'dark');
    const backup = await backupOf(storage);

    localStorage.clear();
    const fresh = new LocalWorkoutStorage();
    await fresh.importData(backup);

    expect(fresh.getPersonalBestResets()).toEqual([reset]);
    expect(localStorage.getItem('ironpath_rest_timer')).toBe('1');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('cannot write keys that are not settings', async () => {
    const backup = await backupOf(storage);
    await storage.importData({ ...backup, settings: { something_else: 'x', theme: 'light' } });

    expect(localStorage.getItem('something_else')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('from before `equipment` was required still restores', async () => {
    await storage.createWorkout(workout('2026-01-01'));
    const backup = await backupOf(storage);
    delete (backup.workouts[0].exercises[0] as { equipment?: string }).equipment;

    await expect(storage.importData(backup)).resolves.toEqual({ restored: 1, setAside: 0 });
  });

  it('with one unreadable workout restores the rest, and keeps that one', async () => {
    await storage.createWorkout(workout('2026-01-01'));
    await storage.createWorkout(workout('2026-01-02'));
    const backup = await backupOf(storage);
    backup.workouts[0].date = 'last winter';

    await expect(storage.importData(backup)).resolves.toEqual({ restored: 1, setAside: 1 });
    expect(storage.getQuarantinedWorkouts()).toHaveLength(1);
  });

  it('with no readable workout at all is refused', async () => {
    await storage.createWorkout(workout('2026-01-01'));
    const backup = await backupOf(storage);

    await expect(storage.importData({ ...backup, workouts: [{ nonsense: true }] })).rejects.toThrow();
    expect(onDisk('ironpath_workouts')).toHaveLength(1);
  });
});

describe('a restore the browser refuses', () => {
  it.each([
    ['at the first write', () => true],
    ['part way through', (key: string) => key === 'ironpath_workouts'],
  ])('%s changes nothing, and says so', async (_when, refuses) => {
    await storage.createWorkout(workout('2026-01-01'));
    await storage.createWorkout(workout('2026-01-02'));
    await storage.addCustomTemplate({ name: 'Theirs', exercises: [] });
    const backup = await backupOf(storage);

    localStorage.clear();
    const device = new LocalWorkoutStorage();
    await device.createWorkout(workout('2026-02-01'));
    await device.addCustomTemplate({ name: 'Mine', exercises: [] });
    const before = { ...localStorage };

    refuseWrites(refuses);
    await expect(device.importData(backup)).rejects.toBeInstanceOf(StorageWriteError);

    expect({ ...localStorage }).toEqual(before);
    expect((await device.getAllWorkouts()).map(w => w.date)).toEqual(['2026-02-01']);
  });
});

describe('a workout set aside over a stray character', () => {
  /** What a "." typed in a core exercise's reps used to leave behind. */
  const withNullReps = (id: number, date: string) => ({
    ...workout(date),
    id,
    abs: [{ name: 'Crunches', reps: null, completed: false }],
  });

  it('can be read', async () => {
    localStorage.setItem('ironpath_workouts', JSON.stringify([withNullReps(1, '2026-01-01')]));

    expect(await storage.getAllWorkouts()).toMatchObject([{ id: 1, abs: [{ name: 'Crunches' }] }]);
    expect(storage.getQuarantinedWorkouts()).toEqual([]);
  });

  it('can be read when cardio was ticked on a workout saved without any', async () => {
    localStorage.setItem(
      'ironpath_workouts',
      JSON.stringify([{ ...workout('2026-01-01'), id: 1, cardio: { completed: true } }]),
    );

    expect(await storage.getAllWorkouts()).toMatchObject([{ cardio: { type: 'Treadmill', completed: true } }]);
  });

  const setAside = (...records: unknown[]) =>
    localStorage.setItem(
      'ironpath_quarantined_workouts',
      JSON.stringify(records.map(record => ({ quarantinedAt: '2026-01-02', reason: 'abs.0.reps', record }))),
    );

  it('comes back if it was already lost', async () => {
    await storage.createWorkout(workout('2026-01-05'));
    setAside(withNullReps(7, '2026-01-01'));

    expect(storage.recoverSetAsideWorkouts()).toBe(1);
    expect((await storage.getAllWorkouts()).map(w => w.date)).toEqual(['2026-01-01', '2026-01-05']);
    expect(storage.getQuarantinedWorkouts()).toEqual([]);
    expect(storage.recoverSetAsideWorkouts()).toBe(0);
  });

  it('does not displace another workout on the same day', async () => {
    const newer = await storage.createWorkout(workout('2026-01-01'));
    setAside(withNullReps(7, '2026-01-01'));

    expect(storage.recoverSetAsideWorkouts()).toBe(0);
    expect((await storage.getAllWorkouts()).map(w => w.id)).toEqual([newer.id]);
    expect(storage.getQuarantinedWorkouts()).toHaveLength(1);
  });

  it('stays set aside while it still cannot be read', () => {
    setAside({ ...withNullReps(7, '2026-01-01'), date: 'last winter' }, 'not json');

    expect(storage.recoverSetAsideWorkouts()).toBe(0);
    expect(storage.getQuarantinedWorkouts()).toHaveLength(2);
  });
});
