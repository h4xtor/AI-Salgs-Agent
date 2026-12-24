const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { root } = require('./browser');

let browser, page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  for (const file of ['item-names.js', 'price-filter.js', 'market.js']) await page.addScriptTag({ path: path.join(root, file) });
});
after(async () => { await browser?.close(); });

// Samme opbygning som de rigtige sider 23.12.2026, skåret ned til det, appen læser.
const traderaCard = (id, title, price) => `<div><a href="/item/340/${id}/x" title="${title}"></a><div id="card-${id}-price">${price}</div></div>`;

test('Tradera: only items the page says were sold count as sold, with date', async () => {
  const html = traderaCard(11, 'SK Hynix 8GB DDR4', 'Ledande bud 210 kr') + traderaCard(12, 'Kingston 8GB DDR4', 'Utropspris 50 kr') +
    '<script>self.x="{\\"soldPrice\\":210,\\"shop\\":1,\\"itemId\\":11},{\\"id\\":\\"card-11-time\\",\\"endDate\\":\\"2026-12-20T18:00:00Z\\"}"</script>';
  const sold = await page.evaluate(h => Market.parseTradera(h, true), html);
  assert.deepEqual(sold.map(c => [c.titel, c.pris, c.valuta, c.type, c.soldAt]), [['SK Hynix 8GB DDR4', 210, 'SEK', 'solgt', '2026-12-20T18:00:00Z']]);
});

test('Tradera: a running auction bid is not a price, "Köp nu" is', async () => {
  const html = traderaCard(21, 'Bodum vattenkokare', 'Ledande bud 1 kr') + traderaCard(22, 'Bodum vattenkokare', 'Ledande bud 1 kr Köp nu 1 250 kr');
  assert.deepEqual((await page.evaluate(h => Market.parseTradera(h, false), html)).map(c => [c.pris, c.type]), [[1250, 'udbudt']]);
});

test('Vinted: the seller price is used, not the price with buyer fee', async () => {
  const card = (id, alt) => `<div data-testid="product-item-id-${id}"><a href="/items/${id}-x?referrer=catalog"></a><img alt="${alt}"></div>`;
  const comps = await page.evaluate(h => Market.parseVinted(h), card(5, 'Hummel Jakke, varemærke: Hummel, artiklens stand: God, størrelse: M, 50.00 kr, 57.50 kr') + card(6, 'Annonce uden pris'));
  assert.deepEqual(comps.map(c => [c.titel, c.tags, c.pris, c.stand, c.url]), [['Hummel Jakke', ['Hummel', 'M'], 50, 'brugt', 'https://www.vinted.dk/items/5-x']]);
});

test('new shop prices need stock, and private listings are never read as shops', async () => {
  const shop = (title, stock) => `<article><h4>${title}</h4><p><span>495 kr.</span> ${stock}</p><p><span>Laptops.dk</span> Fra PriceRunner</p></article>`;
  const html = shop('SK Hynix 8GB DDR4', 'På lager') + shop('Udsolgt RAM', 'Ikke tilgængelig') + '<article><a href="/annonce/1">Se</a><h4>Privat</h4><p><span>50 kr.</span></p></article>';
  assert.deepEqual((await page.evaluate(h => Market.parseShops(h), html)).map(c => [c.titel, c.pris, c.kilde]), [['SK Hynix 8GB DDR4', 495, 'Laptops.dk']]);
});
