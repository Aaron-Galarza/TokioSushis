'use client';

import { useState, useEffect } from 'react';
import { deliveryService } from '@/services/delivery.service';
import { createAdminOrder } from '@/services/admin.service';
import type { PaymentKey } from '@/constants/admin';
import type { Product, SelectedIngredient } from '@/types';

export interface LineItem {
  lineId: string;
  productId: string;
  title: string;
  price: number;
  quantity: number;
  addons: { addonId: string; title: string; price: number; quantity: number }[];
  ingredientes: SelectedIngredient[];
}

const BLANK_CUSTOMER = { name: '', phone: '' };

export function useQuickOrder(products: any[], onSuccess: () => void) {
  const [open, setOpen] = useState(false);
  const [customer, setCustomer] = useState(BLANK_CUSTOMER);
  const [deliveryType, setDeliveryType] = useState<'pickup' | 'delivery'>('pickup');
  const [paymentMethod, setPaymentMethod] = useState<PaymentKey>('cash');
  
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [deliveryCost, setDeliveryCost] = useState(0);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [items, setItems] = useState<LineItem[]>([]);
  const [specialPrice, setSpecialPrice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cálculo automático del costo de envío asincrónico
  useEffect(() => {
    if (deliveryType !== 'delivery' || !coords) {
      setDeliveryCost(0);
      setDeliveryError(null);
      return;
    }
    const calculate = async () => {
      setDeliveryLoading(true);
      setDeliveryError(null);
      const res = await deliveryService.calculateDeliveryCost(coords.lat, coords.lng);
      if (res.success && res.data) {
        setDeliveryCost(res.data.deliveryCost);
      } else {
        setDeliveryError(res.error || 'No se pudo calcular el envío');
        setDeliveryCost(0);
      }
      setDeliveryLoading(false);
    };
    calculate();
  }, [coords, deliveryType]);

  const addProduct = (productId: string, ingredientes: SelectedIngredient[] = [], detail?: Product) => {
    const prod = products.find((p: any) => p._id === productId);
    if (!prod) return;
    const key = JSON.stringify(ingredientes.map(i => [i.grupoId, i.ingredienteId, i.cantidad]).sort());
    setItems(current => {
      const exists = current.find(i => i.productId === productId && JSON.stringify(i.ingredientes.map(x => [x.grupoId, x.ingredienteId, x.cantidad]).sort()) === key && !i.addons.length);
      return exists
        ? current.map(i => i.lineId === exists.lineId ? { ...i, quantity: i.quantity + 1, price: detail?.price ?? prod.price, ingredientes } : i)
        : [...current, { lineId: crypto.randomUUID(), productId, title: prod.title, price: detail?.price ?? prod.price, quantity: 1, addons: [], ingredientes }];
    });
  };

  const updateQty = (lineId: string, delta: number) => {
    setItems(prev =>
      prev
        .map(i => (i.lineId === lineId ? { ...i, quantity: i.quantity + delta } : i))
        .filter(i => i.quantity > 0)
    );
  };

  const updateAddonQty = (lineId: string, addon: any, delta: number) => {
    setItems(prev =>
      prev.map(item => {
        if (item.lineId !== lineId) return item;

        const exists = item.addons.find(a => a.addonId === addon._id);

        if (exists) {
          const newQty = exists.quantity + delta;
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

  const baseTotal = subtotal + deliveryCost;
  const regularTotal = baseTotal + (paymentMethod === 'credito' ? Math.round(baseTotal * 0.15) : 0);
  const enteredSpecialPrice = specialPrice.trim() === '' ? null : Number(specialPrice);
  const hasValidSpecialPrice = enteredSpecialPrice !== null && Number.isFinite(enteredSpecialPrice) && enteredSpecialPrice >= 0 && enteredSpecialPrice <= 100_000_000;
  const total = hasValidSpecialPrice ? enteredSpecialPrice : regularTotal;
  const priceAdjustmentAmount = hasValidSpecialPrice ? total - regularTotal : 0;
  const priceAdjustmentPercent = regularTotal > 0 ? (priceAdjustmentAmount / regularTotal) * 100 : 0;
  const discountAmount = Math.max(0, -priceAdjustmentAmount);
  const discountPercent = priceAdjustmentAmount < 0 ? Math.abs(priceAdjustmentPercent) : 0;

  const reset = () => {
    setCustomer(BLANK_CUSTOMER);
    setDeliveryType('pickup');
    setPaymentMethod('cash');
    setAddress('');
    setCoords(null);
    setDeliveryCost(0);
    setItems([]);
    setSpecialPrice('');
    setError(null);
  };

  const handleSubmit = async () => {
    if (!customer.name || !customer.phone) {
      setError('Nombre y teléfono son obligatorios');
      return;
    }
    if (items.length === 0) {
      setError('Agregá al menos un producto');
      return;
    }
    if (deliveryType === 'delivery' && !coords) {
      setError('Seleccioná una dirección válida para el delivery');
      return;
    }
    if (specialPrice.trim() && !hasValidSpecialPrice) {
      setError('El precio especial debe ser un monto válido de hasta $100.000.000');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createAdminOrder({
        customer: { name: customer.name, phone: customer.phone, address: deliveryType === 'delivery' ? address : undefined },
        items: items.map(i => ({
          productId: i.productId,
          quantity: i.quantity,
          addons: i.addons.map(a => ({ addonId: a.addonId, quantity: a.quantity })),
          ingredientes: i.ingredientes.map(entry => ({ grupoId: entry.grupoId, ingredienteId: entry.ingredienteId, cantidad: entry.cantidad })),
        })),
        deliveryType,
        paymentMethod,
        ...(hasValidSpecialPrice ? { specialPrice: enteredSpecialPrice } : {}),
        ...(deliveryType === 'delivery' && coords ? { delivery: { address, coordinates: coords } } : {}),
      });
      reset();
      setOpen(false);
      onSuccess();
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Error al crear el pedido');
    } finally {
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
    setAddress,
    setCoords,
    deliveryCost,
    setDeliveryCost,
    deliveryLoading,
    deliveryError,
    items,
    setItems,
    specialPrice,
    setSpecialPrice,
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
