'use client';

import { useState, useCallback, useEffect } from 'react';
import { fetchAdminCoupons, fetchAdminProducts, createCoupon, updateCoupon, deleteCoupon } from '@/services/admin.service';
import { PAYS, CDAYS } from '@/constants/admin';
import { useAdminCrud } from './useAdminCrud';
import type { AdminCouponProduct, CouponFormValues } from '@/types';

const BLANK: CouponFormValues = { code: '', discountPercent: '', discountType: 'general', active: true, validDays: [], validPaymentMethods: [], productId: '' };

interface AdminCoupon {
  _id: string;
  code: string;
  discountPercent: number;
  discountType?: 'general' | 'second-unit';
  active: boolean;
  validDays?: string[];
  validPaymentMethods?: string[];
  productId?: string | null;
}

export function useAdminCoupons() {
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [products, setProducts] = useState<AdminCouponProduct[]>([]);

  const reload = useCallback(async () => {
    const [couponResult, productResult] = await Promise.allSettled([fetchAdminCoupons(), fetchAdminProducts()]);
    if (couponResult.status === 'fulfilled') setCoupons(couponResult.value);
    if (productResult.status === 'fulfilled') setProducts(productResult.value);
  }, []);

  // 🚀 LA PIEZA FALTANTE: Ejecuta la carga inicial de los cupones al montar la pantalla
  useEffect(() => {
    reload();
  }, [reload]);

  const crud = useAdminCrud({
    blank: BLANK,
    create: createCoupon,
    update: updateCoupon,
    remove: deleteCoupon,
    reload,
    toPayload: (form) => ({ ...form, productId: form.productId || null, discountPercent: Number(form.discountPercent) }),
    fromItem: (c: AdminCoupon) => ({
      code: c.code,
      discountPercent: String(c.discountPercent),
      discountType: c.discountType ?? 'general',
      active: c.active,
      validDays: c.validDays ?? [],
      validPaymentMethods: c.validPaymentMethods ?? [],
      productId: c.productId ? String(c.productId) : '',
    }),
  });

  const toggleArr = (field: 'validDays' | 'validPaymentMethods', val: string) =>
    crud.setForm(p => ({ ...p, [field]: p[field].includes(val) ? p[field].filter((v: string) => v !== val) : [...p[field], val] }));

  return {
    coupons,
    products,
    cpForm: crud.form, setCpForm: crud.setForm, cpEditId: crud.editId, cpErr: crud.err,
    save: crud.save, edit: crud.edit, remove: crud.remove, cancel: crud.cancel,
    toggleArr, reload, PAYS, CDAYS,
  };
}
