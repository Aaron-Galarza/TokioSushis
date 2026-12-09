import { AppError } from '../../utils/AppError'

export interface SpecialPriceDiscount {
  discountAmount: number
  discountPercent: number
  total: number
}

/** Turns an agreed final price into a persisted discount against the regular order total. */
export const calculateSpecialPriceDiscount = (regularTotal: number, specialPrice: number): SpecialPriceDiscount => {
  if (!Number.isFinite(regularTotal) || regularTotal < 0 || !Number.isFinite(specialPrice) || specialPrice < 0) {
    throw new AppError(400, 'El precio especial debe ser un monto válido')
  }
  if (specialPrice > regularTotal) {
    throw new AppError(400, 'El precio especial no puede superar el total normal del pedido')
  }

  const discountAmount = Math.round((regularTotal - specialPrice) * 100) / 100
  const discountPercent = regularTotal > 0
    ? Math.round((discountAmount / regularTotal) * 10_000) / 100
    : 0

  return { discountAmount, discountPercent, total: specialPrice }
}
