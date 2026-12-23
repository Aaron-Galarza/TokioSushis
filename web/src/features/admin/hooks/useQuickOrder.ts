'use client';

import { useState, useEffect, useRef } from 'react';
import { couponAmount } from '@/lib/couponProducts';
import { deliveryService } from '@/services/delivery.service';
import { createAdminOrder, editAdminOrder } from '@/services/admin.service';
import type { PaymentKey } from '@/constants/admin';
import type { Product, SelectedIngredient } from '@/types';

export interface LineItem {
  lineId: string;
  originalIndex?: number;
  productId: string;
  title: string;
  price: number;
  quantity: number;
  addons: { addonId: string; title: string; name?: string; price: number; quantity: number }[];
  ingredientes: SelectedIngredient[];
}

export interface EditableOrder {
  _id: string;
  __v?: number;
  customer: { name: string; phone: string; address?: string };
  items: Omit<LineItem, 'lineId'>[];
  deliveryType: 'pickup' | 'delivery';
  delivery?: { address?: string; coordinates?: { lat: number; lng: number } };
  deliveryCost?: number;
  deliveryPending?: boolean;
  paymentMethod: PaymentKey;
  couponCode?: string;
  couponProductId?: string;
  couponProductIds?: string[];
  couponDiscountType?: 'general' | 'second-unit';
  discountAmount?: number;
  discountPercent?: number;
  subtotal: number;
  notes?: string;
  specialPrice?: number;
}

const BLANK_CUSTOMER = { name: '', phone: '' };
const limit = 100_000_000;
const amount = (value: string | null) => value?.trim() ? Number(value) : undefined;
const validAmount = (value: number) => Number.isFinite(value) && value >= 0 && value <= limit;

export function useQuickOrder(products: any[], onSuccess: () => void, original?: EditableOrder) {
  const busy = useRef(false);
  const [open, setOpen] = useState(!!original);
  const [customer, setCustomer] = useState(original ? { name: original.customer.name, phone: original.customer.phone } : BLANK_CUSTOMER);
  const [deliveryType, setDeliveryType] = useState<'pickup' | 'delivery'>(original?.deliveryType ?? 'pickup');
  const [paymentMethod, setPaymentMethod] = useState<PaymentKey>(original?.paymentMethod ?? 'cash');
  const [address, setAddress] = useState(original?.delivery?.address ?? original?.customer.address ?? '');
  const [coords, setCoords] = useState(original?.delivery?.coordinates ?? null);
  const [shippingInput, setShippingInput] = useState<string | null>(null);
  const [preserveDelivery, setPreserveDelivery] = useState(!!original);
  const [deliveryEstimate, setDeliveryEstimate] = useState<number | null>(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [items, setItems] = useState<LineItem[]>(() => (original?.items ?? []).map((item, index) => ({
    ...item, originalIndex: index, lineId: String(index),
    addons: (item.addons ?? []).map(addon => ({ ...addon, title: addon.title ?? addon.name ?? 'Adicional' })),
    ingredientes: item.ingredientes ?? [],
  })));
  const [specialPrice, setSpecialPrice] = useState(original?.specialPrice?.toString() ?? '');
  const [couponCode, setCouponCode] = useState(original?.couponCode ?? '');
  const [notes, setNotes] = useState(original?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const useDeliveryEstimate = deliveryType === 'delivery' && !preserveDelivery && !!coords;
  useEffect(() => {
    if (!useDeliveryEstimate || !coords) return;
    let current = true;
    setDeliveryLoading(true);
    deliveryService.calculateDeliveryCost(coords.lat, coords.lng).then(result => {
      if (!current) return;
      setDeliveryEstimate(result.success ? result.data?.deliveryCost ?? null : null);
      setDeliveryError(result.success ? null : result.error || 'No se pudo calcular el envío');
      setDeliveryLoading(false);
    });
    return () => { current = false; };
  }, [useDeliveryEstimate, coords]);

  function setDestination(nextAddress: string, nextCoords: typeof coords) {
    setPreserveDelivery(false);
    setAddress(nextAddress);
    setCoords(nextCoords);
    setShippingInput(null);
    setDeliveryEstimate(null);
    setDeliveryError(null);
    setDeliveryLoading(false);
  }

  const enteredDeliveryCost = amount(shippingInput);
  const suggestedDeliveryCost = preserveDelivery && !original?.deliveryPending ? original?.deliveryCost ?? null : deliveryEstimate;
  const deliveryCost = deliveryType === 'delivery' ? enteredDeliveryCost ?? suggestedDeliveryCost ?? 0 : 0;

  const addProduct = (productId: string, ingredientes: SelectedIngredient[] = [], detail?: Product) => {
    const prod = products.find((p: any) => p._id === productId);
    if (!prod) return;
    const key = JSON.stringify(ingredientes.map(i => [i.grupoId, i.ingredienteId, i.cantidad]).sort());
    setItems(current => {
      const exists = current.find(i => i.originalIndex === undefined && i.productId === productId && JSON.stringify(i.ingredientes.map(x => [x.grupoId, x.ingredienteId, x.cantidad]).sort()) === key && !i.addons.length);
      return exists
        ? current.map(i => i.lineId === exists.lineId ? { ...i, quantity: Math.min(999, i.quantity + 1) } : i)
        : [...current, { lineId: crypto.randomUUID(), productId, title: prod.title, price: detail?.price ?? prod.price, quantity: 1, addons: [], ingredientes }];
    });
  };

  const updateQty = (lineId: string, delta: number) => {
    setItems(prev =>
      prev
        .map(i => (i.lineId === lineId ? { ...i, quantity: Math.min(999, i.quantity + delta) } : i))
        .filter(i => i.quantity > 0)
    );
  };

  const updateAddonQty = (lineId: string, addon: any, delta: number) => {
    setItems(prev =>
      prev.map(item => {
        if (item.lineId !== lineId) return item;

        const exists = item.addons.find(a => a.addonId === addon._id);

        if (exists) {
          const newQty = Math.min(10, exists.quantity + delta);
          if (newQty <= 0) {
            return { ...item, addons: item.addons.filter(a => a.addonId !== addon._id) };
          }
          return {
            ...item,
            addons: item.addons.map(a => (a.addonId === addon._id ? { ...a, quantity: newQty } : a)),
          };
        } else if (delta > 0) {
          return {
            ...item,
            addons: [...item.addons, { addonId: addon._id, title: addon.title, price: addon.price, quantity: 1 }],
          };
        }

        return item;
      })
    );
  };

  const subtotal = items.reduce((sum, i) => {
    const addonsTotal = i.addons.reduce((s, a) => s + a.price * a.quantity, 0);
    const ingredientsTotal = i.ingredientes.reduce((s, entry) => s + (entry.precio ?? 0) * entry.cantidad, 0);
    return sum + (i.price + ingredientsTotal + addonsTotal) * i.quantity;
  }, 0);

  const enteredSpecialPrice = amount(specialPrice);
  const couponMatches = !!original && original.couponCode === couponCode.trim() &&
    original.subtotal === subtotal && original.paymentMethod === paymentMethod && original.deliveryType === deliveryType &&
    items.length === original.items.length && items.every((item, index) => {
      const previous = original.items[index];
      return item.originalIndex === index && item.quantity === previous.quantity &&
        JSON.stringify(item.ingredientes) === JSON.stringify(previous.ingredientes ?? []) &&
        JSON.stringify(item.addons.map(a => [a.addonId, a.quantity])) === JSON.stringify((previous.addons ?? []).map(a => [a.addonId, a.quantity]));
    });
  const couponDiscount = couponMatches ? original.discountAmount ?? couponAmount(
    original.items,
    original.couponProductIds ?? (original.couponProductId ? [original.couponProductId] : []),
    original.discountPercent ?? 0,
    original.couponDiscountType === 'second-unit',
  ) : 0;
  const baseTotal = subtotal - couponDiscount + deliveryCost;
  const regularTotal = baseTotal + (paymentMethod === 'credito' ? Math.round(baseTotal * 0.15) : 0);
  const specialPriceTooLow = enteredSpecialPrice !== undefined && enteredSpecialPrice < deliveryCost;
  const total = enteredSpecialPrice !== undefined && validAmount(enteredSpecialPrice) ? enteredSpecialPrice : regularTotal;
  const priceAdjustmentAmount = total - regularTotal;
  const priceAdjustmentPercent = regularTotal > 0 ? (priceAdjustmentAmount / regularTotal) * 100 : 0;
  const discountAmount = Math.max(0, -priceAdjustmentAmount);
  const discountPercent = priceAdjustmentAmount < 0 ? Math.abs(priceAdjustmentPercent) : 0;

  const reset = () => {
    setCustomer(BLANK_CUSTOMER);
    setDeliveryType('pickup');
    setPaymentMethod('cash');
    setDestination('', null);
    setItems([]);
    setSpecialPrice('');
    setCouponCode('');
    setNotes('');
    setError(null);
  };

  const handleSubmit = async () => {
    if (busy.current) return;
    if (!customer.name.trim() || !customer.phone.trim()) return setError('Nombre y teléfono son obligatorios');
    if (!items.length) return setError('Agregá al menos un producto');
    if (deliveryType === 'delivery' && !address.trim()) return setError('Seleccioná o confirmá una dirección de entrega');
    if (deliveryType === 'delivery' && enteredDeliveryCost !== undefined && !validAmount(enteredDeliveryCost)) {
      return setError('Ingresá un costo de envío válido. Usá $0 si va sin cargo.');
    }
    if (enteredSpecialPrice !== undefined && !validAmount(enteredSpecialPrice)) {
      return setError('El precio especial debe ser un monto válido de hasta $100.000.000');
    }
    if (specialPriceTooLow) return setError('El precio especial no puede ser inferior al costo de envío. Ajustalo en Costo de envío o ingresá $0 si va sin cargo.');
    if (enteredSpecialPrice !== undefined && couponCode.trim()) return setError('El precio especial no se puede combinar con un cupón');
    busy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        customer: { ...customer, address: deliveryType === 'delivery' ? address : undefined },
        items: items.map(i => ({
          ...(original ? { originalIndex: i.originalIndex } : {}),
          productId: i.productId,
          quantity: i.quantity,
          addons: i.addons.map(a => ({ addonId: a.addonId, quantity: a.quantity })),
          ingredientes: i.ingredientes.map(entry => ({ grupoId: entry.grupoId, ingredienteId: entry.ingredienteId, cantidad: entry.cantidad })),
        })),
        deliveryType,
        paymentMethod,
        notes,
        couponCode: couponCode.trim() || undefined,
        specialPrice: enteredSpecialPrice,
        ...(deliveryType === 'delivery' ? { delivery: { address, coordinates: coords ?? undefined }, deliveryCost: enteredDeliveryCost } : {}),
      };
      if (original) await editAdminOrder(original._id, { ...payload, revision: original.__v ?? 0 });
      else {
        await createAdminOrder(payload);
        reset();
        setOpen(false);
      }
      onSuccess();
    } catch (e: any) {
      setError(e?.response?.data?.error || (original ? 'No se pudo guardar el pedido' : 'No se pudo crear el pedido'));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return {
    open,
    setOpen,
    customer,
    setCustomer,
    deliveryType,
    setDeliveryType,
    paymentMethod,
    setPaymentMethod,
    address,
    setDestination,
    deliveryCost,
    shippingInput,
    setShippingInput,
    suggestedDeliveryCost,
    deliveryLoading,
    deliveryError,
    items,
    setItems,
    specialPrice,
    setSpecialPrice,
    couponCode,
    setCouponCode,
    couponMatches,
    notes,
    setNotes,
    specialPriceTooLow,
    submitting,
    error,
    total,
    regularTotal,
    discountAmount,
    discountPercent,
    priceAdjustmentAmount,
    priceAdjustmentPercent,
    addProduct,
    updateQty,
    updateAddonQty,
    handleSubmit,
  };
}
