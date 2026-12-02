import { NewInstallment } from '@/src/db/types';
import { RowWarning } from './parser';

const AMOUNT_TOLERANCE = 1.0;

/**
 * Validates parsed/mapped installment rows without dropping any rows.
 * Checks sequential instalment numbers, ascending dates, principal + interest = amount,
 * and opening - principal = closing where those fields are present.
 */
export function validateInstallments(rows: NewInstallment[]): RowWarning[] {
  const warnings: RowWarning[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const messages: string[] = [];

    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.due_date)) {
      messages.push(`Invalid due date "${row.due_date}"`);
    }

    const effectiveAmt = row.total_amt_due > 0 ? row.total_amt_due : row.instl_amt;
    if (!Number.isFinite(effectiveAmt) || effectiveAmt <= 0) {
      messages.push('Missing or non-positive installment amount');
    }

    if (i > 0) {
      const prev = rows[i - 1];
      if (row.instl_no !== prev.instl_no + 1) {
        messages.push(`Instalment #${row.instl_no} is not sequential after #${prev.instl_no}`);
      }
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(prev.due_date) &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.due_date) &&
        row.due_date <= prev.due_date
      ) {
        messages.push(`Due date ${row.due_date} is not after ${prev.due_date}`);
      }
    }

    const hasSplit = row.principal > 0 || row.interest > 0;
    if (hasSplit && effectiveAmt > 0) {
      const diff = Math.abs(row.principal + row.interest - effectiveAmt);
      if (diff > AMOUNT_TOLERANCE) {
        messages.push(
          `Principal (${row.principal}) + Interest (${row.interest}) != Amount (${effectiveAmt})`
        );
      }
    }

    if (row.opening_principal > 0 && row.closing_principal >= 0) {
      const expectedClosing = row.opening_principal - row.principal;
      if (Math.abs(expectedClosing - row.closing_principal) > AMOUNT_TOLERANCE) {
        messages.push(
          `Opening (${row.opening_principal}) - Principal (${row.principal}) != Closing (${row.closing_principal})`
        );
      }
    }

    if (messages.length > 0) {
      warnings.push({
        rowIndex: i,
        instlNo: row.instl_no,
        messages,
      });
    }
  }

  return warnings;
}
