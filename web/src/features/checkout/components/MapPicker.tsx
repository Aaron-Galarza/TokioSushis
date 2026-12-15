'use client';

import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { X } from 'lucide-react';

interface MapPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCoordinates: (lat: number, lng: number, placeName: string) => void;
  initialLat?: number;
  initialLng?: number;
}

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || '';

export const MapPicker = ({
  isOpen,
  onClose,
  onSelectCoordinates,
  initialLat = -27.4559739,
  initialLng = -59.0020127,
}: MapPickerProps) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const marker = useRef<mapboxgl.Marker | null>(null);
  const lookup = useRef<AbortController | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [loadingAddress, setLoadingAddress] = useState(false);
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!isOpen || !mapContainer.current) return;

    if (!map.current) {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/dark-v11',
        center: [initialLng, initialLat],
        zoom: 14,
        attributionControl: false,
      });

      map.current.on('load', () => {
        map.current?.resize();
      });

      // Marcador inicial
      const initialMarker = document.createElement('div');
      initialMarker.className = 'w-5 h-5 bg-primary rounded-full shadow-[0_0_20px_rgba(197,168,111,0.6)] border-[3px] border-black cursor-pointer';

      marker.current = new mapboxgl.Marker(initialMarker)
        .setLngLat([initialLng, initialLat])
        .addTo(map.current);

      // El centro inicial no es una dirección confirmada.
      setSelectedCoords(null);

      // Click en el mapa para mover marcador
      map.current.on('click', (e) => {
        lookup.current?.abort();
        lookup.current = null;
        setLoadingAddress(false);
        setAddress(null);
        const { lng, lat } = e.lngLat;
        marker.current?.setLngLat([lng, lat]);
        setSelectedCoords({ lat, lng });
      });
    }

    return () => {
      lookup.current?.abort();
      lookup.current = null;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [isOpen, initialLat, initialLng]);

  const close = () => {
    lookup.current?.abort();
    lookup.current = null;
    setAddress(null);
    setLoadingAddress(false);
    setSelectedCoords(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (!selectedCoords || lookup.current) return;
    const { lat, lng } = selectedCoords;
    if (address !== null) {
      const streetAddress = address.trim();
      if (!streetAddress) return;
      onSelectCoordinates(lat, lng, `${streetAddress} (${lat.toFixed(6)}, ${lng.toFixed(6)})`);
      close();
      return;
    }

    const controller = new AbortController();
    lookup.current = controller;
    setLoadingAddress(true);

    try {
      const url = new URL('https://api.mapbox.com/search/geocode/v6/reverse');
      url.search = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lng),
        access_token: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '',
        language: 'es',
        country: 'ar',
        types: 'address',
      }).toString();
      const response = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!response.ok) throw new Error('No se pudo consultar la dirección');
      const data = await response.json();
      const result = data.features?.[0]?.properties;
      if (!controller.signal.aborted) {
        setAddress(result?.name
          ? result.full_address || [result.name, result.place_formatted].filter(Boolean).join(', ')
          : '');
      }
    } catch {
      if (!controller.signal.aborted) setAddress('');
    } finally {
      if (lookup.current === controller) {
        lookup.current = null;
        setLoadingAddress(false);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-2xl h-[min(600px,90dvh)] overflow-y-auto flex flex-col border border-white/10">
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="text-lg font-semibold text-white">Seleccioná tu dirección en el mapa</h2>
          <button type="button"
            onClick={close}
            className="text-white/50 hover:text-white/90 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-32 relative">
          <div ref={mapContainer} className="w-full h-full rounded-lg" />
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center text-white/70 text-sm">
              Hacé click en el mapa para marcar tu dirección
            </div>
          </div>
        </div>

        {address !== null && (
          <label className="grid gap-1.5 px-4 py-3 text-sm text-white">
            Confirmá la calle y la altura del punto marcado
            <input
              value={address}
              onChange={event => setAddress(event.target.value)}
              placeholder="Ej. Av. Sarmiento 2500, Resistencia"
              className="w-full rounded-lg border border-white/20 bg-zinc-950 p-2"
            />
            <span className="text-xs text-white/60">Revisá la dirección y corregila si hace falta.</span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3 p-4 border-t border-white/10 bg-zinc-800/50">
          {selectedCoords && (
            <div className="flex-1 text-xs text-white/60">
              Coordenadas: {selectedCoords.lat.toFixed(4)}, {selectedCoords.lng.toFixed(4)}
            </div>
          )}
          <button type="button"
            onClick={close}
            className="px-4 py-2 rounded-lg border border-white/20 text-white/80 hover:bg-white/5 transition-colors text-sm font-medium"
          >
            Cancelar
          </button>
          <button type="button"
            onClick={handleConfirm}
            disabled={!selectedCoords || loadingAddress || (address !== null && !address.trim())}
            className="px-4 py-2 rounded-lg bg-primary text-black hover:bg-primary/90 transition-colors text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loadingAddress ? 'Buscando dirección…' : address === null ? 'Buscar dirección' : 'Confirmar dirección'}
          </button>
        </div>
      </div>
    </div>
  );
};
