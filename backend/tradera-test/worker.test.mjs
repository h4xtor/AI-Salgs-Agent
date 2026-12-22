import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { rankCategories } from './worker.mjs';

const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const b64 = bytes => Buffer.from(bytes).toString('base64');
const realFetch = globalThis.fetch;
let db, env, keys, calls;

// Minimal D1 over node:sqlite.
const d1 = sqlite => ({ prepare: sql => ({ bind: (...args) => ({
  first: async () => sqlite.prepare(sql).get(...args) ?? null,
  run: async () => ({ success: true, meta: { changes: sqlite.prepare(sql).run(...args).changes } }),
}) }) });

async function device() {
  const pair = await crypto.subtle.generateKey({ ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const id = Buffer.from(await crypto.subtle.digest('SHA-256', spki)).toString('hex');
  return { ...pair, id, spki: b64(spki) };
}

async function call(path, data, who = keys) {
  const body = new TextEncoder().encode(JSON.stringify(data));
  const stamp = String(Date.now());
  const signedBytes = new Uint8Array(13 + body.length);
  signedBytes.set(new TextEncoder().encode(stamp));
  signedBytes.set(body, 13);
  const proof = b64(await crypto.subtle.sign(algorithm, who.privateKey, signedBytes));
  const res = await worker.fetch(new Request('https://relay.test' + path, { method: 'POST', body,
    headers: { 'content-type': 'application/json', 'content-length': String(body.length), 'x-device': who.id, 'x-time': stamp, 'x-proof': proof } }), env);
  return { status: res.status, data: await res.json() };
}

const tree = [{ id: 1, name: 'Sport & fritid', childCategories: [{ id: 11, name: 'Sparkcyklar', childCategories: [] }, { id: 12, name: 'Cyklar', childCategories: [] }] },
  { id: 2, name: 'Datorer', childCategories: [{ id: 21, name: 'Bärbara datorer', childCategories: [] }] }];

beforeEach(async () => {
  db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  keys = await device();
  db.prepare('INSERT INTO devices (id, spki) VALUES (?, ?)').run(keys.id, keys.spki);
  env = { DB: d1(db), TRADERA_APP_ID: '1008513', TRADERA_PUBLIC_KEY: 'public-key', TRADERA_APP_KEY: 'app-key-secret' };
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    calls.push({ path, method: init.method || 'GET', headers: init.headers, body: init.body && JSON.parse(init.body) });
    const ok = data => new Response(data === undefined ? '' : JSON.stringify(data), { status: 200 });
    if (path === '/v4/auth/token') return ok({ authToken: 'seller-token-xyz', hardExpirationTime: '2099-01-01T00:00:00+01:00' });
    if (path === '/v4/categories') return ok(tree);
    if (path === '/v4/categories/11/attribute-definitions') return ok([{ id: 7, name: 'Skick', minNumberOfValues: 1, possibleTermValues: ['Oanvänt', 'Mycket gott skick', 'Gott skick'] }]);
    if (path === '/v4/listings/items') return ok({ requestId: 501, itemId: 9001 });
    if (/^\/v4\/listings\/items\/501\/(images|commit)$/.test(path)) return ok();
    return new Response('{}', { status: 404 });
  };
});
afterEach(() => { globalThis.fetch = realFetch; db.close(); });

async function connect() {
  const start = await call('/tradera/start', {});
  const url = new URL(start.data.url);
  const login = new URLSearchParams(url.searchParams.get('ruparams')).get('login');
  const page = await worker.fetch(new Request(`https://relay.test/tradera/accept?userId=5678&login=${login}`), env);
  return { url, page };
}

test('unsigned, unknown or unconfigured calls are refused before Tradera is contacted', async () => {
  assert.equal((await worker.fetch(new Request('https://relay.test/tradera/start', { method: 'POST' }), env)).status, 401);
  assert.equal((await call('/tradera/status', {}, await device())).status, 403);
  assert.equal((await worker.fetch(new Request('https://relay.test/tradera/start', { method: 'POST' }), { ...env, TRADERA_APP_KEY: '' })).status, 503);
  assert.deepEqual(calls, []);
});

test('login uses the public key only, stores the seller token encrypted and reports the connection', async () => {
  assert.equal((await call('/tradera/status', {})).data.connected, false);
  const { url, page } = await connect();
  assert.equal(url.origin + url.pathname, 'https://api.tradera.com/token-login');
  assert.equal(url.searchParams.get('appId'), '1008513');
  assert.equal(url.searchParams.get('pkey'), 'public-key');
  assert.ok(url.searchParams.get('skey').length >= 32);
  assert.doesNotMatch(url.href, /app-key-secret/);
  assert.match(await page.text(), /Tradera er forbundet/);
  const tokenCall = calls.find(c => c.path === '/v4/auth/token');
  assert.deepEqual(tokenCall.body, { userId: 5678, secretKey: url.searchParams.get('skey') });
  const stored = db.prepare('SELECT * FROM tradera_accounts').get();
  assert.doesNotMatch(JSON.stringify(stored), /seller-token-xyz/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tradera_logins').get().n, 0, 'the login can only be used once');
  assert.equal((await call('/tradera/status', {})).data.connected, true);
});

test('categories rank Swedish leaf names and conditions come from Tradera', async () => {
  assert.deepEqual(rankCategories([{ id: 11, path: 'Sport › Sparkcyklar' }, { id: 12, path: 'Sport › Cyklar' }], 'Sparkcykel, mörkblå').map(c => c.id), [11]);
  const found = await call('/tradera/categories', { query: 'Sparkcykel mörkblå' });
  assert.equal(found.data.categories[0].id, 11);
  const skick = await call('/tradera/conditions', { categoryId: 11 });
  assert.deepEqual(skick.data, { id: 7, values: ['Oanvänt', 'Mycket gott skick', 'Gott skick'], required: true });
});

test('prepare sends two photos, Swedish text and SEK price as a fixed-price listing and never publishes', async () => {
  await connect();
  const jpeg = b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
  const ready = await call('/tradera/prepare', { title: 'Sparkcykel, mörkblå', description: 'Sparkcykel.\nFärg: mörkblå', priceSek: 370,
    categoryId: 11, condition: { id: 7, value: 'Gott skick' }, images: [jpeg, jpeg] });
  assert.equal(ready.status, 200);
  assert.deepEqual(ready.data, { requestId: 501, itemId: 9001, images: 2 });
  const create = calls.find(c => c.path === '/v4/listings/items');
  assert.equal(create.headers['X-App-Key'], 'app-key-secret');
  assert.equal(create.headers['X-User-Token'], 'seller-token-xyz');
  assert.deepEqual(create.body, { title: 'Sparkcykel, mörkblå', description: 'Sparkcykel.\nFärg: mörkblå', descriptionLanguageCodeIso2: 'sv', categoryId: 11,
    itemType: 3, duration: 30, startPrice: 370, buyItNowPrice: 370,
    attributeValues: { terms: [{ id: 7, values: ['Gott skick'] }] }, autoCommit: false });
  assert.equal(calls.filter(c => c.path.endsWith('/images')).length, 2);
  assert.ok(calls.every(c => !c.path.endsWith('/commit')), 'prepare must never publish');
  const bad = await call('/tradera/prepare', { title: 'x', description: 'y', priceSek: 370.5, categoryId: 11, images: [jpeg] });
  assert.equal(bad.data.error, 'price');
});

test('only the device that prepared a listing can publish it, and only through publish', async () => {
  await connect();
  const jpeg = b64(Buffer.from([0xff, 0xd8, 0xff, 1]));
  await call('/tradera/prepare', { title: 'Sparkcykel', description: 'Sparkcykel.', priceSek: 370, categoryId: 11, images: [jpeg] });
  const other = await device();
  db.prepare('INSERT INTO devices (id, spki) VALUES (?, ?)').run(other.id, other.spki);
  assert.equal((await call('/tradera/publish', { requestId: 501 }, other)).status, 404);
  assert.ok(calls.every(c => !c.path.endsWith('/commit')));
  const done = await call('/tradera/publish', { requestId: 501 });
  assert.deepEqual(done.data, { committed: true, itemId: 9001 });
  assert.equal(calls.filter(c => c.path === '/v4/listings/items/501/commit').length, 1);
});

test('an expired or missing seller token asks for a new login', async () => {
  const jpeg = b64(Buffer.from([0xff, 0xd8, 0xff, 1]));
  const res = await call('/tradera/prepare', { title: 'Sparkcykel', description: 'Sparkcykel.', priceSek: 370, categoryId: 11, images: [jpeg] });
  assert.deepEqual([res.status, res.data.error], [401, 'login']);
});

test('a busy Tradera is asked again with a pause, and a failed publish is never repeated', async () => {
  env.RETRY_MS = 1;
  await connect();
  const inner = globalThis.fetch;
  let refuse = 2, seen = 0, status = 429;
  globalThis.fetch = async (url, init) => /attribute-definitions|commit/.test(url) && (seen++, refuse-- > 0) ? new Response('', { status }) : inner(url, init);
  assert.equal((await call('/tradera/conditions', { categoryId: 11 })).status, 200);
  assert.equal(seen, 3);
  refuse = 9; seen = 0;
  const busy = await call('/tradera/conditions', { categoryId: 11 });
  assert.deepEqual([busy.status, busy.data.error, seen], [429, 'busy', 3]);
  const jpeg = b64(Buffer.from([0xff, 0xd8, 0xff, 1]));
  await call('/tradera/prepare', { title: 'Sparkcykel', description: 'Sparkcykel.', priceSek: 370, categoryId: 11, images: [jpeg] });
  refuse = 9; seen = 0; status = 500;
  assert.equal((await call('/tradera/publish', { requestId: 501 })).status, 502);
  assert.equal(seen, 1);
});
