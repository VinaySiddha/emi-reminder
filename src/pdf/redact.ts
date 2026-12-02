export interface RedactedTablePayload {
  headers: string[];
  sample_rows: string[][];
}

const MAX_SAMPLE_ROWS = 5;

/**
 * Replaces every ASCII digit (0-9) in a cell with a random digit (0-9),
 * preserving all separators (/, -, ., ,), currency symbols, month names, and decimals.
 */
export function scrambleDigits(cell: string, rng: () => number = Math.random): string {
  return cell.replace(/\d/g, () => String(Math.floor(rng() * 10)));
}

/**
 * Redacts a table before Smart import:
 * - Includes ONLY column headers and at most 5 sample rows
 * - Never includes pre-header loan metadata (name, agreement number, branch, address)
 * - Replaces every digit in sample cells with random digits of the same format
 */
export function redactTableForSmartImport(
  headers: string[],
  rows: string[][],
  rng: () => number = Math.random
): RedactedTablePayload {
  const sample = rows.slice(0, MAX_SAMPLE_ROWS);
  return {
    headers: headers.map((h) => scrambleDigits(h.trim(), rng)),
    sample_rows: sample.map((row) => row.map((cell) => scrambleDigits(cell.trim(), rng))),
  };
}
