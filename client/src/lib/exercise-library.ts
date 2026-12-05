import { workoutTemplates } from '@/lib/workout-data';

export interface ExerciseOption {
  machine: string;
  region: string;
  equipment: 'machine' | 'freeweight' | 'both';
}

/**
 * Exercises that no built-in workout uses any more, kept in the library.
 *
 * The library is read off the built-in workouts, so retiring Chest Day
 * (December 2026) would have taken these four with it, and nobody could have
 * picked a Pec Fly for a new workout again. Custom workouts that already have
 * one were never at risk: the builder keeps what a workout being edited
 * already uses. Values are Chest Day's own.
 */
const retiredExercises: ExerciseOption[] = [
  { machine: 'Pec Fly', region: 'Outer Pecs', equipment: 'machine' },
  { machine: 'Lateral Raise', region: 'Shoulders', equipment: 'freeweight' },
  { machine: 'Lateral Raise Machine', region: 'Shoulders', equipment: 'machine' },
  { machine: 'Seated Dip', region: 'Outer Triceps', equipment: 'machine' },
];

export const exerciseLibrary: ExerciseOption[] = (() => {
  const map = new Map<string, ExerciseOption>();
  retiredExercises.forEach(e => map.set(e.machine, e));
  Object.values(workoutTemplates).forEach(template => {
    template?.exercises.forEach(ex => {
      if (!map.has(ex.machine)) {
        map.set(ex.machine, {
          machine: ex.machine,
          region: ex.region,
          equipment: ex.equipment,
        });
      }
    });
  });
  return Array.from(map.values()).sort((a, b) => {
    const regionCompare = a.region.localeCompare(b.region);
    if (regionCompare !== 0) {
      return regionCompare;
    }
    return a.machine.localeCompare(b.machine);
  });
})();
