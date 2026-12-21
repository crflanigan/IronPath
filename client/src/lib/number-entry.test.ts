import { describe, expect, it } from 'vitest';
import { isWeightText, parseWeight, weightDifference } from './number-entry';

describe('typing a weight', () => {
  it.each(['', '135', '22.', '22.5', '22,5', '.5', '1.25'])('accepts %j', text => {
    expect(isWeightText(text)).toBe(true);
  });

  it.each(['-5', '1e3', '22.5.', '1.255', 'abc', ' '])('refuses %j', text => {
    expect(isWeightText(text)).toBe(false);
  });

  it.each([
    ['135', 135],
    ['22.5', 22.5],
    ['22,5', 22.5],
    ['22.', 22],
    ['.5', 0.5],
    ['', undefined],
    ['.', undefined],
  ])('reads %j as %j', (text, value) => {
    expect(parseWeight(text)).toBe(value);
  });
});

it('a difference shows no floating-point dust', () => {
  expect(weightDifference(42.6, 40)).toBe(2.6);
  expect(weightDifference(20, 22.5)).toBe(-2.5);
});
