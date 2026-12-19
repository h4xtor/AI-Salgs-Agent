const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { serveApp } = require('./browser');
const { installAccountFixture } = require('./account-fixture');

let browser, http;
const url = () => http.url;

before(async () => { http = await serveApp(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await new Promise(resolve => http ? http.server.close(resolve) : resolve()); });

async function openApp(t, { fixture = true, onboarded = true, localAi = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'da-DK' });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/v6/latest/DKK', route => route.fulfill({ json: {} })); // ingen netværk i testen
  if (fixture) await page.addInitScript(installAccountFixture, { onboarded });
  if (localAi) {
    await page.addInitScript(() => {
      window.__LOCALAI_MOCK = {
        status: async () => ({ downloaded: false, loaded: false, backend: '', freeBytes: 50e9, totalRam: 8e9 }),
        openPublisher: async () => ({ closed: true }),
      };
    });
  }
  await page.goto(url());
  return { page, errors };
}

test('login screen opens with a simple three-step explanation and one clear way in', async t => {
  const { page, errors } = await openApp(t);
  await page.waitForSelector('#btn-login');
  assert.equal(await page.innerText('#start-intro h1'), 'Tag et billede. Vi klarer resten.');
  assert.match(await page.innerText('#start-intro'), /finder prisen fra andre salgsannoncer og udfylder annoncen/);
  assert.equal(await page.locator('.start-steps li').count(), 3);
  const steps = await page.innerText('.start-steps');
  assert.match(steps, /Tag et billede af varen/);
  assert.match(steps, /Vi finder prisen og skriver annoncen/);
  assert.match(steps, /Du trykker Udgiv/);
  assert.equal(await page.innerText('#btn-login'), 'Log ind og kom i gang');
  assert.equal(await page.locator('#login-pairing, #btn-login-open, #btn-login-finish').count(), 0);
  assert.equal(await page.locator('#btn-camera').count(), 0);
  assert.deepEqual(errors, []);
});

test('login shows the browser code and finishes by itself when the user returns', async t => {
  const { page, errors } = await openApp(t, { onboarded: true });
  await page.waitForSelector('#btn-login');
  await page.click('#btn-login');
  await page.waitForSelector('#login-pairing');
  assert.match(await page.innerText('#login-pairing'), /^\d{6}$/);
  assert.equal(await page.innerText('#btn-login-open'), 'Åbn browseren og log ind');
  await page.click('#btn-login-open');
  assert.equal(await page.evaluate(() => window.SalgsAccount.active), false);
  // Brugeren vender tilbage fra browserlogin: appen fuldfører selv login uden ekstra tryk.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => window.SalgsAccount.active === true, null, { timeout: 5000 });
  assert.equal(await page.locator('#btn-login').count(), 0);
  assert.equal(await page.locator('#app [role=status]').count(), 0);
  assert.ok(await page.evaluate(() => window.__accountCalls.some(c => c.path === '/v1/app-login/exchange')));
  assert.deepEqual(errors, []);
});

test('a login that is not finished yet stays calm when returning, and the manual button still works', async t => {
  const { page, errors } = await openApp(t, { onboarded: true });
  await page.waitForSelector('#btn-login');
  // Browserlogin er ikke gennemført endnu.
  await page.evaluate(() => { window.__SALGS_ACCOUNT_FIXTURE.openLogin = async () => {}; });
  await page.click('#btn-login');
  await page.waitForSelector('#login-pairing');
  await page.click('#btn-login-open');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => window.__accountCalls.filter(c => c.path === '/v1/app-login/exchange').length === 1);
  assert.equal(await page.evaluate(() => window.SalgsAccount.active), false);
  assert.equal(await page.locator('#btn-login-open').count(), 1);
  assert.equal(await page.locator('#app [role=status]').count(), 0);
  await page.click('#btn-login-finish');
  await page.waitForSelector('#app [role=status]');
  assert.match(await page.innerText('#app [role=status]'), /Login er ikke færdigt/);
  assert.deepEqual(errors, []);
});

test('first launch in local mode shows the same simple start before choosing sales sites', async t => {
  const { page, errors } = await openApp(t, { fixture: false, localAi: true });
  await page.waitForSelector('.market-row');
  assert.equal(await page.innerText('#start-intro h1'), 'Tag et billede. Vi klarer resten.');
  assert.equal(await page.locator('.start-steps li').count(), 3);
  assert.match(await page.innerText('.start-steps'), /Du trykker Udgiv/);
  assert.equal(await page.locator('.market-row').count(), 4);
  assert.equal(await page.locator('.market-row input:checked').count(), 4);
  assert.equal(await page.locator('#btn-login').count(), 0);
  await page.click('#markets-continue');
  await page.waitForSelector('#m-pick');
  assert.equal(await page.locator('#m-pick option').count(), 2);
  assert.equal(await page.locator('#btn-camera').count(), 0);
  assert.deepEqual(errors, []);
});
