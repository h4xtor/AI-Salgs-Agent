'use strict';

// Køretøjs-prissøgningen må ikke blive trukket ned af reservedele og tilbehør,
// men må heller ikke smide rigtige bil-annoncer væk.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const Market = require('../www/market.js');

const bil = { itemType: 'vehicle' };

test('reservedele og tilbehør til køretøjer sorteres fra', () => {
  assert.equal(Market.isVehiclePart(bil, { titel: 'Reservedele VW Golf 5', pris: 5000, valuta: 'DKK' }), true);
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf 1.6 for parts', pris: 900, valuta: 'USD' }), true);
  assert.equal(Market.isVehiclePart(bil, { titel: 'Tilbehør til Golf', pris: 3000, valuta: 'DKK' }), true);
  assert.equal(Market.isVehiclePart(bil, { titel: 'Spejl del til Golf', pris: 2000, valuta: 'DKK' }), true);
});

test('"model til salg" er ikke en reservedel', () => {
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf 2012 model til salg', pris: 45000, valuta: 'DKK' }), false);
});

test('lav pris i kroner er en reservedel, men ikke i dollar/euro', () => {
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf', pris: 500, valuta: 'DKK' }), true);
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf', pris: 500 }), true);
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf', pris: 800, valuta: 'EUR' }), false);
  assert.equal(Market.isVehiclePart(bil, { titel: 'VW Golf', pris: 45000, valuta: 'DKK' }), false);
});

test('filteret gælder kun køretøjer', () => {
  assert.equal(Market.isVehiclePart({ itemType: 'tool' }, { titel: 'Reservedele til boremaskine', pris: 100, valuta: 'DKK' }), false);
  assert.equal(Market.isVehiclePart(null, { titel: 'Reservedel', pris: 100 }), false);
});
