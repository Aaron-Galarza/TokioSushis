import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../src/utils/AppError'
import { calculateSpecialPriceAdjustment } from '../src/modules/orders/specialPrice'

test('calculates a special price below the normal final total as a discount', () => {
  assert.deepEqual(calculateSpecialPriceAdjustment(20_000, 16_000), {
    adjustmentAmount: -4_000,
    adjustmentPercent: -20,
    discountAmount: 4_000,
    discountPercent: 20,
    total: 16_000,
  })
})

test('calculates a special price above the normal total as a positive adjustment', () => {
  assert.deepEqual(calculateSpecialPriceAdjustment(20_000, 24_000), {
    adjustmentAmount: 4_000,
    adjustmentPercent: 20,
    discountAmount: 0,
    discountPercent: 0,
    total: 24_000,
  })
})

test('supports equal totals, zero prices, and a zero normal total', () => {
  assert.deepEqual(calculateSpecialPriceAdjustment(12_000, 12_000), {
    adjustmentAmount: 0,
    adjustmentPercent: 0,
    discountAmount: 0,
    discountPercent: 0,
    total: 12_000,
  })
  assert.deepEqual(calculateSpecialPriceAdjustment(10_000, 0), {
    adjustmentAmount: -10_000,
    adjustmentPercent: -100,
    discountAmount: 10_000,
    discountPercent: 100,
    total: 0,
  })
  assert.deepEqual(calculateSpecialPriceAdjustment(0, 500), {
    adjustmentAmount: 500,
    adjustmentPercent: 0,
    discountAmount: 0,
    discountPercent: 0,
    total: 500,
  })
})

test('rejects invalid amounts', () => {
  assert.throws(() => calculateSpecialPriceAdjustment(Number.NaN, 5), AppError)
  assert.throws(() => calculateSpecialPriceAdjustment(10_000, -1), AppError)
})


test('permite regalar los productos pero exige cubrir el envío registrado', () => {
  assert.throws(() => calculateSpecialPriceAdjustment(12_000, 1_000, 2_000), /inferior al costo de envío/)
  assert.equal(calculateSpecialPriceAdjustment(12_000, 2_000, 2_000).total, 2_000)
  assert.equal(calculateSpecialPriceAdjustment(10_000, 0, 0).total, 0)
})
