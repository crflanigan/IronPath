import type { Exercise } from '@shared/schema';

/**
 * Supersets: exercises done back and forth, a set of each in turn.
 *
 * Stored as a number on each exercise (`Exercise.superset`): neighbours with
 * the same number are one superset. The number is only a grouping key. What
 * people see is "Superset 1, 2, 3" counted down the workout, so it always
 * reads in order however the groups were numbered when saved.
 */

type Grouped = Pick<Exercise, 'superset'>;

/**
 * Each exercise's superset as shown, counting from 1, or undefined for an
 * exercise done on its own.
 *
 * A group is a run of neighbours sharing a number. A run of one is not a
 * superset, whatever it says, so it reads as a lone exercise.
 */
export function supersetLabels(exercises: Grouped[]): (number | undefined)[] {
  const labels: (number | undefined)[] = exercises.map(() => undefined);
  let shown = 0;
  let i = 0;
  while (i < exercises.length) {
    const id = exercises[i].superset;
    let end = i + 1;
    if (id !== undefined) {
      while (end < exercises.length && exercises[end].superset === id) end++;
    }
    if (end - i > 1) {
      shown++;
      for (let k = i; k < end; k++) labels[k] = shown;
    }
    i = end;
  }
  return labels;
}

/** How many supersets a workout has. */
export function supersetCount(exercises: Grouped[]): number {
  const labels = supersetLabels(exercises);
  return labels.reduce<number>((max, label) => Math.max(max, label ?? 0), 0);
}

/** Whether this exercise is the first of its superset, where its label goes. */
export function startsSuperset(labels: (number | undefined)[], index: number): boolean {
  return labels[index] !== undefined && labels[index] !== labels[index - 1];
}

/** Whether this exercise is the last of its superset: a round ends after it. */
export function endsSuperset(labels: (number | undefined)[], index: number): boolean {
  return labels[index] !== undefined && labels[index] !== labels[index + 1];
}

/*
 * The builder's view: the workout as blocks, in order. A block is one
 * exercise on its own, or a superset of two or more. Working in blocks keeps
 * every superset in one piece: blocks move as a whole, two neighbouring
 * blocks join into one, and a superset splits back into single exercises.
 * Nothing can leave half a pair stranded somewhere else in the list.
 */

export type Blocks = string[][];

/** Blocks from saved exercises, in their order. */
export function blocksFrom(exercises: (Grouped & Pick<Exercise, 'machine'>)[]): Blocks {
  const labels = supersetLabels(exercises);
  const blocks: Blocks = [];
  exercises.forEach((exercise, i) => {
    if (labels[i] !== undefined && labels[i] === labels[i - 1]) {
      blocks[blocks.length - 1].push(exercise.machine);
    } else {
      blocks.push([exercise.machine]);
    }
  });
  return blocks;
}

/** A newly picked exercise goes on the end, on its own. */
export function addExercise(blocks: Blocks, machine: string): Blocks {
  return [...blocks, [machine]];
}

/**
 * Unpicking takes the exercise out of wherever it is. A superset left with
 * one exercise is just that exercise.
 */
export function removeExercise(blocks: Blocks, machine: string): Blocks {
  return blocks
    .map(block => block.filter(name => name !== machine))
    .filter(block => block.length > 0);
}

/** Swaps a block with the one above (-1) or below (+1). */
export function moveBlock(blocks: Blocks, index: number, direction: -1 | 1): Blocks {
  const target = index + direction;
  if (target < 0 || target >= blocks.length) return blocks;
  const next = [...blocks];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Joins a block with the one after it into one superset. */
export function joinWithNext(blocks: Blocks, index: number): Blocks {
  if (index < 0 || index >= blocks.length - 1) return blocks;
  return [...blocks.slice(0, index), [...blocks[index], ...blocks[index + 1]], ...blocks.slice(index + 2)];
}

/** Splits a superset back into single exercises, where they stand. */
export function splitBlock(blocks: Blocks, index: number): Blocks {
  if (!blocks[index]) return blocks;
  return [...blocks.slice(0, index), ...blocks[index].map(name => [name]), ...blocks.slice(index + 1)];
}

/**
 * Each exercise's superset number for saving, by name: 1, 2, 3 for the
 * supersets in order, and nothing for an exercise on its own.
 */
export function supersetNumbers(blocks: Blocks): Map<string, number> {
  const numbers = new Map<string, number>();
  let n = 0;
  for (const block of blocks) {
    if (block.length < 2) continue;
    n++;
    for (const name of block) numbers.set(name, n);
  }
  return numbers;
}
