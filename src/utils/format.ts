/**
 * Formats a number in Indian numbering system with ₹ prefix (e.g. ₹1,25,000.00).
 */
export function formatINR(amount: number, decimals = 2): string {
  const isNegative = amount < 0;
  const abs = Math.abs(amount);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');

  const formattedInt = formatIndianInteger(intPart);
  const sign = isNegative ? '-' : '';
  return decimals > 0 ? `${sign}₹${formattedInt}.${decPart}` : `${sign}₹${formattedInt}`;
}

/**
 * Formats an amount cleanly: omits .00 when whole rupees, otherwise shows 2 decimals.
 */
export function formatINRCompact(amount: number): string {
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.005;
  return formatINR(amount, isWhole ? 0 : 2);
}

function formatIndianInteger(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

export function maskAgreementNo(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length <= 4) return cleaned;
  return `•••• ${cleaned.slice(-4)}`;
}

export function maskCustomerName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Borrower';
  return trimmed
    .split(/\s+/)
    .map((part) => (part.length <= 2 ? part : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
    .join(' ');
}
