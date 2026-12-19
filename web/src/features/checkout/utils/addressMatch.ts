const normalizeAddress = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

export const searchAddress = (query: string) => query.trim()
  .replace(/(?:[,\s]+(?:resistencia|chaco|argentina))+$/i, '')
  .replace(/^av(?:da)?\.?\s+/i, 'Avenida ')
  .replace(/\s+(?:nro\.?|n[°º]|#)\s*(?=\d)/i, ' ')
  .replace(/\s+al\s+(?=\d)/i, ' ')
  .replace(/,\s*(?=\d)/g, ' ')

const splitNumber = (query: string) =>
  normalizeAddress(query).match(/^(.+?)\s+(\d{1,6}[a-z]?(?:\s+bis)?)$/)

export const requestedHouseNumber = (query: string) =>
  splitNumber(searchAddress(query))?.[2] ?? null

/** Google results retain their own coordinates; Mapbox approximate results need a pin. */
export const needsManualMapSelection = (result: { provider?: string; approximate?: boolean }, mapAvailable: boolean) =>
  mapAvailable && result.provider !== 'google' && result.approximate === true

// A second Mapbox query can find the street when the complete address has no match.
export function mapboxFallbackQuery(query: string): string | null {
  const normalized = searchAddress(query)
  const number = requestedHouseNumber(normalized)
  const street = number ? normalized.replace(/\s+\d{1,6}[a-z]?(?:\s+bis)?$/i, '').trim() : normalized
  const shortened = street.replace(/^avenida\s+/i, '').trim()
  return shortened.length >= 4 && shortened.toLowerCase() !== query.trim().toLowerCase() ? shortened : null
}

// Compatibilidad con respuestas anteriores, incluso con prefijo postal.
const addressPart = (name: string, number: string) =>
  name.split(',').map(part => part.trim()).find(part => splitNumber(part)?.[2] === number)

export const matchesRequestedHouseNumber = (name: string, number: string) =>
  Boolean(addressPart(name, number))

// Solo sugerir una errata en una palabra larga y exigir confirmación del punto.
function nearWord(a: string, b: string) {
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length))
}

const streetWords = (street: string) => normalizeAddress(street).split(' ')
  .filter(word => !/^(av|avda|avenida|calle|de|del|la|el|los|las)$/.test(word))

export function matchAddress<T extends { placeName: string; street?: string; houseNumber?: string }>(
  result: T, query: string, number: string
): T[] {
  const part = addressPart(result.placeName, number)
  if (result.houseNumber ? normalizeAddress(result.houseNumber) !== number : !part) return []
  const street = result.street || splitNumber(part || '')?.[1]
  if (!street) return []
  const wanted = streetWords(splitNumber(query)?.[1] || '')
  const actual = streetWords(street)
  if (!wanted.length) return []
  const missing = wanted.filter(word => !actual.includes(word))
  if (missing.length) {
    if (missing.length !== 1 || !actual.some(word => nearWord(missing[0], word))) return []
    result = { ...result, approximate: true }
  }
  const parts = result.placeName.split(',').map(value => value.trim())
  if (part && parts.indexOf(part) === 1 && /^[A-Z]{3}$/.test(parts[0])) {
    return [{ ...result, placeName: parts.slice(1).join(', ') }]
  }
  return [result]
}

// When no exact match exists, retain Mapbox's relevance order but require map confirmation.
export function mapboxAddressSuggestions<T extends {
  placeName: string; street?: string; houseNumber?: string;
  approximate?: boolean; featureType?: string;
}>(results: T[], query: string, number: string): T[] {
  const candidates = results.flatMap(result => matchAddress(result, query, number))
  const matching = candidates.filter(result => !result.approximate)
  if (matching.length) return matching
  if (candidates.length) return candidates
  return results
    .filter(result => result.featureType === 'address' || result.featureType === 'street')
    .map(result => ({ ...result, approximate: true }))
}

// Cuando Mapbox identifica la calle completa, contrastar el apellido con
// Google sin aceptar homónimos alejados del punto interpolado.
type LocationHint = { street?: string; lat?: number; lng?: number }

export function localStreetQuery(query: string, number: string, hint?: LocationHint) {
  if (!hint?.street || normalizeAddress(hint.street) !== splitNumber(query)?.[1]) return query
  const words = streetWords(hint.street)
  const last = words.at(-1)
  if (words.length < 3 || !last || !/^[a-z]{4,}$/.test(last)) return query
  return last + ' ' + number
}

export function sameBlock(a: LocationHint, b: LocationHint) {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return false
  const meters = Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180))
  return meters <= 50
}

// La confianza global también evalúa localidad y código postal, que el
// cliente suele omitir. Para un domicilio con altura usamos el detalle.
export function isMapboxPoint(properties?: {
  match_code?: { street?: string; address_number?: string }
  coordinates?: { accuracy?: string }
}) {
  const match = properties?.match_code
  return match?.street === 'matched' && match.address_number === 'matched'
    && ['point', 'rooftop'].includes(properties?.coordinates?.accuracy ?? '')
}
