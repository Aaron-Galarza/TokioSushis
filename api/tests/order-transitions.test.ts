import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { editOrder, update, softDelete } from '../src/modules/orders/orders.service';
import { OrderModel } from '../src/modules/orders/orders.model';
import { ProductModel } from '../src/modules/productos/products.model';

test('cancelación y baja respetan el movimiento original y la decisión del operador', async t => {
  const order = { status: 'pending', deleted: false, stockRestored: false,
    items: [{ productId: 'a', stockDebited: 2 }, { productId: 'b', quantity: 10 }], save: async () => order };
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  t.mock.method(OrderModel, 'findByIdAndUpdate', async (_id, changes) => Object.assign(order, changes.$set));
  const stock = t.mock.method(ProductModel, 'updateOne', async () => ({ matchedCount: 1 }));
  await assert.rejects(update('pedido', 'delivered'), /Transición/);
  await assert.rejects(update('pedido', 'cancelled'), /motivo/);
  await assert.rejects(update('pedido', 'cancelled', undefined, undefined, 'Sin arroz'), /stock/);
  Object.assign(order, { notes: 'Sin salsa' });
  await update('pedido', 'cancelled', undefined, true, 'Sin arroz');
  await update('pedido', 'cancelled', undefined, true, 'Sin arroz');
  assert.equal((order as { notes?: string }).notes, 'Sin salsa (CANCELADO: Sin arroz)');
  await softDelete('pedido', true);
  assert.equal(stock.mock.callCount(), 1);
  assert.deepEqual(stock.mock.calls[0].arguments.slice(0, 2), [{ _id: 'a' }, { $inc: { stock: 2 } }]);
  Object.assign(order, { status: 'pending', deleted: false, stockRestored: false });
  await softDelete('pedido', false);
  assert.equal(stock.mock.callCount(), 1);
  Object.assign(order, { deleted: false, items: [{ productId: 'b', quantity: 10 }] });
  await softDelete('pedido');
  assert.equal(stock.mock.callCount(), 1);
});


test('la edición conserva el precio original y aplica solo la diferencia del stock reservado', async t => {
  const id = '0123456789abcdef01234567';
  const productId = '1123456789abcdef01234567';
  const order = new OrderModel({
    _id: id, __v: 3, status: 'pending', deliveryType: 'delivery', paymentMethod: 'cash',
    customer: { name: 'Ana', phone: '3624000000' }, delivery: { address: 'Calle 100' },
    deliveryCost: 2000, subtotal: 20000, total: 22000,
    items: [{ productId, title: 'Roll original', price: 10000, quantity: 2, stockDebited: 2 }],
  });
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ lean: async () => order.toObject(), session: async () => order }));
  t.mock.method(order, 'save', async () => order);
  t.mock.method(ProductModel, 'findById', async () => ({ active: true, title: 'Roll nuevo', price: 15000, controlStock: true }));
  const stock = t.mock.method(ProductModel, 'updateOne', async () => ({ matchedCount: 1 }));
  const input = {
    revision: 3, customer: { name: 'Ana', phone: '3624000000' }, notes: 'Tocar timbre',
    deliveryType: 'delivery' as const, paymentMethod: 'cash' as const,
    delivery: { address: 'Calle 100' },
    items: [{ originalIndex: 0, productId, quantity: 2 }],
  };

  await assert.rejects(editOrder(id, { ...input, revision: 2 }), /pedido cambió/);
  await assert.rejects(editOrder(id, { ...input, specialPrice: 1000 }), /costo de envío/);
  assert.equal(stock.mock.callCount(), 0);
  const unchanged = await editOrder(id, input);
  assert.equal(unchanged?.total, 22000);
  assert.equal(unchanged?.items[0].price, 10000);
  assert.equal(stock.mock.callCount(), 0);

  const increased = await editOrder(id, { ...input, items: [{ ...input.items[0], quantity: 3 }] });
  assert.equal(increased?.items[0].stockDebited, 3);
  assert.equal(increased?.items[0].price, 10000);
  assert.deepEqual(stock.mock.calls[0].arguments[1], { $inc: { stock: -1 } });

  const reduced = await editOrder(id, { ...input, deliveryCost: 0, specialPrice: 1000 });
  assert.equal(reduced?.items[0].stockDebited, 2);
  assert.equal(reduced?.deliveryCost, 0);
  assert.equal(reduced?.total, 1000);
  assert.deepEqual(stock.mock.calls[1].arguments[1], { $inc: { stock: 1 } });

  order.status = 'ready';
  await assert.rejects(editOrder(id, input), /pendientes o en proceso/);
  await assert.rejects(update(id, order.status, 1000), /pendientes o en proceso/);
  assert.equal(stock.mock.callCount(), 2);
});
