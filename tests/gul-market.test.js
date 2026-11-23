'use strict';

// GulogGratis-parseren bruger DOMParser og køres derfor i en browser-side,
// samme harness som tests/lokal-flow/unit.js.
const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { root } = require('./browser');
const fx = require('./lokal-flow/fixtures');

let browser, page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(root, 'market.js') });
});
after(async () => { await browser?.close(); });

test('private GulogGratis-annoncer læses med titel, pris og link', async () => {
  const comps = await page.evaluate((h) => Market.parseGul(h), fx.gul);
  assert.equal(comps.length, 3);
  assert.deepEqual(comps.map((c) => c.pris), [200, 400, 247.5]);
  assert.equal(comps[0].kilde, 'GulogGratis');
  assert.equal(comps[0].titel, 'Kontorstol fra Ikea.');
  assert.equal(comps[0].valuta, 'DKK');
  assert.equal(comps[0].type, 'udbudt');
  assert.equal(comps[0].url, 'https://www.guloggratis.dk/annonce/00000000-0000-4000-8000-000000000001/kontorstol-fra-ikea');
});

test('kommercielle PriceRunner-kort (nypriser) frasorteres', async () => {
  const comps = await page.evaluate((h) => Market.parseGul(h), fx.gul);
  assert.ok(comps.every((c) => !/PriceRunner|På lager|Ny kontorstol fra butik|Robotplæneklipper/.test(c.titel)));
  assert.ok(comps.every((c) => c.pris < 1000), 'ingen nypriser på 2.990 / 327.495 kr. må slippe ind');
});

test('SikkerHandel-mærke i prisfeltet og decimalpris håndteres', async () => {
  const comps = await page.evaluate((h) => Market.parseGul(h), fx.gul);
  assert.equal(comps[2].titel, 'Sort kontorstol med netryg');
  assert.equal(comps[2].pris, 247.5);
});

test('annonce uden pris (gives væk) springes over', async () => {
  const comps = await page.evaluate((h) => Market.parseGul(h), fx.gul);
  assert.ok(comps.every((c) => !/gives væk/i.test(c.titel)));
});

test('søgeadressen bruger /kategori/q- med encoded søgeord', async () => {
  const u = await page.evaluate(() => Market.searchUrls('ikea kontorstol').gul);
  assert.equal(u, 'https://www.guloggratis.dk/kategori/q-ikea%20kontorstol');
});

test('research søger eBay, DBA og GulogGratis og fletter sammenligninger', async () => {
  const r = await page.evaluate(async ([eb, db, gul]) => Market.research(
    { vare: 'Kontorstol', searchQuery: 'office chair', searchQueryDa: 'kontorstol' },
    async (u) => ({ html: u.includes('ebay') ? eb : u.includes('guloggratis') ? gul : db, finalUrl: u, title: 'x' }),
  ), [fx.ebay, fx.dba, fx.gul]);
  assert.ok(r.sources.gul.ok);
  assert.equal(r.sources.gul.found, 3);
  assert.equal(r.sources.gul.matched, 3);
  assert.equal(r.comps.filter((c) => c.kilde === 'GulogGratis').length, 3);
  assert.equal(r.comps.length, 3); // eBay/DBA-fixtures handler om switches, ikke kontorstole
});

test('login-side på GulogGratis genkendes og blokerer ikke de andre kilder', async () => {
  const r = await page.evaluate(async ([eb, db]) => Market.research(
    { model: 'AT-FS750/48', searchQuery: 'Allied Telesis AT-FS750/48' },
    async (u) => u.includes('guloggratis')
      ? { html: '<html></html>', finalUrl: 'https://www.guloggratis.dk/login', title: 'Log ind' }
      : { html: u.includes('ebay') ? eb : db, finalUrl: u, title: 'x' },
  ), [fx.ebay, fx.dba]);
  assert.equal(r.sources.gul.ok, false);
  assert.match(r.sources.gul.error, /login|robot/i);
  assert.ok(r.sources.ebay.ok && r.sources.dba.ok);
  assert.equal(r.comps.length, 4); // uændret: 3 eBay + 1 DBA
});
