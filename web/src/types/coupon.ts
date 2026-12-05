export interface Coupon {
  id: string;
  code: string; // Ejemplo: "BURGER20"
  discountPercent: number;
  active: boolean;
  productId?: string | null;
  productTitle?: string | null;
  validDays?: string[];
  validPaymentMethods?: ('cash' | 'debito' | 'credito' | 'transferencia')[];
}

export interface AdminCouponProduct {
  _id: string;
  title: string;
  active: boolean;
}

export interface CouponFormValues {
  code: string;
  discountPercent: string;
  active: boolean;
  validDays: string[];
  validPaymentMethods: string[];
  productId: string;
}
