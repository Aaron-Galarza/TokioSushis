import { couponAmount, pairedProductIds, type CouponLine } from './couponAmount';
import { iCoupon, CouponModel } from './coupons.model';
import { argDate, argWeekday } from '../../utils/Timezone'; // Usamos tu utilidad para sincronizar con Argentina

const normalizeCouponData = (data: Partial<iCoupon> & { Code?: string; Percent?: number }) => {
  const normalized: any = { ...data };

  if (!normalized.code && normalized.Code) normalized.code = normalized.Code;
  if (!normalized.discountPercent && normalized.Percent) normalized.discountPercent = normalized.Percent;

  if (data.productIds !== undefined || data.productId !== undefined) {
    const ids = linkedIds(data);
    normalized.productIds = ids;
    normalized.productId = ids.length === 1 ? ids[0] : null;
  }

  delete normalized.Code;
  delete normalized.Percent;

  return normalized;
};

export const viewAll = async (): Promise<iCoupon[]> => {
  return await CouponModel.find();
};

export const create = async (data: Partial<iCoupon> & { Code?: string; Percent?: number }): Promise<iCoupon> => {
  const newCoupon = new CouponModel(normalizeCouponData(data));
  return await newCoupon.save();
};

export const modify = async (id: string, data: Partial<iCoupon> & { Code?: string; Percent?: number }): Promise<iCoupon | null> => {
  return await CouponModel.findByIdAndUpdate(
    id,
    { $set: normalizeCouponData(data) },
    { new: true, runValidators: true },
  );
};

export const search = async (code: string): Promise<iCoupon | null> => {
  return await CouponModel.findOne({ code: code.toUpperCase(), active: { $ne: false } });
};

export function linkedIds(coupon: Pick<iCoupon, 'productId' | 'productIds'>): string[] {
  const ids = coupon.productIds ?? (coupon.productId ? [coupon.productId] : []);
  return [...new Set(ids.map(String))];
}

export function calculateCouponDiscount(
  coupon: Pick<iCoupon, 'discountPercent' | 'discountType' | 'productId' | 'productIds'>,
  lines: readonly CouponLine[],
) {
  return couponAmount(lines, linkedIds(coupon), coupon.discountPercent, coupon.discountType === 'second-unit');
}

export const deleteById = async (id: string): Promise<iCoupon | null> => {
  return await CouponModel.findByIdAndDelete(id);
};

/**
 * 🔥 VALIDACIÓN REAL DE CUPONES EN SERVER-SIDE
 * Valida reglas de negocio: existencia, días de la semana y métodos de pago permitidos.
 * En caso de invalidez, retorna un string con el motivo del rechazo; si es válido, retorna null.
 */
export const validateCoupon = (
  coupon: Pick<iCoupon, 'validDays' | 'validPaymentMethods' | 'productId' | 'productIds' | 'discountType'>,
  paymentMethod: string, 
  _deliveryType: string,
  productIds: string[] = [],
  cartItems: Array<{ productId: string; quantity: number }> = [],
): string | null => {

  const eligible = new Set(linkedIds(coupon));
  if (eligible.size && !productIds.some(id => eligible.has(id))) {
    return 'Agregá un producto participante al carrito';
  }

  if (coupon.discountType === 'second-unit' && !Array.from(pairedProductIds(cartItems)).some(id => !eligible.size || eligible.has(id))) {
    return eligible.size
      ? 'Agregá al menos 2 unidades del mismo producto participante para usar este cupón'
      : 'Agregá al menos 2 unidades de un producto para usar este cupón';
  }
  
  // Validacion de Dias de la Semana (campo real del schema: validDays, en ingles como CDAYS)
  if (coupon.validDays && coupon.validDays.length > 0) {
    const esDiaValido = coupon.validDays.some(
      (d: string) => d.toString().trim().toLowerCase() === argWeekday()
    );

    if (!esDiaValido) {
      return `Cupón no disponible para los días ${coupon.validDays.join(', ')}`;
    }
  }

  // Validación de Métodos de Pago (campo real del schema: validPaymentMethods)
  if (coupon.validPaymentMethods && coupon.validPaymentMethods.length > 0) {
    const metodoPagoNormalizado = paymentMethod.trim().toLowerCase();
    const esMetodoValido = coupon.validPaymentMethods.some(
      (m: string) => m.trim().toLowerCase() === metodoPagoNormalizado
    );

    if (!esMetodoValido) {
      return `Este cupón no es válido para el método de pago seleccionado`;
    }
  }

  return null; // Todo en orden, el cupón es 100% válido
};
