'use strict';

// Søge-adapterne bruger DOMParser og køres derfor i en browser-side,
// samme harness som tests/gul-market.test.js.
const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { root } = require('./browser');
const fx = require('./fixtures/sites');

let browser, page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(root, 'market.js') });
  await page.addScriptTag({ path: path.join(root, 'site-adapters.js') });
});
after(async () => { await browser?.close(); });

test('Tradera-annoncer læses med titel, pris i SEK og link', async () => {
  const items = await page.evaluate((h) => SiteAdapters.parseTradera(h), fx.tradera);
  assert.equal(items.length, 2);
  assert.equal(items[0].pris, 1250);
  assert.equal(items[0].valuta, 'SEK');
  assert.equal(items[0].url, 'https://www.tradera.com/item/111111');
  assert.equal(items[1].pris, 1495);
});

test('Vinted læses fra __NEXT_DATA__ og springer annoncer uden pris over', async () => {
  const items = await page.evaluate((h) => SiteAdapters.parseVinted(h), fx.vinted);
  assert.equal(items.length, 1);
  assert.equal(items[0].titel, 'Nike Air Max 90');
  assert.equal(items[0].pris, 349);
  assert.equal(items[0].valuta, 'DKK');
  assert.match(items[0].url, /\/items\/123-nike-air-max$/);
});

test('Sellpy læses som butiksannonce', async () => {
  const items = await page.evaluate((h) => SiteAdapters.parseSellpy(h), fx.sellpy);
  assert.equal(items.length, 1);
  assert.equal(items[0].pris, 199);
  assert.equal(items[0].type, 'butik');
});

test('én ødelagt adapter vælter ikke de andre', async () => {
  const r = await page.evaluate(async () => {
    const broken = {
      id: 'broken', name: 'Broken', method: 'html',
      searchUrl: () => 'https://x.test/1', parse: () => { throw new Error('DOM-drift'); }, deepLink: () => '',
    };
    const ok = {
      id: 'ok', name: 'Ok', method: 'html',
      searchUrl: () => 'https://x.test/2', parse: () => [{ titel: 'Bosch GSR 12V-15', pris: 300 }], deepLink: () => '',
    };
    const blocked = {
      id: 'blocked', name: 'Blocked', method: 'html',
      searchUrl: () => 'https://x.test/3', parse: () => [{ titel: 'x', pris: 1 }], deepLink: () => '',
    };
    return SiteAdapters.runSearch({
      adapters: [broken, ok, blocked],
      query: 'bosch',
      fetchPage: async (url) => (url.endsWith('/3')
        ? { html: '', finalUrl: 'https://login.example/signin', title: 'Log ind' }
        : { html: '<html></html>', finalUrl: url, title: 'x' }),
    });
  });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].site, 'ok');
  assert.match(r.sources.broken.error, /DOM-drift/);
  assert.match(r.sources.blocked.error, /login|robot/i);
  assert.equal(r.sources.ok.found, 1);
});

test('timeout giver en fejl i stedet for at hænge', async () => {
  const r = await page.evaluate(async () => SiteAdapters.runSearch({
    adapters: [{
      id: 'slow', name: 'Slow', method: 'html',
      searchUrl: () => 'https://x.test/slow', parse: () => [], deepLink: () => '',
    }],
    query: 'bosch',
    config: { timeoutMs: 80, retries: 0 },
    fetchPage: () => new Promise(() => {}),
  }));
  assert.match(r.sources.slow.error, /Tidsgrænse/);
  assert.equal(r.items.length, 0);
});

test('andet kald på samme søgning bruger cachen', async () => {
  const out = await page.evaluate(async () => {
    const cache = SiteAdapters.createCache(60000);
    let calls = 0;
    const adapter = {
      id: 'ok', name: 'Ok', method: 'html',
      searchUrl: () => 'https://x.test/cache', parse: () => [{ titel: 'Bosch GSR 12V-15', pris: 300 }], deepLink: () => '',
    };
    const fetchPage = async (url) => { calls += 1; return { html: '<html></html>', finalUrl: url, title: 'x' }; };
    await SiteAdapters.runSearch({ adapters: [adapter], query: 'bosch', fetchPage, cache });
    const second = await SiteAdapters.runSearch({ adapters: [adapter], query: 'bosch', fetchPage, cache });
    return { calls, cached: second.sources.ok.cached };
  });
  assert.equal(out.calls, 1);
  assert.equal(out.cached, true);
});

test('Facebook hentes ikke - det kræver login og giver et ærligt svar', async () => {
  const r = await page.evaluate(async () => {
    const fb = SiteAdapters.SITES.find((s) => s.id === 'facebook');
    return SiteAdapters.runSearch({
      adapters: [fb],
      query: 'bosch',
      fetchPage: async () => { throw new Error('må ikke kaldes'); },
    });
  });
  assert.equal(r.items.length, 0);
  assert.equal(r.sources.facebook.needsLogin, true);
  assert.match(r.sources.facebook.error, /logget ind/i);
  assert.match(r.sources.facebook.url, /marketplace\/search/);
});

test('priser brugeren selv har set på Facebook kan indgå som manuelle fund', async () => {
  const r = await page.evaluate(async () => {
    const fb = SiteAdapters.SITES.find((s) => s.id === 'facebook');
    return SiteAdapters.runSearch({
      adapters: [fb],
      query: 'bosch',
      manual: { facebook: [{ titel: 'Bosch GSR 12V-15', pris: 900, url: 'https://facebook.test/1' }] },
      fetchPage: async () => { throw new Error('må ikke kaldes'); },
    });
  });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].pris, 900);
  assert.equal(r.items[0].site, 'facebook');
  assert.equal(r.sources.facebook.ok, true);
});

test('bot-væg (DataDome) stopper adapteren og beder om en manuel pris', async () => {
  const r = await page.evaluate(async () => SiteAdapters.runSearch({
    adapters: [{
      id: 'vinted', name: 'Vinted', method: 'json',
      searchUrl: () => 'https://www.vinted.dk/catalog?search_text=nike',
      parse: () => [{ titel: 'x', pris: 1 }], deepLink: () => '',
    }],
    query: 'nike',
    fetchPage: async () => ({
      html: '<html><body><script src="https://ct.captcha-delivery.com/i.js"></script></body></html>',
      finalUrl: 'https://www.vinted.dk/catalog', title: 'Vinted',
    }),
  }));
  assert.equal(r.items.length, 0);
  assert.equal(r.sources.vinted.needsManual, true);
  assert.match(r.sources.vinted.error, /bot-beskyttelse/i);
});

test('standardlisten har én adapter pr. site og ærlige metoder', async () => {
  const sites = await page.evaluate(() => SiteAdapters.SITES.map((s) => ({ id: s.id, method: s.method, login: s.requiresLogin })));
  assert.deepEqual(sites.map((s) => s.id), ['dba', 'gul', 'tradera', 'vinted', 'facebook', 'sellpy']);
  assert.equal(sites.find((s) => s.id === 'facebook').method, 'deeplink');
  assert.equal(sites.find((s) => s.id === 'vinted').method, 'json');
});
