import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import sharp from 'sharp';
import { createApp } from '../app.mjs';
import { accessTokenVerifier } from '../auth.mjs';

const issuer = 'https://issuer.example';
const audience = 'urn:salgs:api';
const { privateKey, publicKey } = await generateKeyPair('RS256');
const keySet = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }] });
const mint = (sub, overrides = {}) => new SignJWT({ scope: 'salgs:app', ...overrides })
  .setProtectedHeader({ alg: 'RS256', kid: 'test', typ: 'at+jwt' }).setIssuer(issuer).setSubject(sub)
  .setIssuedAt().setExpirationTime('5m').setAudience(audience).sign(privateKey);
const bearer = async (sub) => ({ authorization: 'Bearer ' + await mint(sub) });
const uploadId = 'd2ed8f73-08da-4a0b-a488-47599362f2bd';

function setup(t) {
  const events = [];
  const store = {
    reserveUpload: async (actor, key) => { events.push(['reserve', actor, key]); return uploadId; },
    commitUpload: async (actor, id, size, write) => { await write(); events.push(['finish', actor, id, size]); },
    createJob: async (actor, uploads, key) => {
      events.push(['job', actor, uploads, key]);
      return { id: uploadId, state: 'queued' };
    },
    getJob: async (actor, jobId) => { events.push(['get', actor, jobId]); return null; },
  };
  const objects = { put: async (key, bytes) => events.push(['put', key, bytes]) };
  const verify = accessTokenVerifier({ issuer, audience, keySet });
  const app = createApp({ verify, store, objects });
  t.after(() => app.close());
  return { app, events, objects };
}

test('rejects missing, forged or scope-less bearer credentials', async (t) => {
  const { app, events } = setup(t);
  const url = '/v1/jobs/' + uploadId;
  for (const value of [undefined, 'Bearer broken', 'Bearer ' + await mint('customer', { scope: 'profile' })]) {
    const r = await app.inject({ method: 'GET', url, headers: value ? { authorization: value } : {} });
    assert.equal(r.statusCode, 401);
  }
  assert.deepEqual(events, []);
});

test('accepts and rewrites a full-resolution image, strips EXIF and hides object keys', async (t) => {
  const { app, events } = setup(t);
  const source = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#214579' } })
    .withMetadata({ orientation: 1 }).jpeg().toBuffer();
  const r = await app.inject({ method: 'POST', url: '/v1/uploads', headers: { ...(await bearer('customer')), 'content-type': 'image/jpeg' }, payload: source });
  assert.equal(r.statusCode, 201);
  assert.deepEqual(r.json(), { id: uploadId });
  assert.deepEqual(events.map(([event]) => event), ['reserve', 'put', 'finish']);
  const saved = await sharp(events[1][2]).metadata();
  assert.equal(saved.width, 1600);
  assert.equal(saved.height, 1000);
  assert.equal(saved.exif, undefined);
  assert.equal(events[0][2], events[1][1]);
});

test('rejects corrupted or mislabelled bytes and does not finalize a failed object write', async (t) => {
  const { app, events, objects } = setup(t);
  const headers = { ...(await bearer('customer')), 'content-type': 'image/jpeg' };
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#214579' } }).png().toBuffer();
  for (const payload of [Buffer.from('fake image'), png]) {
    assert.equal((await app.inject({ method: 'POST', url: '/v1/uploads', headers, payload })).statusCode, 422);
  }
  assert.deepEqual(events, []);
  objects.put = async () => { throw new Error('internal mock error'); };
  const jpeg = await sharp(png).jpeg().toBuffer();
  const r = await app.inject({ method: 'POST', url: '/v1/uploads', headers, payload: jpeg });
  assert.equal(r.statusCode, 503);
  assert.ok(!r.body.includes('internal mock error'));
  assert.deepEqual(events.map(([event]) => event), ['reserve']);
});

test('job payload is bounded and identity comes only from verified subject', async (t) => {
  const { app, events } = setup(t);
  const headers = { ...(await bearer('customer')), 'idempotency-key': 'draft_007' };
  const post = (payload) => app.inject({ method: 'POST', url: '/v1/jobs', headers, payload });
  assert.equal((await post({ upload_ids: [uploadId], user: 'owner' })).statusCode, 400);
  assert.equal((await post({ upload_ids: [uploadId, uploadId] })).statusCode, 400);
  const r = await post({ upload_ids: [uploadId] });
  assert.equal(r.statusCode, 202);
  assert.deepEqual(r.json(), { id: uploadId, state: 'queued' });
  assert.deepEqual(events[0].slice(2), [[uploadId], 'draft_007']);
  assert.match(events[0][1], /^a:[a-f0-9]{64}$/);
  assert.equal((await app.inject({ method: 'GET', url: '/v1/jobs/' + uploadId, headers: await bearer('other') })).statusCode, 404);
  assert.notEqual(events[0][1], events[1][1]);
});
