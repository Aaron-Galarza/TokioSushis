import { iCoupon, CouponModel } from './coupons.model';
import { argDate, argWeekday } from '../../utils/Timezone'; // Usamos tu utilidad para sincronizar con Argentina

const normalizeCouponData = (data: Partial<iCoupon> & { Code?: string; Percent?: number }) => {
  const normalized: any = { ...data };

  if (!normalized.code && normalized.Code) normalized.code = normalized.Code;
  if (!normalized.discountPercent && normalized.Percent) normalized.discountPercent = normalized.Percent;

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

export interface CouponCartLine {
  productId: string;
  quantity: number;
  unitAmount: number;
}

export const calculateCouponDiscount = (
  coupon: Pick<iCoupon, 'discountPercent' | 'discountType' | 'productId'>,
  cartLines: CouponCartLine[],
  subtotal: number,
): number => {
  const eligibleLines = coupon.productId
    ? cartLines.filter(item => item.productId === String(coupon.productId))
    : cartLines;

  if (coupon.discountType === 'second-unit') {
    const discountedUnitAmount = eligibleLines.reduce(
      (sum, item) => sum + Math.floor(item.quantity / 2) * item.unitAmount,
      0,
    );
    return discountedUnitAmount * coupon.discountPercent / 100;
  }

  const discountBase = coupon.productId
    ? eligibleLines.reduce((sum, item) => sum + item.unitAmount * item.quantity, 0)
    : subtotal;
  return discountBase * coupon.discountPercent / 100;
};

export const deleteById = async (id: string): Promise<iCoupon | null> => {
  return await CouponModel.findByIdAndDelete(id);
};

/**
 * 🔥 VALIDACIÓN REAL DE CUPONES EN SERVER-SIDE
 * Valida reglas de negocio: existencia, días de la semana y métodos de pago permitidos.
 * En caso de invalidez, retorna un string con el motivo del rechazo; si es válido, retorna null.
 */
export const validateCoupon = (
  coupon: Pick<iCoupon, 'validDays' | 'validPaymentMethods' | 'productId' | 'discountType'>,
  paymentMethod: string, 
  _deliveryType: string,
  productIds: string[] = [],
  cartItems: Array<{ productId: string; quantity: number }> = [],
): string | null => {

  if (coupon.productId && !productIds.includes(String(coupon.productId))) {
    return 'Este cupón solo es válido para el producto asociado, que no está en el carrito';
  }

  if (coupon.discountType === 'second-unit' && !cartItems.some(item =>
    (!coupon.productId || item.productId === String(coupon.productId)) && item.quantity >= 2
  )) {
    return coupon.productId
      ? 'Agregá al menos 2 unidades del producto asociado para usar este cupón'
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
