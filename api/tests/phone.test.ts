import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePhone } from '../src/utils/phone';
import { createOrderSchema } from '../src/modules/orders/orders.schema';
import { normalizePhone as normalizeClient } from '../../web/src/lib/phone';

const expected = '5493624123456';
const formats = [
  '+54 9 362 412-3456', '+54 (9) 362 412-3456',
  '0054 9 362 4123456', '+5493624123456', ' 549 362 412 3456 ',
];

for (const input of formats) {
  test(`frontend y API normalizan ${input}`, () => {
    assert.equal(normalizePhone(input), expected);
    assert.equal(normalizeClient(input), expected);
  });
}

for (const input of ['', '123456', '1234567890123456',
  'llamame al 3624123456', '3624123456 ext 1', '++54 9 362 4123456',
  '0000000000', '1111111111', '3624123456/3624123457', '+54 9 362 4123456'.repeat(4)]) {
  test(`frontend y API rechazan ${JSON.stringify(input)}`, () => {
    assert.equal(normalizePhone(input), null);
    assert.equal(normalizeClient(input), null);
  });
}

test('acepta números de otras provincias y países sin listas de códigos de área', () => {
  for (const value of ['+54 9 11 2345-6789', '+54 9 351 234-5678', '+54 9 2317 42-1234',
    '+1 (202) 555-0123', '+34 612 345 678', '+55 (11) 91234-5678', '+598 99 123 456',
    '+44 7700 900123', '+54 9 999 4123456', '3624123456', '1234567', '123456789012345']) {
    assert.notEqual(normalizePhone(value), null);
    assert.equal(normalizePhone(value), normalizeClient(value));
  }
});

const payload = (phone: string, phoneConfirmation?: string) => ({
  customer: { name: 'Prueba', phone, ...(phoneConfirmation === undefined ? {} : { phoneConfirmation }) },
  items: [{ productId: '0123456789abcdef01234567', quantity: 1 }],
  deliveryType: 'pickup', paymentMethod: 'cash',
});

test('guarda dígitos sin separadores y no persiste la confirmación', () => {
  const parsed = createOrderSchema.parse(payload(formats[0], formats[1]));
  assert.deepEqual(parsed.customer, { name: 'Prueba', phone: expected });
});

test('rechaza dos números válidos diferentes', () => {
  const result = createOrderSchema.safeParse(payload(expected, '+5493624123457'));
  assert.equal(result.success, false);
  if (!result.success) assert.ok(result.error.issues.some(issue => issue.path.join('.') === 'customer.phoneConfirmation'));
});

test('rechaza teléfono o confirmación inválidos en el backend', () => {
  assert.equal(createOrderSchema.safeParse(payload('123', expected)).success, false);
  assert.equal(createOrderSchema.safeParse(payload(expected, 'abc')).success, false);
});

test('los pedidos de caja pueden omitir confirmación, pero deben usar un teléfono válido', () => {
  assert.equal(createOrderSchema.safeParse(payload(formats[1])).success, true);
  assert.equal(createOrderSchema.safeParse(payload('123')).success, false);
});
