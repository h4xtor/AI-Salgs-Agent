import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../app.mjs';
import { createTurnstileCheck, registerMobileLogin } from '../mobile-login.mjs';

test('Turnstile validation is bound to the login action, origin and handoff', async () => {
  const fixture = { success: true, hostname: 'salgs.example.com', action: 'app_login', cdata: 'flow' };
  const challenge = createTurnstileCheck({ secret: 'fixture-secret', hostname: fixture.hostname,
    fetcher: async (url, options) => {
      assert.equal(new URL(url).hostname, 'challenges.cloudflare.com');
      assert.equal(options.body.get('secret'), 'fixture-secret');
      return Response.json(fixture);
    },
  });
  assert.equal(await challenge({ token: 'fixture', ip: '127.0.0.1', id: 'flow' }), true);
  assert.equal(await challenge({ token: 'fixture', ip: '127.0.0.1', id: 'another-flow' }), false);
  fixture.action = 'another_action';
  assert.equal(await challenge({ token: 'fixture', ip: '127.0.0.1', id: 'flow' }), false);
});

test('browser challenge, browser binding, one-time OAuth state and app-held verifier are required', async (t) => {
  const verifier = Buffer.alloc(32, 22).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = Buffer.alloc(32, 9).toString('base64url');
  const app = createApp({ verify: async () => null });
  t.after(() => app.close());
  let row, id, authCodeExchanges = 0, verifiedCaptcha = 0;
  const origin = 'https://salgs.example.com';
  const store = {
    async allowLogin() { return true; },
    async create(flowId, codeChallenge) { id = flowId; row = { challenge: codeChallenge }; },
    async pending(flowId) { return id === flowId && row && !row.flow && row.challenge; },
    async start(flowId, binding, flow) {
      if (!await this.pending(flowId)) return false;
      Object.assign(row, { binding, flow });
      return true;
    },
    async callback(s, binding) {
      if (row.flow?.state !== s || row.binding !== binding || row.used) return null;
      row.used = true;
      return { id, flow: row.flow };
    },
    async accept(_, actor) { row.actor = actor; },
    async exchange(flowId, c, tokenHash) {
      if (flowId !== id || c !== row.challenge || !row.actor || row.tokenHash) return false;
      row.tokenHash = tokenHash;
      return row.actor;
    },
  };
  registerMobileLogin(app, {
    origin, siteKey: 'fixture-site-key', store,
    challengePassed: async ({ token }) => { verifiedCaptcha++; return token === 'passed'; },
    oidc: {
      authorizationOrigin: 'https://broker.example',
      begin: async () => ({ url: 'https://broker.example/authorize', codeVerifier: verifier, nonce: state, state }),
      finish: async () => { authCodeExchanges++; return { issuer: 'https://broker.example', subject: 'person' }; },
    },
  });
  const create = await app.inject({ method: 'POST', url: '/v1/app-login', payload: { challenge } });
  assert.equal(create.statusCode, 201);
  assert.equal(create.json().url, origin + '/app-login/' + id);
  const page = await app.inject({ url: '/app-login/' + id });
  const cookie = page.headers['set-cookie'].split(';')[0];
  assert.match(page.headers['set-cookie'], /Secure; HttpOnly; SameSite=Lax/);
  const pairing = String(Buffer.from(challenge, 'base64url').readUInt32BE() % 1_000_000).padStart(6, '0');
  const post = (token, headers = { origin, cookie }, digits = pairing) => app.inject({
    method: 'POST', url: '/app-login/' + id,
    headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
    payload: 'pairing=' + digits + '&cf-turnstile-response=' + token,
  });
  const callback = (headers) => app.inject({ url: '/app-login/callback?state=' + state + '&code=mock', headers });
  const exchange = (value = verifier) => app.inject({ method: 'POST', url: '/v1/app-login/exchange', payload: { id, verifier: value } });
  assert.equal((await post('passed', { origin: 'https://wrong.example', cookie })).statusCode, 403);
  assert.equal((await post('passed', undefined, 'abcdef')).statusCode, 403);
  assert.equal((await post('failed')).statusCode, 403);
  assert.equal((await exchange()).statusCode, 409);
  assert.equal((await post('passed')).statusCode, 303);
  assert.equal((await callback({})).statusCode, 403);
  assert.equal((await callback({ cookie })).statusCode, 200);
  assert.equal((await callback({ cookie })).statusCode, 403);
  assert.equal((await exchange(Buffer.alloc(32, 11).toString('base64url'))).statusCode, 409);
  const session = await exchange();
  assert.equal(session.statusCode, 200);
  assert.match(session.json().token, /^mob_[\w-]{43}$/);
  assert.notEqual(session.json().token, row.tokenHash);
  assert.equal((await exchange()).statusCode, 409);
  assert.equal(authCodeExchanges, 1);
  assert.equal(verifiedCaptcha, 2);
});
