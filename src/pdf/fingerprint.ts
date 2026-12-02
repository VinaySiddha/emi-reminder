/**
 * Normalizes a table column header label for stable fingerprinting across PDFs.
 */
export function normalizeHeaderLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Computes a deterministic FNV-1a 32-bit hex hash of normalized header labels.
 */
export function computeHeaderFingerprint(headers: string[]): string {
  const normalized = headers.map(normalizeHeaderLabel).filter((h) => h.length > 0).join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
