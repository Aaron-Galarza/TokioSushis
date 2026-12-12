import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { toWhatsAppPhone } from '../../web/src/lib/whatsappPhone';
import { formatWhatsAppLink, formatOrderReadyWhatsAppLink } from '../../web/src/features/admin/utils/whatsappMessage';
import { matchesRequestedHouseNumber, requestedHouseNumber } from '../../web/src/features/checkout/utils/addressMatch';
import { OrderRow } from '../../web/src/features/admin/components/OrdersRows';

const webRequire = createRequire(path.resolve(__dirname, '../../web/package.json'));
const { createElement } = webRequire('react');
const { renderToStaticMarkup } = webRequire('react-dom/server');

const cases = [
  ['3624123456', '5493624123456'],
  ['03624123456', '5493624123456'],
  ['0362 15 412-3456', '5493624123456'],
  ['362 15 4123456', '5493624123456'],
  ['93624123456', '5493624123456'],
  ['+54 362 412-3456', '5493624123456'],
  ['543624123456', '5493624123456'],
  ['+54 9 362 412-3456', '5493624123456'],
  ['0054 9 362 412-3456', '5493624123456'],
  ['5493624123456', '5493624123456'],
  ['11 2345-6789', '5491123456789'],
  ['3794123456', '5493794123456'],
  ['2317 42-1234', '5492317421234'],
  ['3924123456', '5493924123456'], // No geographic allowlist on existing records.
  ['+1 (202) 555-0123', '12025550123'],
  ['12025550123', '12025550123'],
  ['12151234567', '12151234567'],
  ['13151234567', '13151234567'],
  ['+34 612 345 678', '34612345678'],
  ['34612345678', '34612345678'],
  ['+55 (11) 91234-5678', '5511912345678'],
  ['5511912345678', '5511912345678'],
  ['+598 99 123 456', '59899123456'],
  ['59899123456', '59899123456'],
  ['+44 7700 900123', '447700900123'],
  ['0044 7700 900123', '447700900123'],
] as const;

const order = {
  _id: '6b135f5b6d8c31861022d140', customer: { name: 'Cliente de prueba' },
  items: [{ title: 'Rolls', quantity: 2, ingredientes: [{ cantidad: 1, ingredienteNombre: 'Atún', grupoNombre: 'Sabor' }] }],
  total: 18000, subtotal: 20000, discountAmount: 2000, paymentMethod: 'cash', deliveryType: 'pickup',
};

for (const [input, expected] of cases) {
  test(`el enlace abre el destino correcto para ${input}`, () => {
    assert.equal(toWhatsAppPhone(input), expected);
    for (const status of ['pending', 'in-preparation', 'ready', 'delivered', 'cancelled']) {
      const link = new URL(formatWhatsAppLink(input, { ...order, status }));
      assert.equal(link.origin, 'https://wa.me');
      assert.equal(link.pathname, `/${expected}`);
      if (status !== 'cancelled') assert.ok(link.searchParams.get('text')?.includes('#d140'));
    }
    const ready = new URL(formatOrderReadyWhatsAppLink(input, order));
    assert.equal(ready.pathname, `/${expected}`);
    assert.ok(ready.searchParams.get('text')?.includes('ya está listo'));
  });

  test(`el teléfono visible del panel lleva al chat correcto para ${input}`, () => {
    const markup = renderToStaticMarkup(createElement(OrderRow, {
      order: { ...order, customer: { name: 'Prueba', phone: input }, createdAt: '2026-12-05T12:00:00Z', status: 'pending' },
      expanded: false, onToggle() {}, onStatus() {}, async onDelete() {},
    }));
    assert.ok(markup.includes(`href="https://wa.me/${expected}?text=`));
    assert.ok(markup.includes('target="_blank"'));
    assert.ok(markup.includes('rel="noopener noreferrer"'));
  });
}

test('mantiene textos y personalización sin convertir un estado en otro', () => {
  const text = (status: string) => new URL(formatWhatsAppLink('3624123456', { ...order, status })).searchParams.get('text')!;
  assert.match(text('pending'), /Recibimos tu pedido/);
  assert.match(text('pending'), /Atún/);
  assert.match(text('pending'), /Descuento/);
  assert.doesNotMatch(text('pending'), /¿Confirmamos así o querés agregar algo/);
  assert.match(text('in-preparation'), /Estamos preparando/);
  assert.doesNotMatch(text('in-preparation'), /¿Está todo bien así\?/);
  assert.doesNotMatch(text('in-preparation'), /Si querés sumar algo/);
  assert.match(text('delivered'), /cómo estuvo tu pedido/);
  assert.equal(formatWhatsAppLink('3624123456', { ...order, status: 'ready' }), formatOrderReadyWhatsAppLink('3624123456', order));
});

test('el aviso de pedido listo omite el monto para transferencias', () => {
  const readyText = (paymentMethod: string) => new URL(formatOrderReadyWhatsAppLink('3624123456', {
    ...order,
    paymentMethod,
    status: 'ready',
  })).searchParams.get('text')!;

  assert.match(readyText('transferencia'), /Forma de Pago: Transferencia/);
  assert.doesNotMatch(readyText('transferencia'), /Monto a abonar/);
  assert.match(readyText('cash'), /Monto a abonar: \$18\.000/);
});

test('detecta altura exacta y descarta sugerencias de calle sin número o con otra altura', () => {
  assert.equal(requestedHouseNumber('PIO XII 176'), '176');
  assert.equal(requestedHouseNumber('Av. 9 de Julio 176'), '176');
  assert.equal(requestedHouseNumber('PIO XII 176 bis'), '176 bis');
  assert.equal(requestedHouseNumber('PIO XII'), null);
  assert.equal(matchesRequestedHouseNumber('PIO XII 176, Resistencia, Chaco', '176'), true);
  assert.equal(matchesRequestedHouseNumber('PIO XII 176 bis, Resistencia, Chaco', '176 bis'), true);
  assert.equal(matchesRequestedHouseNumber('PIO XII, Resistencia, Chaco', '176'), false);
  assert.equal(matchesRequestedHouseNumber('PIO XII 175, Resistencia, Chaco', '176'), false);
});

for (const phone of ['', '12345678', '123456789', '0000000000', 'abc', '3624123456/3794123456']) {
  test(`no inventa un chat para un teléfono incompleto: ${JSON.stringify(phone)}`, () => {
    assert.equal(toWhatsAppPhone(phone), null);
    assert.equal(formatWhatsAppLink(phone, order), '#');
    assert.equal(formatOrderReadyWhatsAppLink(phone, order), '#');
  });
}
