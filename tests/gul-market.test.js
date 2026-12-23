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
  await page.addScriptTag({ path: path.join(root, 'item-names.js') });
  await page.addScriptTag({ path: path.join(root, 'price-filter.js') });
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

const card = (id, title, price, { caption = '', struck = false, extra = '' } = {}) => `<li class="s-card"><a href="https://www.ebay.com/itm/${id}"></a>
  <div class="s-card__caption">${caption}</div><div class="s-card__title">${title}</div><div class="s-card__subtitle">Pre-Owned</div>
  <span class="s-card__price${struck ? ' strikethrough' : ''}">${price}</span>${extra}</li>`;

test('eBay sold prices come first, and a hidden best-offer price never counts as sold', async () => {
  await page.addScriptTag({ path: path.join(root, 'market.js') }); // glem, at en tidligere test mødte eBays login
  const sold = { caption: 'Sold  Dec 21, 2026' };
  const html = card(1000001, 'Ganni dress black', '$40.00', sold) + card(1000002, 'Ganni dress red', '$50.00', { ...sold, extra: '<span>3 bids</span>' }) +
    card(1000003, 'Ganni dress blue', '$90.00', { ...sold, struck: true, extra: '<span>Best offer accepted</span>' }) + card(1000004, 'Ganni dress', '$45.00', { extra: '<span>2 bids</span>' });
  const result = await page.evaluate(async ({ html, third }) => {
    const ident = { vare: 'Ganni kjole', product: 'dress', typeDa: 'kjole', itemType: 'clothing', maerke: 'Ganni', searchQuery: 'Ganni dress', searchQueryDa: 'Ganni kjole' };
    const seen = [];
    const run = async (ebay, title = 'eBay') => {
      seen.length = 0;
      const r = await Market.research(ident, async url => { seen.push(url); return { html: url.includes('ebay') ? ebay : '', finalUrl: url, title: url.includes('ebay') ? title : 'x' }; });
      return { r, ebay: seen.filter(url => url.includes('ebay')).length };
    };
    const few = await run(html), enough = await run(html + third), blocked = await run('', 'Pardon Our Interruption');
    return { types: Market.parseEbay(html).map(c => [c.pris, c.type]), few: few.ebay, enough: enough.ebay, blocked: blocked.ebay, sources: blocked.r.sources };
  }, { html, third: card(1000005, 'Ganni dress green', '$60.00', sold) });
  assert.deepEqual(result.types, [[40, 'solgt'], [50, 'solgt'], [90, 'udbudt']]);
  assert.deepEqual([result.few, result.enough, result.blocked], [2, 1, 2]); // robot-tjek på solgt-siden må ikke skjule de åbne annoncer
  assert.equal(result.sources.ebay.ok, false);
});

test('DBA uses the brand field, and an exact search without hits falls back to brand and type', async () => {
  const dba = '<article><a href="/recommerce/forsale/item/7"></a><h2>Smuk kjole</h2><span>550 kr.</span><span class="mr-8">Str. 38</span><span class="mr-8">Ganni</span></article>';
  const result = await page.evaluate(async dba => {
    const ident = { vare: 'Ganni Rosalind kjole', model: 'F1234', product: 'dress', typeDa: 'kjole', itemType: 'clothing', maerke: 'Ganni', searchQuery: 'Ganni F1234', searchQueryDa: 'Ganni F1234' };
    const r = await Market.research(ident, async url => ({ html: url.includes('dba') ? dba : '', finalUrl: url, title: 'x' }));
    return { wide: r.wide, prices: r.comps.map(c => c.pris), query: r.query };
  }, dba);
  assert.deepEqual(result, { wide: 'Ganni kjole', prices: [550], query: 'Ganni dress' });
});

test('eBay hides sold prices behind login: active listings are still read, and few exact RAM hits are topped up by size and type', async () => {
  await page.addScriptTag({ path: path.join(root, 'market.js') }); // glem, at en tidligere test mødte eBays login
  const dba = ['8GB DDR4 RAM modul', '8 GB DDR4 ram', 'SK hynix 8GB DDR4 SO-DIMM', '8GB DDR4 DIMM'].map((title, i) =>
    `<article><a href="/recommerce/forsale/item/${i + 1}"></a><h2>${title}</h2><span>${300 + i * 10} kr.</span></article>`).join('');
  const result = await page.evaluate(async ({ dba, ebay }) => {
    const ident = { vare: 'RAM-modul SK hynix HMA81GU6CJR8N-XN', product: 'SK hynix 8GB DDR4-3200 UDIMM', typeDa: 'RAM-modul', itemType: 'electronics', maerke: 'SK hynix', model: 'HMA81GU6CJR8N-XN',
      searchQuery: 'SK hynix 8GB DDR4 RAM module', searchQueryDa: 'SK hynix 8GB DDR4 RAM modul' };
    const seen = [];
    const r = await Market.research(ident, async url => {
      seen.push(url);
      if (url.includes('LH_Sold')) return { html: '', finalUrl: 'https://signin.ebay.com/ws/eBayISAPI.dll?SignIn', title: 'Sign in or Register | eBay' };
      return { html: url.includes('ebay') && url.includes('HMA81') ? ebay : url.includes('dba') && url.includes('DDR4') ? dba : '', finalUrl: url, title: 'x' };
    });
    return { wide: r.wide, comps: r.comps.map(c => [c.titel, !!c.similar]), sold: seen.filter(u => u.includes('LH_Sold')).length, ebayOk: r.sources.ebay.ok, first: decodeURIComponent(seen.find(u => u.includes('ebay'))) };
  }, { dba, ebay: card(1000009, 'used SK Hynix 8GB DDR4 HMA81GU6CJR8N-XN PC Desktop', '$42.00') });
  assert.match(result.first, /_nkw=HMA81GU6CJR8N-XN&/);
  assert.equal(result.sold, 1); // spørges kun første gang
  assert.equal(result.ebayOk, true);
  assert.equal(result.wide, '8GB DDR4 RAM');
  assert.deepEqual(result.comps, [['used SK Hynix 8GB DDR4 HMA81GU6CJR8N-XN PC Desktop', false], ['8GB DDR4 RAM modul', true], ['8 GB DDR4 ram', true], ['8GB DDR4 DIMM', true]]);
});

test('eBay condition is the last line on the card, and parts-only items are defects', async () => {
  const sub = (...lines) => card(1000010, 'ASUS RTX 3060', '$500.00').replace('<div class="s-card__subtitle">Pre-Owned</div>', lines.map(l => `<div class="s-card__subtitle">${l}</div>`).join(''));
  const stands = await page.evaluate(html => html.map(h => Market.parseEbay(h)[0].stand), [sub('ASUS', 'Brand New'), sub('Pre-Owned'), sub('Parts Only'), sub()]);
  assert.deepEqual(stands, ['ny', 'brugt', 'defekt', 'brugt']);
});
