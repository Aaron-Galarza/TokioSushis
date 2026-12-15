'use client';

import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css'; 
import { useCartStore } from '@/stores/cart.store';

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || '';

export const AddressMap = () => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const marker = useRef<mapboxgl.Marker | null>(null);
  
  const { deliveryCoordinates, deliveryType, deliveryProvider } = useCartStore();
  const google = deliveryProvider === 'google';

  useEffect(() => {
    // Limpiar mapa cuando cambia a pickup o no hay coordenadas
    if (google || !process.env.NEXT_PUBLIC_MAPBOX_TOKEN || deliveryType === 'pickup' || !deliveryCoordinates) {
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
      marker.current = null;
      return;
    }

    if (!mapContainer.current) return;

    if (!map.current) {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/dark-v11',
        center: [deliveryCoordinates.lng, deliveryCoordinates.lat],
        zoom: 15.5,
        interactive: false,
        attributionControl: false,
      });

      map.current.on('load', () => {
        map.current?.resize();
      });

      const customMarker = document.createElement('div');
      customMarker.className = 'w-5 h-5 bg-primary rounded-full shadow-[0_0_20px_rgba(197,168,111,0.6)] border-[3px] border-black';

      marker.current = new mapboxgl.Marker(customMarker)
        .setLngLat([deliveryCoordinates.lng, deliveryCoordinates.lat])
        .addTo(map.current);

    } else {
      map.current.flyTo({
        center: [deliveryCoordinates.lng, deliveryCoordinates.lat],
        zoom: 15.5,
        speed: 1.2
      });
      marker.current?.setLngLat([deliveryCoordinates.lng, deliveryCoordinates.lat]);
      map.current.resize();
    }
  }, [deliveryCoordinates, deliveryType, google]);

  if (google && deliveryType !== 'pickup' && deliveryCoordinates) {
    const { lat, lng } = deliveryCoordinates;
    return (
      <a className="block mt-4 text-sm text-primary underline" target="_blank" rel="noopener noreferrer"
        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}>
        Ver ubicación en Google Maps
      </a>
    );
  }

  if (!process.env.NEXT_PUBLIC_MAPBOX_TOKEN || deliveryType === 'pickup' || !deliveryCoordinates) {
    return null;
  }

  return (
    <div className="w-full h-[220px] rounded-2xl overflow-hidden border border-white/10 mt-4 shadow-lg animate-in fade-in zoom-in-95 duration-500">
      <div ref={mapContainer} className="w-full h-full" />
    </div>
  );
};