'use strict';

// Facebook Marketplace-parseren og prissøgningens Facebook-gren. Kortene er
// syntetiske og efterligner Facebooks opbygning: et link til /marketplace/item/<id>
// med pris, titel og sted i hver sin tekst. Testen viser ikke, at Facebooks rigtige
// side ser sådan ud i dag; det skal prøves på en telefon med et rigtigt login.
const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { root } = require('./browser');

const card = (id, ...texts) => `<div><a href="/marketplace/item/${id}/?ref=search&amp;referral_code=null" role="link">
  <div><div><img src="x.jpg" alt=""></div><div>${texts.map((t) => `<div><span><span>${t}</span></span></div>`).join('')}</div></div></a></div>`;
const html = `<html><head><title>Facebook Marketplace</title></head><body><div role="main">
  ${card('1111111111', '450&nbsp;kr.', 'G.Skill Ripjaws V 16GB DDR4 3200', 'Vemmelev')}
  ${card('2222222222', 'DKK 600', 'DKK 750', 'G.Skill Ripjaws V 2x8GB DDR4', 'Slagelse')}
  ${card('3333333333', 'Gratis', 'G.Skill Ripjaws V 8GB', 'Korsør')}
  ${card('1111111111', '450&nbsp;kr.', 'G.Skill Ripjaws V 16GB DDR4 3200', 'Vemmelev')}
  ${card('4444444444', '1.200 kr.', 'Corsair Vengeance 32GB DDR4', 'Ringsted')}
  <a href="/marketplace/category/electronics/">Elektronik</a>
</div></body></html>`;

let browser, page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(root, 'market.js') });
});
after(async () => { await browser?.close(); });

test('Facebook-kort læses med pris, titel og fast link, uden gratis-varer og dubletter', async () => {
  const comps = await page.evaluate((h) => Market.parseFacebook(h), html);
  assert.deepEqual(comps.map((c) => [c.titel, c.pris, c.valuta]), [
    ['G.Skill Ripjaws V 16GB DDR4 3200', 450, 'DKK'],
    ['G.Skill Ripjaws V 2x8GB DDR4', 600, 'DKK'],
    ['Corsair Vengeance 32GB DDR4', 1200, 'DKK'],
  ]);
  assert.equal(comps[0].url, 'https://www.facebook.com/marketplace/item/1111111111/');
  assert.ok(comps.every((c) => c.kilde === 'Facebook' && c.type === 'udbudt'));
});

test('Facebook søges kun med tilvalg og egen henter, og login-krav meldes tilbage', async () => {
  const result = await page.evaluate(async (h) => {
    const ident = { vare: 'G.Skill Ripjaws V', maerke: 'G.Skill', model: 'Ripjaws V', searchQuery: 'G.Skill Ripjaws V', searchQueryDa: 'G.Skill Ripjaws V' };
    const empty = async (url) => ({ html: '<html></html>', finalUrl: url, title: 'ok' });
    const seen = [];
    const without = await Market.research(ident, empty);
    const withFb = await Market.research(ident, empty, { facebook: true, fetchFacebook: async (url) => { seen.push(url); return { html: h, finalUrl: url, title: 'Facebook' }; } });
    const login = await Market.research(ident, empty, { facebook: true, fetchFacebook: async () => ({ html: '<html></html>', finalUrl: 'https://www.facebook.com/login/?next=x', title: 'Log ind på Facebook' }) });
    const noCookie = await Market.research(ident, empty, { facebook: true, fetchFacebook: async () => { throw Object.assign(new Error('Log ind på Facebook under Salgssider'), { code: 'LOGIN' }); } });
    return { without: Object.keys(without.sources), seen, withFb: withFb.sources.facebook, titles: withFb.comps.filter((c) => c.kilde === 'Facebook').map((c) => c.titel),
      login: login.sources.facebook, noCookie: noCookie.sources.facebook };
  }, html);
  assert.ok(!result.without.includes('facebook'), 'uden login søges Facebook ikke');
  assert.deepEqual(result.seen, ['https://www.facebook.com/marketplace/search/?query=G.Skill%20Ripjaws%20V']);
  assert.equal(result.withFb.ok, true);
  assert.deepEqual(result.titles, ['G.Skill Ripjaws V 16GB DDR4 3200', 'G.Skill Ripjaws V 2x8GB DDR4']);
  assert.equal(result.login.ok, false);
  assert.equal(result.login.loginRequired, true);
  assert.equal(result.noCookie.loginRequired, true);
});

test('Facebook-annoncer kan indgå i det danske prisleje', async () => {
  const key = await page.evaluate(() => Market.pricePool({ vare: 'Ripjaws V', maerke: 'G.Skill', model: 'Ripjaws V' },
    [450, 500, 600].map((pris, i) => ({ kilde: 'Facebook', titel: 'G.Skill Ripjaws V 16GB', pris, valuta: 'DKK', type: 'udbudt', stand: 'brugt', listedCondition: 'brugt',
      priceEvidence: 'listing-card', match: 'model', url: `https://www.facebook.com/marketplace/item/${i + 1}000000/` })), 'brugt', { DKK: 1 }));
  assert.equal(key.count, 3);
  assert.equal(key.pool.length, 3);
});
