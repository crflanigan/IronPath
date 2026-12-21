/** Text a weight field accepts: 135, 22.5, or either half-typed. A comma is a decimal point. */
const WEIGHT_TEXT = /^\d{0,4}([.,]\d{0,2})?$/;

export function isWeightText(text: string): boolean {
  return WEIGHT_TEXT.test(text);
}

/** "22.5" -> 22.5. Nothing typed yet, or only a dot, is no number at all. */
export function parseWeight(text: string): number | undefined {
  if (!isWeightText(text) || !/\d/.test(text)) return undefined;
  return Number(text.replace(',', '.'));
}

/** 42.6 - 40 is 2.6000000000000014 in floating point, and 2.6 on the screen. */
export function weightDifference(a: number, b: number): number {
  return Math.round((a - b) * 100) / 100;
}
