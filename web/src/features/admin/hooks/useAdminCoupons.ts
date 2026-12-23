'use client';

import { useState, useCallback, useEffect } from 'react';
import { fetchAdminCoupons, createCoupon, updateCoupon, deleteCoupon } from '@/services/admin.service';
import { PAYS, CDAYS } from '@/constants/admin';
import { useAdminCrud } from './useAdminCrud';
import { couponProducts } from '@/lib/couponProducts';
import type { CouponFormValues } from '@/types';

const BLANK: CouponFormValues = { code: '', discountPercent: '', discountType: 'general', active: true, validDays: [], validPaymentMethods: [], productIds: [] };

interface AdminCoupon {
  _id: string;
  code: string;
  discountPercent: number;
  discountType?: 'general' | 'second-unit';
  active: boolean;
  validDays?: string[];
  validPaymentMethods?: string[];
  productIds?: string[];
  productId?: string | null;
}

export function useAdminCoupons() {
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const reload = useCallback(async () => {
    const [result] = await Promise.allSettled([fetchAdminCoupons()]);
    if (result.status === 'fulfilled') setCoupons(result.value);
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
    toPayload: (form) => ({ ...form, discountPercent: Number(form.discountPercent) }),
    fromItem: (c: AdminCoupon) => ({
      code: c.code,
      discountPercent: String(c.discountPercent),
      discountType: c.discountType ?? 'general',
      active: c.active,
      validDays: c.validDays ?? [],
      validPaymentMethods: c.validPaymentMethods ?? [],
      productIds: couponProducts(c),
    }),
  });

  const toggleArr = (field: 'validDays' | 'validPaymentMethods', val: string) =>
    crud.setForm(p => ({ ...p, [field]: p[field].includes(val) ? p[field].filter((v: string) => v !== val) : [...p[field], val] }));

  return {
    coupons,
    cpForm: crud.form, setCpForm: crud.setForm, cpEditId: crud.editId, cpErr: crud.err,
    save: crud.save, edit: crud.edit, remove: crud.remove, cancel: crud.cancel,
    toggleArr, reload, PAYS, CDAYS,
  };
}
