import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { update, softDelete } from '../src/modules/orders/orders.service';
import { OrderModel } from '../src/modules/orders/orders.model';
import { ProductModel } from '../src/modules/productos/products.model';

test('cancelación y baja respetan el movimiento original y la decisión del operador', async t => {
  const order = { status: 'pending', deleted: false, stockRestored: false,
    items: [{ productId: 'a', stockDebited: 2 }, { productId: 'b', quantity: 10 }], save: async () => order };
  t.mock.method(mongoose.connection, 'transaction', async callback => callback({}));
  t.mock.method(OrderModel, 'findById', () => ({ session: async () => order }));
  t.mock.method(OrderModel, 'findByIdAndUpdate', async (_id, changes) => Object.assign(order, changes));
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
