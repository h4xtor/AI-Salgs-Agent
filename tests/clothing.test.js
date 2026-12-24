const assert = require('node:assert/strict');
const { test } = require('node:test');
const Clothing = require('../www/clothing.js');

const dress = { itemType: 'clothing', typeDa: 'kjole', vare: 'kjole', maerke: 'Ganni', observedColour: 'sort', details: { size: '38', gender: 'Dame' } };
const lines = (...texts) => texts.map(text => ({ text, conf: 0.95 }));

test('title and intro read like a seller wrote them', () => {
  assert.equal(Clothing.title(dress, 60), 'Ganni kjole, sort, str. 38');
  assert.equal(Clothing.title(dress, 20), 'Ganni kjole, str. 38');
  assert.equal(Clothing.title({ ...dress, maerke: '', details: {} }, 60), 'Kjole, sort');
  assert.equal(Clothing.intro(dress), 'Jeg sælger en kjole fra Ganni i størrelse 38. Farven er sort.');
  assert.equal(Clothing.intro({ ...dress, typeDa: 'jeans', maerke: 'Levi’s', observedColour: '', details: { size: 'W28' } }), 'Jeg sælger jeans fra Levi’s i størrelse W28.');
  assert.equal(Clothing.intro({ ...dress, typeDa: 'halstørklæde', maerke: '', observedColour: '' }), 'Jeg sælger et halstørklæde.');
});

test('sizes fit the kind of clothes, and bags have none', () => {
  assert.equal(Clothing.needsSize({ itemType: 'clothing', typeDa: 'taske' }), false);
  assert.ok(Clothing.sizes({ ...dress, typeDa: 'jeans' }).includes('W28'));
  assert.ok(Clothing.sizes({ itemType: 'shoes', typeDa: 'sneakers', details: {} }).includes('39'));
  const child = Clothing.sizes({ ...dress, details: { gender: 'Pige' } });
  assert.ok(child.includes('128') && !child.includes('M'));
});

test('the care label gives material and size only when it is unambiguous', () => {
  assert.equal(Clothing.material(lines('95% COTTON 5% ELASTANE')), '95 % bomuld, 5 % elastan');
  assert.equal(Clothing.material(lines('60% cotton')), ''); // resten mangler
  assert.equal(Clothing.material(lines('Shell: 100% wool', 'Lining: 100% polyester')), '');
  assert.equal(Clothing.labelSize(lines('EUR 38'), dress), '38');
  assert.equal(Clothing.labelSize(lines('S', 'M', 'L'), dress), '');
  assert.equal(Clothing.labelSize([{ text: 'M', conf: 0.4 }], dress), '');
});

test('a brand from the label is used, a common word or a photo match is only a suggestion', () => {
  assert.deepEqual(Clothing.brand(lines('GANNI'), []), { printed: 'Ganni' });
  assert.deepEqual(Clothing.brand(lines('ONLY'), []), { suggestion: 'Only' });
  assert.deepEqual(Clothing.brand([], ['Zara dress']), { suggestion: 'Zara' });
  assert.deepEqual(Clothing.brand([], ['summer dress']), { suggestion: '' });
});

test('gender and material are translated by table, unknown words stop the fixed text', () => {
  const ident = { ...dress, details: { gender: 'Dame', material: '95 % bomuld, 5 % elastan' } };
  assert.deepEqual(Clothing.translatedDetails(ident, 'en'), ['For: Women', 'Material: 95 % cotton, 5 % elastane']);
  assert.deepEqual(Clothing.translatedDetails(ident, 'sv'), ['Till: Dam', 'Material: 95 % bomull, 5 % elastan']);
  assert.equal(Clothing.translatedDetails({ ...dress, details: { material: 'månestøv' } }, 'en'), null);
  assert.equal(Clothing.genderHint([], dress), 'Dame');
  assert.equal(Clothing.genderHint(['Men’s jacket'.replace('’', "'")], { typeDa: 'jakke' }), 'Herre');
});
