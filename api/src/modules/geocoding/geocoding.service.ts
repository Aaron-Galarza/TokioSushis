import { GeocodingUsageModel } from './geocoding-usage.model'

export interface GeocodeResult {
  placeName: string;
  lat: number;
  lng: number;
}

// Cache de proceso: no guarda direcciones en la base de datos.
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FAILURE_CACHE_TTL_MS = 60 * 1000;
const cache = new Map<string, { expiresAt: number; results: GeocodeResult[] }>();
const inFlight = new Map<string, Promise<GeocodeResult[]>>();
const GEOGRAN_RESISTENCIA = { minLat: -27.4915, maxLat: -27.4022, minLng: -59.0526, maxLng: -58.8953 };

// Límite compartido y persistente para todas las instancias del backend.
const DEFAULT_MONTHLY_CAP = 8000;
const monthlyCapSetting = process.env.GOOGLE_GEOCODING_MONTHLY_CAP;
const configuredMonthlyCap = monthlyCapSetting ? Number(monthlyCapSetting) : Number.NaN;
const MONTHLY_CAP = Number.isSafeInteger(configuredMonthlyCap) && configuredMonthlyCap >= 0
  ? configuredMonthlyCap
  : DEFAULT_MONTHLY_CAP;

const getMonthKey = (): string => new Date().toISOString().slice(0, 7);

const consumeMonthlyBudget = async (): Promise<boolean> => {
  if (MONTHLY_CAP === 0) return false;
  const filter = { _id: getMonthKey(), count: { $lt: MONTHLY_CAP } };
  try {
    const usage = await GeocodingUsageModel.findOneAndUpdate(
      filter,
      { $inc: { count: 1 } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: false },
    ).lean();
    return usage !== null;
  } catch (error: any) {
    // Dos primeras solicitudes del mes pueden competir por crear el mismo registro.
    if (error?.code === 11000) {
      try {
        const usage = await GeocodingUsageModel.findOneAndUpdate(
          filter,
          { $inc: { count: 1 } },
          { returnDocument: 'after' },
        ).lean();
        return usage !== null;
      } catch (retryError) {
        console.error('[GOOGLE_GEOCODING] No se pudo validar el presupuesto mensual:', retryError);
        return false;
      }
    }
    // Fail closed: si Mongo no puede validar el límite, no se llama al proveedor pago.
    console.error('[GOOGLE_GEOCODING] No se pudo validar el presupuesto mensual:', error);
    return false;
  }
};

const normalizeQuery = (q: string): string => q
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ');

const requestGoogleGeocode = async (query: string, key: string): Promise<GeocodeResult[]> => {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  if (cached) cache.delete(key);

  const apiKey = process.env.GOOGLE_GEOCODING_KEY;
  if (!apiKey) {
    console.error('[GOOGLE_GEOCODING] Falta GOOGLE_GEOCODING_KEY en el entorno');
    return [];
  }

  if (!await consumeMonthlyBudget()) {
    console.warn('[GOOGLE_GEOCODING] Tope mensual alcanzado o presupuesto no disponible; se omite la consulta');
    return [];
  }

  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', query.trim());
  url.searchParams.set('key', apiKey);
  url.searchParams.set('region', 'ar');
  url.searchParams.set('language', 'es');
  url.searchParams.set('components', 'country:AR');
  // bounds del Gran Resistencia (suroeste,noreste en lat,lng)
  url.searchParams.set('bounds', `${GEOGRAN_RESISTENCIA.minLat},${GEOGRAN_RESISTENCIA.minLng}|${GEOGRAN_RESISTENCIA.maxLat},${GEOGRAN_RESISTENCIA.maxLng}`);

  try {
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data: any = await response.json();

    if (data.status === 'ZERO_RESULTS') {
      cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, results: [] });
      return [];
    }
    if (data.status !== 'OK') {
      console.error('[GOOGLE_GEOCODING] status:', data.status, data.error_message || '');
      cache.set(key, { expiresAt: Date.now() + FAILURE_CACHE_TTL_MS, results: [] });
      return [];
    }

    const results: GeocodeResult[] = (data.results || [])
      .map((r: any) => ({
        placeName: r.formatted_address,
        lat: r.geometry?.location?.lat,
        lng: r.geometry?.location?.lng,
      }))
      .filter((r: GeocodeResult) => typeof r.lat === 'number' && typeof r.lng === 'number' &&
        r.lat >= GEOGRAN_RESISTENCIA.minLat && r.lat <= GEOGRAN_RESISTENCIA.maxLat &&
        r.lng >= GEOGRAN_RESISTENCIA.minLng && r.lng <= GEOGRAN_RESISTENCIA.maxLng);

    cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, results });
    return results;
  } catch (error) {
    console.error('[GOOGLE_GEOCODING] Error de red:', error);
    cache.set(key, { expiresAt: Date.now() + FAILURE_CACHE_TTL_MS, results: [] });
    return [];
  }
};

export const googleGeocode = async (query: string): Promise<GeocodeResult[]> => {
  const key = normalizeQuery(query);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  if (cached) cache.delete(key);

  const pending = inFlight.get(key);
  if (pending) return pending;

  const request = requestGoogleGeocode(query, key);
  inFlight.set(key, request);
  try {
    return await request;
  } finally {
    if (inFlight.get(key) === request) inFlight.delete(key);
  }
};
