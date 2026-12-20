import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../app.mjs';
import { createListingProviders, listingComparables } from '../listing-providers.mjs';

const fixedItem = (id, title, extras = {}) => ({
  itemId: 'v1|' + id + '|0', title, itemWebUrl: 'https://www.ebay.de/itm/' + id,
  conditionId: '3000', buyingOptions: ['FIXED_PRICE'],
  price: { value: '50.00', currency: 'EUR' }, ...extras,
});

test('price evidence rejects lookalike model numbers, bogus URLs, auctions and duplicate items', () => {
  const exact = fixedItem('123456789001', 'Sony WH-1000XM5 Kopfhörer');
  const items = [
    exact, exact, fixedItem('123456789002', 'Sony WH-1000XM50'),
    fixedItem('123456789003', 'Sony WH-1000XM5', { itemWebUrl: 'https://ebay.de.example/itm/123456789003' }),
    fixedItem('123456789004', 'Sony WH-1000XM5', { buyingOptions: ['AUCTION'] }),
    fixedItem('123456789005', 'Ersatzkabel für Sony WH-1000XM5'),
    fixedItem('123456789006', 'Sony WH-1000XM5 Pro'),
  ];
  const [match, ...other] = listingComparables(items, { brand: 'Sony', model: 'WH-1000XM5' }, 'text');
  assert.equal(other.length, 0);
  assert.equal(match.match, 'model');
  assert.equal(match.type, 'udbudt');
  assert.equal(match.pris, 50);
  assert.equal(match.url, 'https://www.ebay.de/itm/123456789001');
  assert.ok(Date.parse(match.checkedAt));
});

test('text furniture search keeps matching chairs after earlier accessory hits', () => {
  const parts = Array.from({ length: 12 }, (_, i) => fixedItem(String(123456789100 + i), 'Secretlab Titan Evo Gamingstuhl Kissen'));
  const chairs = [fixedItem('123456789001', 'Secretlab Titan Evo Gamingstuhl'),
    fixedItem('123456789002', 'Secret Lab Titan Evo Gamingstuhl')];
  const input = { brand: 'SECRET LAB', model: 'TITAN EVO', product: 'Gamingstuhl', itemType: 'furniture' };
  const results = listingComparables([...parts, ...chairs], input, 'text');
  assert.deepEqual(results.slice(-2).map((c) => c.id), ['123456789001', '123456789002']);
});

test('visual hits require corroboration and stay distinct from model matches', () => {
  const items = [
    fixedItem('123456789001', 'Nike rote Sneaker'),
    fixedItem('123456789002', 'Adidas rote Sneaker'),
    fixedItem('123456789003', 'Nike schwarze Sneaker'),
    fixedItem('123456789004', 'Nike rote Jacke'),
  ];
  const result = listingComparables(items, { brand: 'Nike', itemType: 'shoes', variant: 'rød' }, 'visual');
  assert.deepEqual(result.map((c) => [c.titel, c.match]), [['Nike rote Sneaker', 'visual']]);
});

test('unsafe or unavailable moderation prevents image search, publishing and storage', async (t) => {
  const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#448899' } }).jpeg().toBuffer();
  let moderation = 'restricted';
  let sentToSearch = 0;
  let stored = 0;
  const app = createApp({
    verify: async () => null,
    mobile: { verify: async (header) => header === 'Bearer good' ? 'actor' : null, limit: async () => true },
    store: { reserveUpload: async () => { stored++; } },
    assist: {
      moderate: async () => { if (moderation === 'unavailable') throw Error(); return moderation; },
      search: async () => [],
      visual: async () => { sentToSearch++; return { comps: [], specs: [] }; },
    },
  });
  t.after(() => app.close());
  const image = 'data:image/jpeg;base64,' + photo.toString('base64');
  const headers = { authorization: 'Bearer good' };
  const visual = (payload) => app.inject({ method: 'POST', url: '/v1/listings/visual', headers, payload });
  assert.equal((await visual({ image, itemType: 'shoes' })).statusCode, 400);
  assert.equal((await visual({ image, model: 'A12', consent: true })).statusCode, 422);
  assert.equal((await visual({ image, itemType: 'shoes', consent: true })).statusCode, 422);
  assert.equal((await app.inject({ method: 'POST', url: '/v1/listings/check', headers, payload: { images: [image], consent: true } })).statusCode, 422);
  assert.equal((await app.inject({ method: 'POST', url: '/v1/uploads', headers: { ...headers, 'content-type': 'image/jpeg', 'x-image-consent': '1' }, payload: photo })).statusCode, 422);
  moderation = 'unavailable';
  assert.equal((await visual({ image, itemType: 'shoes', consent: true })).statusCode, 503);
  assert.equal(stored, 0);
  assert.equal(sentToSearch, 0);
  moderation = 'allowed';
  assert.equal((await visual({ image, model: 'A12', consent: true })).statusCode, 200);
  assert.equal(sentToSearch, 1);
  const rate = await app.inject({ method: 'POST', url: '/v1/listings/prices', headers, payload: { query: 'Sony' } });
  assert.equal(rate.statusCode, 200);
  assert.equal(rate.headers['x-ratelimit-limit'], '120');
  assert.equal((await app.inject({ method: 'POST', url: '/v1/listings/prices', payload: { query: 'Sony' } })).statusCode, 401);
});

test('provider wire requests use bounded searches, refresh a rejected token and only accept complete moderation', async () => {
  let tokens = 0;
  let verdict = 'allowed';
  const calls = [];
  const api = createListingProviders({
    ebayId: 'fixture', ebaySecret: 'fixture', ebayEnvironment: 'approved-production',
    moderationKey: 'fixture', moderationModel: 'gemini-test',
    fetcher: async (url, options) => {
      url = new URL(url);
      calls.push([url, options]);
      if (url.pathname.endsWith('/token')) return Response.json({ access_token: 'token' + ++tokens, expires_in: 7200 });
      if (url.hostname === 'generativelanguage.googleapis.com') return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify([verdict]) }] } }],
      });
      if (options.headers.authorization === 'Bearer token1') return new Response(null, { status: 401 });
      return Response.json({ total: 1, itemSummaries: [fixedItem('123456789001', 'Nike Sneaker XY-123')] });
    },
  });
  const jpeg = Buffer.from('jpeg-fixture');
  const [text] = await api.search({ brand: 'Nike', model: 'XY-123', query: 'Nike Sneaker' });
  const [visual] = await api.search({ brand: 'Nike', itemType: 'shoes' }, { image: jpeg });
  assert.equal(tokens, 2);
  assert.equal(text.match, 'model');
  assert.equal(visual.match, 'visual');
  const [url, request] = calls.find(([url]) => url.pathname.endsWith('search_by_image'));
  assert.equal(url.searchParams.get('filter'), 'buyingOptions:{FIXED_PRICE}');
  assert.equal(request.headers['x-ebay-c-marketplace-id'], 'EBAY_DE');
  assert.equal(JSON.parse(request.body).image, jpeg.toString('base64'));
  assert.equal(await api.moderate([jpeg]), 'allowed');
  verdict = 'uncertain';
  assert.equal(await api.moderate([jpeg]), 'restricted');
  assert.equal(JSON.parse(calls.at(-1)[1].body).contents[0].parts[0].inlineData.data, jpeg.toString('base64'));
  await assert.rejects(api.moderate([jpeg, jpeg]), /invalid moderation/);
});

test('web labels fail closed without credentials or quota and send a single image', async () => {
  let calls = 0;
  const fetcher = async (url, opts) => {
    calls++;
    assert.equal(new URL(url).hostname, 'vision.googleapis.com');
    const { requests } = JSON.parse(opts.body);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].features.map(f => f.type), ['WEB_DETECTION']);
    return Response.json({ responses: [{ webDetection: { bestGuessLabels: [{ label: 'bicycle' }] } }] });
  };
  const image = Buffer.from('fixture');
  for (const options of [{}, { googleVisionKey: 'fixture', reserveWeb: async () => false }]) {
    assert.equal((await createListingProviders({ fetcher, ...options }).webLabels(image)).available, false);
  }
  assert.equal(calls, 0);
  const api = createListingProviders({ fetcher, googleVisionKey: 'fixture', reserveWeb: async () => true });
  assert.deepEqual(await api.webLabels(image), { labels: ['bicycle'], available: true });
  assert.equal(calls, 1);
});
