import assert from 'node:assert/strict';
import test from 'node:test';
import { savedLines, lineAmount } from '../src/modules/orders/orderAmounts';
import { changeAddon, changeManualQuantity, groupManualLines, manualTotal, changeIngredients, submissionLines } from '../../web/src/features/admin/utils/manualLines';
import { generateComandaHTML } from '../../web/src/features/admin/utils/generateComandaHTML';
import { AdicionalModel } from '../src/modules/adicionales/adicionales.model';
import { CouponModel } from '../src/modules/coupons/coupons.model';
import { ProductModel } from '../src/modules/productos/products.model';
import { OrderModel } from '../src/modules/orders/orders.model';
import { buildOrder } from '../src/modules/orders/orders.service';

const productId = 'a'.repeat(24);
const sauce = { _id: 'b'.repeat(24), title: 'Buenos Aires', price: 1999 };
const line = { productId, lineId: 'a', quantity: 2, title: 'Rolls', price: 12499, ingredientes: [], addons: [] };
const grouped = changeAddon([line], 'a', sauce, 1);

test('sumar o quitar salsa no separa productos y cambiar cantidades conserva los extras', () => {
  assert.deepEqual(grouped.map(i => [i.quantity, i.addons.length]), [[2, 1]]);
  assert.deepEqual(changeAddon(grouped, 'a', sauce, -1), [line]);
  const three = changeManualQuantity(grouped, 'a', 1);
  assert.equal(manualTotal(three[0]), 39496);
  assert.equal(manualTotal(changeManualQuantity(three, 'a', -2)[0]), 14498);
  assert.equal(groupManualLines([...grouped, { ...line, lineId: 'c', price: 9000 }]).length, 2);
});

test('pedido manual y edicion conservan comanda, descuento, precios y stock al aumentar la cantidad', async t => {
  let price = line.price;
  t.mock.method(ProductModel, 'findById', async () => ({ ...line, price, active: true, controlStock: true }));
  t.mock.method(AdicionalModel, 'findById', async () => ({ ...sauce, active: true }));
  t.mock.method(CouponModel, 'findOne', async () => ({ discountPercent: 15, discountType: 'second-unit', productIds: [productId] }));
  const input = { customer: { name: 'Prueba', phone: '1234567890' }, paymentMethod: 'cash', deliveryType: 'pickup' } as const;
  const items = grouped.map(({ productId, quantity, addons }) => ({ productId, quantity, addons }));
  const created = await buildOrder({ ...input, items });
  assert.equal(created.total, 26997);
  const html = generateComandaHTML({ ...created, _id: '12345678', createdAt: new Date() });
  assert.equal(html.match(/1x Buenos Aires/g)?.length, 1);
  assert.equal(html.match(/2x Rolls/g)?.length, 1);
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
    const more = await buildOrder({ ...edit, items: [{ ...edit.items[0], quantity: 2 }, { ...edit.items[0], quantity: 1, addons: [] }] }, original);
    assert.equal(more.items.reduce((sum, i) => sum + (i.stockDebited ?? 0), 0), debit + 1);
  }
  await assert.rejects(buildOrder({ ...edit, items: [{ ...edit.items[0], productId: 'c'.repeat(24) }] }, original), /no coincide/);
});

test('carrito y pedido manual separan por ingredientes, conservan salsas y suman al reagrupar', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  } });
  const { useCartStore } = await import('../../web/src/stores/cart.store');
  const cart = useCartStore.getState();
  const product = { id: productId, price: line.price, title: 'Rolls', description: '', category: '', image: '', featured: false, available: true, order: 1 };
  const extra = { id: sauce._id, name: sauce.title, price: sauce.price, active: true, categories: [] };
  let rows = changeManualQuantity(grouped, 'a', 1);
  cart.addItem(product, 1, []);
  cart.updateItemAddon(0, extra, 1);
  cart.addItem(product, 2, []);
  const check = (amount: number) => {
    const current = useCartStore.getState().items;
    assert.deepEqual(current.map(i => [i.quantity, i.addons[0]?.quantity]), rows.map(i => [i.quantity, i.addons[0]?.quantity]));
    assert.equal(cart.getTotals().subtotal, amount);
    assert.equal(rows.reduce((sum, i) => sum + manualTotal(i), 0), amount);
  };
  check(39496);
  for (let i = 2; i <= 9; i++) {
    rows = changeAddon(rows, 'a', sauce, 1);
    cart.updateItemAddon(0, extra, 1);
    assert.equal(rows.length, 1);
    check(37497 + 1999 * i);
  }
  const ingredients = [{ grupoId: 'g', ingredienteId: 'i', cantidad: 1, precio: 500, grupoNombre: 'Sabor', ingredienteNombre: 'Extra' }];
  rows = changeIngredients(rows, 'a', ingredients, line.price, 'b');
  cart.updateItemIngredients(0, ingredients, product);
  assert.equal(rows.length, 2);
  check(55988);
  rows = changeAddon(rows, 'b', sauce, 1);
  cart.updateItemAddon(1, extra, 1);
  rows = changeIngredients(rows, 'b', [], line.price, 'c');
  cart.updateItemIngredients(1, [], product);
  assert.equal(rows.length, 1);
  check(57487);
  cart.updateQuantity(0, 1);
  rows = changeManualQuantity(rows, 'a', -2);
  check(32489);
});

test('reconoce los importes anteriores sin multiplicar un pedido nuevo', () => {
  const items = [{ ...grouped[0], quantity: 3 }];
  for (const [subtotal, count] of [[43494, 3], [39496, 1]]) {
    const lines = savedLines({ items, subtotal });
    assert.equal(lines[0].addons?.[0].quantity, count);
    assert.equal(lineAmount(lines[0]), subtotal);
  }
  assert.equal(items[0].addons[0].quantity, 1);
});

test('al editar, dos filas anteriores se ven juntas y conservan cantidades, origen y extras al guardar', () => {
  const first = { ...grouped[0], quantity: 1, originalIndex: 0 };
  const second = { ...first, originalIndex: 1, lineId: 'b' };
  const prior = [first, second];
  const rows = groupManualLines(prior);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].addons[0].quantity, 2);
  const describe = (rows: typeof grouped) => rows.map(i => [i.originalIndex, i.quantity, i.addons[0]?.quantity]);
  assert.deepEqual(describe(submissionLines(rows, prior)), [[0, 1, 1], [1, 1, 1]]);
  assert.deepEqual(describe(submissionLines(changeManualQuantity(rows, 'a', -1), prior)), [[0, 1, 2]]);
  assert.deepEqual(describe(submissionLines(changeManualQuantity(rows, 'a', 1), prior)), [[0, 2, 1], [1, 1, 1]]);
  const more = changeAddon(rows, 'a', sauce, 1);
  assert.deepEqual(describe(submissionLines(more, prior)), [[0, 1, 2], [1, 1, 1]]);
});
