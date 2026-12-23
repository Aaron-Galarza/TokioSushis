import assert from 'node:assert/strict';
import test from 'node:test';
import { Types } from 'mongoose';
import { calculateCouponDiscount, validateCoupon, linkedIds } from '../src/modules/coupons/coupons.services';
import { createCouponSchema, updateCouponSchema } from '../src/modules/coupons/coupons.schema';
import { CouponModel } from '../src/modules/coupons/coupons.model';

import { couponAmount as preview, pairedProductIds } from '../../web/src/lib/couponProducts';
import { buildOrder } from '../src/modules/orders/orders.service';
import { ProductModel } from '../src/modules/productos/products.model';
import { OrderModel } from '../src/modules/orders/orders.model';

const [classic, xxl, other] = Array.from({ length: 3 }, () => new Types.ObjectId());
const coupon = { productIds: [classic, xxl], discountType: 'second-unit' as const, discountPercent: 15 };
const line = (id: Types.ObjectId, quantity: number, price: number) =>
  ({ productId: String(id), quantity, price });

for (const [a, b, expected] of [[1, 1, 0], [2, 1, 3000], [1, 2, 4200], [2, 2, 7200], [4, 3, 10200]]) {
  test('Pares independientes con ' + a + ' clásicas y ' + b + ' XXL', () => {
    const lines = [line(classic, a, 19999), line(xxl, b, 27999), line(other, 4, 5000)];
    const error = validateCoupon(coupon, 'cash', 'pickup', lines.map(l => l.productId), lines);
    assert.equal(error === null, expected > 0);
    assert.equal(calculateCouponDiscount(coupon, lines), expected);
    assert.equal(preview(lines, linkedIds(coupon), 15, true), expected);
  });
}

test('combina líneas del mismo ID sin mezclar productos ni cambiar el orden', () => {
  const lines = [line(classic, 1, 100), line(classic, 1, 150), line(other, 2, 200)];
  const before = structuredClone(lines);
  assert.equal(calculateCouponDiscount(coupon, lines), 15);
  assert.equal(preview(lines, linkedIds(coupon), 15, true), 15);
  assert.deepEqual(lines, before);
  assert.equal(calculateCouponDiscount(coupon, [...lines].reverse()), 15);
  assert.ok(pairedProductIds(lines).has(String(classic)));
  assert.equal(calculateCouponDiscount({ ...coupon, discountType: 'general' }, lines), 38);
  assert.equal(calculateCouponDiscount({ productId: other, discountPercent: 10 }, lines), 40);
  assert.equal(calculateCouponDiscount({ productIds: [], discountPercent: 10 }, lines), 65);
});

test('compatibilidad, ids repetidos y alcance inválido', () => {
  assert.deepEqual(linkedIds(new CouponModel({ productId: classic })), [String(classic)]);
  assert.deepEqual(linkedIds({ productIds: [classic, classic] }), [String(classic)]);
  assert.ok(createCouponSchema.safeParse({ code: 'TEST', discountPercent: 15, productIds: [String(classic), String(xxl)] }).success);
  assert.ok(!updateCouponSchema.safeParse({ productIds: ['foo'] }).success);
  assert.ok(!updateCouponSchema.safeParse({ productId: String(classic), productIds: [] }).success);
});

test('redondea una vez por cupón y omite extras en ambas modalidades', () => {
  const lines = [classic, xxl].map(id => ({ ...line(id, 2, 103), precioIngredientes: 500, addons: [{ price: 1000, quantity: 1 }] }));
  for (const second of [true, false]) {
    const expected = second ? 31 : 62;
    assert.equal(preview(lines, [], 15, second), expected);
    assert.equal(calculateCouponDiscount({ ...coupon, discountType: second ? 'second-unit' : 'general' }, lines), expected);
  }
});

test('crear, editar cantidad o agregar otra línea conserva el descuento y la comanda', async t => {
  t.mock.method(ProductModel, 'findById', async () => ({ title: 'Clásica', price: 19999, active: true, controlStock: true }));
  t.mock.method(CouponModel, 'findOne', async () => coupon);
  const single = { productId: String(classic), quantity: 1 };
  const input = { customer: { name: 'Prueba', phone: '1234567890' }, paymentMethod: 'cash', deliveryType: 'pickup', couponCode: 'TEST' } as const;
  const first = await buildOrder({ ...input, couponCode: undefined, items: [single] });
  const original = new OrderModel(first);
  const retained = { ...single, originalIndex: 0 };
  const created = await buildOrder({ ...input, items: [{ ...single, quantity: 2 }] });
  const increased = await buildOrder({ ...input, revision: 0, items: [{ ...retained, quantity: 2 }] }, original);
  const split = await buildOrder({ ...input, revision: 0, items: [retained, single] }, original);
  for (const order of [created, increased, split]) {
    assert.equal(order.discountAmount, 3000);
    assert.equal(order.total, 36998);
    assert.equal(order.items.reduce((sum, item) => sum + (item.stockDebited ?? 0), 0), 2);
  }
  assert.deepEqual(split.items.map(i => i.quantity), [1, 1]);
  assert.equal(original.items[0].quantity, 1);
  const old = new OrderModel({ ...split, discountAmount: 2999.85 });
  const untouched = await buildOrder({ ...input, revision: 0, items: [retained, { ...single, originalIndex: 1 }] }, old);
  assert.equal(untouched.discountAmount, 2999.85);
});
