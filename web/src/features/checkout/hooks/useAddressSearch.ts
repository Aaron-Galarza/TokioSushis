'use client';

import { useState, useEffect } from 'react';
import { PUBLIC_API_URL } from '@/lib/public-api-url';
import { matchesRequestedHouseNumber, requestedHouseNumber } from '../utils/addressMatch';

export interface AddressResult {
  placeName: string;
  /** Opcional: cuando Mapbox no encuentra la dirección, el usuario puede confirmar el texto sin coordenadas */
  lat?: number;
  lng?: number;
}

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const searchCache = new Map<string, { expiresAt: number; results: AddressResult[] }>();

const readSearchCache = (key: string) => {
  const cached = searchCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    searchCache.delete(key);
    return null;
  }
  return cached.results;
};

const writeSearchCache = (key: string, results: AddressResult[]) => {
  if (searchCache.size >= 150) searchCache.delete(searchCache.keys().next().value!);
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results });
};

// 🛟 Fallback con Google Geocoding a través del backend (la key queda en el server).
// Solo se llama cuando Mapbox no encontró nada y la consulta tiene altura,
// para ahorrar la cuota gratuita de Google.
const fetchGoogleGeocode = async (query: string, signal: AbortSignal): Promise<AddressResult[]> => {
  try {
    const url = new URL(`${PUBLIC_API_URL}/geocoding/google`);
    url.searchParams.append('query', query);

    const response = await fetch(url.toString(), { signal });
    if (!response.ok) return [];

    const json = await response.json();
    const data = json?.data ?? [];
    return (Array.isArray(data) ? data : []).map((r: any) => ({
      placeName: r.placeName,
      lat: r.lat,
      lng: r.lng,
    }));
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
    return [];
  }
};

export const useAddressSearch = (query: string) => {
  const [results, setResults] = useState<AddressResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Activamos la búsqueda a partir del cuarto carácter
    if (!query || query.trim().length < 4) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const signal = controller.signal;

    const fetchAddresses = async () => {
      setLoading(true);
      try {
        const trimmedQuery = query.trim();
        const cacheKey = trimmedQuery.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
        const cachedResults = readSearchCache(cacheKey);
        if (cachedResults) {
          setResults(cachedResults);
          return;
        }

        const houseNumber = requestedHouseNumber(trimmedQuery);
        const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
        const storeLng = Number(process.env.NEXT_PUBLIC_STORE_LNG) || -58.9630312;
        const storeLat = Number(process.env.NEXT_PUBLIC_STORE_LAT) || -27.4379852;

        let mappedResults: AddressResult[] = [];
        if (token) {
          const url = new URL('https://api.mapbox.com/search/geocode/v6/forward');
          // Cerramos el número para que Mapbox no lo trate como un prefijo parcial.
          const finalQuery = houseNumber ? `${trimmedQuery} ` : trimmedQuery;
          url.searchParams.append('q', finalQuery);
          url.searchParams.append('access_token', token);
          url.searchParams.append('country', 'ar');
          url.searchParams.append('language', 'es');
          url.searchParams.append('types', 'address,place');
          url.searchParams.append('bbox', '-59.0526,-27.4915,-58.8953,-27.4022');
          url.searchParams.append('proximity', `${storeLng},${storeLat}`);
          url.searchParams.append('limit', '5');
          url.searchParams.append('autocomplete', 'true');

          const response = await fetch(url.toString(), { signal });
          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data.features)) {
              mappedResults = data.features.map((feature: any) => {
                const props = feature.properties;
                return {
                  placeName: props.full_address || `${props.name}${props.place_formatted ? ', ' + props.place_formatted : ''}`,
                  lng: feature.geometry.coordinates[0],
                  lat: feature.geometry.coordinates[1],
                };
              }).filter((result: AddressResult) => typeof result.lat === 'number' && typeof result.lng === 'number');
            }
          } else {
            console.warn('[ADDRESS_SEARCH] Mapbox respondió con error:', response.status);
          }
        }

        let finalResults = mappedResults;
        if (houseNumber) {
          // Google se consulta solo cuando Mapbox no pudo validar la altura exacta.
          const exactMapboxResults = mappedResults.filter(result => matchesRequestedHouseNumber(result.placeName, houseNumber));
          if (exactMapboxResults.length > 0) {
            finalResults = exactMapboxResults;
          } else {
            const googleResults = await fetchGoogleGeocode(trimmedQuery, signal);
            finalResults = googleResults.filter(result => matchesRequestedHouseNumber(result.placeName, houseNumber));
          }
        }

        if (signal.aborted) return;
        writeSearchCache(cacheKey, finalResults);
        setResults(finalResults);
      } catch (error: any) {
        if (error.name === 'AbortError') return;
        console.error('Error fetching addresses:', error);
        setResults([]);
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    };

    // Debounce para limitar consultas repetidas mientras se escribe.
    const timeoutId = setTimeout(() => {
      fetchAddresses();
    }, 500);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query]);

  return { results, loading };
};
