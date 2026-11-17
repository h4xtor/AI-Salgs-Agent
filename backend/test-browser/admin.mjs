import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rmdir, unlink, mkdir } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createApp } from '../app.mjs';
import { chromium } from 'playwright';
import { principalKey, registerAdmin } from '../admin.mjs';

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

test('owner login and logout work through real browser form submissions', async (t) => {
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
