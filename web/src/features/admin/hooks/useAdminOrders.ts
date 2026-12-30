'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchAdminOrders, updateOrderStatus as apiUpdateStatus, assignPendingDeliveryCost as apiAssignPendingDeliveryCost, deleteOrder as apiDeleteOrder } from '@/services/admin.service';
import type { AdminRange } from '@/services/admin.service';

// 🔥 Sumamos 'delivered' a los filtros válidos del Frontend
export type SF = 'pending' | 'in-preparation' | 'completed' | 'delivered' | 'cancelled';

export function useAdminOrders(allStatuses = false) {
  const [orders, setOrders] = useState<any[]>([]);
  const [sFilter, setSFilter] = useState<SF>('pending');
  const [tRange, setTRange]   = useState<AdminRange>('hoy'); // 📅 Filtro temporal activo
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const seq = useRef(0);
  const [stale, setStale] = useState(false);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    try { const data = await fetchAdminOrders(tRange, page, allStatuses ? undefined : sFilter === "completed" ? "ready" : sFilter); if (id === seq.current) { setOrders(data.data); setCounts(data.counts); setHasMore(data.hasMore); setStale(false); } } catch { if (id === seq.current) setStale(true); }
  }, [tRange, page, sFilter, allStatuses]);

  useEffect(() => {
    setOrders([]);
    reload();
    const events = new EventSource('/api/admin-events');
    events.onmessage = () => void reload();
    events.onerror = () => { setStale(true); };
    pollRef.current = setInterval(() => { if (events.readyState !== EventSource.OPEN) void reload(); }, 15000);
    return () => { ++seq.current; events.close(); if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [reload]);

  const oCounts = { pending: counts.pending ?? 0, completed: counts.ready ?? 0, delivered: counts.delivered ?? 0,
    cancelled: counts.cancelled ?? 0, 'in-preparation': counts['in-preparation'] ?? 0 };
  const filteredOrders = orders;

  const updateStatus = useCallback(async (id: string, status: string, restock?: boolean, cancellationReason?: string) => {
    const response = await apiUpdateStatus(id, status, undefined, restock, cancellationReason);
    void reload();
    return response.data.data;
  }, [reload]);

  const assignDeliveryCost = useCallback(async (order: any, cost: number) => {
    const response = await apiAssignPendingDeliveryCost(order._id, cost, order.__v ?? 0);
    void reload();
    return response.data.data;
  }, [reload]);

  const removeOrder = useCallback(async (id: string, restock?: boolean) => {
    await apiDeleteOrder(id, restock);
    reload();
  }, [reload]);

  return {
    orders,
    sFilter,
    setSFilter: (filter: SF) => { setPage(1); setSFilter(filter); },
    tRange,
    setTRange: (range: AdminRange) => { setPage(1); setTRange(range); },
    page, setPage, hasMore,
    expandedId,
    setExpandedId,
    oCounts,
    stale, filteredOrders,
    updateStatus,
    assignDeliveryCost,
    removeOrder,
    reload
  };
}
