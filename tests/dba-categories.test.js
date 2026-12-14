const assert = require('node:assert/strict');
const { test } = require('node:test');
const { find, paths } = require('../www/dba-categories.js');
const ItemNames = require('../www/item-names.js');

test('every listed item is a known item name and keeps DBA spelling', () => {
  assert.ok(paths.size > 200);
  for (const [name, path] of paths) {
    assert.ok(ItemNames.find(name), name);
    assert.ok(path.length >= 2 && path.length <= 3 && path.every((part) => part && part === part.trim()), name);
  }
});

test('known items get their exact category, others the group, unknown nothing', () => {
  assert.deepEqual(find('Knivblok', 'kitchen'), ['Møbler og indretning', 'Køkkenudstyr og service', 'Køkkenknive og bestik']);
  assert.deepEqual(find('hub', 'electronics'), ['Elektronik og hvidevarer', 'Andet elektronik']);
  assert.deepEqual(find('jakke', 'clothing'), ['Mode og skønhed']); // dame eller herre kan et foto ikke afgøre
  assert.deepEqual(find('ukendt ting', 'other'), []);
});
