import { describe, expect, it } from 'vitest';

import { redactTableForSmartImport } from './redact';

describe('redactTableForSmartImport', () => {
  it('(d) drops header-block text, caps at 5 rows, scrambles digits, and preserves format', () => {
    const headers = ['Instl No', 'Due Date', 'EMI Amount', 'Closing Balance'];
    const rows = Array.from({ length: 8 }, (_, idx) => [
      String(idx + 1),
      `1${idx}/05/2017`,
      '₹12,345.67',
      '₹1,23,456.78',
    ]);

    // Deterministic RNG returning 0.42 -> digit '4'
    const fixedRng = () => 0.42;
    const payload = redactTableForSmartImport(headers, rows, fixedRng);

    // At most 5 rows
    expect(payload.sample_rows).toHaveLength(5);

    // Headers preserved
    expect(payload.headers).toEqual(headers);

    // Digits scrambled, separators & currency symbols & decimals preserved
    expect(payload.sample_rows[0]).toEqual([
      '4',
      '44/44/4444',
      '₹44,444.44',
      '₹4,44,444.44',
    ]);

    // Ensure no real original digits leaked
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('2017');
    expect(serialized).not.toContain('12,345.67');
    expect(serialized).not.toContain('1,23,456.78');
  });
});
