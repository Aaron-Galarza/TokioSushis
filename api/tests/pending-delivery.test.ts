import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { assignPendingDeliveryCost, update } from '../src/modules/orders/orders.service';
import { OrderModel } from '../src/modules/orders/orders.model';
import { DeliveryConfigModel } from '../src/modules/delivery/delivery.model';
import { calculateDelivery } from '../src/modules/delivery/delivery.service';

function mockPendingOrder(paymentMethod: 'cash' | 'debito' | 'credito' | 'transferencia' = 'cash') {
  return {
    _id: '0123456789abcdef01234567', __v: 4, status: 'pending', deleted: false,
    deliveryType: 'delivery', deliveryPending: true, deliveryCost: 0, paymentMethod,
    subtotal: 10_000, discountAmount: 1_000, discountPercent: 10, surcharge: 0, total: 9_000,
    items: [{ productId: '1123456789abcdef01234567', title: 'Roll', price: 10_000, quantity: 1 }],
  };
}

test('asigna una sola vez el costo pendiente, registra admin e importe, recalcula total sin tocar productos ni descuento', async t => {
  const order = mockPendingOrder();
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  const atomicUpdate = t.mock.method(OrderModel, 'findOneAndUpdate', async (_filter, changes) => {
    Object.assign(order, changes.$set);
    order.__v += 1;
    return order;
  });

  const result = await assignPendingDeliveryCost(String(order._id), 2_500, 4, 'admin-id');
  assert.equal(result?.deliveryPending, false);
  assert.equal(result?.deliveryCost, 2_500);
  assert.equal(result?.total, 11_500);
  assert.equal(result?.discountAmount, 1_000);
  assert.equal(result?.items[0].title, 'Roll');
  assert.equal(result?.deliveryCostAssignment?.amount, 2_500);
  assert.equal(result?.deliveryCostAssignment?.assignedBy, 'admin-id');
  assert.ok(result?.deliveryCostAssignment?.assignedAt instanceof Date);
  assert.equal(atomicUpdate.mock.callCount(), 1);
  assert.equal(atomicUpdate.mock.calls[0].arguments[0].deliveryPending, true);
  assert.equal(atomicUpdate.mock.calls[0].arguments[0].__v, 4);
});

test('recalcula recargo de crédito al asignar sin iniciar un cobro', async t => {
  const order = mockPendingOrder('credito');
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  t.mock.method(OrderModel, 'findOneAndUpdate', async (_filter, changes) => Object.assign(order, changes.$set));

  const result = await assignPendingDeliveryCost(String(order._id), 2_000, 4, 'admin-id');
  assert.equal(result?.surcharge, 1_650);
  assert.equal(result?.total, 12_650);
  assert.equal(result?.paymentMethod, 'credito');
});

test('débito y transferencia actualizan el total sin agregar recargo ni disparar cobros', async t => {
  for (const paymentMethod of ['debito', 'transferencia'] as const) {
    await t.test(paymentMethod, async subtest => {
      const order = mockPendingOrder(paymentMethod);
      subtest.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
      subtest.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
      subtest.mock.method(OrderModel, 'findOneAndUpdate', async (_filter, changes) => Object.assign(order, changes.$set));

      const result = await assignPendingDeliveryCost(String(order._id), 2_000, 4, 'admin-id');
      assert.equal(result?.total, 11_000);
      assert.equal(result?.surcharge, 0);
      assert.equal(result?.paymentMethod, paymentMethod);
    });
  }
});

test('rechaza revisiones obsoletas y asignaciones duplicadas sin actualizar pedido', async t => {
  const order = mockPendingOrder();
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  const atomicUpdate = t.mock.method(OrderModel, 'findOneAndUpdate', async () => null);

  await assert.rejects(assignPendingDeliveryCost(String(order._id), 2_000, 3, 'admin-id'), /cambió/);
  await assert.rejects(assignPendingDeliveryCost(String(order._id), 2_000, 4, 'admin-id'), /cambió o el costo ya fue asignado/);
  assert.equal(atomicUpdate.mock.callCount(), 1);
});

test('no permite la vía general de actualización para asignar un envío pendiente', async t => {
  const order = mockPendingOrder();
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  const atomicUpdate = t.mock.method(OrderModel, 'findOneAndUpdate', async () => order);

  await assert.rejects(update(String(order._id), 'pending', 2_000), /acción de confirmación/);
  assert.equal(atomicUpdate.mock.callCount(), 0);
});

test('conserva el envío gratuito explícito sin consultar rutas', async t => {
  t.mock.method(DeliveryConfigModel, 'getOrCreateConfig', async () => ({
    freeDelivery: true, isRaining: false, extraRain: 0, kmRanges: [],
  }));
  const route = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ routes: [{ distance: 5_000 }] }), { status: 200 }));

  const quote = await calculateDelivery(-27.4, -58.9);
  assert.equal(quote.deliveryCost, 0);
  assert.equal(quote.details.freeDelivery, true);
  assert.equal(route.mock.callCount(), 0);
});

test('un costo calculado usa la tarifa aplicable', async t => {
  t.mock.method(DeliveryConfigModel, 'getOrCreateConfig', async () => ({
    freeDelivery: false, isRaining: false, extraRain: 0,
    kmRanges: [{ maxKm: 5, price: 1_000 }, { maxKm: 10, price: 2_000 }],
  }));
  process.env.MAPBOX_TOKEN = 'test-token';
  process.env.STORE_LAT = '-27.4';
  process.env.STORE_LNG = '-58.9';
  const route = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ routes: [{ distance: 4_250 }] }), { status: 200 }));
  const quote = await calculateDelivery(-27.4, -58.9);
  assert.equal(quote.distanceKm, 4.25);
  assert.equal(quote.deliveryCost, 1_000);
  assert.equal(route.mock.callCount(), 1);
});

test('una configuración sin tarifas falla y no se convierte en gratuidad', async t => {
  t.mock.method(DeliveryConfigModel, 'getOrCreateConfig', async () => ({
    freeDelivery: false, isRaining: false, extraRain: 0, kmRanges: [],
  }));
  await assert.rejects(calculateDelivery(-27.4, -58.9), /No hay tarifas de envío configuradas/);
});
