import { InstallmentKind, NewInstallment } from '@/src/db/types';
import { parseDDMMYYYYToISO } from '@/src/utils/dates';
import { maskAgreementNo, maskCustomerName } from '@/src/utils/format';

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width?: number;
}

export type PdfPages = PdfTextItem[][];

export interface ParsedLoanMetadata {
  customerMasked: string;
  agreementNoMasked: string;
  tenor: number;
}

export interface RowWarning {
  rowIndex: number;
  instlNo: number;
  messages: string[];
}

export interface ParsedScheduleResult {
  metadata: ParsedLoanMetadata;
  rows: NewInstallment[];
  warnings: RowWarning[];
}

type ColumnKey =
  | 'instl_no'
  | 'due_date'
  | 'opening_principal'
  | 'instl_amt'
  | 'principal'
  | 'interest'
  | 'closing_principal'
  | 'rate'
  | 'instl_type'
  | 'total_amt_due'
  | 'ignored';

interface ColumnDef {
  key: ColumnKey;
  xMin: number;
  xMax: number;
}

interface TextRow {
  y: number;
  items: PdfTextItem[];
}

const Y_ROW_TOLERANCE = 3.5;

const COLUMN_ORDER: { key: ColumnKey; patterns: RegExp[] }[] = [
  { key: 'instl_no', patterns: [/^instl\.?\s*no\.?$/i, /^instl$/i] },
  { key: 'due_date', patterns: [/due\s*date/i] },
  { key: 'opening_principal', patterns: [/opening/i] },
  { key: 'instl_amt', patterns: [/instl\.?\s*amt/i] },
  { key: 'principal', patterns: [/^principal$/i] },
  { key: 'interest', patterns: [/^interest$/i] },
  { key: 'closing_principal', patterns: [/closing/i] },
  { key: 'rate', patterns: [/annualized/i, /^rate/i] },
  { key: 'instl_type', patterns: [/instl\.?\s*type/i] },
  { key: 'total_amt_due', patterns: [/total\s*amt/i] },
  { key: 'ignored', patterns: [/dropline/i, /act\s*available/i, /act\s*utilization/i, /emi\s*holiday/i] },
];

export function deriveInstallmentKind(principal: number, interest: number): InstallmentKind {
  if (Math.abs(interest) < 0.005) return 'PRINCIPAL';
  if (Math.abs(principal) < 0.005) return 'INTEREST';
  return 'MIXED';
}

export function parseFloatSafe(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

/**
 * Groups text items on a single page into horizontal rows sorted top-to-bottom (y descending in PDF coords).
 */
function groupItemsIntoRows(items: PdfTextItem[]): TextRow[] {
  const sorted = [...items]
    .filter((it) => it.str.trim().length > 0)
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: TextRow[] = [];
  for (const item of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - item.y) <= Y_ROW_TOLERANCE) {
      last.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }

  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
  }
  return rows;
}

function isHeaderRow(row: TextRow): boolean {
  const joined = row.items.map((i) => i.str.trim()).join(' ').toLowerCase();
  return joined.includes('instl') && joined.includes('due date');
}

/**
 * Builds column x-ranges from the header row items.
 */
function buildColumnsFromHeader(headerRow: TextRow): ColumnDef[] {
  const anchors: { key: ColumnKey; x: number }[] = [];

  for (const item of headerRow.items) {
    const text = item.str.trim();
    const xCenter = item.x + (item.width ?? 0) / 2;
    for (const col of COLUMN_ORDER) {
      if (col.patterns.some((p) => p.test(text))) {
        anchors.push({ key: col.key, x: xCenter });
        break;
      }
    }
  }

  // Sort left-to-right by x
  anchors.sort((a, b) => a.x - b.x);

  // Deduplicate if two header tokens matched the same key adjacent to each other
  const deduped: { key: ColumnKey; x: number }[] = [];
  for (const anchor of anchors) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.key === anchor.key && anchor.key !== 'ignored') {
      continue;
    }
    deduped.push(anchor);
  }

  return deduped.map((col, idx) => {
    const prevX = idx === 0 ? -Infinity : (deduped[idx - 1].x + col.x) / 2;
    const nextX = idx === deduped.length - 1 ? Infinity : (col.x + deduped[idx + 1].x) / 2;
    return {
      key: col.key,
      xMin: prevX,
      xMax: nextX,
    };
  });
}

function assignRowToColumns(row: TextRow, columns: ColumnDef[]): Record<ColumnKey, string> {
  const buckets: Record<ColumnKey, string[]> = {
    instl_no: [],
    due_date: [],
    opening_principal: [],
    instl_amt: [],
    principal: [],
    interest: [],
    closing_principal: [],
    rate: [],
    instl_type: [],
    total_amt_due: [],
    ignored: [],
  };

  for (const item of row.items) {
    const xCenter = item.x + (item.width ?? 0) / 2;
    const col = columns.find((c) => xCenter >= c.xMin && xCenter < c.xMax);
    if (col) {
      buckets[col.key].push(item.str.trim());
    }
  }

  return {
    instl_no: buckets.instl_no.join(' ').trim(),
    due_date: buckets.due_date.join('').trim(),
    opening_principal: buckets.opening_principal.join('').trim(),
    instl_amt: buckets.instl_amt.join('').trim(),
    principal: buckets.principal.join('').trim(),
    interest: buckets.interest.join('').trim(),
    closing_principal: buckets.closing_principal.join('').trim(),
    rate: buckets.rate.join('').trim(),
    instl_type: buckets.instl_type.join(' ').trim(),
    total_amt_due: buckets.total_amt_due.join('').trim(),
    ignored: buckets.ignored.join(' ').trim(),
  };
}

function extractLoanMetadata(preHeaderRows: TextRow[]): ParsedLoanMetadata {
  let customerRaw = '';
  let agreementRaw = '';
  let tenor = 0;

  for (const row of preHeaderRows) {
    const line = row.items.map((i) => i.str.trim()).join(' ');

    const custMatch = /customer(?:\s*name)?\s*[:\-]?\s*([A-Za-z0-9\s.]+?)(?=\s{2,}|agreement|branch|tenor|$)/i.exec(line);
    if (custMatch && !customerRaw) {
      customerRaw = custMatch[1].trim();
    }

    const agrMatch = /agreement\s*(?:no\.?|number)?\s*[:\-]?\s*([A-Za-z0-9\-/]+)/i.exec(line);
    if (agrMatch && !agreementRaw) {
      agreementRaw = agrMatch[1].trim();
    }

    const tenorMatch = /tenor\s*[:\-]?\s*(\d+)/i.exec(line);
    if (tenorMatch && tenor === 0) {
      tenor = Number.parseInt(tenorMatch[1], 10);
    }
  }

  return {
    customerMasked: maskCustomerName(customerRaw),
    agreementNoMasked: agreementRaw ? maskAgreementNo(agreementRaw) : '••••',
    tenor,
  };
}

function isWrappedDateContinuation(cells: Record<ColumnKey, string>): boolean {
  return (
    cells.instl_no === '' &&
    /^\d{1,3}$/.test(cells.due_date) &&
    cells.opening_principal === '' &&
    cells.instl_amt === ''
  );
}

function isPartialDate(dateStr: string): boolean {
  return /^\d{2}\/\d{2}\/\d{1,3}$/.test(dateStr);
}

export function parseBajajSchedule(pages: PdfPages): ParsedScheduleResult {
  const preHeaderRows: TextRow[] = [];
  let columns: ColumnDef[] | null = null;

  interface RawParsedRecord {
    instlNoRaw: string;
    dueDateRaw: string;
    openingRaw: string;
    instlAmtRaw: string;
    principalRaw: string;
    interestRaw: string;
    closingRaw: string;
    rateRaw: string;
    instlTypeRaw: string;
    totalAmtDueRaw: string;
  }

  const rawRecords: RawParsedRecord[] = [];

  for (const pageItems of pages) {
    const rows = groupItemsIntoRows(pageItems);

    for (const row of rows) {
      if (isHeaderRow(row)) {
        if (!columns) {
          columns = buildColumnsFromHeader(row);
        }
        continue;
      }

      if (!columns) {
        preHeaderRows.push(row);
        continue;
      }

      const cells = assignRowToColumns(row, columns);

      // Handle wrapped year fragment on the line immediately below (e.g. "17/05/201" + "7")
      if (isWrappedDateContinuation(cells) && rawRecords.length > 0) {
        const prev = rawRecords[rawRecords.length - 1];
        if (isPartialDate(prev.dueDateRaw)) {
          prev.dueDateRaw = `${prev.dueDateRaw}${cells.due_date}`;
        }
        continue;
      }

      // Skip non-data rows (sub-headers like "of Interest", page footers, blank rows)
      if (!/^\d+$/.test(cells.instl_no)) {
        continue;
      }

      rawRecords.push({
        instlNoRaw: cells.instl_no,
        dueDateRaw: cells.due_date,
        openingRaw: cells.opening_principal,
        instlAmtRaw: cells.instl_amt,
        principalRaw: cells.principal,
        interestRaw: cells.interest,
        closingRaw: cells.closing_principal,
        rateRaw: cells.rate,
        instlTypeRaw: cells.instl_type,
        totalAmtDueRaw: cells.total_amt_due,
      });
    }
  }

  const metadata = extractLoanMetadata(preHeaderRows);
  const rows: NewInstallment[] = [];
  const warnings: RowWarning[] = [];

  for (let i = 0; i < rawRecords.length; i++) {
    const rec = rawRecords[i];
    const rowMsgs: string[] = [];

    const instlNo = Number.parseInt(rec.instlNoRaw, 10);
    const isoDate = parseDDMMYYYYToISO(rec.dueDateRaw);
    if (!isoDate) {
      rowMsgs.push(`Invalid due date "${rec.dueDateRaw}"`);
    }

    const opening = parseFloatSafe(rec.openingRaw);
    const instlAmt = parseFloatSafe(rec.instlAmtRaw);
    const principal = parseFloatSafe(rec.principalRaw);
    const interest = parseFloatSafe(rec.interestRaw);
    const closing = parseFloatSafe(rec.closingRaw);
    const totalAmtDue = parseFloatSafe(rec.totalAmtDueRaw);
    const rateParsed = rec.rateRaw ? parseFloatSafe(rec.rateRaw) : Number.NaN;
    const rate = Number.isFinite(rateParsed) ? rateParsed : null;

    if (
      !Number.isFinite(opening) ||
      !Number.isFinite(instlAmt) ||
      !Number.isFinite(principal) ||
      !Number.isFinite(interest) ||
      !Number.isFinite(closing) ||
      !Number.isFinite(totalAmtDue)
    ) {
      rowMsgs.push('One or more numeric amounts could not be parsed');
    } else {
      const expectedClosing = opening - principal;
      if (Math.abs(expectedClosing - closing) > 1.0) {
        rowMsgs.push(
          `Closing principal mismatch (${closing.toFixed(2)} vs expected ${expectedClosing.toFixed(2)})`
        );
      }
    }

    if (i > 0) {
      const prevRow = rows[i - 1];
      if (instlNo !== prevRow.instl_no + 1) {
        rowMsgs.push(`Non-sequential installment number (${prevRow.instl_no} -> ${instlNo})`);
      }
      if (isoDate && prevRow.due_date && isoDate < prevRow.due_date) {
        rowMsgs.push(`Due date ${isoDate} is earlier than previous ${prevRow.due_date}`);
      }
    }

    const safePrincipal = Number.isFinite(principal) ? principal : 0;
    const safeInterest = Number.isFinite(interest) ? interest : 0;

    const installment: NewInstallment = {
      instl_no: instlNo,
      due_date: isoDate ?? rec.dueDateRaw,
      opening_principal: Number.isFinite(opening) ? opening : 0,
      instl_amt: Number.isFinite(instlAmt) ? instlAmt : 0,
      principal: safePrincipal,
      interest: safeInterest,
      closing_principal: Number.isFinite(closing) ? closing : 0,
      total_amt_due: Number.isFinite(totalAmtDue) ? totalAmtDue : 0,
      rate,
      instl_type: rec.instlTypeRaw || 'EMI',
      kind: deriveInstallmentKind(safePrincipal, safeInterest),
    };

    rows.push(installment);

    if (rowMsgs.length > 0) {
      warnings.push({
        rowIndex: i,
        instlNo,
        messages: rowMsgs,
      });
    }
  }

  if (metadata.tenor === 0 && rows.length > 0) {
    metadata.tenor = rows.length;
  }

  return { metadata, rows, warnings };
}
