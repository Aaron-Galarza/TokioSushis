import type { Coupon } from '@/types';

export function couponProducts(coupon?: Pick<Coupon, 'productIds' | 'productId'> | null) {
  return coupon?.productIds ?? (coupon?.productId ? [coupon.productId] : []);
}

export type CouponLine = { productId: string; quantity: number; price: number };

// Trabajamos sobre una copia de las líneas elegibles. Cada ID mantiene su propio par pendiente.
export function couponAmount(lines: readonly CouponLine[], ids: string[], percent: number, secondUnit: boolean) {
  const allowed = new Set(ids);
  const eligible = lines.filter(line => !allowed.size || allowed.has(line.productId));
  if (secondUnit) eligible.sort((a, b) => b.price - a.price);
  const pending = new Set<string>();
  let base = 0;
  for (const { productId, quantity, price } of eligible) {
    if (!secondUnit) {
      base += quantity * price;
      continue;
    }
    const count = quantity + (pending.delete(productId) ? 1 : 0);
    base += Math.floor(count / 2) * price;
    if (count % 2) pending.add(productId);
  }
  return Math.round(base * percent / 100);
}

export function pairedProductIds(lines: readonly Pick<CouponLine, 'productId' | 'quantity'>[]) {
  const seen = new Set<string>();
  const pairs = new Set<string>();
  for (const { productId, quantity } of lines) {
    if (quantity >= 2 || seen.has(productId)) pairs.add(productId);
    seen.add(productId);
  }
  return pairs;
}
