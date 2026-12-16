import { beforeEach, describe, expect, it } from 'vitest';
import { defaultWorkoutCycle, getWorkoutCycle, hidingEmptiesRotation } from './workout-data';

/**
 * Hidden built-in workouts and the rotation.
 *
 * Hidden means "I don't use this one", so a hidden workout is never put on a
 * day, whatever Auto-Schedule has ticked. Its tick is kept, so showing it again
 * puts it back exactly where it was.
 */

const hide = (...names: string[]) =>
  localStorage.setItem('ironpath_hidden_presets', JSON.stringify(Object.fromEntries(names.map(n => [n, true]))));
const tick = (...names: string[]) =>
  localStorage.setItem('ironpath_auto_schedule_workouts', JSON.stringify(names));

beforeEach(() => localStorage.clear());

describe('a hidden built-in workout is never scheduled', () => {
  it('leaves the default rotation', () => {
    hide('Legs');
    const cycle = getWorkoutCycle();
    expect(cycle).not.toContain('Legs');
    expect(cycle).toEqual(defaultWorkoutCycle.filter(name => name !== 'Legs'));
  });

  it('leaves a customised rotation even while it is ticked', () => {
    tick('Legs', 'Chest & Triceps');
    hide('Legs');
    // The 14-day cycle repeats workouts in a set order; ticking picks from it.
    expect(getWorkoutCycle()).toEqual(defaultWorkoutCycle.filter(name => name === 'Chest & Triceps'));
  });

  it('comes back to its place when shown again', () => {
    tick('Legs', 'Chest & Triceps');
    hide('Legs');
    localStorage.setItem('ironpath_hidden_presets', '{}');
    expect(getWorkoutCycle()).toEqual(
      defaultWorkoutCycle.filter(name => name === 'Legs' || name === 'Chest & Triceps'),
    );
  });

  it('falls back to the built-in workouts still shown, not the hidden ones', () => {
    // Every ticked workout hidden: the rotation would be empty, which the
    // calendar cannot draw. The fallback must not bring the hidden ones back.
    tick('Legs');
    hide('Legs');
    const cycle = getWorkoutCycle();
    expect(cycle.length).toBeGreaterThan(0);
    expect(cycle).not.toContain('Legs');
  });
});

describe('hidingEmptiesRotation', () => {
  it('is false while other workouts remain', () => {
    tick('Legs', 'Chest & Triceps');
    expect(hidingEmptiesRotation('Legs')).toBe(false);
  });

  it('is true for the last workout in the rotation', () => {
    tick('Legs');
    expect(hidingEmptiesRotation('Legs')).toBe(true);
  });

  it('counts workouts already hidden as gone', () => {
    tick('Legs', 'Chest & Triceps');
    hide('Chest & Triceps');
    expect(hidingEmptiesRotation('Legs')).toBe(true);
  });

  it('is false for a workout that is not in the rotation at all', () => {
    tick('Chest & Triceps');
    expect(hidingEmptiesRotation('Legs')).toBe(false);
  });
});
