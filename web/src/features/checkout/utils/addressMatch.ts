const normalizeAddress = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

/** Returns only a house number at the end of a complete-looking address query. */
export const requestedHouseNumber = (query: string): string | null => {
  const match = query.trim().match(/(?:^|\s)(\d{2,}[a-z]?(?:\s+bis)?)$/i)
  return match?.[1]?.toLowerCase() ?? null
}

/** Avoids presenting street-only or wrong-number results for a numbered query. */
export const matchesRequestedHouseNumber = (placeName: string, houseNumber: string): boolean => {
  const firstAddressPart = normalizeAddress(placeName.split(',')[0] ?? '')
  const escaped = houseNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(firstAddressPart)
}
