import assert from 'node:assert/strict'
import test from 'node:test'
import { canTransitionOrderStatus } from '../src/modules/orders/orderStatusTransitions'

test('permite avanzar y retroceder un solo estado activo', () => {
  assert.equal(canTransitionOrderStatus('pending', 'in-preparation'), true)
  assert.equal(canTransitionOrderStatus('in-preparation', 'pending'), true)
  assert.equal(canTransitionOrderStatus('ready', 'in-preparation'), true)
})

test('mantiene cancelación terminal y no permite saltar estados', () => {
  assert.equal(canTransitionOrderStatus('pending', 'ready'), false)
  assert.equal(canTransitionOrderStatus('pending', 'cancelled'), true)
  assert.equal(canTransitionOrderStatus('delivered', 'cancelled'), false)
  assert.equal(canTransitionOrderStatus('delivered', 'ready'), false)
  assert.equal(canTransitionOrderStatus('cancelled', 'pending'), false)
})
