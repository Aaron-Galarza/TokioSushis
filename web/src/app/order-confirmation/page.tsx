'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, MapPin, Wallet, Bike, ShoppingBag, ArrowLeft, UtensilsCrossed, FileText, Landmark, Clock } from 'lucide-react';
import { isAxiosError } from 'axios';
import { formatPrice } from '@/lib/format';
import { PAYMENT_LABELS, TRANSFER_INFO, type PaymentKey } from '@/constants/admin';
import api from '@/services/api';
import { ORDER_TRACKING_KEY } from '@/features/checkout/orderTracking';

const REFRESH_MS = 3 * 60 * 1000;
const STATUS_LABELS = {
  pending: 'Pendiente de aceptación',
  'in-preparation': 'En proceso',
  ready: 'Terminado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

interface OrderSnapshot {
  deliveryPending?: boolean;
  orderReference: string;
  customerName: string;
  deliveryType: 'pickup' | 'delivery';
  deliveryAddress: string | null;
  paymentMethod: string;
  status: keyof typeof STATUS_LABELS;
  deliveryCost: number;
  notes: string;
  items: {
    title: string;
    quantity: number;
    addons: { name: string; quantity: number }[];
    ingredientes?: { nombre?: string; cantidad: number }[];
    itemTotal: number;
  }[];
  subtotal: number;
  discount: number;
  couponDiscountType?: 'general' | 'second-unit';
  specialPriceAdjustmentAmount: number;
  specialPriceAdjustmentPercent: number;
  surcharge: number;
  total: number;
  couponCode: string | null;
}

export default function OrderConfirmationPage() {
  const router = useRouter();
  const [order, setOrder] = useState<OrderSnapshot | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const token = sessionStorage.getItem(ORDER_TRACKING_KEY);
    if (!token) {
      setNotFound(true);
      return;
    }
    const controller = new AbortController();
    let inFlight = false;
    let unavailable = false;

    async function refresh() {
      if (inFlight || unavailable || document.hidden) return;
      inFlight = true;
      try {
        const response = await api.get<{ data: OrderSnapshot }>('/orders/tracking', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          timeout: 10000,
        });
        setOrder(response.data.data);
        setRefreshFailed(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (isAxiosError(error) && error.response?.status === 404) {
          unavailable = true;
          setNotFound(true);
        } else {
          setRefreshFailed(true);
        }
      } finally {
        inFlight = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [retry]);

  function returnToMenu() {
    if (!window.confirm('Si volvés al menú, vas a perder el seguimiento de este pedido. ¿Querés salir?')) return;
    sessionStorage.removeItem(ORDER_TRACKING_KEY);
    router.replace('/');
  }

  if (notFound || (!order && refreshFailed)) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] flex flex-col items-center justify-center px-4">
        <p className="text-white/40 text-sm mb-4">{notFound ? 'El seguimiento de este pedido ya no está disponible.' : 'No pudimos consultar tu pedido. Revisá tu conexión.'}</p>
        {!notFound && <button className="mb-4 text-primary" onClick={() => setRetry(value => value + 1)}>Reintentar</button>}
        <button
          onClick={notFound ? () => router.replace('/') : returnToMenu}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 text-white/50 hover:text-white text-sm font-semibold transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al menú
        </button>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </main>
    );
  }

  const num = `#${order.orderReference}`;
  
  const isDelivery = order.deliveryType === 'delivery';
  const isActive = order.status === 'pending' || order.status === 'in-preparation' || order.status === 'ready';
  const isTransferPayment = order.paymentMethod === 'transferencia' && isActive;
  const statusMessages = {
    pending: 'Recibimos tu pedido. Estamos esperando que el local lo acepte.',
    'in-preparation': 'Estamos preparando tu pedido.',
    ready: isDelivery ? 'Tu pedido está listo para salir.' : 'Tu pedido está listo para retirar en el local.',
    delivered: 'Tu pedido ya fue entregado.',
    cancelled: 'Tu pedido fue cancelado.',
  };
  let infoMessage = statusMessages[order.status];
  if (isActive && (order.paymentMethod === 'debito' || order.paymentMethod === 'credito')) {
    infoMessage += isDelivery
      ? ' Te estaremos enviando el link de pago.'
      : ' Podés abonar con posnet al retirar el pedido.';
  }
  if (isTransferPayment) {
    infoMessage += ' Recordá enviarnos el comprobante de la transferencia por WhatsApp.';
  }

  return (
    <main className="min-h-screen bg-[#0A0A0A] flex flex-col items-center justify-start px-4 py-12">
      <div className="w-full max-w-lg flex flex-col gap-5">

        {/* Encabezado Éxito */}
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-16 h-16 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center">
            <CheckCircle className="w-8 h-8 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">{order.status === 'cancelled' ? 'Tu pedido fue cancelado' : '¡Recibimos tu pedido!'}</h1>
            <p className="text-white/50 text-sm mt-1">
              Gracias, <span className="text-white font-semibold">{order.customerName}</span>.
            </p>
            <p className="mt-2 text-xs text-white/30 font-mono">
              Pedido <span className="text-primary font-bold">{num}</span>
            </p>
          </div>
        </div>

        {/* Bloque Logística de Entrega y Pago */}
        <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            {isDelivery ? (
              <Bike className="w-4 h-4 text-blue-400 shrink-0" />
            ) : (
              <ShoppingBag className="w-4 h-4 text-green-400 shrink-0" />
            )}
            <div>
              <p className="text-xs text-white/40 uppercase tracking-wider">Entrega</p>
              <p className="text-sm text-white font-semibold">
                {isDelivery ? 'Delivery a domicilio' : 'Retiro en local'}
              </p>
            </div>
          </div>
          
          {order.deliveryAddress && (
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-white/40 uppercase tracking-wider">Dirección</p>
                <p className="text-sm text-white">{order.deliveryAddress}</p>
              </div>
            </div>
          )}
          
          <div className="flex items-center gap-3">
            <Wallet className="w-4 h-4 text-yellow-400 shrink-0" />
            <div>
              <p className="text-xs text-white/40 uppercase tracking-wider">Método de Pago</p>
              <p className="text-sm text-white font-semibold">{PAYMENT_LABELS[order.paymentMethod as PaymentKey] ?? order.paymentMethod}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Clock className="w-4 h-4 text-primary shrink-0" />
            <div>
              <p className="text-xs text-white/40 uppercase tracking-wider">Estado actual</p>
              <p aria-live="polite" className={`text-sm font-semibold ${order.status === 'cancelled' ? 'text-red-400' : 'text-primary'}`}>
                {STATUS_LABELS[order.status]}
              </p>
            </div>
          </div>

          {isTransferPayment && (
            <div className="flex items-start gap-3 border-t border-white/5 pt-3 mt-1">
              <Landmark className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-white/40 uppercase tracking-wider">Datos para transferir a {TRANSFER_INFO.provider}</p>
                <p className="text-sm text-white">
                  Alias: <span className="font-semibold">{TRANSFER_INFO.alias}</span>
                </p>
                <p className="text-sm text-white">
                  Titular: <span className="font-semibold">{TRANSFER_INFO.holder}</span>
                </p>
              </div>
            </div>
          )}

          {order.notes && (
            <div className="flex items-start gap-3 border-t border-white/5 pt-2 mt-1">
              <FileText className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-white/40 uppercase tracking-wider">Aclaraciones del pedido</p>
                <p className="text-sm text-white/80 italic">"{order.notes}"</p>
              </div>
            </div>
          )}
        </div>

        {/* Desglose de Productos */}
        <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2 mb-1">
            <UtensilsCrossed className="w-4 h-4 text-primary" />
            <p className="text-xs text-white/40 uppercase tracking-wider">Tu pedido</p>
          </div>
          
          <div className="flex flex-col gap-2">
            {order.items.map((item, i) => (
              <div key={i} className="flex justify-between items-start">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white">
                    <span className="text-primary font-bold">{item.quantity}×</span> {item.title}
                  </p>
                  {item.addons.length > 0 && (
                    <p className="text-[11px] text-white/35 mt-0.5 pl-4">
                      + {item.addons.map(a => `${a.quantity}x ${a.name}`).join(', ')}
                    </p>
                  )}
                  {!!item.ingredientes?.length && <p className="mt-0.5 pl-4 text-[11px] text-white/45">{item.ingredientes.map(entry => `${entry.cantidad}× ${entry.nombre}`).join(' · ')}</p>}
                </div>
                <span className="text-sm text-white/60 shrink-0 ml-3">{formatPrice(item.itemTotal)}</span>
              </div>
            ))}
          </div>
          
          <div className="border-t border-white/5 pt-3 flex flex-col gap-1.5 mt-1">
            <div className="flex justify-between text-xs text-white/40">
              <span>Subtotal productos</span>
              <span>{formatPrice(order.subtotal)}</span>
            </div>

            {order.discount > 0 && (
              <div className="flex justify-between text-xs text-green-400">
                <span>{order.couponDiscountType === 'second-unit' ? 'Descuento 2da unidad' : 'Descuento'} {order.couponCode && `(${order.couponCode})`}</span>
                <span>−{formatPrice(order.discount)}</span>
              </div>
            )}

            {order.specialPriceAdjustmentAmount > 0 && (
              <div className="flex justify-between text-xs text-amber-400">
                <span>Ajuste por precio especial{order.specialPriceAdjustmentPercent > 0 ? ` (+${order.specialPriceAdjustmentPercent.toFixed(2)}%)` : ''}</span>
                <span>+{formatPrice(order.specialPriceAdjustmentAmount)}</span>
              </div>
            )}

            {isDelivery && (
              <div className="flex justify-between text-xs text-white/40">
                <span>Costo de envío</span>
                <span>{order.deliveryPending ? "A coordinar" : formatPrice(order.deliveryCost)}</span>
              </div>
            )}

            {order.surcharge > 0 && (
              <div className="flex justify-between text-xs text-orange-400">
                <span>Recargo Crédito (15%)</span>
                <span>+{formatPrice(order.surcharge)}</span>
              </div>
            )}

            <div className="flex justify-between text-base font-bold text-white mt-1 border-t border-white/5 pt-2">
              <span>Total del pedido</span>
              <span className="text-primary text-lg">{formatPrice(order.total)}</span>
            </div>
          </div>
        </div>

        {/* Cartel Informativo Final */}
        <div className="bg-primary/5 border border-primary/15 rounded-2xl p-4 text-center">
          <p className="text-sm text-white/70 leading-relaxed">
            {infoMessage}
          </p>
          {isActive && order.paymentMethod === 'credito' ? (
            <p className="text-[11px] text-white/40 mt-2">
              El recargo del 15% por pago con tarjeta ya se encuentra incluido en el total.
            </p>
          ) : null}
        </div>

        {refreshFailed && <p role="status" className="text-sm text-yellow-400 text-center">No pudimos actualizar el pedido. Te mostramos los últimos datos disponibles.</p>}
        <p className="text-sm text-white/60 text-center">
          Mantené esta pantalla abierta para consultar tu pedido. Se actualiza cada 3 minutos. Si volvés al menú, perdés el seguimiento.
        </p>
        <button
          onClick={returnToMenu}
          className="flex items-center justify-center gap-2 w-full py-3 rounded-xl border border-white/10 text-white/50 hover:text-white hover:border-white/25 text-sm font-semibold transition-all active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al menú
        </button>

      </div>
    </main>
  );
}
