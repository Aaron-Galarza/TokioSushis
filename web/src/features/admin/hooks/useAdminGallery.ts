'use client';

import { useState, useCallback, useRef } from 'react';
import { fetchGallery, uploadImage, deleteGalleryImage } from '@/services/admin.service';

interface GImg { id: string; name: string; url: string; createdAt: string; bytes: number; }

export function useAdminGallery() {
  const [images, setImages] = useState<GImg[]>([]);
  const [uploading, setUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const sequence = useRef(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async (after?: string) => {
    const id = ++sequence.current;
    setLoading(true);
    try {
      const page = await fetchGallery(after);
      if (id !== sequence.current) return;
      setImages(previous => after ? [...previous, ...page.data.filter((img: GImg) => !previous.some(p => p.id === img.id))] : page.data);
      setCursor(page.nextCursor);
      setFailed(false);
    } catch { if (id === sequence.current) setFailed(true); }
    finally { if (id === sequence.current) setLoading(false); }
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      await uploadImage(fd);
      await reload();
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async (id: string) => {
    if (!confirm('¿Eliminar?')) return;
    await deleteGalleryImage(id);
    await reload(); // recarga desde el servidor en vez de filtrar localmente
  };

  const copyUrl = async (id: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return { cursor, loading, failed, images, uploading, copiedId, fileRef, reload, handleUpload, remove, copyUrl };
}