'use client';
import { useState, useRef, useEffect } from 'react';
import { MapPin, Loader2, Search, X, Map } from 'lucide-react';
import { recordAddressEvent, useAddressSearch, AddressResult } from '@/features/checkout/hooks/useAddressSearch';
import { needsManualMapSelection, requestedHouseNumber } from '@/features/checkout/utils/addressMatch';
import { MapPicker } from './MapPicker';

interface Props {
  value: string;
  onChange: (result: AddressResult) => void;
  onClear: () => void;
  placeholder?: string;
}

// Componente controlado: no toca el cartStore directamente.
// Puede usarse desde checkout (pasándole el store) o desde el admin (pasándole estado local).
export const AddressAutocomplete = ({
  value,
  onChange,
  onClear,
  placeholder = "Ingresá tu calle y altura (ej: Av. Sarmiento 2500)",
}: Props) => {
  const [inputValue, setInputValue]   = useState(value || '');
  const [isOpen, setIsOpen]           = useState(false);
  const [isSelected, setIsSelected]   = useState(!!value);
  const [mapPoint, setMapPoint] = useState<Pick<AddressResult, "lat" | "lng"> | null>(null);
  const editingSelection = useRef(false);
  const dropdownRef                   = useRef<HTMLDivElement>(null);

  const [retry, setRetry] = useState<{ hint?: AddressResult } | null>(null);
  const [selection, setSelection] = useState<{ query: string; result: AddressResult } | null>(null);
  const query = selection?.query ?? inputValue;
  const { results, loading } = useAddressSearch(isSelected ? '' : inputValue, retry);
  const houseNumber = requestedHouseNumber(query);
  const openMap = () => {
    const hint = selection?.result.provider === 'mapbox' ? selection.result : retry?.hint ?? results[0];
    setMapPoint(hint?.provider === 'mapbox' ? hint : {});
  };

  const handleRetry = () => {
    const hint = selection?.result ?? (results.length === 1 ? results[0] : undefined);
    setRetry({ hint });
    if (isSelected) {
      editingSelection.current = true;
      setInputValue(query);
      setSelection(null);
      setIsSelected(false);
      onClear();
    }
    setIsOpen(true);
  };

  // Sincronizar si el padre limpia el valor
  useEffect(() => {
    if (!value) {
      if (!editingSelection.current) {
        setInputValue('');
        setSelection(null);
        setRetry(null);
      }
      setIsSelected(false);
    }
    editingSelection.current = false;
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRetry(null);
    setSelection(null);
    setInputValue(e.target.value);
    setIsOpen(true);
    if (isSelected) {
      editingSelection.current = true;
      setIsSelected(false);
      onClear();
    }
  };

  const handleSelect = (result: AddressResult) => {
    setSelection({ query, result });
    setInputValue(result.placeName);
    setIsSelected(true);
    setIsOpen(false);
    onChange(result);
  };

  // Conservar el texto original y descartar cualquier cálculo anterior.
  const handleUseRawText = () => {
    const raw = query.trim();
    if (!raw) return;
    recordAddressEvent('manual');
    handleSelect({ placeName: raw });
  };

  const handleClear = () => {
    setRetry(null);
    setSelection(null);
    setInputValue('');
    setIsSelected(false);
    onClear();
  };

  const handleMapSelect = (lat: number, lng: number, placeName: string) => {
    recordAddressEvent('pin');
    handleSelect({ placeName, lat, lng, provider: 'mapbox' });
  };

  const actions = (
    <div className="flex flex-col gap-1 p-2 text-sm">
      {!retry && !loading && (
        <button type="button" onClick={handleRetry} disabled={loading}
          className="w-full min-h-14 rounded-xl border border-primary/50 bg-primary/15 px-4 py-3 text-center text-sm font-bold text-primary transition-colors hover:bg-primary/25 disabled:opacity-50">
          {selection || results.length > 0 ? '¿No es tu dirección?' : '¿No encontraste tu dirección?'}
          <span className="mt-1 block text-xs font-semibold">Tocá acá para buscar en Google Maps</span>
        </button>
      )}
      {process.env.NEXT_PUBLIC_MAPBOX_TOKEN && (
        <button type="button" onClick={openMap}
          className="flex items-center justify-center gap-2 min-h-11 px-3 rounded-xl bg-primary text-black font-semibold">
          <Map className="w-4 h-4" /> Elegir el punto exacto en el mapa
        </button>
      )}
      <button type="button" onClick={handleUseRawText}
        className="min-h-11 px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-semibold">
        Usar esta dirección de todos modos
        <span className="block text-xs font-normal">Sin ubicación · Envío a coordinar</span>
      </button>
    </div>
  );

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <div className="relative">
        <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-white/50">
          {loading
            ? <Loader2 className="w-5 h-5 animate-spin text-primary" />
            : <Search className="w-5 h-5" />}
        </div>
        <input
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          className="w-full bg-zinc-900/80 border border-white/10 rounded-xl py-3.5 pl-10 pr-20 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all shadow-sm"
        />
        <div className="absolute inset-y-0 right-3 flex items-center gap-2">
          {process.env.NEXT_PUBLIC_MAPBOX_TOKEN && <button
            type="button" onClick={openMap}
            className="text-white/40 hover:text-primary transition-colors p-1"
            title="Seleccionar desde el mapa"
          >
            <Map className="w-4 h-4" />
          </button>}
          {inputValue && (
            <button
              type="button" onClick={handleClear}
              className="text-white/40 hover:text-white/90 transition-colors p-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {isOpen && isSelected && selection && actions}
      {isOpen && inputValue.trim().length >= 4 && !isSelected && (
        <div className="absolute z-50 w-full mt-2 bg-zinc-900 border border-white/10 rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.5)] max-h-[65dvh] overflow-y-auto">
          {loading ? (
            <div className="p-4 text-center text-xs text-white/50 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> {retry ? 'Buscando en Google Maps…' : 'Buscando direcciones…'}
            </div>
          ) : results.length > 0 ? (
            <ul className="max-h-60 overflow-y-auto">
              {results.map((result, index) => {
                const parts       = result.placeName.split(',');
                const mainText    = parts[0];
                const secondaryText = parts.slice(1).join(',').trim();
                return (
                  <li key={`${result.lat}-${result.lng}-${index}`}>
                    <button
                      type="button"
                      onClick={() => needsManualMapSelection(result, !!process.env.NEXT_PUBLIC_MAPBOX_TOKEN)
                        ? setMapPoint(result) : handleSelect(result)}
                      className="w-full text-left px-4 py-3 min-h-[48px] hover:bg-white/5 transition-colors flex items-center gap-3 border-b border-white/5 last:border-0 group"
                    >
                      <MapPin className="w-4 h-4 text-primary shrink-0 group-hover:scale-110 transition-transform" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-semibold text-white/90 truncate">{mainText}</span>
                        {result.provider === 'google' && (
                          <span translate="no" className="text-xs text-white/80">Google Maps</span>
                        )}
                        {result.estimated && !result.approximate && (
                          <span className="text-xs text-primary">Altura estimada · Revisá el punto en el mapa</span>
                        )}
                        {result.approximate && (
                          <span className="text-xs text-primary">{result.provider === 'google' ? 'Ubicación aproximada · Revisá la dirección' : 'Ubicación aproximada · Marcá el punto exacto'}</span>
                        )}
                        {secondaryText && (
                          <span className="text-xs text-white/50 truncate">{secondaryText}</span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div role="status" className="px-4 pt-4 text-center text-sm text-white/70">
              {retry ? 'Google Maps no pudo confirmar la dirección. Marcá el punto en el mapa.'
                : houseNumber ? 'No encontramos esa altura. Probá otra vez con Google Maps.'
                : 'Ingresá la calle y la altura para buscar tu dirección.'}
            </div>
          )}
          {actions}
        </div>
      )}

      <MapPicker
        isOpen={Boolean(mapPoint)}
        initialLat={mapPoint?.lat}
        initialLng={mapPoint?.lng}
        onClose={() => setMapPoint(null)}
        onSelectCoordinates={handleMapSelect}
      />
    </div>
  );
};
