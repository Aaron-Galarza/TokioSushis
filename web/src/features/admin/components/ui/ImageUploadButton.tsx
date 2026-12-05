'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Move, Upload, X } from 'lucide-react';
import { uploadImage } from '@/services/admin.service';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

interface Props {
  onUploaded: (url: string) => void;
  uploading: boolean;
  setUploading: (uploading: boolean) => void;
  disabled?: boolean;
  cropAspect?: number;
}

const CROP_WIDTH = 1200;

export function ImageUploadButton({ onUploaded, uploading, setUploading, disabled = false, cropAspect }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mobileCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef('');
  const [error, setError] = useState('');
  const [cropOpen, setCropOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });

  useEffect(() => {
    return () => { if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current); };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !cropAspect) return;

    const height = Math.round(CROP_WIDTH / cropAspect);
    canvas.width = CROP_WIDTH;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;

    const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * cropAspect) / zoom;
    const cropHeight = cropWidth / cropAspect;
    const x = (image.naturalWidth - cropWidth) * position.x;
    const y = (image.naturalHeight - cropHeight) * position.y;
    context.clearRect(0, 0, CROP_WIDTH, height);
    context.drawImage(image, x, y, cropWidth, cropHeight, 0, 0, CROP_WIDTH, height);

    const mobileCanvas = mobileCanvasRef.current;
    const mobileContext = mobileCanvas?.getContext('2d');
    if (mobileCanvas && mobileContext) {
      const mobileAspect = 0.9;
      const visibleWidth = Math.min(CROP_WIDTH, height * mobileAspect);
      mobileCanvas.width = 180;
      mobileCanvas.height = 200;
      mobileContext.drawImage(canvas, (CROP_WIDTH - visibleWidth) / 2, 0, visibleWidth, height, 0, 0, 180, 200);
    }
  }, [cropOpen, cropAspect, zoom, position]);

  const openCrop = (file: File) => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setZoom(1);
      setPosition({ x: 0.5, y: 0.5 });
      setCropOpen(true);
    };
    image.onerror = () => setError('No se pudo abrir la imagen. Intentá con otro archivo.');
    image.src = objectUrlRef.current;
  };

  const upload = async (file: File) => {
    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const response = await uploadImage(formData);
      const url = response.data?.url;
      if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
        throw new Error('La API no devolvió una URL de imagen válida');
      }
      onUploaded(url);
      setCropOpen(false);
    } catch {
      setError('No se pudo subir la imagen. Intentá nuevamente.');
    } finally {
      setUploading(false);
    }
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('Elegí una imagen JPG, PNG o WEBP.');
      return;
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      setError('La imagen debe pesar menos de 5 MB.');
      return;
    }

    if (cropAspect) openCrop(file);
    else await upload(file);
  };

  const confirmCrop = () => {
    const image = imageRef.current;
    if (!image || !cropAspect) return;
    const height = Math.round(CROP_WIDTH / cropAspect);
    const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * cropAspect) / zoom;
    const cropHeight = cropWidth / cropAspect;
    const sourceX = (image.naturalWidth - cropWidth) * position.x;
    const sourceY = (image.naturalHeight - cropHeight) * position.y;
    const canvas = document.createElement('canvas');
    canvas.width = CROP_WIDTH;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(image, sourceX, sourceY, cropWidth, cropHeight, 0, 0, CROP_WIDTH, height);
    canvas.toBlob(blob => {
      if (!blob) {
        setError('No se pudo preparar la imagen recortada. Intentá nuevamente.');
        return;
      }
      void upload(new File([blob], 'banner.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  };

  const moveCrop = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.buttons !== 1 || !cropAspect || !imageRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const image = imageRef.current;
    const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * cropAspect) / zoom;
    const cropHeight = cropWidth / cropAspect;
    const horizontalRange = image.naturalWidth - cropWidth;
    const verticalRange = image.naturalHeight - cropHeight;
    setPosition(current => ({
      x: horizontalRange ? Math.max(0, Math.min(1, current.x - (event.movementX / rect.width) * cropWidth / horizontalRange)) : 0.5,
      y: verticalRange ? Math.max(0, Math.min(1, current.y - (event.movementY / rect.height) * cropHeight / verticalRange)) : 0.5,
    }));
  };

  return (
    <div className="min-w-0">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        onChange={handleFile}
        className="hidden"
        disabled={uploading || disabled}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading || disabled}
        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-primary/40 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-50"
      >
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
        {uploading ? 'Subiendo imagen...' : 'Elegir imagen del dispositivo'}
      </button>
      <p className="mt-1 text-[11px] text-white/35">JPG, PNG o WEBP · hasta 5 MB</p>
      {error && <p role="alert" className="mt-1 text-xs text-red-400">{error}</p>}
      {cropOpen && cropAspect && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="banner-crop-title">
          <div className="w-full max-w-3xl rounded-2xl border border-white/10 bg-[#161616] p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="banner-crop-title" className="text-lg font-bold text-white">Ajustá la portada</h2>
                <p className="mt-1 text-xs text-white/50">Arrastrá la imagen para elegir el encuadre. También revisá la guía para móvil.</p>
              </div>
              <button type="button" aria-label="Cancelar recorte" onClick={() => setCropOpen(false)} disabled={uploading} className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-40"><X className="h-5 w-5" /></button>
            </div>

            <div className="grid items-start gap-5 md:grid-cols-[1fr_150px]">
              <div>
                <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black" style={{ aspectRatio: `${cropAspect}` }}>
                  <canvas ref={canvasRef} onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={moveCrop} className="h-full w-full touch-none cursor-move object-cover" aria-label="Vista previa del recorte; arrastrá para ajustar" />
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-40">
                    <i className="border-b border-r border-white/60" /><i className="border-b border-r border-white/60" /><i className="border-b border-white/60" />
                    <i className="border-b border-r border-white/60" /><i className="border-b border-r border-white/60" /><i className="border-b border-white/60" />
                    <i className="border-r border-white/60" /><i className="border-r border-white/60" /><i />
                  </div>
                  <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-1 text-[10px] text-white/80"><Move className="h-3 w-3" /> Vista escritorio</span>
                </div>
                <label className="mt-4 block text-xs text-white/60">Zoom <span className="float-right text-white/80">{zoom.toFixed(1)}×</span>
                  <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={event => setZoom(Number(event.target.value))} className="mt-2 w-full accent-[#c5a86f]" />
                </label>
              </div>
              <div className="flex items-center gap-3 md:flex-col md:items-start">
                <div className="w-24 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-black sm:w-28">
                  <div className="relative aspect-[9/10] overflow-hidden">
                    <canvas ref={mobileCanvasRef} className="h-full w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-black/75 to-transparent" />
                  </div>
                </div>
                <p className="text-xs text-white/50"><span className="mb-1 block font-semibold text-white/80">Vista móvil</span>La portada se adapta a una pantalla más angosta.</p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setCropOpen(false)} disabled={uploading} className="rounded-lg border border-white/15 px-4 py-2.5 text-sm text-white/70 hover:bg-white/5 disabled:opacity-40">Cancelar</button>
              <button type="button" onClick={confirmCrop} disabled={uploading} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-black hover:bg-primary/90 disabled:opacity-60">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {uploading ? 'Subiendo...' : 'Recortar y subir'}
              </button>
            </div>
            {error && <p role="alert" className="mt-3 text-right text-xs text-red-400">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
