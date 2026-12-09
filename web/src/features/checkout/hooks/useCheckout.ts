'use client';

import { useStoreStatus } from '@/features/menu/hooks/useStoreStatus';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCartStore } from '@/stores/cart.store';
import { useDelivery } from './useDelivery';
import { useShallow } from 'zustand/shallow'
import api from '@/services/api';
import { PAYMENT_LABELS, type PaymentKey } from '@/constants/admin';
import { normalizePhone, PHONE_ERROR } from '@/lib/phone';

interface SavedOrder {
  orderNumber?: number;
  customer?: { name: string };
  deliveryType: 'pickup' | 'delivery';
  delivery?: { address?: string };
  paymentMethod: PaymentKey;
  notes?: string;
  items: Array<{
    title: string; price: number; quantity: number; precioIngredientes?: number;
    addons?: Array<{ title?: string; name?: string; price: number; quantity: number }>;
    ingredientes?: Array<{ ingredienteNombre: string; grupoNombre: string; cantidad: number; precio: number }>;
  }>;
  deliveryPending?: boolean;
  subtotal: number; discountPercent?: number; discountAmount?: number; couponDiscountType?: 'general' | 'second-unit'; surcharge?: number; total: number; couponCode?: string;
}

function newCheckoutId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

export function useCheckout() {
  const { isOpen } = useStoreStatus();
  const busy = useRef(false);
  const router = useRouter();
  
  // ⚡ SELECTORES REACTIVOS DE ZUSTAND
  const items = useCartStore((state) => state.items);
  const deliveryType = useCartStore((state) => state.deliveryType);
  const deliveryCoordinates = useCartStore((state) => state.deliveryCoordinates);
  const deliveryAddress = useCartStore((state) => state.deliveryAddress);
  const coupon = useCartStore((state) => state.coupon);
  const paymentMethod = useCartStore((state) => state.paymentMethod); // Leemos del store
  const setPaymentMethod = useCartStore((state) => state.setPaymentMethod); // Escribimos en el store
  
  const setCoupon = useCartStore((state) => state.setCoupon);
  const clearCoupon = useCartStore((state) => state.clearCoupon);
  const clearCart = useCartStore((state) => state.clearCart);
  
  // 🔥 Los totales se recalculan automáticamente gracias al selector reactivo
  const { subtotal, discount, surcharge, total } = useCartStore(
    useShallow((state) => state.getTotals())
  );
  const { loading: isDeliveryLoading } = useDelivery();
  const couponProductAvailable = !coupon?.productId || items.some(item => item.product.id === String(coupon.productId));
  const couponPromotionAvailable = couponProductAvailable && (!coupon || coupon.discountType !== 'second-unit' || items.some(item =>
    (!coupon.productId || item.product.id === String(coupon.productId)) && item.quantity >= 2
  ));

  const [name, setName]                     = useState('');
  const [phone, setPhone]                   = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState('');
  const [notes, setNotes]                   = useState(''); 
  const [couponCode, setCouponCode]         = useState(coupon?.code ?? '');
  const [couponLoading, setCouponLoading]   = useState(false);
  const [couponError, setCouponError]       = useState('');
  const [submitting, setSubmitting]         = useState(false);
  const [submitError, setSubmitError]       = useState('');
  // 📦 Dirección sin geolocalizar: Mapbox no la encontró, el costo se coordina por WhatsApp
  const [unresolvedAddressModal, setUnresolvedAddressModal] = useState(false);

  const normalizedPhone = normalizePhone(phone);
  const normalizedConfirmation = normalizePhone(phoneConfirmation);
  const phonesMatch = normalizedPhone !== null && normalizedPhone === normalizedConfirmation;
  const [attempted, setAttempted] = useState(false);
  const firstIssue = [
    deliveryType === 'delivery' && !deliveryAddress?.trim() && { field: 'address', message: 'Ingresá la dirección de entrega.' },
    !name.trim() && { field: 'name', message: 'Ingresá el nombre para el pedido.' },
    !normalizedPhone && { field: 'phone', message: PHONE_ERROR },
    !phonesMatch && { field: 'phoneConfirmation', message: 'Repetí tu celular y verificá que ambos números coincidan.' },
    !paymentMethod && { field: 'payment', message: 'Elegí un método de pago.' },
    !couponPromotionAvailable && { field: 'coupon', message: 'Revisá los productos de la promoción o quitá el cupón.' },
  ].find(issue => !!issue);
  const isConfirmDisabled = submitting;
  const validateCheckout = () => {
    setAttempted(true);
    setSubmitError('');
    if (firstIssue) {
      const target = document.querySelector<HTMLElement>(`[data-checkout-field="${firstIssue.field}"]`);
      const control = target?.matches('input') ? target : target?.querySelector<HTMLElement>('input, button');
      control?.focus({ preventScroll: true });
      (control ?? target)?.scrollIntoView({ block: 'center' });
      return false;
    }
    const reason = !isOpen ? 'El local no está recibiendo pedidos.'
      : !items.length ? 'Tu carrito está vacío.'
      : couponLoading || isDeliveryLoading ? 'Esperá a que termine el cálculo y volvé a confirmar.'
      : '';
    setSubmitError(reason);
    return !reason;
  };

  const validateCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponLoading(true); setCouponError('');
    try {
      const res = await api.post(`/coupons/validate/${couponCode.trim()}`, {
        paymentMethod: paymentMethod ?? undefined,
        productIds: items.map(item => item.product.id),
        cartItems: items.map(item => ({ productId: item.product.id, quantity: item.quantity })),
      });
      const d = res.data.data;
      setCoupon({
        id: d._id,
        code: d.code,
        discountPercent: d.discountPercent,
        discountType: d.discountType ?? 'general',
        active: true,
        productId: d.productId ? String(d.productId) : null,
        productTitle: d.productTitle ?? null,
      });
    } catch (err: any) {
      setCouponError(err.response?.data?.error || 'Cupón inválido');
      clearCoupon();
    } finally { setCouponLoading(false); }
  };

  const handleCouponInput = (val: string) => {
    setCouponCode(val.toUpperCase());
    if (val.toUpperCase() !== coupon?.code) { clearCoupon(); setCouponError(''); }
  };

  const handleConfirmOrder = async () => {
    if (busy.current || !validateCheckout()) return;

    // 📦 Dirección sin coordenadas → avisamos que el envío se coordina por WhatsApp
    if (deliveryType === 'delivery' && !deliveryCoordinates) {
      setUnresolvedAddressModal(true);
      return;
    }

    await submitOrder();
  };

  const submitOrder = async () => {
    if (busy.current || !validateCheckout()) return;
    busy.current = true;
    setSubmitting(true); setSubmitError('');
    try {
      const payload: Record<string, any> = {
        customer: {
          name: name.trim(),
          phone: normalizedPhone,
          phoneConfirmation: normalizedConfirmation,
          ...(deliveryType === 'delivery' ? { address: deliveryAddress } : {}),
        },
        items: items.map(item => ({
          productId: item.product.id,
          quantity: item.quantity,
          addons: item.addons.map(a => ({ addonId: a.addon.id, quantity: a.quantity })),
          ingredientes: (item.ingredientes ?? []).map(ingredient => ({ grupoId: ingredient.grupoId, ingredienteId: ingredient.ingredienteId, cantidad: ingredient.cantidad })),
        })),
        deliveryType,
        paymentMethod,
        notes: notes.trim(),
        ...(coupon ? { couponCode: coupon.code } : {}),
        ...(deliveryType === 'delivery'
          ? { delivery: { address: deliveryAddress, ...(deliveryCoordinates ? { coordinates: deliveryCoordinates } : {}) } }
          : {}),
      };

      const signature = JSON.stringify(payload);
      const previous = JSON.parse(sessionStorage.getItem('pending_checkout') ?? 'null');
      const requestId = previous?.signature === signature ? previous.requestId : newCheckoutId();
      sessionStorage.setItem('pending_checkout', JSON.stringify({ signature, requestId }));
      const res = await api.post('/orders', { ...payload, requestId });
      const savedOrder = res.data?.data as SavedOrder | undefined;
      if (!savedOrder || !Array.isArray(savedOrder.items)) throw new Error('La API no devolvió el pedido confirmado');

      sessionStorage.setItem('order_confirmation', JSON.stringify({
        orderNumber: savedOrder.orderNumber,
        customerName: savedOrder.customer?.name ?? name.trim(),
        deliveryType: savedOrder.deliveryType,
        deliveryAddress: savedOrder.delivery?.address ?? null,
        paymentMethod: PAYMENT_LABELS[savedOrder.paymentMethod as PaymentKey] ?? savedOrder.paymentMethod,
        rawPaymentMethod: savedOrder.paymentMethod,
        notes: savedOrder.notes ?? '',
        items: savedOrder.items.map(item => ({
          title: item.title,
          quantity: item.quantity,
          price: item.price,
          addons: (item.addons ?? []).map(a => ({
            name: a.title ?? a.name,
            quantity: a.quantity,
            price: a.price,
          })),
          ingredientes: (item.ingredientes ?? []).map(entry => ({ nombre: entry.ingredienteNombre, grupo: entry.grupoNombre, cantidad: entry.cantidad, precio: entry.precio })),
          itemTotal: (item.price + (item.precioIngredientes ?? 0) + (item.addons ?? []).reduce((sum, a) => sum + a.price * a.quantity, 0)) * item.quantity,
        })),
        deliveryPending: savedOrder.deliveryPending,
        subtotal: savedOrder.subtotal,
        discount: savedOrder.discountAmount ?? savedOrder.subtotal * (savedOrder.discountPercent ?? 0) / 100,
        couponDiscountType: savedOrder.couponDiscountType ?? 'general',
        surcharge: savedOrder.surcharge ?? 0,
        total: savedOrder.total,
        couponCode: savedOrder.couponCode ?? null,
      }));

      sessionStorage.removeItem('pending_checkout');
      router.push('/order-confirmation');
      
      setTimeout(() => clearCart(), 100);
    } catch (err: any) {
      setSubmitError(err.response?.data?.error || 'Error al enviar el pedido. Intentá de nuevo.');
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return {
    items, deliveryType, deliveryCoordinates, coupon, isDeliveryLoading, couponProductAvailable, couponPromotionAvailable,
    name, setName, phone, setPhone, phoneConfirmation, setPhoneConfirmation,
    notes, setNotes, 
    paymentMethod, setPaymentMethod,
    couponCode, couponLoading, couponError, validateCoupon, handleCouponInput,
    removeCoupon: () => { clearCoupon(); setCouponCode(''); setCouponError(''); },
    fieldIssue: attempted ? firstIssue : undefined, isOpen, submitting, submitError, isConfirmDisabled, handleConfirmOrder,
    unresolvedAddressModal,
    confirmUnresolvedDelivery: async () => {
      setUnresolvedAddressModal(false);
      await submitOrder();
    },
    cancelUnresolvedDelivery: () => setUnresolvedAddressModal(false),
    subtotal, discount, surcharge, total, // ⚡ Retorna el recargo dinámico
  };
}
