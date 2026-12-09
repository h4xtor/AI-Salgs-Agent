const assert = require('node:assert/strict');
const test = require('node:test');
const { makeMatcher } = require('../www/market.js');

test('a complete toilet never takes the price of spare parts even when the code matches', () => {
  const match = makeMatcher({typeDa:'Gulvstående toilet', vare:'Ifö WC', model:'WC-1234'}, 'da');
  assert.equal(match('Ifö WC-1234 gulvstående toilet med cisterne og sæde'), true);
  assert.equal(match('WC-1234 toiletsæde med soft close'), false);
  assert.equal(match('Cisterne til WC-1234'), false);
  assert.equal(match('Ventil til WC-1234 toilet'), false);
});
test('wall-hung and floor-standing comparables are not interchangeable', () => {
  const match = makeMatcher({typeDa:'Væghængt toilet', searchQueryDa:'toilet'}, 'da');
  assert.equal(match('Hvidt væghængt toilet med sæde'), true);
  assert.equal(match('Hvidt gulvstående toilet'), false);
  assert.equal(match('Hvidt toilet uden oplysninger om montering'), false);
  assert.equal(match('Sæde til væghængt toilet'), false);
});
test('an English whole-fixture match excludes seat and cistern listings', () => {
  const match = makeMatcher({typeDa:'Toilet', searchQuery:'white toilet'}, 'en');
  assert.equal(match('White toilet complete with cistern and seat'), true);
  assert.equal(match('White replacement toilet seat'), false);
  assert.equal(match('White toilet tank only'), false);
});
test('seat-only and unrelated portable toilet matches do not use the whole-fixture rule', () => {
  const seat = makeMatcher({typeDa:'Toiletsæde', model:'WC-1234'}, 'da');
  assert.equal(seat('WC-1234 toiletsæde'), true);
  const portable = makeMatcher({typeDa:'Campingtoilet', searchQueryDa:'campingtoilet'}, 'da');
  assert.equal(portable('Campingtoilet'), true);
});
