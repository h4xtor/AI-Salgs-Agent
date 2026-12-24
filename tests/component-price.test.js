const assert = require('node:assert/strict');
const { test } = require('node:test');
const { component, ramFacts } = require('../www/price-filter.js');
const market = require('../www/market.js');

// En rigtig vare fra telefontesten 23.12.2026: appen viste 31 lignende RAM, men ingen pris.
const ram = { itemType: 'electronics', vare: 'RAM-modul SK hynix HMA81GU6CJR8N-XN', product: 'SK hynix 8GB DDR4-3200MHz UDIMM-RAM module', typeDa: 'RAM-modul',
  maerke: 'SK hynix', model: 'HMA81GU6CJR8N-XN', suggestedSize: '1Rx8 PC4-3200AA-UA2-1', data: ['8 GB', 'DDR4-3200 MHz hastighed'],
  searchQuery: 'SK hynix 8GB DDR4 RAM module', searchQueryDa: 'SK hynix 8GB DDR4 RAM modul' };

test('RAM is compared by size, generation and form, with real listing titles', () => {
  const part = component(ram);
  assert.equal(part.da, '8GB DDR4 RAM');
  for (const title of ['DDR4 8GB RAM', 'HP 8GB DDR4 3200 MHz RAM', 'Corsair Vengeance LPX DDR4 RAM 8gb (1x8GB) 3600MHz', 'Samsung 8GB DDR4 2133MHz DIMM Stationær RAM',
    'used SK Hynix 8GB 1Rx8 PC4-3200AA-UA2-11 HMA81GU6DJR8N-XN NO AD PC Desktop RAM', '8 GB DDR4 ram']) assert.equal(part.matches(title), true, title);
  for (const title of ['SK hynix 4 GB DIMM RAM-modul', '8GB DDR4 RAM 3200MHz (2x4GB) SODIMM', 'SK hynix 8GB DDR5 RAM 4800MHz – SO-DIMM', '2x Corsair Vengeance LPX 8GB DDR4 3200MHz RAM',
    '12GB DDR4 RAM (8GB + 4GB) SK hynix DDR4-2400', 'SK Hynix 8GB PC4 2400T SO-DIMM RAM til bærbar PC', 'Samsung 8GB DDR4 Registered ECC 2400MHz DIMM Stationær RAM', '8GB HPE RAM modul DDR4 til server/PC',
    'SK Hynix 32GB DDR4 3200 ECC RDIMM 2Rx4 PC4-3200AA', 'Gaming PC | RX 580 8GB | 16GB RAM DDR4 | SSD 500GB', 'SK Hynix 2GB DDR2 RAM-moduler', 'RAM modul til bærbar pc', 'SK hynix 8GB DDR3L SO-DIMM RAM']) assert.equal(part.matches(title), false, title);
});

test('drives are compared by size and kind, whole computers and unknown sizes are left alone', () => {
  const ssd = component({ typeDa: 'SSD', vare: 'Samsung 970 EVO', data: ['1 TB'] });
  assert.equal(ssd.da, '1TB SSD');
  assert.equal(ssd.matches('Samsung 980 1000GB NVMe SSD'), true);
  for (const title of ['Samsung SSD 500GB', 'WD 1TB harddisk', 'Lenovo ThinkPad 1TB SSD 16GB RAM', 'MacBook Air M2 · 15 tommer · 1TB SSD']) assert.equal(ssd.matches(title), false, title);
  assert.equal(component({ typeDa: 'harddisk', data: ['SATA 6Gb/s', '2 TB'] }).en, '2TB hard drive');
  assert.equal(component({ typeDa: 'bærbar computer', data: ['16GB DDR4 RAM'] }), null);
  assert.equal(component({ typeDa: 'RAM-modul', data: [] }), null);
  assert.equal(component({ typeDa: 'billedramme', data: ['8 GB'] }), null);
});

test('only RAM facts printed on the label reach the listing', () => {
  assert.equal(ramFacts(ram, 'SK hynix 8GB 1Rx8 PC4-3200AA-UA2-11 | HMA81GU6CJR8N-XN'), '8 GB DDR4-3200 UDIMM');
  assert.equal(ramFacts(ram, 'SKhyix BGB 1Rx8 PC4-3200AA-UA2-1'), 'DDR4-3200 UDIMM');
  assert.equal(ramFacts(ram, 'HMA81GU6CJR8N-XN'), '');
});

test('a part number missing from the search words is searched for', () => {
  assert.deepEqual(market.modelQueries(ram), { searchQuery: 'HMA81GU6CJR8N-XN', searchQueryDa: 'HMA81GU6CJR8N-XN' });
  assert.deepEqual(market.modelQueries({ maerke: 'Bosch', model: 'PSB 18', searchQuery: 'cordless drill', searchQueryDa: 'Bosch PSB18' }), { searchQuery: 'Bosch PSB 18' });
  assert.deepEqual(market.modelQueries({ ...ram, customSearch: { searchQuery: true } }), {});
  assert.deepEqual(market.modelQueries({ model: '', searchQuery: 'vase' }), {});
});

test('games are not consoles, and another item from the same series does not set the price', () => {
  const nintendo = market.makeMatcher({ typeDa: 'spillekonsol', product: 'game console', vare: 'Nintendo Switch', itemType: 'electronics', maerke: 'Nintendo', model: 'Switch' }, 'da');
  for (const title of ['Nintendo Switch', 'Nintendo Switch konsol med 3 spil', 'Nintendo Switch + 2 spil', 'Nintendo Switch OLED game console']) assert.equal(nintendo(title), true, title);
  for (const title of ['Super Mario 3D All-Stars - Nintendo Switch Spil', 'Top nintendo switch spil', 'Zelda Nintendo Switch game']) assert.equal(nintendo(title), false, title);
  const lack = market.makeMatcher({ typeDa: 'sofabord', vare: 'IKEA LACK sofabord', itemType: 'furniture', maerke: 'IKEA', model: 'LACK' }, 'da');
  for (const title of ['IKEA LACK sofabord i lyst trælook', 'Ikea Lack bord', 'IKEA LACK hvid 55x55', 'IKEA LACK sofabord med hylde']) assert.equal(lack(title), true, title);
  for (const title of ['Lack hylde fra IKEA', 'IKEA LACK reol']) assert.equal(lack(title), false, title);
});
