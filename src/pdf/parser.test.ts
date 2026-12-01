import { describe, expect, it } from 'vitest';
import { parseBajajSchedule, PdfPages, PdfTextItem } from './parser';

const COLUMN_X = {
  instl_no: 20,
  due_date: 65,
  opening_principal: 130,
  instl_amt: 205,
  principal: 265,
  interest: 325,
  closing_principal: 385,
  rate: 455,
  instl_type: 505,
  total_amt_due: 555,
  dropline: 620,
  avail: 680,
  util: 740,
  holiday: 800,
};

function makeHeaderRow(y: number): PdfTextItem[] {
  return [
    { str: 'Instl No', x: COLUMN_X.instl_no, y },
    { str: 'Due Date', x: COLUMN_X.due_date, y },
    { str: 'Opening Principal', x: COLUMN_X.opening_principal, y },
    { str: 'Instl.Amt', x: COLUMN_X.instl_amt, y },
    { str: 'Principal', x: COLUMN_X.principal, y },
    { str: 'Interest', x: COLUMN_X.interest, y },
    { str: 'Closing Principal', x: COLUMN_X.closing_principal, y },
    { str: 'Annualized Rate of Interest', x: COLUMN_X.rate, y },
    { str: 'Instl Type', x: COLUMN_X.instl_type, y },
    { str: 'Total Amt Due', x: COLUMN_X.total_amt_due, y },
    { str: 'Dropline Limit', x: COLUMN_X.dropline, y },
    { str: 'Act Available Limit', x: COLUMN_X.avail, y },
    { str: 'Act Utilization Limit', x: COLUMN_X.util, y },
    { str: 'EMI Holiday', x: COLUMN_X.holiday, y },
  ];
}

function makeDataRow(
  y: number,
  vals: [string, string, string, string, string, string, string, string, string, string]
): PdfTextItem[] {
  const keys = [
    COLUMN_X.instl_no,
    COLUMN_X.due_date,
    COLUMN_X.opening_principal,
    COLUMN_X.instl_amt,
    COLUMN_X.principal,
    COLUMN_X.interest,
    COLUMN_X.closing_principal,
    COLUMN_X.rate,
    COLUMN_X.instl_type,
    COLUMN_X.total_amt_due,
  ];
  const items: PdfTextItem[] = vals.map((str, idx) => ({ str, x: keys[idx], y }));
  items.push(
    { str: '296000.00', x: COLUMN_X.dropline, y },
    { str: '0.00', x: COLUMN_X.avail, y },
    { str: '275000.00', x: COLUMN_X.util, y },
    { str: 'N', x: COLUMN_X.holiday, y }
  );
  return items;
}

describe('parseBajajSchedule', () => {
  it('parses Bajaj Flexi sample rows including wrapped date year and derives kind', () => {
    const pages: PdfPages = [
      [
        // Metadata header block
        { str: 'Branch: PUNE', x: 20, y: 780 },
        { str: 'Customer: Rishi Sharma', x: 180, y: 780 },
        { str: 'Agreement No: 412345678901234', x: 20, y: 762 },
        { str: 'Tenor: 60', x: 260, y: 762 },
        // Table header
        ...makeHeaderRow(720),
        // Row 1 with wrapped year ("17/05/201" on y=700, "7" on y=690)
        ...makeDataRow(700, [
          '1',
          '17/05/201',
          '296000.00',
          '21000.00',
          '21000.00',
          '0.00',
          '275000.00',
          '0',
          'EMI',
          '21000.00',
        ]),
        { str: '7', x: COLUMN_X.due_date, y: 690 },
        // Row 2
        ...makeDataRow(672, [
          '2',
          '25/05/2017',
          '275000.00',
          '10000.00',
          '10000.00',
          '0.00',
          '265000.00',
          '0',
          'EMI',
          '10000.00',
        ]),
      ],
      [
        // Page 2 with repeated header
        ...makeHeaderRow(750),
        // Row 3
        ...makeDataRow(730, [
          '3',
          '01/06/2017',
          '285000.00',
          '0.00',
          '0.00',
          '0.00',
          '285000.00',
          '15.25',
          'EMI',
          '0.00',
        ]),
        // Row 4 (Interest only)
        ...makeDataRow(710, [
          '4',
          '05/06/2017',
          '285000.00',
          '2364.00',
          '0.00',
          '2364.00',
          '285000.00',
          '15.25',
          'EMI',
          '2364.00',
        ]),
      ],
    ];

    const result = parseBajajSchedule(pages);

    expect(result.metadata.customerMasked).toBe('R**** S****');
    expect(result.metadata.agreementNoMasked).toBe('•••• 1234');
    expect(result.metadata.tenor).toBe(60);
    expect(result.warnings).toHaveLength(0);
    expect(result.rows).toHaveLength(4);

    // Row 1: wrapped date joined & PRINCIPAL kind
    expect(result.rows[0]).toMatchObject({
      instl_no: 1,
      due_date: '2017-05-17',
      opening_principal: 296000,
      instl_amt: 21000,
      principal: 21000,
      interest: 0,
      closing_principal: 275000,
      rate: 0,
      instl_type: 'EMI',
      kind: 'PRINCIPAL',
    });

    // Row 4: INTEREST kind
    expect(result.rows[3]).toMatchObject({
      instl_no: 4,
      due_date: '2017-06-05',
      instl_amt: 2364,
      principal: 0,
      interest: 2364,
      kind: 'INTEREST',
      rate: 15.25,
    });
  });

  it('parses MIXED row #19 and surfaces validation warnings without dropping rows', () => {
    const pages: PdfPages = [
      [
        ...makeHeaderRow(720),
        ...makeDataRow(700, [
          '1',
          '17/05/2017',
          '296000.00',
          '21000.00',
          '21000.00',
          '0.00',
          '275000.00',
          '0',
          'EMI',
          '21000.00',
        ]),
        // Jump from 1 to 19 -> sequential warning, plus valid MIXED row
        ...makeDataRow(680, [
          '19',
          '05/11/2017',
          '281099.31',
          '9230.31',
          '5658.31',
          '3572.00',
          '275441.00',
          '15.25',
          'EMI',
          '9230.31',
        ]),
        // Closing principal mismatch > 1 rupee and earlier date
        ...makeDataRow(660, [
          '20',
          '01/11/2017',
          '275441.00',
          '9230.31',
          '5000.00',
          '4230.31',
          '260000.00',
          '15.25',
          'EMI',
          '9230.31',
        ]),
      ],
    ];

    const result = parseBajajSchedule(pages);

    expect(result.rows).toHaveLength(3);
    expect(result.rows[1]).toMatchObject({
      instl_no: 19,
      due_date: '2017-11-05',
      instl_amt: 9230.31,
      principal: 5658.31,
      interest: 3572,
      closing_principal: 275441,
      kind: 'MIXED',
    });

    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0].instlNo).toBe(19);
    expect(result.warnings[0].messages[0]).toContain('Non-sequential');
    expect(result.warnings[1].instlNo).toBe(20);
    expect(result.warnings[1].messages).toHaveLength(2);
  });
});
