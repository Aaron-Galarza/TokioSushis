'use client';

import { Clock, User, Phone, MapPin, Banknote, CreditCard, Landmark, Bike, Printer, ChevronDown, ChevronUp, Trash2, Pencil } from 'lucide-react';
import { useState } from 'react';
import { generateComandaHTML } from '../utils/generateComandaHTML';
import { formatWhatsAppLink } from '../utils/whatsappMessage';
import { formatOrderNumber } from '@/lib/format';
import { ORDER_STATUS, STATUS_TRANSITIONS, type OrderStatusKey } from '@/constants/orderStatus';
import { OrderExpandedDetail } from './OrderExpandedDetail';

interface ORProps {
  order: any;
  expanded: boolean;
  onToggle: () => void;
  onStatus: (id: string, s: string) => void;
  onDelete: (id: string) => Promise<void>;
  onEdit?: () => void;
  onAssignDeliveryCost: (order: any, cost: number) => Promise<void>;
}

export function OrderRow({ order, expanded, onToggle, onStatus, onDelete, onEdit, onAssignDeliveryCost }: ORProps) {
  const [quickDeliveryEdit, setQuickDeliveryEdit] = useState(false);
  const [deliveryCostInput, setDeliveryCostInput] = useState('');
  const [savingDeliveryCost, setSavingDeliveryCost] = useState(false);
  const [deliveryCostError, setDeliveryCostError] = useState('');
  const status = ORDER_STATUS[order.status as OrderStatusKey] ?? ORDER_STATUS.pending;
  const transition = STATUS_TRANSITIONS[order.status as OrderStatusKey];
  const num = formatOrderNumber(order);
  const isDelivery = order.deliveryType === 'delivery';

  const handleDelete = () => {
    const ok = window.confirm(
      '¿Anular este pedido? Se revertirá por completo de la página.'
    );
    if (ok) onDelete(order._id);
  };

  const handlePrint = () => {
    const htmlContent = generateComandaHTML(order);
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) { doc.open(); doc.write(htmlContent); doc.close(); }
    setTimeout(() => document.body.removeChild(iframe), 2000);
  };

  return (
    <div className="bg-[#1A1A1A] rounded-xl border border-[#2A2A2A] overflow-hidden mb-3 last:mb-0">
      {/* ── Header ── */}
      <div className="flex items-start gap-3 p-4">
        <div className={`w-2 h-2 rounded-full mt-2 shrink-0 ${status.dot}`} />

        <button className="flex-1 text-left min-w-0" onClick={onToggle}>
          <div className="flex justify-between items-start gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <User className="w-4 h-4 text-primary shrink-0" />
                <span className="text-white text-sm font-semibold">{order.customer?.name}</span>
                <span className="text-white/30 text-xs">#{num}</span>
                {order.customer?.phone && (
                  <a
                    href={formatWhatsAppLink(order.customer.phone, order)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => {
                      e.stopPropagation();
                      if (e.currentTarget.getAttribute('href') === '#') {
                        e.preventDefault();
                        alert('El teléfono está incompleto o no se puede interpretar. Revisá el código de área y de país antes de abrir WhatsApp.');
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 px-1.5 py-0.5 rounded transition-all duration-200 active:scale-95 group font-medium"
                  >
                    <Phone className="w-2.5 h-2.5 text-emerald-400 fill-emerald-400 transition-transform group-hover:scale-110" />
                    <span className="hover:underline">{order.customer.phone}</span>
                  </a>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-white/40 text-xs">
                <Clock className="w-3 h-3 shrink-0" />
                {new Date(order.createdAt).toLocaleDateString('es-AR')} — {new Date(order.createdAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <span className="text-primary font-bold text-lg leading-none">${order.total?.toLocaleString('es-AR')}</span>
              {isDelivery && <span className={`text-[10px] font-medium ${order.deliveryPending ? 'text-amber-300' : 'text-white/35'}`}>
                Envío: {order.deliveryPending ? 'pendiente' : `$${(order.deliveryCost ?? 0).toLocaleString('es-AR')}`}
              </span>}
              <div className="flex items-center gap-1">
                {isDelivery ? <Bike className="w-3.5 h-3.5 text-blue-400" /> : <MapPin className="w-3.5 h-3.5 text-green-400" />}
                <span className="text-xs text-white/40">{isDelivery ? 'Delivery' : 'Retiro'}</span>
              </div>
              <div className="flex items-center gap-1">
                {order.paymentMethod === 'cash' ? <Banknote className="w-3.5 h-3.5 text-emerald-400" />
                  : order.paymentMethod === 'transferencia' ? <Landmark className="w-3.5 h-3.5 text-purple-400" />
                  : <CreditCard className="w-3.5 h-3.5 text-blue-400" />}
                <span className="text-xs text-white/40">
                  {order.paymentMethod === 'cash' ? 'Efectivo'
                    : order.paymentMethod === 'debito' ? 'Débito'
                    : order.paymentMethod === 'transferencia' ? 'Transferencia'
                    : 'Crédito'}
                </span>
              </div>
            </div>
          </div>
        </button>

        <div className="flex flex-col gap-2 shrink-0">
          {isDelivery && order.deliveryPending && (order.status === 'pending' || order.status === 'in-preparation') && (
            <button type="button" onClick={event => {
              event.stopPropagation();
              setQuickDeliveryEdit(value => !value);
              setDeliveryCostError('');
            }} className={`p-2 rounded-lg border transition-all ${quickDeliveryEdit ? 'border-amber-400/40 bg-amber-500/15 text-amber-300' : 'border-amber-500/20 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'}`}
              title="Asignar costo de envío" aria-label="Asignar costo de envío">
              <Pencil className="w-4 h-4" />
            </button>
          )}
          <button onClick={e => { e.stopPropagation(); handlePrint(); }} className="p-2 rounded-lg bg-[#2A2A2A] hover:bg-primary/20 hover:text-primary text-white/30 transition-all" title="Imprimir comanda">
            <Printer className="w-4 h-4" />
          </button>
          <button onClick={e => { e.stopPropagation(); handleDelete(); }} className="p-2 rounded-lg bg-[#2A2A2A] hover:bg-red-500/20 hover:text-red-400 text-white/30 transition-all" title="Anular pedido">
            <Trash2 className="w-4 h-4" />
          </button>
          <button onClick={e => { e.stopPropagation(); onToggle(); }} className="p-2 rounded-lg bg-[#2A2A2A] hover:bg-white/10 text-white/30 transition-all">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {quickDeliveryEdit && order.deliveryPending && (
        <form className="mx-4 mb-3 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3" onSubmit={async event => {
          event.preventDefault();
          const amount = Number(deliveryCostInput);
          if (!Number.isFinite(amount) || amount < 0 || savingDeliveryCost) return;
          if (!window.confirm(`Asignar $${amount.toLocaleString('es-AR')} de envío y actualizar el total? Si el cliente ya abonó, verificá el importe con él antes de confirmar. No se iniciará ningún cobro.`)) return;
          setSavingDeliveryCost(true);
          setDeliveryCostError('');
          try {
            await onAssignDeliveryCost(order, amount);
            setQuickDeliveryEdit(false);
            setDeliveryCostInput('');
          } catch {
            setDeliveryCostError('No se pudo guardar. El pedido pudo cambiar o ya tener el envío asignado; actualizá e intentá de nuevo.');
          } finally { setSavingDeliveryCost(false); }
        }}>
          <label htmlFor={`quick-delivery-cost-${order._id}`} className="mb-2 block text-xs font-medium text-amber-200">Costo de envío ($)</label>
          <div className="flex items-center gap-2">
            <input id={`quick-delivery-cost-${order._id}`} autoFocus type="number" min="0" step="0.01" required
              value={deliveryCostInput} onChange={event => setDeliveryCostInput(event.target.value)} inputMode="decimal"
              className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#111] px-2.5 py-2 text-sm text-white outline-none focus:border-amber-400/50" />
            <button type="submit" disabled={savingDeliveryCost || deliveryCostInput === '' || !Number.isFinite(Number(deliveryCostInput)) || Number(deliveryCostInput) < 0}
              className="rounded-md bg-amber-500 px-3 py-2 text-xs font-bold text-black disabled:opacity-50">
              {savingDeliveryCost ? 'Guardando…' : 'Guardar envío'}
            </button>
            <button type="button" disabled={savingDeliveryCost} onClick={() => setQuickDeliveryEdit(false)}
              className="rounded-md px-2 py-2 text-xs text-white/50 hover:text-white">Cancelar</button>
          </div>
          <p className="mt-2 text-[11px] text-white/45">El total se actualizará. Si ya hubo un pago, confirmá el ajuste con el cliente.</p>
          {deliveryCostError && <p role="alert" className="mt-2 text-xs text-red-400">{deliveryCostError}</p>}
        </form>
      )}

      {/* ── Detalle expandido extraído ── */}
      {expanded && (
        <OrderExpandedDetail
          order={order}
          isDelivery={isDelivery}
          transition={transition}
          onStatus={onStatus}
          onEdit={onEdit}
        />
      )}
    </div>
  );
}
