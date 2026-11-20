import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, mkdir } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createApp } from '../app.mjs';
import { chromium } from 'playwright';
import { principalKey, registerAdmin } from '../admin.mjs';
import { registerMobileLogin } from '../mobile-login.mjs';

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

async function testCertificate(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'salgs-admin-https-'));
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  t.after(async () => {
    await Promise.allSettled([unlink(keyPath), unlink(certPath)]);
    await rmdir(dir);
  });
  execFileSync(process.env.OPENSSL_BIN || 'openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048',
    '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  return { key, cert };
}

test('owner login and logout work through real browser form submissions', async (t) => {
  const { key, cert } = await testCertificate(t);
  const app = createApp({ verify: async () => null, store: {}, objects: {} });
  t.after(() => app.close());
  const frontend = createServer({ key, cert }, (req, res) => app.routing(req, res));
  const origin = 'https://localhost:' + await listen(frontend);
  t.after(() => new Promise((resolve) => frontend.close(resolve)));

  const authorization = createServer({ key, cert }, (_req, res) => {
    res.writeHead(302, { location: origin + '/admin/callback?state=fixture&code=example' }).end();
  });
  const issuer = 'https://127.0.0.1:' + await listen(authorization);
  t.after(() => new Promise((resolve) => authorization.close(resolve)));

  const flows = new Map(), sessions = new Map();
  const subject = 'fixture-owner';
  const oidc = {
    authorizationOrigin: issuer,
    async begin() { return { url: issuer + '/authorize', state: 'fixture', codeVerifier: 'fixture-verifier', nonce: 'fixture-nonce' }; },
    async finish(url, flow) {
      assert.equal(url.searchParams.get('state'), flow.state);
      return { issuer, subject, authTime: Math.floor(Date.now() / 1000) };
    },
  };
  const store = {
    async startFlow(k, flow) { flows.set(k, flow); },
    async takeFlow(k, state) { const flow = flows.get(k); if (flow?.state !== state) return null; flows.delete(k); return flow; },
    async issueSession(k, principal, authTime) { sessions.set(k, { principal, auth_time: authTime }); },
    async getSession(k) { return sessions.get(k); },
    async endSession(k) { sessions.delete(k); },
    async denied() { assert.fail('fixture authentication denied'); },
    async overview() { return { uploads: 8, complete_uploads: 7, jobs: { queued: 2, running: 1, succeeded: 3, failed: 1 } }; },
  };
  registerAdmin(app, { oidc, store, redirectUri: origin + '/admin/callback', ownerKey: principalKey(issuer, subject) });
  await app.ready();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true, javaScriptEnabled: false });
  page.setDefaultTimeout(7000);
  try {
    assert.equal((await page.goto(origin + '/admin')).status(), 401);
    const signIn = page.waitForResponse((response) => response.url() === origin + '/admin/login');
    await page.getByRole('button', { name: 'Log ind' }).click();
    assert.equal((await signIn).status(), 303);
    await page.getByRole('heading', { name: 'Driftsoversigt' }).waitFor();
    assert.equal((await page.request.get(origin + '/v1/admin/overview')).status(), 200);

    const screenshots = process.env.SALGS_ADMIN_SCREENSHOT_DIR;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: path.join(screenshots, 'salgsassistent-admin.png'), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: path.join(screenshots, 'salgsassistent-admin-mobile.png'), fullPage: true });
    }

    const signOut = page.waitForResponse((response) => response.url() === origin + '/admin/logout');
    await page.getByRole('button', { name: 'Log ud' }).click();
    assert.equal((await signOut).status(), 303);
    await page.getByRole('heading', { name: 'Ejerlogin' }).waitFor();
    assert.equal((await page.request.get(origin + '/v1/admin/overview')).status(), 401);
    assert.equal(sessions.size, 0);
  } finally {
    await page.close();
  }
});

test('app login pairs an external browser and returns a single-use app session', async (t) => {
  const tls = await testCertificate(t);
  const app = createApp({ verify: async () => null });
  t.after(() => app.close());
  const frontend = createServer(tls, (req, res) => app.routing(req, res));
  const origin = 'https://localhost:' + await listen(frontend);
  t.after(() => new Promise((resolve) => frontend.close(resolve)));
  const state = 'A'.repeat(43);
  const authorization = createServer(tls, (_req, res) => {
    res.writeHead(302, { location: origin + '/app-login/callback?state=' + state + '&code=fixture' }).end();
  });
  const issuer = 'https://127.0.0.1:' + await listen(authorization);
  t.after(() => new Promise((resolve) => authorization.close(resolve)));
  let record;
  const store = {
    async allowLogin() { return true; },
    async create(id, challenge) { record = { id, challenge }; },
    async pending(id) { return id === record.id && !record.flow && record.challenge; },
    async start(id, binding, flow) { if (id !== record.id) return false; Object.assign(record, { binding, flow }); return true; },
    async callback(s, binding) {
      if (s !== record.flow.state || binding !== record.binding || record.used) return null;
      record.used = true;
      return record;
    },
    async accept(id, actor) { assert.equal(id, record.id); record.actor = actor; },
    async exchange(id, challenge) {
      if (id !== record.id || challenge !== record.challenge || record.exchanged) return null;
      record.exchanged = true;
      return record.actor;
    },
  };
  registerMobileLogin(app, {
    origin, siteKey: 'fake-site-key', store,
    challengePassed: async ({ token, id }) => token === 'passed' && id === record.id,
    oidc: { authorizationOrigin: issuer,
      async begin() { return { url: issuer + '/authorize', state, codeVerifier: 'fixture-verifier', nonce: 'fixture-nonce' }; },
      async finish(url, flow) {
        assert.equal(url.searchParams.get('state'), flow.state);
        return { issuer, subject: 'app-user' };
      },
    },
  });
  await app.ready();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  page.setDefaultTimeout(7000);
  t.after(() => page.close());
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: "const input = document.createElement('input'); input.type='hidden'; input.name='cf-turnstile-response'; input.value='passed'; document.querySelector('form').append(input);",
  }));
  const verifier = 'B'.repeat(43);
  const digest = createHash('sha256').update(verifier).digest();
  const start = await page.request.post(origin + '/v1/app-login', { data: { challenge: digest.toString('base64url') } });
  assert.equal(start.status(), 201);
  const { url, id } = await start.json();
  assert.equal((await page.goto(url)).status(), 200);
  await page.getByLabel('Koden vist i din egen app').fill(String(digest.readUInt32BE() % 1000000).padStart(6, '0'));
  await page.getByRole('button', { name: 'Fortsæt til login' }).click();
  await page.getByText('Jeg har logget ind', { exact: true }).waitFor();
  const exchange = () => page.request.post(origin + '/v1/app-login/exchange', { data: { id, verifier } });
  const result = await exchange();
  assert.equal(result.status(), 200);
  assert.match((await result.json()).token, /^mob_[A-Za-z0-9_-]{43}$/);
  assert.equal((await exchange()).status(), 409);
});
