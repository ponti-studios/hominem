/** Mirrors the sync's normalized key; processor prefixes are removed conservatively. */
export function normalizeRulingMerchant(description: string): string {
  return description
    .toLowerCase()
    .trim()
    .replace(/^(?:sq\s*\*|tst\s*\*)\s*/i, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
