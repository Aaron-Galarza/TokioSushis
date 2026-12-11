import { AppError } from '../../utils/AppError'

export interface SpecialPriceAdjustment {
  adjustmentAmount: number
  adjustmentPercent: number
  discountAmount: number
  discountPercent: number
  total: number
}

/** Calculates a signed adjustment from the regular total to the agreed final price. */
export const calculateSpecialPriceAdjustment = (regularTotal: number, specialPrice: number): SpecialPriceAdjustment => {
  if (!Number.isFinite(regularTotal) || regularTotal < 0 || !Number.isFinite(specialPrice) || specialPrice < 0) {
    throw new AppError(400, 'El precio especial debe ser un monto válido')
  }

  const adjustmentAmount = Math.round((specialPrice - regularTotal) * 100) / 100
  const adjustmentPercent = regularTotal > 0
    ? Math.round((adjustmentAmount / regularTotal) * 10_000) / 100
    : 0

  return {
    adjustmentAmount,
    adjustmentPercent,
    discountAmount: Math.max(0, -adjustmentAmount),
    discountPercent: adjustmentAmount < 0 ? Math.abs(adjustmentPercent) : 0,
    total: specialPrice,
  }
}
