export interface Coupon {
  id: string;
  code: string; // Ejemplo: "BURGER20"
  discountPercent: number;
  discountType?: 'general' | 'second-unit';
  active: boolean;
  productIds?: string[];
  productId?: string | null;
  productTitle?: string | null;
  validDays?: string[];
  validPaymentMethods?: ('cash' | 'debito' | 'credito' | 'transferencia')[];
}

export interface AdminCouponProduct {
  _id: string;
  category?: string | { _id: string; name?: string } | null;
  price?: number;
  title: string;
  active: boolean;
}

export interface CouponFormValues {
  code: string;
  discountPercent: string;
  discountType: 'general' | 'second-unit';
  active: boolean;
  validDays: string[];
  validPaymentMethods: string[];
  productIds: string[];
}
