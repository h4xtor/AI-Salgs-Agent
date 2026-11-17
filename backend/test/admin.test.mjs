import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { principalKey, registerAdmin } from '../admin.mjs';

const origin = 'https://admin.example';
const redirectUri = origin + '/admin/callback';
const issuer = 'https://issuer.example';
const owner = 'owner-subject';
const timestamp = Math.floor(Date.now() / 1000);

async function setup(t, identity) {
  const app = Fastify({ logger: false });
  const flows = new Map(), sessions = new Map(), audit = [];
  let reads = 0;
  const store = {
    async startFlow(key, flow) { flows.set(key, flow); },
    async takeFlow(key, state) { const flow = flows.get(key); if (flow?.state !== state) return null; flows.delete(key); return flow; },
    async issueSession(key, subject, authTime) { sessions.set(key, { principal: subject, auth_time: authTime }); audit.push('login_succeeded'); },
    async getSession(key) { return sessions.get(key); },
    async endSession(key) { if (sessions.delete(key)) audit.push('logout'); },
    async denied() { audit.push('login_denied'); },
    async overview() { reads++; return { uploads: 3, complete_uploads: 2, jobs: { queued: 2, running: 0, succeeded: 1, failed: 0 } }; },
  };
  const oidc = {
    authorizationOrigin: issuer,
    async begin() { return { url: issuer + '/auth', nonce: 'nonce', state: 'state', codeVerifier: 'verifier' }; },
    async finish(url, flow) {
      assert.equal(url.origin, origin);
      assert.equal(url.pathname, '/admin/callback');
      assert.equal(flow.codeVerifier, 'verifier');
      return url.searchParams.get('state') === flow.state ? identity : null;
    },
  };
  await registerAdmin(app, { oidc, store, redirectUri, ownerKey: principalKey(issuer, owner) });
  t.after(() => app.close());
  return { app, sessions, audit, readCount: () => reads };
}

const cookie = (result) => [].concat(result.headers['set-cookie']).find((entry) => entry?.startsWith('__Host-'))?.split(';')[0];
async function login(app) {
  const start = await app.inject({ method: 'POST', url: '/admin/login', headers: { origin } });
  assert.equal(start.statusCode, 303);
  assert.match(start.headers['set-cookie'], /HttpOnly/);
  assert.match(start.headers['set-cookie'], /Secure/);
  assert.match(start.headers['set-cookie'], /SameSite=Lax/);
  const flow = cookie(start);
  const done = await app.inject({ url: '/admin/callback?state=state&code=fake', headers: { cookie: flow, host: 'untrusted.example' } });
  return { flow, done };
}

test('anonymous and normal accounts cannot read owner metrics or create a session', async (t) => {
  const { app, sessions, audit, readCount } = await setup(t, { issuer, subject: 'customer', authTime: timestamp });
  assert.equal((await app.inject('/admin')).statusCode, 401);
  assert.equal((await app.inject('/v1/admin/overview')).statusCode, 401);
  const { done } = await login(app);
  assert.equal(done.statusCode, 403);
  assert.equal(sessions.size, 0);
  assert.equal(readCount(), 0);
  assert.deepEqual(audit, ['login_denied']);
});

test('fresh owner login is single-use and logout revokes secure session', async (t) => {
  const { app, sessions, audit } = await setup(t, { issuer, subject: owner, authTime: timestamp });
  const { flow, done } = await login(app);
  assert.equal(done.statusCode, 303);
  const sessionCookie = [].concat(done.headers['set-cookie']).find((part) => part.startsWith('__Host-salgs_admin=')).split(';')[0];
  assert.ok(!Array.from(sessions.keys()).includes(sessionCookie.split('=')[1]));
  const page = await app.inject({ url: '/admin', headers: { cookie: sessionCookie } });
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.equal(page.headers['referrer-policy'], 'same-origin');
  assert.equal(done.headers['referrer-policy'], 'no-referrer');
  assert.equal((await app.inject({ url: '/v1/admin/overview', headers: { cookie: sessionCookie } })).json().jobs.queued, 2);
  assert.equal((await app.inject({ url: '/admin/callback?state=state', headers: { cookie: flow } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/admin/logout', headers: { cookie: sessionCookie, origin: 'https://third-party.example' } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/admin/logout', headers: { cookie: sessionCookie, origin } })).statusCode, 303);
  assert.equal((await app.inject({ url: '/v1/admin/overview', headers: { cookie: sessionCookie } })).statusCode, 401);
  assert.deepEqual(audit, ['login_succeeded', 'logout']);
});

test('login requires same origin and rejects stale MFA and incorrect state', async (t) => {
  const { app, sessions } = await setup(t, { issuer, subject: owner, authTime: timestamp - 600 });
  assert.equal((await app.inject({ method: 'POST', url: '/admin/login' })).statusCode, 403);
  const { done } = await login(app);
  assert.equal(done.statusCode, 403);
  const another = await app.inject({ method: 'POST', url: '/admin/login', headers: { origin } });
  const wrongState = await app.inject({ url: '/admin/callback?state=wrong', headers: { cookie: cookie(another) } });
  assert.equal(wrongState.statusCode, 403);
  assert.equal(wrongState.headers['set-cookie'], undefined);
  assert.equal(sessions.size, 0);
});
