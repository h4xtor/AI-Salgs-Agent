const assert = require('node:assert/strict');
const { test } = require('node:test');
const { reasonFor, priceGroups, looksCopy } = require('../www/price-filter.js');
const { makeMatcher } = require('../www/market.js');

const phone = { vare: 'Apple iPhone 13', product: 'Apple iPhone 13 smartphone', typeDa: 'mobiltelefon', itemType: 'electronics', maerke: 'Apple', model: 'iPhone 13' };
const console5 = { vare: 'Sony PlayStation 5', product: 'game console', typeDa: 'spillekonsol', itemType: 'electronics', maerke: 'Sony', model: 'PlayStation 5' };
const dress = { vare: 'Ganni kjole', product: 'dress', typeDa: 'kjole', itemType: 'clothing', maerke: 'Ganni', model: '', searchQuery: 'Ganni dress', searchQueryDa: 'Ganni kjole', details: { gender: 'Dame' } };

function check(ident, wanted, unwanted) {
  const reason = reasonFor(ident);
  for (const title of wanted) assert.equal(reason(title), '', title);
  for (const title of unwanted) assert.notEqual(reason(title), '', title);
}

test('accessories, empty boxes, copies, broken items and lots never set the price of the device', () => {
  check(phone,
    ['iPhone 13 128GB sort', 'Apple iPhone 13 med cover og oplader', 'iPhone 13 + etui', 'iPhone 13, flot skærm, ingen kopi', 'Sælger min iPhone 13 inkl. æske', 'iPhone 13 64 GB'],
    ['Cover til iPhone 13', 'iPhone 13 cover', 'iPhone 13 case sort', 'Tom æske iPhone 13', 'iPhone 13 empty box', 'Skærm til iPhone 13', 'Oplader til iPhone 13',
      'MagSafe pung til Apple iPhone 13', 'iPhone 13 kopi', 'iPhone 13 replica', 'iPhone 13 defekt', 'iPhone 13 cracked screen', 'iPhone 13 for parts', 'Lot of 5 iPhone 13', '3 stk iPhone 13']);
  check(console5,
    ['PlayStation 5 med controller og 3 spil', 'Sony PlayStation 5 Disc Edition', 'PS5 PlayStation 5 with 2 controllers'],
    ['Controller PlayStation 5', 'PlayStation 5 controller', 'Spil til PlayStation 5', 'PlayStation 5 tom kasse', 'Empty PlayStation 5 box', 'PlayStation 5 box only']);
});

test('an accessory that is itself for sale is still compared with others like it', () => {
  check({ vare: 'iPhone 13 cover', typeDa: 'cover', itemType: 'electronics', maerke: 'Apple', model: '' }, ['Cover iPhone 13 sort'], []);
  check({ vare: 'Computerskærm', typeDa: 'computerskærm', itemType: 'electronics', maerke: 'Dell', model: 'U2720Q' }, ['Skærm Dell U2720Q'], []);
  check({ vare: 'Apple Watch', typeDa: 'smartur', product: 'watch', itemType: 'electronics', maerke: 'Apple', model: 'Series 8' }, ['Apple Watch Series 8 45mm Aluminum Case'], []);
  check({ vare: 'Brætspil', typeDa: 'brætspil', itemType: 'toys', maerke: '', model: '' }, ['Spil Matador'], []);
});

test('women’s clothes are not priced from men’s or children’s clothes', () => {
  check(dress, ['Ganni kjole str. 38', 'Ganni dress women S'], ['Ganni kjole børn', 'Ganni kjole pige str. 128', 'Ganni herre skjorte', 'Ganni inspireret kjole kopi', 'Ganni tøjpakke']);
  check({ ...dress, details: { gender: 'Pige' } }, ['Ganni kjole pige 128', 'Ganni kjole'], ['Ganni dame kjole']);
  assert.equal(makeMatcher(dress, 'da')('Cover til Ganni kjole'), false);
});

test('two clear price groups are found, ordinary spread is not', () => {
  assert.deepEqual(priceGroups([100, 650, 120, 700, 110, 600]), { low: [100, 110, 120], high: [600, 650, 700] });
  assert.equal(priceGroups([100, 150, 220, 300, 420]), null);
  assert.equal(priceGroups([100, 500, 520, 560]), null); // én skæv annonce er ikke en gruppe
  assert.equal(priceGroups([100, 600]), null);
});

test('a seller who calls the item a copy is caught, fake fur and denials are not', () => {
  for (const text of ['Gucci taske, kopi', 'Rolex replica', 'Er ikke ægte']) assert.equal(looksCopy(text), true, text);
  for (const text of ['Jakke i fake fur', 'Taske i imitation af læder', 'Ægte, ingen kopi', 'Kopimaskine', 'AAA batterier']) assert.equal(looksCopy(text), false, text);
});
