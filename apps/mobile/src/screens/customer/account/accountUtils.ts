/**
 * Avatar initials for the account hero: first letter of the first two words of a
 * name (or the phone number, or "Z"). Devanagari names degrade to "Z" by design —
 * the regex keeps only ASCII, and an empty result falls back to the brand letter.
 */
export function initialsFor(fullName: string | null, phone: string | null): string {
  return (
    (fullName ?? phone ?? 'Z')
      .replace(/[^a-zA-Z ]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join('') || 'Z'
  );
}
