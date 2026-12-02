import { describe, expect, it } from 'vitest';

import { PdfPages } from './parser';
import {
  applyColumnMapping,
  extractTableFromPdfPages,
  parseTextTable,
} from './rowFinder';
import { validateInstallments } from './validator';

describe('content-based rowFinder & validator', () => {
  it('(b) parses a table with 5-Jun-2017 dates, ₹ Indian grouping, and a different column order', () => {
    // Columns: EMI Date | EMI Amount | Principal | Interest | Closing Balance | Sr No
    const pages: PdfPages = [
      [
        { str: 'Customer Name: Ravi Kumar', x: 20, y: 780, width: 140 },
        { str: 'Agreement No: LN99887766', x: 20, y: 760, width: 140 },
        // Header
        { str: 'EMI Date', x: 20, y: 700, width: 55 },
        { str: 'EMI Amount', x: 95, y: 700, width: 65 },
        { str: 'Principal', x: 180, y: 700, width: 55 },
        { str: 'Interest', x: 255, y: 700, width: 50 },
        { str: 'Closing Balance', x: 325, y: 700, width: 85 },
        { str: 'Sr No', x: 430, y: 700, width: 35 },
        // Row 1
        { str: '5-Jun-2017', x: 20, y: 680, width: 60 },
        { str: '₹12,500.00', x: 95, y: 680, width: 60 },
        { str: '10,000.00', x: 180, y: 680, width: 55 },
        { str: '2,500.00', x: 255, y: 680, width: 45 },
        { str: '₹1,23,456.78', x: 325, y: 680, width: 70 },
        { str: '1', x: 430, y: 680, width: 10 },
        // Row 2
        { str: '05 Jul 2017', x: 20, y: 660, width: 65 },
        { str: 'Rs. 12,500.00', x: 95, y: 660, width: 70 },
        { str: '10,100.00', x: 180, y: 660, width: 55 },
        { str: '2,400.00', x: 255, y: 660, width: 45 },
        { str: '₹1,13,356.78', x: 325, y: 660, width: 70 },
        { str: '2', x: 430, y: 660, width: 10 },
      ],
    ];

    const extracted = extractTableFromPdfPages(pages);
    expect(extracted).not.toBeNull();
    expect(extracted!.rows).toHaveLength(2);

    const applied = applyColumnMapping(
      extracted!.rows,
      extracted!.guessedMapping,
      extracted!.detectedDateFormat,
      extracted!.metadata
    );
    expect(applied.missingRequired).toBe(false);
    expect(applied.result.warnings).toHaveLength(0);
    expect(applied.result.rows[0]).toMatchObject({
      instl_no: 1,
      due_date: '2017-06-05',
      instl_amt: 12500,
      principal: 10000,
      interest: 2500,
      closing_principal: 123456.78,
      kind: 'MIXED',
    });
    expect(applied.result.rows[1].due_date).toBe('2017-07-05');
  });

  it('(c) parses a headerless pasted table by guessing columns from values', () => {
    const pasted = [
      '1\t17/05/2017\t10000\t2500\t12500\t90000',
      '2\t17/06/2017\t10100\t2400\t12500\t79900',
      '3\t17/07/2017\t10200\t2300\t12500\t69700',
    ].join('\n');

    const extracted = parseTextTable(pasted);
    expect(extracted).not.toBeNull();
    expect(extracted!.guessedMapping).toContain('instl_no');
    expect(extracted!.guessedMapping).toContain('due_date');
    expect(extracted!.guessedMapping).toContain('amount');
    expect(extracted!.guessedMapping).toContain('balance');

    const applied = applyColumnMapping(
      extracted!.rows,
      extracted!.guessedMapping,
      extracted!.detectedDateFormat
    );
    expect(applied.missingRequired).toBe(false);
    expect(applied.result.warnings).toHaveLength(0);
    expect(applied.result.rows).toHaveLength(3);
    expect(applied.result.rows[0].due_date).toBe('2017-05-17');
    expect(applied.result.rows[2].closing_principal).toBe(69700);
  });

  it('flags validation warnings without dropping rows', () => {
    const warnings = validateInstallments([
      {
        instl_no: 1,
        due_date: '2026-01-05',
        opening_principal: 10000,
        instl_amt: 1000,
        principal: 800,
        interest: 200,
        closing_principal: 9200,
        total_amt_due: 1000,
        rate: null,
        instl_type: 'EMI',
        kind: 'MIXED',
      },
      {
        instl_no: 3, // non-sequential
        due_date: '2026-01-01', // non-ascending
        opening_principal: 9200,
        instl_amt: 1000,
        principal: 500,
        interest: 200, // 500 + 200 != 1000
        closing_principal: 8000, // 9200 - 500 != 8000
        total_amt_due: 1000,
        rate: null,
        instl_type: 'EMI',
        kind: 'MIXED',
      },
    ]);

    expect(warnings).toHaveLength(1);
    expect(warnings[0].rowIndex).toBe(1);
    expect(warnings[0].messages.length).toBe(4);
  });
});
