'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { fetchAdminOrders, updateOrderStatus as apiUpdateStatus, deleteOrder as apiDeleteOrder } from '@/services/admin.service';
import type { AdminRange } from '@/services/admin.service';

// 🔥 Sumamos 'delivered' a los filtros válidos del Frontend
export type SF = 'pending' | 'in-preparation' | 'completed' | 'delivered' | 'cancelled';

export function useAdminOrders() {
  const [orders, setOrders] = useState<any[]>([]);
  const [sFilter, setSFilter] = useState<SF>('pending');
  const [tRange, setTRange]   = useState<AdminRange>('hoy'); // 📅 Filtro temporal activo
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const seq = useRef(0);
  const [stale, setStale] = useState(false);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    try { const data = await fetchAdminOrders(tRange); if (id === seq.current) { setOrders(data); setStale(false); } } catch { if (id === seq.current) setStale(true); }
  }, [tRange]);

  useEffect(() => {
    setOrders([]);
    reload();
    const events = new EventSource('/api/admin-events');
    events.onmessage = () => void reload();
    events.onerror = () => { setStale(true); };
    pollRef.current = setInterval(() => { if (events.readyState !== EventSource.OPEN) void reload(); }, 15000);
    return () => { ++seq.current; events.close(); if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [reload]);

  // 📊 Contadores limpios 1:1 mapeados con la DB
  const oCounts = useMemo(() => ({
    pending:          orders.filter(o => o.status === 'pending').length,
    'in-preparation': orders.filter(o => o.status === 'in-preparation').length,
    completed:        orders.filter(o => o.status === 'ready').length, // 📦 Solo listos/terminados
    delivered:        orders.filter(o => o.status === 'delivered').length, // 🏁 Entregados
    cancelled:        orders.filter(o => o.status === 'cancelled').length,
  }), [orders]);

  // 🎯 Filtro estricto sin mezclas raras
  const filteredOrders = useMemo(() => orders.filter(o => {
    if (sFilter === 'completed') return o.status === 'ready';
    return o.status === sFilter;
  }), [orders, sFilter]);

  const updateStatus = useCallback(async (id: string, status: string, restock?: boolean) => {
    await apiUpdateStatus(id, status, undefined, restock);
    reload();
  }, [reload]);

  const removeOrder = useCallback(async (id: string, restock?: boolean) => {
    await apiDeleteOrder(id, restock);
    reload();
  }, [reload]);

  return { 
    orders, 
    sFilter, 
    setSFilter, 
    tRange, 
    setTRange, 
    expandedId, 
    setExpandedId, 
    oCounts, 
    stale, filteredOrders, 
    updateStatus, 
    removeOrder, 
    reload 
  };
}