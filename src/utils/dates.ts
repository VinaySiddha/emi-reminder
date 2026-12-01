import { differenceInCalendarDays, format, isValid, parse, parseISO } from 'date-fns';

const DD_MM_YYYY_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Parses DD/MM/YYYY into ISO YYYY-MM-DD, returning null if invalid.
 */
export function parseDDMMYYYYToISO(input: string): string | null {
  const trimmed = input.trim();
  const match = DD_MM_YYYY_REGEX.exec(trimmed);
  if (!match) return null;

  const parsed = parse(trimmed, 'dd/MM/yyyy', new Date());
  if (!isValid(parsed)) return null;

  // Verify round-trip so dates like 31/02/2017 are rejected
  if (format(parsed, 'dd/MM/yyyy') !== trimmed) return null;
  return format(parsed, 'yyyy-MM-dd');
}

export function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function daysUntilDue(dueDateIso: string, fromDate: Date = new Date()): number {
  const due = parseISO(dueDateIso);
  return differenceInCalendarDays(due, fromDate);
}

export function isOverdue(dueDateIso: string, paid: boolean, fromDate: Date = new Date()): boolean {
  if (paid) return false;
  return daysUntilDue(dueDateIso, fromDate) < 0;
}

export function formatShortDate(dueDateIso: string): string {
  const d = parseISO(dueDateIso);
  return isValid(d) ? format(d, 'dd MMM') : dueDateIso;
}

export function formatFullDate(dueDateIso: string): string {
  const d = parseISO(dueDateIso);
  return isValid(d) ? format(d, 'dd MMM yyyy') : dueDateIso;
}

export function formatMonthYear(dueDateIso: string): string {
  const d = parseISO(dueDateIso);
  return isValid(d) ? format(d, 'MMMM yyyy') : dueDateIso;
}

export function formatDueCountdown(days: number): string {
  if (days < 0) {
    const overdueDays = Math.abs(days);
    return overdueDays === 1 ? '1 day overdue' : `${overdueDays} days overdue`;
  }
  if (days === 0) return 'due today';
  if (days === 1) return 'in 1 day';
  return `in ${days} days`;
}
