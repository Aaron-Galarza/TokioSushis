import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { toWhatsAppPhone } from '../../web/src/lib/whatsappPhone';
import { formatWhatsAppLink, formatOrderReadyWhatsAppLink } from '../../web/src/features/admin/utils/whatsappMessage';
import { isMapboxPoint, localStreetQuery, sameBlock, matchAddress, mapboxAddressSuggestions, mapboxFallbackQuery, needsManualMapSelection, searchAddress, matchesRequestedHouseNumber, requestedHouseNumber } from '../../web/src/features/checkout/utils/addressMatch';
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

test('reconoce Alvear con prefijo postal y rechaza otra calle o altura', () => {
  const result = { placeName: 'BAF, Av. Alvear 231, H3500 Resistencia, Chaco, Argentina' };
  for (const input of ['Avenida Alvear 231', 'Av. Alvear 231', 'Alvear al 231', 'Alvear 231, Resistencia']) {
    assert.equal(requestedHouseNumber(input), '231');
    assert.equal(matchAddress(result, searchAddress(input), '231')[0]?.placeName, result.placeName.slice(5));
  }
  assert.equal(requestedHouseNumber('Alvear 5'), '5');
  assert.deepEqual(matchAddress(result, 'Belgrano 231', '231'), []);
  assert.deepEqual(matchAddress(result, 'Alvear 23', '23'), []);
  assert.deepEqual(matchAddress({ ...result, houseNumber: '232' }, 'Alvear 231', '231'), []);
});

test('normaliza abreviaturas y exige confirmar una posible errata', () => {
  assert.equal(searchAddress('Avda. Sarmiento N° 152'), 'Avenida Sarmiento 152');
  const candidate = { placeName: 'Avenida Sarmiento 152', approximate: false };
  assert.equal(matchAddress(candidate, 'Sarmieto 152', '152')[0]?.approximate, true);
  assert.deepEqual(matchAddress(candidate, 'Sarmieto 153', '153'), []);
  assert.deepEqual(matchAddress(candidate, 'San Martín 152', '152'), []);
});

test('contrasta el nombre completo con la calle corta solo en la misma zona', () => {
  const hint = { street: 'Avenida Carlos María de Alvear', lat: -27.455797, lng: -58.995611 };
  const query = hint.street + ' 231';
  assert.equal(localStreetQuery(query, '231', hint), 'alvear 231');
  assert.equal(localStreetQuery(query, '231'), query);
  assert.equal(sameBlock(hint, { lat: -27.4557803, lng: -58.9958065 }), true);
  assert.equal(sameBlock(hint, { lat: -27.458, lng: -58.9958065 }), false);
});

test('Mapbox tiene prioridad con calle y altura verificadas aunque la confianza global sea baja', () => {
  const exact = { street: 'matched', address_number: 'matched', confidence: 'low' };
  const point = { accuracy: 'point' };
  assert.ok(isMapboxPoint({ match_code: exact, coordinates: point }));
  assert.ok(isMapboxPoint({ match_code: exact, coordinates: { accuracy: 'rooftop' } }));
  assert.ok(!isMapboxPoint({ match_code: exact, coordinates: { accuracy: 'interpolated' } }));
  assert.ok(!isMapboxPoint({ match_code: { ...exact, address_number: 'plausible' }, coordinates: point }));
  assert.ok(!isMapboxPoint({ match_code: { ...exact, street: 'unmatched' }, coordinates: point }));
  assert.ok(!isMapboxPoint());
});

test('ofrece alternativas de Mapbox solo cuando no hay una coincidencia exacta', () => {
  const nearby = { placeName: 'Pio XII 175, Resistencia', featureType: 'address', approximate: false };
  const street = { placeName: 'Pio XII, Resistencia', featureType: 'street', approximate: false };
  const city = { placeName: 'Resistencia', featureType: 'place', approximate: false };
  const exact = { placeName: 'Pio XII 176, Resistencia', featureType: 'address', approximate: false };
  assert.deepEqual(mapboxAddressSuggestions([nearby, street, city], 'Pio XII 176', '176'), [
    { ...nearby, approximate: true }, { ...street, approximate: true },
  ]);
  assert.deepEqual(mapboxAddressSuggestions([nearby, exact], 'Pio XII 176', '176'), [exact]);
  assert.deepEqual(mapboxAddressSuggestions([city], 'Pio XII 176', '176'), []);
});

test('simplifica la búsqueda de Mapbox solo cuando puede evitar repetir la misma consulta', () => {
  assert.equal(mapboxFallbackQuery('Av. Alvear 231'), 'Alvear');
  assert.equal(mapboxFallbackQuery('Liniers 176'), 'Liniers');
  assert.equal(mapboxFallbackQuery('Av Alvear'), 'Alvear');
  assert.equal(mapboxFallbackQuery('Liniers'), null);
});

test('selecciona Google directamente y mantiene la confirmación de Mapbox aproximado', () => {
  assert.equal(needsManualMapSelection({ provider: 'google', approximate: true }, true), false);
  assert.equal(needsManualMapSelection({ provider: 'google', approximate: false }, true), false);
  assert.equal(needsManualMapSelection({ provider: 'mapbox', approximate: true }, true), true);
  assert.equal(needsManualMapSelection({ provider: 'mapbox', approximate: false }, true), false);
  assert.equal(needsManualMapSelection({ provider: 'mapbox', approximate: true }, false), false);
});
