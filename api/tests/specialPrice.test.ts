import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../src/utils/AppError'
import { calculateSpecialPriceDiscount } from '../src/modules/orders/specialPrice'

test('calculates an agreed final price as a discount against the normal final total', () => {
  assert.deepEqual(calculateSpecialPriceDiscount(20_000, 16_000), {
    discountAmount: 4_000,
    discountPercent: 20,
    total: 16_000,
  })
})

test('supports no discount and a zero final price', () => {
  assert.deepEqual(calculateSpecialPriceDiscount(12_000, 12_000), {
    discountAmount: 0,
    discountPercent: 0,
    total: 12_000,
  })
  assert.deepEqual(calculateSpecialPriceDiscount(10_000, 0), {
    discountAmount: 10_000,
    discountPercent: 100,
    total: 0,
  })
})

test('rejects special prices above the normal total or invalid amounts', () => {
  assert.throws(() => calculateSpecialPriceDiscount(10_000, 10_001), (error: unknown) =>
    error instanceof AppError && error.statusCode === 400,
  )
  assert.throws(() => calculateSpecialPriceDiscount(Number.NaN, 5), AppError)
  assert.throws(() => calculateSpecialPriceDiscount(10_000, -1), AppError)
})
