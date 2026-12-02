import { ColumnField, DateFormatPreference, NewInstallment } from '@/src/db/types';
import { maskAgreementNo, maskCustomerName } from '@/src/utils/format';
import { computeHeaderFingerprint } from './fingerprint';
import { deriveInstallmentKind, ParsedLoanMetadata, ParsedScheduleResult, PdfPages, PdfTextItem } from './parser';
import { validateInstallments } from './validator';

export interface ExtractedTable {
  headers: string[];
  headerFingerprint: string;
  rows: string[][];
  sampleRows: string[][];
  guessedMapping: ColumnField[];
  detectedDateFormat: 'DMY' | 'MDY' | 'YMD';
  metadata: ParsedLoanMetadata;
  preHeaderLines: string[];
}

interface TextRow {
  y: number;
  items: PdfTextItem[];
}

interface ColumnRange {
  xMin: number;
  xMax: number;
}

const Y_ROW_TOLERANCE = 3.5;

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const DATE_CANDIDATE_RE =
  /\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,9}[-\s]\d{2,4})\b/;

const HEADER_SYNONYMS: { field: ColumnField; patterns: RegExp[] }[] = [
  { field: 'due_date', patterns: [/due\s*date/i, /instal?lment\s*date/i, /emi\s*date/i, /instl\.?\s*date/i, /payment\s*date/i] },
  { field: 'instl_no', patterns: [/^instl\.?\s*no\.?$/i, /^sr\.?\s*no\.?$/i, /^s\.?\s*no\.?$/i, /instal?lment\s*no/i, /^emi\s*no/i, /^#$/] },
  { field: 'opening_principal', patterns: [/opening\s*(?:principal|bal)/i, /^opening$/i] },
  { field: 'total_amt_due', patterns: [/total\s*amt\.?\s*due/i, /total\s*amount\s*due/i] },
  { field: 'amount', patterns: [/^emi$/i, /emi\s*amt/i, /emi\s*amount/i, /instl\.?\s*amt/i, /amount\s*due/i, /instal?lment\s*amt/i, /instal?lment\s*amount/i, /^amount$/i] },
  { field: 'principal', patterns: [/^principal/i] },
  { field: 'interest', patterns: [/^interest/i] },
  { field: 'balance', patterns: [/closing\s*(?:principal|bal)/i, /^balance$/i, /outstanding/i, /^closing$/i] },
  { field: 'rate', patterns: [/annualized/i, /^rate/i, /roi/i] },
  { field: 'instl_type', patterns: [/instl\.?\s*type/i, /^type$/i] },
];

export function parseAmountSafe(raw: string): number {
  const cleaned = raw
    .replace(/₹|Rs\.?|INR/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return Number.NaN;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function looksLikeDate(raw: string): boolean {
  return DATE_CANDIDATE_RE.test(raw.trim());
}

function toIsoIfValid(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeYear(y: number): number {
  return y < 100 ? 2000 + y : y;
}

export function parseFlexibleDate(
  raw: string,
  preference: DateFormatPreference = 'DMY'
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (ymd) {
    return toIsoIfValid(
      Number.parseInt(ymd[1], 10),
      Number.parseInt(ymd[2], 10),
      Number.parseInt(ymd[3], 10)
    );
  }

  // 5-Jun-2017 or 05 Jun 2017
  const dMonY = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4})$/.exec(trimmed);
  if (dMonY) {
    const day = Number.parseInt(dMonY[1], 10);
    const month = MONTH_MAP[dMonY[2].toLowerCase()];
    const year = normalizeYear(Number.parseInt(dMonY[3], 10));
    if (!month) return null;
    return toIsoIfValid(year, month, day);
  }

  // DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY
  const num = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(trimmed);
  if (num) {
    const a = Number.parseInt(num[1], 10);
    const b = Number.parseInt(num[2], 10);
    const year = normalizeYear(Number.parseInt(num[3], 10));
    if (preference === 'MDY') {
      return toIsoIfValid(year, a, b);
    }
    return toIsoIfValid(year, b, a);
  }

  return null;
}

/**
 * Decides DD/MM vs MM/DD vs YMD from all values in a date column; defaults to DMY.
 */
export function detectColumnDateFormat(rawDates: string[]): 'DMY' | 'MDY' | 'YMD' {
  let hasYmd = false;
  let mustBeDmy = false;
  let mustBeMdy = false;

  for (const raw of rawDates) {
    const trimmed = raw.trim();
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed)) {
      hasYmd = true;
      continue;
    }
    const num = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(trimmed);
    if (num) {
      const a = Number.parseInt(num[1], 10);
      const b = Number.parseInt(num[2], 10);
      if (a > 12) mustBeDmy = true;
      if (b > 12) mustBeMdy = true;
    }
  }

  if (hasYmd && !mustBeDmy && !mustBeMdy) return 'YMD';
  if (mustBeMdy && !mustBeDmy) return 'MDY';
  return 'DMY';
}

function groupPageItemsIntoRows(items: PdfTextItem[]): TextRow[] {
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

function matchHeaderSynonym(label: string): ColumnField | null {
  const clean = label.trim();
  for (const entry of HEADER_SYNONYMS) {
    if (entry.patterns.some((p) => p.test(clean))) {
      return entry.field;
    }
  }
  return null;
}

function isLikelyHeaderRow(row: TextRow): boolean {
  if (row.items.length < 2) return false;
  let hits = 0;
  for (const item of row.items) {
    if (matchHeaderSynonym(item.str) !== null) {
      hits += 1;
    }
  }
  const joined = row.items.map((i) => i.str.trim()).join(' ').toLowerCase();
  const hasDateHeader = /date/.test(joined);
  return hits >= 2 && (hasDateHeader || hits >= 3);
}

function buildRangesFromCenters(centers: number[]): ColumnRange[] {
  const sorted = [...centers].sort((a, b) => a - b);
  return sorted.map((c, idx) => ({
    xMin: idx === 0 ? -Infinity : (sorted[idx - 1] + c) / 2,
    xMax: idx === sorted.length - 1 ? Infinity : (c + sorted[idx + 1]) / 2,
  }));
}

function assignRowToRanges(row: TextRow, ranges: ColumnRange[]): string[] {
  const buckets: string[][] = ranges.map(() => []);
  for (const item of row.items) {
    const xCenter = item.x + (item.width ?? 0) / 2;
    const idx = ranges.findIndex((r) => xCenter >= r.xMin && xCenter < r.xMax);
    if (idx >= 0) {
      buckets[idx].push(item.str.trim());
    }
  }
  return buckets.map((b) => b.join(' ').trim());
}

function extractMetadataFromLines(lines: string[]): ParsedLoanMetadata {
  let customerRaw = '';
  let agreementRaw = '';
  let tenor = 0;

  for (const line of lines) {
    const custMatch = /customer(?:\s*name)?\s*[:\-]?\s*([A-Za-z0-9\s.]+?)(?=\s{2,}|agreement|branch|tenor|$)/i.exec(line);
    if (custMatch && !customerRaw) customerRaw = custMatch[1].trim();

    const agrMatch = /agreement\s*(?:no\.?|number)?\s*[:\-]?\s*([A-Za-z0-9\-/]+)/i.exec(line);
    if (agrMatch && !agreementRaw) agreementRaw = agrMatch[1].trim();

    const tenorMatch = /tenor\s*[:\-]?\s*(\d+)/i.exec(line);
    if (tenorMatch && tenor === 0) tenor = Number.parseInt(tenorMatch[1], 10);
  }

  return {
    customerMasked: maskCustomerName(customerRaw),
    agreementNoMasked: agreementRaw ? maskAgreementNo(agreementRaw) : '••••',
    tenor,
  };
}

/**
 * Guesses unlabelled or partially labelled columns from header synonyms and row values.
 */
export function guessColumnMapping(headers: string[], rows: string[][]): ColumnField[] {
  const colCount = Math.max(headers.length, rows[0]?.length ?? 0);
  const mapping: (ColumnField | null)[] = Array.from({ length: colCount }, (_, i) =>
    headers[i] ? matchHeaderSynonym(headers[i]) : null
  );

  const used = new Set<ColumnField>(
    mapping.filter((m): m is ColumnField => m !== null && m !== 'ignore')
  );

  // 1. Find date column if not already mapped
  if (!used.has('due_date')) {
    let bestCol = -1;
    let bestHits = 0;
    for (let c = 0; c < colCount; c++) {
      if (mapping[c]) continue;
      const hits = rows.filter((r) => looksLikeDate(r[c] ?? '')).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestCol = c;
      }
    }
    if (bestCol >= 0 && bestHits > 0) {
      mapping[bestCol] = 'due_date';
      used.add('due_date');
    }
  }

  // 2. Find sequential integer column for instl_no
  if (!used.has('instl_no')) {
    for (let c = 0; c < colCount; c++) {
      if (mapping[c]) continue;
      const nums = rows.map((r) => Number((r[c] ?? '').trim()));
      const allInts =
        nums.length >= 2 &&
        nums.every((n) => Number.isInteger(n) && n > 0) &&
        nums.every((n, idx) => idx === 0 || n === nums[idx - 1] + 1);
      if (allInts) {
        mapping[c] = 'instl_no';
        used.add('instl_no');
        break;
      }
    }
  }

  // Collect remaining numeric columns
  const numericCols: number[] = [];
  for (let c = 0; c < colCount; c++) {
    if (mapping[c]) continue;
    const validCount = rows.filter((r) => Number.isFinite(parseAmountSafe(r[c] ?? ''))).length;
    if (validCount >= Math.max(1, Math.floor(rows.length * 0.6))) {
      numericCols.push(c);
    }
  }

  // 3. Amount close to principal + interest -> amount, principal, interest
  if (!used.has('amount')) {
    const unmappedNum = numericCols.filter((c) => !mapping[c]);
    if (unmappedNum.length >= 3) {
      outer: for (const sumCol of unmappedNum) {
        for (const a of unmappedNum) {
          if (a === sumCol) continue;
          for (const b of unmappedNum) {
            if (b === sumCol || b === a) continue;
            const matches = rows.filter((r) => {
              const s = parseAmountSafe(r[sumCol] ?? '');
              const va = parseAmountSafe(r[a] ?? '');
              const vb = parseAmountSafe(r[b] ?? '');
              return Number.isFinite(s) && Number.isFinite(va) && Number.isFinite(vb) && Math.abs(va + vb - s) <= 1.5;
            }).length;
            if (matches >= Math.max(2, Math.floor(rows.length * 0.6))) {
              mapping[sumCol] = 'amount';
              used.add('amount');
              if (!used.has('principal')) {
                mapping[a] = 'principal';
                used.add('principal');
              }
              if (!used.has('interest')) {
                mapping[b] = 'interest';
                used.add('interest');
              }
              break outer;
            }
          }
        }
      }
    }
  }

  // 4. Monotonically decreasing column -> balance
  if (!used.has('balance')) {
    for (const c of numericCols) {
      if (mapping[c]) continue;
      const vals = rows.map((r) => parseAmountSafe(r[c] ?? '')).filter(Number.isFinite);
      const isDecreasing =
        vals.length >= 2 &&
        vals[0] > vals[vals.length - 1] &&
        vals.every((v, idx) => idx === 0 || v <= vals[idx - 1] + 1);
      if (isDecreasing) {
        mapping[c] = 'balance';
        used.add('balance');
        break;
      }
    }
  }

  // 5. Fallback: pick first remaining numeric column as amount
  if (!used.has('amount')) {
    const fallback = numericCols.find((c) => !mapping[c]);
    if (fallback !== undefined) {
      mapping[fallback] = 'amount';
      used.add('amount');
    }
  }

  return mapping.map((m) => m ?? 'ignore');
}

/**
 * Extracts a table from PDF pages using header detection or candidate date rows.
 */
export function extractTableFromPdfPages(pages: PdfPages): ExtractedTable | null {
  const preHeaderLines: string[] = [];
  let headerLabels: string[] = [];
  let colRanges: ColumnRange[] | null = null;
  const rawRows: string[][] = [];
  let dueColIdx = -1;

  for (const pageItems of pages) {
    const rows = groupPageItemsIntoRows(pageItems);
    for (const row of rows) {
      if (isLikelyHeaderRow(row)) {
        if (!colRanges) {
          headerLabels = row.items.map((i) => i.str.trim());
          const centers = row.items.map((i) => i.x + (i.width ?? 0) / 2);
          colRanges = buildRangesFromCenters(centers);
          dueColIdx = headerLabels.findIndex((h) => matchHeaderSynonym(h) === 'due_date');
        }
        continue;
      }

      if (!colRanges) {
        const lineText = row.items.map((i) => i.str.trim()).join(' ');
        if (DATE_CANDIDATE_RE.test(lineText) && row.items.length >= 2) {
          // Headerless PDF table: infer column ranges from first candidate row
          const centers = row.items.map((i) => i.x + (i.width ?? 0) / 2);
          colRanges = buildRangesFromCenters(centers);
          headerLabels = row.items.map((_, idx) => `Column ${idx + 1}`);
          dueColIdx = row.items.findIndex((i) => looksLikeDate(i.str));
          rawRows.push(row.items.map((i) => i.str.trim()));
        } else {
          preHeaderLines.push(lineText);
        }
        continue;
      }

      const cells = assignRowToRanges(row, colRanges);

      // Join wrapped year fragment (e.g. "17/05/201" + "7" below)
      if (dueColIdx >= 0 && rawRows.length > 0) {
        const frag = (cells[dueColIdx] ?? '').trim();
        const nonDueNonEmpty = cells.filter((c, idx) => idx !== dueColIdx && c.length > 0).length;
        if (/^\d{1,3}$/.test(frag) && nonDueNonEmpty === 0) {
          const prev = rawRows[rawRows.length - 1];
          if (/^\d{1,2}[-/]\d{1,2}[-/]\d{1,3}$/.test(prev[dueColIdx] ?? '')) {
            prev[dueColIdx] = `${prev[dueColIdx]}${frag}`;
            continue;
          }
        }
      }

      const hasDate = cells.some((c) => looksLikeDate(c));
      if (!hasDate) continue;

      rawRows.push(cells);
    }
  }

  if (rawRows.length === 0) return null;

  const guessedMapping = guessColumnMapping(headerLabels, rawRows);
  const dateIdx = guessedMapping.indexOf('due_date');
  const detectedDateFormat =
    dateIdx >= 0 ? detectColumnDateFormat(rawRows.map((r) => r[dateIdx] ?? '')) : 'DMY';

  return {
    headers: headerLabels,
    headerFingerprint: computeHeaderFingerprint(headerLabels),
    rows: rawRows,
    sampleRows: rawRows.slice(0, 5),
    guessedMapping,
    detectedDateFormat,
    metadata: extractMetadataFromLines(preHeaderLines),
    preHeaderLines,
  };
}

/**
 * Parses pasted plain-text table data (tabs, pipes, or multi-space separated)
 * into an ExtractedTable ready for mapping & validation.
 */
export function parseTextTable(text: string): ExtractedTable | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return null;

  const splitLine = (line: string): string[] => {
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    if (line.includes('|')) return line.split('|').map((c) => c.trim()).filter(Boolean);
    if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((c) => c.trim());
    return line.split(/\s+/).map((c) => c.trim());
  };

  const tokenized = lines.map(splitLine).filter((cols) => cols.length >= 2);
  if (tokenized.length === 0) return null;

  const firstHasDate = tokenized[0].some((c) => looksLikeDate(c));
  const firstHeaderHits = tokenized[0].filter((c) => matchHeaderSynonym(c) !== null).length;

  let headers: string[];
  let dataRows: string[][];
  if (!firstHasDate && firstHeaderHits >= 1) {
    headers = tokenized[0];
    dataRows = tokenized.slice(1).filter((r) => r.some((c) => looksLikeDate(c)));
  } else {
    const maxCols = Math.max(...tokenized.map((r) => r.length));
    headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
    dataRows = tokenized.filter((r) => r.some((c) => looksLikeDate(c)));
  }

  if (dataRows.length === 0) return null;

  const guessedMapping = guessColumnMapping(headers, dataRows);
  const dateIdx = guessedMapping.indexOf('due_date');
  const detectedDateFormat =
    dateIdx >= 0 ? detectColumnDateFormat(dataRows.map((r) => r[dateIdx] ?? '')) : 'DMY';

  return {
    headers,
    headerFingerprint: computeHeaderFingerprint(headers),
    rows: dataRows,
    sampleRows: dataRows.slice(0, 5),
    guessedMapping,
    detectedDateFormat,
    metadata: { customerMasked: '••••', agreementNoMasked: '••••', tenor: dataRows.length },
    preHeaderLines: [],
  };
}

/**
 * Applies a column mapping and date format to raw table rows and validates the result.
 */
export function applyColumnMapping(
  rawRows: string[][],
  mapping: ColumnField[],
  dateFormat: DateFormatPreference,
  metadata?: ParsedLoanMetadata
): { result: ParsedScheduleResult; missingRequired: boolean } {
  const hasDueDate = mapping.includes('due_date');
  const hasAmount = mapping.includes('amount') || mapping.includes('total_amt_due');

  const dateCol = mapping.indexOf('due_date');
  const effectiveFormat =
    dateFormat === 'AUTO' && dateCol >= 0
      ? detectColumnDateFormat(rawRows.map((r) => r[dateCol] ?? ''))
      : dateFormat === 'AUTO'
        ? 'DMY'
        : dateFormat;

  const rows: NewInstallment[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const getVal = (field: ColumnField): string => {
      const idx = mapping.indexOf(field);
      return idx >= 0 ? (raw[idx] ?? '').trim() : '';
    };

    const instlNoRaw = getVal('instl_no');
    const instlNoParsed = Number.parseInt(instlNoRaw, 10);
    const instlNo = Number.isFinite(instlNoParsed) && instlNoParsed > 0 ? instlNoParsed : i + 1;

    const dueDateRaw = getVal('due_date');
    const isoDate = parseFlexibleDate(dueDateRaw, effectiveFormat) ?? dueDateRaw;

    const amountVal = parseAmountSafe(getVal('amount'));
    const totalDueVal = parseAmountSafe(getVal('total_amt_due'));
    const principalVal = parseAmountSafe(getVal('principal'));
    const interestVal = parseAmountSafe(getVal('interest'));
    const openingVal = parseAmountSafe(getVal('opening_principal'));
    const closingVal = parseAmountSafe(getVal('balance'));
    const rateVal = parseAmountSafe(getVal('rate'));
    const instlType = getVal('instl_type') || 'EMI';

    const principal = Number.isFinite(principalVal) ? principalVal : 0;
    const interest = Number.isFinite(interestVal) ? interestVal : 0;
    const instlAmt = Number.isFinite(amountVal)
      ? amountVal
      : Number.isFinite(totalDueVal)
        ? totalDueVal
        : principal + interest;
    const totalAmtDue = Number.isFinite(totalDueVal) ? totalDueVal : instlAmt;

    rows.push({
      instl_no: instlNo,
      due_date: isoDate,
      opening_principal: Number.isFinite(openingVal) ? openingVal : 0,
      instl_amt: Number.isFinite(instlAmt) ? instlAmt : 0,
      principal,
      interest,
      closing_principal: Number.isFinite(closingVal) ? closingVal : 0,
      total_amt_due: Number.isFinite(totalAmtDue) ? totalAmtDue : 0,
      rate: Number.isFinite(rateVal) ? rateVal : null,
      instl_type: instlType,
      kind: deriveInstallmentKind(principal, interest),
    });
  }

  const warnings = validateInstallments(rows);
  const meta: ParsedLoanMetadata = metadata
    ? { ...metadata, tenor: metadata.tenor || rows.length }
    : { customerMasked: '••••', agreementNoMasked: '••••', tenor: rows.length };

  return {
    result: { metadata: meta, rows, warnings },
    missingRequired: !hasDueDate || !hasAmount,
  };
}
