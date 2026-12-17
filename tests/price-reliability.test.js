const assert = require('node:assert/strict');
const { test } = require('node:test');
const market = require('../www/market.js');

const chair = { itemType: 'other', vare: 'spillestol SECRET LAB TITAN EVO', maerke: 'SECRET LAB', model: 'TITAN EVO',
  searchQuery: 'Secretlab Titan Evo gaming chair' };

test('word-only model names retain exact identity and match the whole chair only', () => {
  const matches = market.makeMatcher(chair, 'en');
  assert.equal(market.chairQuery(chair, 'da'), 'Secretlab TITAN EVO gamerstol');
  assert.equal(market.makeMatcher({ ...chair, maerke: 'Secretlab' }, 'da')('Secret Lab Titan Evo gamerstol'), true);
  for (const title of ['Secretlab TITAN Evo gaming chair', 'Gamerstol Secret Lab Titan Evo med nakkepude',
    'Secretlab Titan Evo Gamingstuhl mit Kissen', 'Secretlab TITAN Evo – komplet stol i god stand']) assert.equal(matches(title), true, title);
  for (const title of ['Secretlab Titan Evo Skins cover', 'Secretlab Titan Evo chair armrest pads',
    'Nakkepude til Secret Lab Titan Evo stol', 'Secretlab Titan Evo Gaming Chair — wheels only',
    'Secretlab Titan Evo Lite gaming chair', 'Secretlab Titan Evo NanoGen gaming chair', 'Secretlab Titan 2020 gaming chair',
    'X-Rocker Titan Evo gaming chair', 'Secretlab Titan Evo skrivebord',
    'Secretlab Titan Evo gaming chair (defekt)']) assert.equal(matches(title), false, title);
  const regular = market.makeMatcher({ ...chair, details: { size: 'Regular' } }, 'en');
  assert.equal(regular('Secretlab Titan Evo XL gaming chair'), false);
  assert.equal(regular('Secretlab Titan Evo Size R gaming chair'), true);
});

test('automatic chair prices need independent comparable offers in the same condition', () => {
  const comp = (id, amount, title = 'Secretlab Titan Evo gaming chair', extra = {}) => ({
    titel: title, id, url: 'https://www.dba.dk/recommerce/forsale/item/' + id,
    kilde: 'DBA', valuta: 'DKK', stand: 'brugt', type: 'udbudt', priceEvidence: 'listing-card', match: 'model', pris: amount, ...extra,
  });
  const assess = (comps) => market.pricePool(chair, comps, 'brugt', { DKK: 1, EUR: 7.46, USD: 6.7 });
  const real = [comp('1', 1900), comp('2', 2400), comp('3', 2700)];
  const accessories = Array.from({ length: 20 }, (_, i) => comp('p' + i, 180 + i * 8, 'Nakkepude til Secretlab Titan Evo'));
  assert.equal(market.pricePool(chair, real, 'defekt', { DKK: 1 }).reason, 'damaged');
  assert.deepEqual(assess([...accessories, ...real]).pool.map((c) => c.dkk), [1900, 2400, 2700]);
  assert.equal(assess([...accessories, real[0]]).reason, 'few');
  const chairParts = ['seat only', 'backrest', 'base'].map((part, i) => comp(String(11 + i), 200 + i * 40, `Secretlab Titan Evo chair ${part}`));
  assert.equal(assess(chairParts).reason, 'few');
  assert.equal(assess([real[0], real[0], real[1], comp('new', 5999, undefined, { stand: 'ny' })]).reason, 'few');
  assert.equal(assess([real[0], real[1], comp('3', 2400, undefined, { priceEvidence: 'ai-summary' }),
    comp('4', 2000, undefined, { url: 'https://www.dba.dk/recommerce/forsale/search?q=chair' }),
    comp('5', 2000, undefined, { url: real[1].url + '?tracking=1' }), comp('6', 2000, undefined, { listedCondition: '' })]).reason, 'few');
  assert.equal(assess([real[0], real[1], comp('7', 2700, undefined, { listedCondition: 'som ny' })]).reason, 'few');
  assert.equal(assess([comp('7', 200), comp('8', 260), ...real]).reason, 'spread');
  assert.deepEqual(assess([comp('7', 140), comp('8', 160), comp('9', 190)]).pool.map((c) => c.dkk), [140, 160, 190]);
  assert.deepEqual(assess([...real, comp('foreign', 20, undefined, { valuta: 'EUR', kilde: 'eBay DE', url: 'https://www.ebay.de/itm/112233445566' })]).pool.map((c) => c.dkk), [1900, 2400, 2700]);
});

test('one-character models keep the exact token and fall back to product and brand', () => {
  const matches = market.makeMatcher({ maerke: 'Apple', model: 'X', searchQuery: 'Apple iPhone X' }, 'en');
  assert.equal(matches('Apple iPhone X 64 GB'), true);
  assert.equal(matches('Apple iPhone XS 64 GB'), false);
  assert.equal(matches('Apple Watch X 64 GB'), false);
  const generated = market.makeMatcher({ maerke: 'Apple', model: 'X', searchQuery: 'Apple X', product: 'iPhone X' }, 'en');
  assert.equal(generated('Apple iPhone X 64 GB'), true);
  assert.equal(generated('Apple Watch X 64 GB'), false);
});

test('price parser handles actual amounts and rejects installments and ambiguous currency', () => {
  assert.deepEqual(market.parsePrice('2.600 kr.'), { value: 2600, currency: 'DKK' });
  assert.deepEqual(market.parsePrice('2.600 €'), { value: 2600, currency: 'EUR' });
  assert.deepEqual(market.parsePrice('SEK 2 600 kr'), { value: 2600, currency: 'SEK' });
  assert.equal(market.parsePrice('260 kr. pr. måned'), null);
  assert.equal(market.parsePrice('C $260.00'), null);
  assert.equal(market.parsePrice('DKK 600 - DKK 900'), null);
  assert.equal(market.parsePrice('EUR 100–EUR 200'), null);
});

test('a market error page is reported as unreachable, never as zero matches', async () => {
  const { sources } = await market.research({ searchQuery: 'knife block', searchQueryDa: 'knivblok' },
    async (url) => ({ html: '<p>SORRY Something went wrong on our end</p>', finalUrl: url, title: 'Error Page | eBay' }));
  assert.equal(sources.ebay.ok, false);
  assert.equal(sources.ebay.error, 'Søgesiden kunne ikke åbnes');
});

test('a known brand alone does not make another product comparable', () => {
  const hub = { maerke: 'SmartThings', model: '', typeDa: 'hub', product: 'hub', vare: 'hub', searchQuery: 'SmartThings hub', searchQueryDa: 'SmartThings hub' };
  const matches = market.makeMatcher(hub, 'da');
  assert.equal(matches('Samsung SmartThings Hub'), true);
  for (const title of ['SmartThings Vision (kamera)', 'Samsung SmartThings Startpakke', 'Samsung SmartThings Motion Sensor',
    'Holder til at sætte smartthings hub 3 op på væggen', 'IKEA smarthome hub']) assert.equal(matches(title), false, title);
  const headphones = market.makeMatcher({ maerke: 'Sony', typeDa: 'høretelefoner', product: 'headphones', searchQuery: 'Sony headphones', searchQueryDa: 'Sony høretelefoner' }, 'da');
  assert.equal(headphones('Sony trådløs høretelefon sort'), true);
  assert.equal(headphones('Sony Headphone WH-CH520'), true);
  assert.equal(headphones('Sony Bravia 55 TV'), false);
});

test('accessories, spare parts, empty boxes and wanted ads are excluded even when model matches', () => {
  const laptop = { itemType: 'electronics', vare: 'Bærbar computer Lenovo ThinkPad T480', maerke: 'Lenovo', model: 'T480', searchQuery: 'Lenovo ThinkPad T480', searchQueryDa: 'Lenovo ThinkPad T480' };
  const matches = market.makeMatcher(laptop, 'da');
  assert.equal(matches('Lenovo ThinkPad T480 bærbar computer'), true);
  assert.equal(matches('Lenovo ThinkPad T480 med oplader'), true);
  for (const title of [
    'Oplader til Lenovo ThinkPad T480',
    'Lenovo ThinkPad T480 batteri',
    'Tom æske til Lenovo ThinkPad T480',
    'Købes: Lenovo ThinkPad T480',
    'Lenovo ThinkPad T480 reservedele',
    'Taske til ThinkPad T480',
  ]) assert.equal(matches(title), false, title);

  const charger = { itemType: 'electronics', vare: 'Lenovo oplader', maerke: 'Lenovo', model: 'ADLX65', searchQueryDa: 'Lenovo oplader ADLX65' };
  assert.equal(market.makeMatcher(charger, 'da')('Lenovo oplader ADLX65 65W'), true);
  assert.equal(market.conditionFromText('Lenovo T480 virker ikke'), 'defekt');
  assert.equal(market.conditionFromText('Lenovo T480 til reparation'), 'defekt');
});
