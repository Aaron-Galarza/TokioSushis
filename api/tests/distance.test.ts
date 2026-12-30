import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../src/utils/AppError';
import { calculateDistanceKm } from '../src/utils/distance';

function mockMapboxFetch(t: TestContext, response: () => Response | Promise<Response>) {
  const original = {
    token: process.env.MAPBOX_TOKEN,
    lat: process.env.STORE_LAT,
    lng: process.env.STORE_LNG,
  };
  process.env.MAPBOX_TOKEN = 'mock-token';
  process.env.STORE_LAT = '-27.4559739';
  process.env.STORE_LNG = '-59.0020127';
  t.after(() => {
    if (original.token === undefined) delete process.env.MAPBOX_TOKEN;
    else process.env.MAPBOX_TOKEN = original.token;
    if (original.lat === undefined) delete process.env.STORE_LAT;
    else process.env.STORE_LAT = original.lat;
    if (original.lng === undefined) delete process.env.STORE_LNG;
    else process.env.STORE_LNG = original.lng;
  });
  return t.mock.method(globalThis, 'fetch', async () => response());
}

type TestContext = Parameters<Parameters<typeof test>[1]>[0];

const mapboxResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('usa una única ruta válida y solicita alternatives=true conservando mapbox/driving', async t => {
  const fetchMock = mockMapboxFetch(t, () => mapboxResponse({ routes: [{ distance: 6_250 }] }));

  assert.equal(await calculateDistanceKm(-27.4, -58.9), 6.25);
  const [requestUrl] = fetchMock.mock.calls[0].arguments;
  assert.match(String(requestUrl), /directions\/v5\/mapbox\/driving\//);
  assert.equal(new URL(String(requestUrl)).searchParams.get('alternatives'), 'true');
});

test('elige la ruta válida más corta aunque no sea la primera', async t => {
  mockMapboxFetch(t, () => mapboxResponse({ routes: [
    { distance: 8_400 },
    { distance: 6_125 },
    { distance: 7_300 },
  ] }));

  assert.equal(await calculateDistanceKm(-27.4, -58.9), 6.13);
});

test('continúa usando la ruta única cuando Mapbox no devuelve alternativas', async t => {
  mockMapboxFetch(t, () => mapboxResponse({ routes: [{ distance: 3_000 }] }));

  assert.equal(await calculateDistanceKm(-27.4, -58.9), 3);
});

test('rechaza respuestas sin rutas o con distancias faltantes e inválidas', async t => {
  const invalidResponses = [
    { routes: [] },
    { routes: [{}, { distance: null }, { distance: '3000' }, { distance: -1 }] },
  ];

  for (const body of invalidResponses) {
    await t.test(JSON.stringify(body), async subtest => {
      mockMapboxFetch(subtest, () => mapboxResponse(body));
      await assert.rejects(
        calculateDistanceKm(-27.4, -58.9),
        (error: unknown) => error instanceof AppError && error.statusCode === 400,
      );
    });
  }
});

test('propaga el error de proveedor como error de servicio no disponible', async t => {
  mockMapboxFetch(t, () => mapboxResponse({ message: 'provider error' }, 503));

  await assert.rejects(
    calculateDistanceKm(-27.4, -58.9),
    (error: unknown) => error instanceof AppError && error.statusCode === 503,
  );
});

test('convierte metros a kilómetros redondeando a dos decimales', async t => {
  mockMapboxFetch(t, () => mapboxResponse({ routes: [{ distance: 1_234 }] }));

  assert.equal(await calculateDistanceKm(-27.4, -58.9), 1.23);
});
