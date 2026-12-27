import { expect, it } from 'vitest';
import { toCsv } from './csv';

it('keeps a workout name with a comma in one column', () => {
  expect(toCsv([[1, 'Chest, Shoulders & Legs', true]])).toBe('1,"Chest, Shoulders & Legs",true');
});

it('escapes quotes and line breaks', () => {
  expect(toCsv([['The "big" one', 'a\nb']])).toBe('"The ""big"" one","a\nb"');
});

it('leaves plain values alone, and missing ones empty', () => {
  expect(toCsv([['id', 'duration'], [1, null], [2, undefined]])).toBe('id,duration\r\n1,\r\n2,');
});
