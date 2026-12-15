'use client';

import { useState, useEffect } from 'react';
import { PUBLIC_API_URL } from '@/lib/public-api-url';
import { isMapboxPoint, localStreetQuery, sameBlock, matchAddress, mapboxAddressSuggestions, mapboxFallbackQuery, requestedHouseNumber, searchAddress } from '../utils/addressMatch';

export interface AddressResult {
  placeName: string;
  street?: string;
  houseNumber?: string;
  provider?: 'google' | 'mapbox';
  approximate?: boolean;
  estimated?: boolean;
  featureType?: string;
  lat?: number;
  lng?: number;
}

async function fetchJson(url: URL, signal: AbortSignal, timeout: number) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

const fetchGoogleGeocode = async (query: string, signal: AbortSignal): Promise<AddressResult[]> => {
  const url = new URL(`${PUBLIC_API_URL}/geocoding/google`, window.location.origin);
  url.searchParams.set('query', query);
  const data = (await fetchJson(url, signal, 6500))?.data;
  return Array.isArray(data) ? data.filter((r: AddressResult) =>
    typeof r?.placeName === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lng)).map((r: AddressResult) => ({ ...r, provider: 'google' })) : [];
};

// Contadores de diagnóstico de esta pestaña, sin consultas ni coordenadas.
export function recordAddressEvent(event: 'google' | 'mapbox' | 'missing' | 'pin' | 'manual') {
  try {
    const key = 'address.search.' + event;
    sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key)) + 1));
  } catch { /* El almacenamiento privado puede estar deshabilitado. */ }
}

export const useAddressSearch = (query: string, retry: { hint?: AddressResult } | null) => {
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
      try {
        const trimmedQuery = requestedHouseNumber(query) ? searchAddress(query) : query.trim();
        const houseNumber = requestedHouseNumber(trimmedQuery);
        const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
        const storeLng = Number(process.env.NEXT_PUBLIC_STORE_LNG) || -58.9630312;
        const storeLat = Number(process.env.NEXT_PUBLIC_STORE_LAT) || -27.4379852;

        let mappedResults: AddressResult[] = [];
        if (token && !retry) {
          const url = new URL('https://api.mapbox.com/search/geocode/v6/forward');
          // Cerramos el número para que Mapbox no lo trate como un prefijo parcial.
          const finalQuery = houseNumber ? `${trimmedQuery} ` : trimmedQuery;
          url.searchParams.append('q', finalQuery);
          url.searchParams.append('access_token', token);
          url.searchParams.append('country', 'ar');
          url.searchParams.append('language', 'es');
          url.searchParams.append('types', 'address,street,place');
          url.searchParams.append('bbox', '-59.0526,-27.4915,-58.8953,-27.4022');
          url.searchParams.append('proximity', `${storeLng},${storeLat}`);
          url.searchParams.append('limit', '5');
          url.searchParams.append('autocomplete', 'true');

          const mapFeatures = (data: any, fallback = false): AddressResult[] => {
            if (!Array.isArray(data?.features)) return [];
            return data.features.map((feature: any) => {
              const props = feature?.properties;
              const address = props?.context?.address;
              return {
                provider: 'mapbox',
                featureType: props?.feature_type,
                placeName: props?.full_address || props?.name,
                street: address?.street_name || props?.context?.street?.name,
                houseNumber: address?.address_number,
                estimated: !isMapboxPoint(props),
                approximate: fallback || !houseNumber || props?.match_code?.street === 'unmatched'
                  || props?.match_code?.address_number === 'unmatched',
                lng: feature?.geometry?.coordinates?.[0],
                lat: feature?.geometry?.coordinates?.[1],
              };
            }).filter((r: AddressResult) => typeof r.placeName === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lng));
          };
          const data = await fetchJson(url, signal, 3500);
          mappedResults = mapFeatures(data);
          const usefulResults = houseNumber
            ? mapboxAddressSuggestions(mappedResults, trimmedQuery, houseNumber)
            : mappedResults.filter(result => result.featureType === 'address' || result.featureType === 'street');
          const fallbackQuery = mapboxFallbackQuery(trimmedQuery);
          if (!signal.aborted && usefulResults.length === 0 && fallbackQuery) {
            url.searchParams.set('q', fallbackQuery);
            const fallbackData = await fetchJson(url, signal, 3500);
            mappedResults = mapFeatures(fallbackData, true);
          }
        }

        if (signal.aborted) return;
        let finalResults = mappedResults;
        if (houseNumber) {
          if (retry) {
            const hint = retry.hint;
            const lookup = localStreetQuery(trimmedQuery, houseNumber, hint);
            const google = await fetchGoogleGeocode(lookup, signal);
            finalResults = google.flatMap(r => matchAddress(r, lookup, houseNumber))
              .filter(r => lookup === trimmedQuery || (hint && sameBlock(hint, r)));
          } else {
            finalResults = mapboxAddressSuggestions(mappedResults, trimmedQuery, houseNumber);
          }
        }

        if (signal.aborted) return;
        if (houseNumber) {
          recordAddressEvent(finalResults.length ? (finalResults[0].provider === 'google' ? 'google' : 'mapbox') : 'missing');
        }
        setResults(finalResults);
      } catch (error: any) {
        if (signal.aborted || error.name === 'AbortError') return;
        console.warn('No se pudo buscar la dirección');
        setResults([]);
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    };

    // Debounce para limitar consultas repetidas mientras se escribe.
    setResults([]);
    setLoading(true);
    const timeoutId = setTimeout(() => {
      fetchAddresses();
    }, retry ? 0 : 500);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, retry]);

  return { results, loading };
};
