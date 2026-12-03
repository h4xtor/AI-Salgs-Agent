import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraderaTestProvider } from '../tradera-test-provider.mjs';

const item = { category: 'sweatshirt', brand: 'Adidas', description: 'Trefoil', size: 'XL', consent: true };
const config = {
  deployment: 'test', enabled: true, appId: 'fixture-id', appKey: 'fixture-key',
  verifiedLeafCategories: { sweatshirt: 101 }, // Synthetic mapping, not a real category.
};
const quote = { low: 100, suggested: 225, high: 340, currency: 'SEK' };
const never = () => { throw new Error('Unexpected upstream call'); };

test('only an explicitly enabled TEST deployment with credentials can start', async () => {
  for (const opts of [{ deployment: 'prod' }, { enabled: false }, { appKey: '' }, { appId: null }]) {
    const source = createTraderaTestProvider({ ...config, ...opts, fetcher: never });
    assert.deepEqual(await source(item), { state: 'disabled' });
  }
});
test('rejects missing consent, unconfigured category, invalid or extraneous input', async () => {
  for (const facts of [
    { ...item, consent: false }, { ...item, category: 'jacket' }, { ...item, size: 'http://example.test/x' },
    { ...item, description: 'a'.repeat(90) }, { ...item, photo: 'data:image/jpeg;base64,abc' },
    { ...item, brand: 'Lennart@example.test' }, { ...item, category: '__proto__' }
  ]) {
    const source = createTraderaTestProvider({ ...config, fetcher: never });
    assert.deepEqual(await source(facts), { state: 'invalid' });
  }
});
test('sends only reviewed structured text and a verified category, with server-only headers', async () => {
  let calls = 0;
  const source = createTraderaTestProvider({ ...config, fetcher: async (url, opts) => {
    calls++;
    assert.equal(url.origin + url.pathname, 'https://api.tradera.com/v4/pricing/suggestion');
    assert.deepEqual([...url.searchParams], [['query', 'Adidas Trefoil XL'], ['categoryId', '101']]);
    assert.deepEqual(opts.headers, { Accept: 'application/json', 'X-App-Id': 'fixture-id', 'X-App-Key': 'fixture-key' });
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.cache, 'no-store');
    assert.ok(opts.signal instanceof AbortSignal);
    return Response.json({ ...quote, untrusted: 'omitted' });
  } });
  assert.deepEqual(await source(item), { state: 'ready', quote: { ...quote, source: 'Tradera', basis: 'comparable_sold' } });
  assert.equal(calls, 1);
});
test('maps insufficient, malformed, unauthorized, busy and network errors without inventing a price', async () => {
  for (const [responder, state] of [
    [() => Response.json({ currency: 'SEK' }), 'insufficient'],
    [() => Response.json({ ...quote, currency: 'DKK' }), 'unavailable'],
    [() => Response.json({ ...quote, suggested: 999 }), 'unavailable'],
    [() => Response.json({ ...quote, low: '100' }), 'unavailable'],
    [() => new Response('quota', {status:429}), 'busy'],
    [() => new Response('credentials', {status:401}), 'unavailable'],
    [() => { throw new Error('private upstream details'); }, 'unavailable'],
  ]) {
    const source = createTraderaTestProvider({ ...config, fetcher: responder });
    assert.deepEqual(await source(item), { state });
  }
});
