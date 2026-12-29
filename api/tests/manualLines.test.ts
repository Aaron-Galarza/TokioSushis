import assert from 'node:assert/strict';
import test from 'node:test';
import { changeAddon, changeManualQuantity, groupManualLines, manualUnits } from '../../web/src/features/admin/utils/manualLines';
import { generateComandaHTML } from '../../web/src/features/admin/utils/generateComandaHTML';
import { AdicionalModel } from '../src/modules/adicionales/adicionales.model';
import { CouponModel } from '../src/modules/coupons/coupons.model';
import { ProductModel } from '../src/modules/productos/products.model';
import { OrderModel } from '../src/modules/orders/orders.model';
import { buildOrder } from '../src/modules/orders/orders.service';

const productId = 'a'.repeat(24);
const sauce = { _id: 'b'.repeat(24), title: 'Buenos Aires', price: 1999 };
const line = { productId, lineId: 'a', quantity: 2, title: 'Rolls', price: 12499, ingredientes: [], addons: [] };
const split = changeAddon([line], 'a', sauce, 1, 'b');

test('un adicional modifica una sola unidad y se reagrupa al quitarlo y mantiene separadas las unidades con salsa', () => {
  assert.deepEqual(split.map(i => [i.quantity, i.addons.length]), [[1, 1], [1, 0]]);
  assert.deepEqual(changeAddon(split, 'a', sauce, -1, 'c'), [line]);
  const both = changeAddon(split, 'b', sauce, 1, 'c');
  assert.deepEqual(both.map(i => i.quantity), [1, 1]);
  assert.deepEqual(changeAddon(both, 'a', sauce, -1, 'd').map(i => i.addons.length), [0, 1]);
  assert.equal(line.addons.length, 0);
  assert.equal(changeAddon([...split, { ...line, lineId: 'c', price: 9000 }, { ...line, lineId: 'd', originalIndex: 0 }], 'a', sauce, -1, 'e').length, 3);
});

test('pedido manual y edicion conservan comanda, descuento, precios y stock al separar', async t => {
  let price = line.price;
  t.mock.method(ProductModel, 'findById', async () => ({ ...line, price, active: true, controlStock: true }));
  t.mock.method(AdicionalModel, 'findById', async () => ({ ...sauce, active: true }));
  t.mock.method(CouponModel, 'findOne', async () => ({ discountPercent: 15, discountType: 'second-unit', productIds: [productId] }));
  const input = { customer: { name: 'Prueba', phone: '1234567890' }, paymentMethod: 'cash', deliveryType: 'pickup' } as const;
  const items = split.map(({ productId, quantity, addons }) => ({ productId, quantity, addons }));
  const created = await buildOrder({ ...input, items });
  assert.equal(created.total, 26997);
  const html = generateComandaHTML({ ...created, _id: '12345678', createdAt: new Date() });
  assert.equal(html.match(/1x Buenos Aires/g)?.length, 1);
  assert.equal(html.match(/1x Rolls/g)?.length, 2);
  const original = new OrderModel(await buildOrder({ ...input, items: [{ productId, quantity: 2 }] }));
  price = 16000;
  const edit = { ...input, revision: 0, couponCode: 'TEST', items: items.map(i => ({ ...i, originalIndex: 0 })) };
  for (const debit of [0, 1, 2]) {
    original.items[0].stockDebited = debit;
    const result = await buildOrder(edit, original);
    assert.equal(result.subtotal, 26997);
    assert.equal(result.discountAmount, 1875);
    assert.equal(result.total, 25122);
    assert.equal(result.items.reduce((sum, i) => sum + (i.stockDebited ?? 0), 0), debit);
    const more = await buildOrder({ ...edit, items: [...edit.items, edit.items[1]] }, original);
    assert.equal(more.items.reduce((sum, i) => sum + (i.stockDebited ?? 0), 0), debit + 1);
  }
  await assert.rejects(buildOrder({ ...edit, items: [{ ...edit.items[0], productId: 'c'.repeat(24) }] }, original), /no coincide/);
});

test('tres unidades con tres extras, duplicacion, edicion y carrito coinciden en cada paso', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  } });
  const { useCartStore } = await import('../../web/src/stores/cart.store');
  const cart = useCartStore.getState();
  const product = { id: productId, price: line.price, title: 'Rolls', description: '', category: '', image: '', featured: false, available: true, order: 1 };
  const extra = { id: sauce._id, name: sauce.title, price: sauce.price, active: true, categories: [] };
  let rows = [{ ...line, quantity: 3 }] as typeof split;
  cart.addItem(product, 3, []);
  const check = (units: number, extras: number) => {
    const current = useCartStore.getState().items;
    for (const lines of [current, rows]) {
      assert.equal(lines.reduce((n, i) => n + i.quantity, 0), units);
      assert.ok(lines.every(i => !i.addons.length || i.quantity === 1));
      assert.equal(lines.reduce((n, i) => n + (i.addons[0]?.quantity ?? 0), 0), extras);
    }
    assert.equal(new Set(rows.map(i => i.lineId)).size, rows.length);
    assert.equal(cart.getTotals().subtotal, units * line.price + extras * sauce.price);
  };
  for (let n = 0; n < 9; n++) {
    const index = Math.floor(n / 3);
    rows = changeAddon(rows, rows[index].lineId, sauce, 1, 'new' + n);
    cart.updateItemAddon(index, extra, 1);
    check(3, n + 1);
  }
  assert.equal(cart.getTotals().subtotal, 55488);
  cart.setCoupon({ id: 'test', code: 'TEST', active: true, discountType: 'second-unit', discountPercent: 15 });
  assert.equal(cart.getTotals().discount, 1875);
  rows = changeManualQuantity(rows, 'a', 1, 'copy');
  cart.updateQuantity(0, 2);
  check(4, 12);
  assert.equal(cart.getTotals().discount, 3750);
  for (let n = 0; n < 12; n++) {
    const index = rows.findIndex(i => i.addons.length);
    rows = changeAddon(rows, rows[index].lineId, sauce, -1, 'unused');
    cart.updateItemAddon(index, extra, -1);
    check(4, 11 - n);
  }
  assert.equal(rows.length, 1);
  assert.equal(useCartStore.getState().items.length, 1);
});

test('un pedido anterior se desglosa al editar y conserva el grupo original al guardar sin cambios', () => {
  const old = { ...line, originalIndex: 0, quantity: 3, addons: [{ addonId: sauce._id, title: sauce.title, quantity: 3, price: sauce.price }] };
  const expanded = manualUnits(old);
  assert.equal(expanded.length, 3);
  assert.deepEqual(groupManualLines(expanded, true), [old]);
  assert.equal(groupManualLines(changeAddon(expanded, 'a', sauce, -1, 'x'), true).length, 2);
  const html = generateComandaHTML({ _id: '12345678', createdAt: new Date(), items: [old], subtotal: 55488, total: 55488 });
  assert.match(html, /9x Buenos Aires/);
});
