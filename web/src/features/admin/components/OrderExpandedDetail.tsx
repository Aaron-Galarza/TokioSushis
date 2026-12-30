'use client';

import { MapPin, Bike, Check, XCircle, ArrowRight, ArrowLeft, Pencil } from 'lucide-react';
import { OrderItemList } from './ui/OrderItemList';
import { formatOrderReadyWhatsAppLink } from '../utils/whatsappMessage';
import { pairedProductIds } from '@/lib/couponProducts';
import { STATUS_PREVIOUS } from '@/constants/orderStatus';

interface OrderExpandedDetailProps {
  order: any;
  isDelivery: boolean;
  transition: any;
  onStatus: (id: string, s: string) => void;
  onEdit?: () => void;
}

export function OrderExpandedDetail({ order, isDelivery, transition, onStatus, onEdit }: OrderExpandedDetailProps) {
  const previousTransition = STATUS_PREVIOUS[order.status as keyof typeof STATUS_PREVIOUS];
  const linked: string[] = order.couponProductIds ?? (order.couponProductId ? [order.couponProductId] : []);
  const pairs = order.couponDiscountType === 'second-unit' ? pairedProductIds(order.items ?? []) : null;
  const couponProduct = [...new Set(order.items?.filter((item: { productId: string }) =>
    linked.includes(String(item.productId)) && (!pairs || pairs.has(item.productId))
  ).map((item: { title: string }) => item.title))].join(', ');

  const handleTransitionClick = () => {
    // 1. Primero, ejecutamos el cambio de estado normal en la DB
    onStatus(order._id, transition.next);

    // 2. Si el estado al que lo estamos pasando es 'ready' (Terminado), preguntamos:
    if (transition.next === 'ready') {
      const wantsToNotify = window.confirm(
        `¿Deseás avisarle por WhatsApp a ${order.customer?.name || 'el cliente'} que su pedido está listo?`
      );

      if (wantsToNotify) {
        if (order.customer?.phone) {
          const url = formatOrderReadyWhatsAppLink(order.customer.phone, order);
          if (url === '#') {
            alert('El teléfono está incompleto o no se puede interpretar. Revisá el código de área y de país antes de abrir WhatsApp.');
            return;
          }
          window.open(url, '_blank');
        } else {
          alert('Este cliente no tiene un número de teléfono registrado.');
        }
      }
    }
  };

  return (
    <div className="border-t border-[#2A2A2A] px-4 pb-4 pt-3 space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
      <div>
        <p className="text-white/25 text-[10px] uppercase tracking-wider mb-2">Productos</p>
        <OrderItemList items={order.items} />
      </div>

      {order.delivery?.address && (
        <div className="flex items-start gap-2 text-sm text-white/40">
          <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
          {order.delivery.address}
        </div>
      )}

      {isDelivery && (
        <div className={`flex flex-wrap items-center gap-2 bg-[#111] border rounded-lg px-3 py-2 ${order.deliveryPending ? 'border-amber-500/40' : 'border-white/5'}`}>
          <Bike className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span className="text-white/40 text-xs flex-1">Costo de envío</span>
          {order.deliveryPending
            ? <span role="alert" className="text-amber-300 text-xs font-bold">Costo de envío pendiente</span>
            : <span className="text-white text-xs font-semibold">${(order.deliveryCost ?? 0).toLocaleString('es-AR')}</span>}
        </div>
      )}

      {order.notes && (
        <div className="bg-[#222] rounded-lg px-3 py-2 border-l-2 border-primary/40">
          <p className="text-xs text-white/70">📝 <span className="font-mono text-[11px] text-white/40">nota:</span> {order.notes}</p>
        </div>
      )}

      {order.couponCode && <p className="text-green-400 text-xs font-medium">Cupón: {order.couponCode} (−{order.discountPercent}%{order.couponDiscountType === 'second-unit' ? ' en 2da unidad' : ''}{couponProduct ? ` sobre ${couponProduct}` : ''})</p>}
      {!order.couponCode && order.discountAmount > 0 && <p className="text-green-400 text-xs font-medium">Precio especial: −${Number(order.discountAmount).toLocaleString('es-AR')} ({Number(order.discountPercent).toFixed(2)}%)</p>}
      {order.specialPriceAdjustmentAmount > 0 && <p className="text-amber-400 text-xs font-medium">Ajuste de precio especial: +${Number(order.specialPriceAdjustmentAmount).toLocaleString('es-AR')}{order.specialPriceAdjustmentPercent > 0 ? ` (+${Number(order.specialPriceAdjustmentPercent).toFixed(2)}%)` : ''}</p>}

      <div className="flex gap-2 flex-wrap pt-1">
        {order.status !== 'cancelled' && order.status !== 'delivered' && transition && (
          <button
            onClick={handleTransitionClick}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 text-sm font-semibold transition-all active:scale-95"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            {transition.label}
          </button>
        )}
        {previousTransition && (
          <button
            type="button"
            onClick={() => onStatus(order._id, previousTransition.next)}
            title={`Volver a ${previousTransition.label}`}
            aria-label={`Volver a ${previousTransition.label}`}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-white/60 transition-colors hover:border-white/20 hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Volver
          </button>
        )}
        {onEdit && (order.status === 'pending' || order.status === 'in-preparation') && (
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10">
            <Pencil className="h-3.5 w-3.5" /> Editar pedido
          </button>
        )}
        {order.status !== 'cancelled' && order.status !== 'delivered' && (
          <button
            onClick={() => onStatus(order._id, 'cancelled')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-sm font-semibold transition-all active:scale-95 ml-auto"
          >
            <XCircle className="w-3.5 h-3.5" />
            Cancelar pedido
          </button>
        )}
        {order.status === 'cancelled' && <span className="text-[11px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-1 rounded-md ml-auto uppercase tracking-wider">Pedido Cancelado</span>}
        {order.status === 'delivered' && <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-md ml-auto uppercase tracking-wider">Pedido Entregado</span>}
      </div>
    </div>
  );
}
