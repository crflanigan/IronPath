type Cell = string | number | boolean | null | undefined;

/**
 * Quote what needs quoting (RFC 4180).
 *
 * Most built-in workouts have a comma in their name, and "Chest, Shoulders &
 * Legs" unquoted is two columns, which pushed everything after it one along.
 */
function cell(value: Cell): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map(row => row.map(cell).join(',')).join('\r\n');
}
