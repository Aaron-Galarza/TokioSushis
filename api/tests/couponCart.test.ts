// tsx --tsconfig ../web/tsconfig.json --test tests/couponCart.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateComandaHTML } from '../../web/src/features/admin/utils/generateComandaHTML';

test('la salsa separa una unidad, la comanda la detalla y al quitarla vuelve a unirse', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  } });
  const { useCartStore } = await import('../../web/src/stores/cart.store');
  const cart = useCartStore.getState();
  const product = { id: 'classic', title: 'Clásica', price: 19999, description: '', category: '', image: '', featured: false, available: true, order: 1 };
  const sauce = { id: 'extra', name: 'Teriyaki', price: 2499, active: true, categories: [] };
  cart.addItem(product, 2, []);
  cart.setCoupon({ id: 'test', code: 'TEST', active: true, discountType: 'second-unit', discountPercent: 15, productIds: ['classic', 'xxl'] });
  assert.equal(cart.getTotals().total, 36998);
  cart.updateItemAddon(0, sauce, 1);
  const { items } = useCartStore.getState();
  const { subtotal, total, discount } = cart.getTotals();
  assert.equal(total, 39497);
  assert.equal(discount, 3000);
  assert.deepEqual(items.map(i => [i.quantity, i.addons.length]), [[1, 1], [1, 0]]);
  const html = generateComandaHTML({
    _id: '12345678', createdAt: new Date(), subtotal, total, discountAmount: discount, discountPercent: 15, couponCode: 'TEST',
    items: items.map(i => ({ title: i.product.title, quantity: i.quantity, addons: i.addons.map(a => ({ title: a.addon.name, quantity: a.quantity })) })),
  });
  assert.equal(html.match(/1x Clásica/g)?.length, 2);
  assert.equal(html.match(/1x Teriyaki/g)?.length, 1);
  assert.ok(html.includes('3.000') && html.includes('39.497'));
  cart.updateItemAddon(0, sauce, -1);
  assert.deepEqual(useCartStore.getState().items.map(i => i.quantity), [2]);
  assert.equal(cart.getTotals().total, 36998);
  cart.updateQuantity(0, 1);
  assert.equal(cart.getTotals().discount, 0);
});
