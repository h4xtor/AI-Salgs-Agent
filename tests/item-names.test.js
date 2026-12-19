const test = require('node:test');
const assert = require('node:assert/strict');
const { TYPES } = require('../www/local-prompts.js');
const { find } = require('../www/item-names.js');

test('English and Danish names give the same item in singular, plural and with describing words', () => {
  const da = (name) => find(name)?.da;
  for (const [name, expected] of [
    ['knife block', 'knivblok'], ['Knivblok', 'knivblok'], ['Brown wooden dining chair', 'spisebordsstol'], ['sock', 'sokker'], ['boot', 'støvler'],
    ['shoe', 'sko'], ['lamp', 'lampe'], ['alarm clock', 'vækkeur'], ['glass', 'glas'], ['glasses', 'briller'], ['watches', 'armbåndsur'],
    ['knife block with 6 knives', 'knivblok'], ['wooden knife stand', 'knivblok'], ['cutlery block', 'knivblok'], ['gaming chair black', 'kontorstol'],
    ['sort kontorstol', 'kontorstol'], ['case for gaming chair black', undefined], ['lamp repair kit', undefined], ['flux capacitor', undefined], ['', undefined], [null, undefined],
  ]) assert.equal(da(name), expected, String(name));
});

test('words the AI translated wrongly have fixed names', () => {
  assert.deepEqual(['Skænk', 'Løbehjul', 'Bradepande'].map((n) => [find(n).en, find(n).sv]), [['sideboard', 'skänk'], ['kick scooter', 'sparkcykel'], ['roasting pan', 'långpanna']]);
});

test('every item has a known group and all three names', () => {
  const rows = require('node:fs').readFileSync(require.resolve('../www/item-names.js'), 'utf8').match(/^\w+\|.+$/gm);
  assert.ok(rows.length > 200);
  for (const row of rows) {
    const [type, da, sv, en] = row.split('|');
    assert.ok(TYPES.split('|').includes(type) && da && sv && en, row);
  }
});
