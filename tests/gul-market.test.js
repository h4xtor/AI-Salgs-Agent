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

test('en robotvare matcher normalt, mens en bot-væg stopper prisopslaget', async () => {
  const result = await page.evaluate(async () => {
    const allowed = !Market.looksBlocked({ finalUrl: 'https://www.guloggratis.dk/kategori/q-robotplæneklipper', title: 'Find robot på GulogGratis' });
    const blocked = await Market.research({ vare: 'Robotplæneklipper', searchQuery: 'robot mower' }, async (url) => ({
      finalUrl: url,
      title: 'One moment',
      html: '<html><head><script src="https://geo.captcha-delivery.com/challenge.js"></script></head></html>',
    }));
    return { allowed, blocked: blocked.sources.gul };
  });
  assert.equal(result.allowed, true);
  assert.equal(result.blocked.ok, false);
  assert.match(result.blocked.error, /manuelt/i);
});

test('GulogGratis bruger den synlige stand og tæller UUID med nyt slug én gang', async () => {
  const uuid = '00000000-0000-4000-8000-000000000057';
  const comps = await page.evaluate((id) => {
    const card = (href, price) => `<article><a href="${href}"><h3>Kontorstol</h3></a><p>${price}</p><span>Næsten som ny</span></article>`;
    return Market.dedupComps(Market.parseGul([
      card(`/annonce/${id}/kontorstol`, '400kr.'),
      card(`/annonce/${id}/ny-overskrift`, '450 kr.'),
      card(`https://invalid.example/annonce/${id}/kontorstol`, '5 kr.'),
      card('/annonce/anden-stol', 'Fragt 35 kr.'),
    ].join('')));
  }, uuid);
  assert.equal(comps.length, 1);
  assert.equal(comps[0].listedCondition, 'som ny');
  assert.equal(comps[0].pris, 400);
  assert.equal(comps[0].url, `https://www.guloggratis.dk/annonce/${uuid}/kontorstol`);
});
