// Run after `npm run build`: node --test tests/freeDelivery.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { DeliveryConfigModel } = require('../dist/modules/delivery/delivery.model')
const distance = require('../dist/utils/distance')
const { calculateDelivery } = require('../dist/modules/delivery/delivery.service')
const { updateConfigSchema } = require('../dist/modules/delivery/delivery.schema')

test('free delivery skips route lookup, fees and rain; disabling restores configured calculation', async () => {
  const originalConfig = DeliveryConfigModel.getOrCreateConfig
  const originalDistance = distance.calculateDistanceKm
  let calls = 0
  const config = { freeDelivery: true, isRaining: true, extraRain: 500, kmRanges: [{ maxKm: 2, price: 2000 }] }
  DeliveryConfigModel.getOrCreateConfig = async () => config
  distance.calculateDistanceKm = async () => { calls++; return 1.5 }
  try {
    const free = await calculateDelivery(-27.45, -59.0)
    assert.equal(free.deliveryCost, 0)
    assert.equal(free.distanceKm, null)
    assert.equal(calls, 0)
    config.freeDelivery = false
    const paid = await calculateDelivery(-27.45, -59.0)
    assert.equal(paid.deliveryCost, 2500)
    assert.equal(paid.distanceKm, 1.5)
    assert.equal(calls, 1)
    assert.equal(config.kmRanges[0].price, 2000)
    assert.equal(config.extraRain, 500)
  } finally {
    DeliveryConfigModel.getOrCreateConfig = originalConfig
    distance.calculateDistanceKm = originalDistance
  }
})

test('config only accepts a boolean for free delivery', () => {
  assert.equal(updateConfigSchema.safeParse({ freeDelivery: true }).success, true)
  assert.equal(updateConfigSchema.safeParse({ freeDelivery: false }).success, true)
  assert.equal(updateConfigSchema.safeParse({ freeDelivery: 'true' }).success, false)
})
