// The main condition of an offer or deal, as far as the stored data says one.
export function mainCondition(requirements: string | null | undefined, countryNames: string[]): string | null {
  const first = (requirements || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  if (first) return first;
  if (countryNames.length === 0) return null;
  const shown = countryNames.slice(0, 3).join(', ');
  const more = countryNames.length - 3;
  return `Only available in ${shown}${more > 0 ? ` and ${more} more ${more === 1 ? 'country' : 'countries'}` : ''}`;
}
