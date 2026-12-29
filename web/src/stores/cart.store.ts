'use client';

import { combineExtras, ingredientKey, lineTotal, mergeLines } from '@/lib/orderLines';
import { couponProducts, couponAmount } from '@/lib/couponProducts';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Product, CartItem, CartAddon, Coupon, Addon } from '@/types';
import type { SelectedIngredient } from '@/types';

// 🛠️ HELPERS
const calcItemTotal = (prod: Product, qty: number, addons: CartAddon[], ingredientes: SelectedIngredient[] = []) =>
  lineTotal(prod.price, qty, ingredientes, addons.reduce((sum, a) => sum + a.addon.price * a.quantity, 0));

const mergeSameItems = (items: CartItem[]) => mergeLines(items,
  (a, b) => a.product.id === b.product.id && a.product.price === b.product.price &&
    ingredientKey(a.ingredientes) === ingredientKey(b.ingredientes),
  (previous, quantity, item) => {
    const addons = combineExtras(previous.addons, item.addons, a => a.addon.id);
    return { ...item, quantity, addons, itemTotal: calcItemTotal(item.product, quantity, addons, item.ingredientes) };
  },
);

function restoreLine(item: CartItem) {
  const { product, quantity, ingredientes } = item;
  const addons = item.addons ?? [];
  const total = calcItemTotal(product, quantity, addons, ingredientes);
  // Un carrito anterior puede tener cantidades por unidad. Conservar el importe guardado.
  if (quantity > 1 && total !== item.itemTotal && calcItemTotal(product, 1, addons, ingredientes) * quantity === item.itemTotal) {
    return { ...item, addons: addons.map(a => ({ ...a, quantity: a.quantity * quantity })) };
  }
  return { ...item, addons, itemTotal: total };
}

export function summarizeCartItems(items: readonly CartItem[]) {
  let itemCount = 0;
  let subtotal = 0;
  for (const item of items) {
    itemCount += item.quantity;
    subtotal += item.itemTotal;
  }
  return { itemCount, subtotal };
}

interface CartState {
  items: CartItem[];
  deliveryType: 'pickup' | 'delivery';
  paymentMethod: 'cash' | 'debito' | 'credito' | 'transferencia' | null; // 💳 Sincronizado
  coupon: Coupon | null;
  deliveryAddress: string;
  deliveryProvider?: 'mapbox' | 'google';
  deliveryCoordinates: { lat: number; lng: number } | null;
  distanceKm: number | null;
  deliveryCost: number;

  addItem: (product: Product, quantity: number, addons: CartAddon[], ingredientes?: SelectedIngredient[]) => void;
  updateItemIngredients: (index: number, ingredientes: SelectedIngredient[], product: Product) => void;
  removeItem: (index: number) => void;
  updateQuantity: (index: number, quantity: number) => void;
  updateItemAddon: (itemIndex: number, addon: Addon, delta: number) => void;
  clearCart: () => void;

  setDeliveryType: (type: 'pickup' | 'delivery') => void;
  setPaymentMethod: (method: 'cash' | 'debito' | 'credito' | 'transferencia' | null) => void; // 💳 Sincronizado
  setCoupon: (coupon: Coupon) => void;
  clearCoupon: () => void;
  setDeliveryAddress: (address: string, coords: { lat: number; lng: number } | null, provider?: 'mapbox' | 'google') => void;
  setDeliveryCost: (cost: number, distanceKm: number | null) => void;
  clearDelivery: () => void;

  // ⚡ Ahora getTotals expone explícitamente el recargo (surcharge)
  getTotals: () => { subtotal: number; discount: number; surcharge: number; total: number; itemCount: number; };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      deliveryType: 'pickup',
      paymentMethod: null,
      coupon: null,
      deliveryAddress: '',
      deliveryCoordinates: null,
      distanceKm: 0,
      deliveryCost: 0,

      addItem: (product, quantity, addons, ingredientes = []) => set((state) => {
        const line = { product, quantity, addons, ingredientes, itemTotal: calcItemTotal(product, quantity, addons, ingredientes) };
        return { items: mergeSameItems([...state.items, line]) };
      }),

      updateItemIngredients: (index, ingredientes, product) => set(state => {
        const items = [...state.items];
        const original = items[index];
        if (!original) return state;
        const addons = original.quantity === 1 ? original.addons : [];
        const updated: CartItem = { ...original, product, quantity: 1, ingredientes, addons,
          itemTotal: calcItemTotal(product, 1, addons, ingredientes) };
        if (original.quantity > 1) {
          items[index] = { ...original, quantity: original.quantity - 1,
            itemTotal: calcItemTotal(original.product, original.quantity - 1, original.addons, original.ingredientes) };
          items.splice(index + 1, 0, updated);
        } else items[index] = updated;
        return { items: mergeSameItems(items) };
      }),

      removeItem: (index) => set((state) => ({ items: state.items.filter((_, i) => i !== index) })),

      updateQuantity: (index, qty) => set((state) => {
        if (qty <= 0) return { items: state.items.filter((_, i) => i !== index) };
        const newItems = [...state.items];
        const original = newItems[index];
        if (!original) return state;
        newItems[index] = { ...original, quantity: qty,
          itemTotal: calcItemTotal(original.product, qty, original.addons, original.ingredientes) };
        return { items: newItems };
      }),

      updateItemAddon: (index, addon, delta) => set((state) => {
        const item = state.items[index];
        if (!item) return state;

        const addons = item.addons.map(entry => ({ ...entry }));
        const existing = addons.find(entry => entry.addon.id === addon.id);
        if (existing) existing.quantity += delta;
        else if (delta > 0) addons.push({ addon, quantity: delta });
        const remaining = addons.filter(entry => entry.quantity > 0);
        const items = state.items.slice();
        items[index] = { ...item, addons: remaining,
          itemTotal: calcItemTotal(item.product, item.quantity, remaining, item.ingredientes) };
        return { items };
      }),

      clearCart: () => set({ items: [], coupon: null, paymentMethod: null }),
      setDeliveryType: (type) => set({ deliveryType: type }),
      setPaymentMethod: (method) => set({ paymentMethod: method }),
      setCoupon: (coupon) => set({ coupon }),
      clearCoupon: () => set({ coupon: null }),
      setDeliveryAddress: (addr, coords, provider) => set({ deliveryProvider: provider, deliveryAddress: addr, deliveryCoordinates: coords }),
      setDeliveryCost: (cost, dist) => set({ deliveryCost: cost, distanceKm: dist }),
      clearDelivery: () => set({ deliveryProvider: undefined, deliveryAddress: '', deliveryCoordinates: null, distanceKm: 0, deliveryCost: 0 }),

      // 🧮 MOTOR DE CÁLCULO ACTUALIZADO
      getTotals: () => {
        const { items, coupon, deliveryType, deliveryCost, paymentMethod } = get();
        const { itemCount, subtotal } = summarizeCartItems(items);
        const discount = coupon?.active ? couponAmount(
          items.map(({ product, quantity }) => ({ productId: product.id, price: product.price, quantity })),
          couponProducts(coupon), coupon.discountPercent, coupon.discountType === 'second-unit',
        ) : 0;
        
        // El total base incluye subtotal, descuentos y costo de envío (si aplica)
        const baseTotal = subtotal - discount + (deliveryType === 'delivery' ? deliveryCost : 0);
        
        // Si el método es crédito, aplica el 15% sobre el total base
        const surcharge = paymentMethod === 'credito' ? Math.round(baseTotal * 0.15) : 0;
        const total = baseTotal + surcharge;

        return { itemCount, subtotal, discount, surcharge, total };
      },
    }),
    {
      name: 'american-way-cart-storage',
      storage: createJSONStorage(() => localStorage),
      merge: (saved, current) => {
        const restored = saved as Partial<typeof current> | undefined;
        return { ...current, ...restored, items: mergeSameItems((restored?.items ?? current.items).map(restoreLine)) };
      },
    }
  )
);
