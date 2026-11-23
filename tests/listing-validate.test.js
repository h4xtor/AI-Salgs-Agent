'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const Validate = require('../www/listing-validate.js');

const base = { title: 'Bærbar computer Northstar N14-82', description: '512 GB lager. Ridse ved hjørnet.', priceDkk: 2500, maxTitle: 60 };

test('gyldig kladde består uden fejl', () => {
  const res = Validate.validate(base);
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.warnings, []);
});

test('danske feltnavne (titel/beskrivelse) accepteres', () => {
  const res = Validate.validate({ titel: 'Kontorstol', beskrivelse: 'Sort kontorstol i god stand.', priceDkk: 300, maxTitle: 60 });
  assert.equal(res.ok, true);
});

test('tom eller whitespace-overskrift blokeres', () => {
  for (const title of ['', '   ', '\n\t']) {
    const res = Validate.validate({ ...base, title });
    assert.equal(res.ok, false);
    assert.equal(res.errors[0].field, 'title');
    assert.match(res.errors[0].message, /tom/i);
  }
});

test('overskrift præcis på platformens grænse består, én over blokeres', () => {
  const max = 60;
  const exact = 'A'.repeat(max);
  assert.equal(Validate.validate({ ...base, title: exact, maxTitle: max }).ok, true);
  const over = Validate.validate({ ...base, title: exact + 'B', maxTitle: max });
  assert.equal(over.ok, false);
  assert.equal(over.errors[0].field, 'title');
  assert.match(over.errors[0].message, /61 tegn/);
  assert.match(over.errors[0].message, /max 60/);
});

test('længdegrænse pr. platform: 80 tegn består på eBay men ikke på DBA', () => {
  const title = 'B'.repeat(80);
  assert.equal(Validate.validate({ ...base, title, maxTitle: 80 }).ok, true);
  assert.equal(Validate.validate({ ...base, title, maxTitle: 60 }).ok, false);
});

test('tom beskrivelse blokeres', () => {
  const res = Validate.validate({ ...base, description: '  \n ' });
  assert.equal(res.ok, false);
  assert.equal(res.errors[0].field, 'description');
  assert.match(res.errors[0].message, /tom/i);
});

test('manglende eller nul-pris giver appens eksisterende besked', () => {
  for (const priceDkk of [0, null, undefined, '']) {
    const res = Validate.validate({ ...base, priceDkk });
    assert.equal(res.ok, false);
    const priceError = res.errors.find((e) => e.field === 'price');
    assert.ok(priceError, `forventede prisfejl for ${JSON.stringify(priceDkk)}`);
    assert.equal(priceError.message, 'Skriv en pris på prisskiltet først.');
  }
});

test('negativ pris, decimaler og ikke-tal blokeres', () => {
  for (const priceDkk of [-100, 99.5, NaN, Infinity, 'abc']) {
    const res = Validate.validate({ ...base, priceDkk });
    assert.equal(res.ok, false);
    const priceError = res.errors.find((e) => e.field === 'price');
    assert.ok(priceError, `forventede prisfejl for ${JSON.stringify(priceDkk)}`);
    assert.equal(priceError.message, 'Prisen skal være et positivt, helt antal kroner.');
  }
});

test('positiv helt pris som tekst accepteres (defensivt)', () => {
  assert.equal(Validate.validate({ ...base, priceDkk: '2500' }).ok, true);
});

test('requirePrice: false springer prisen over (køretøjer kopierer kun tekst)', () => {
  const res = Validate.validate({ title: 'Cykel', description: 'Brugt cykel.', priceDkk: 0, maxTitle: 60, requirePrice: false });
  assert.equal(res.ok, true);
});

test('flere fejl samles i ét svar', () => {
  const res = Validate.validate({ title: '', description: '', priceDkk: 0, maxTitle: 60 });
  assert.equal(res.ok, false);
  assert.deepEqual(res.errors.map((e) => e.field), ['title', 'description', 'price']);
});

test('ugyldig eller manglende maxTitle udløser ikke længdefejl', () => {
  for (const maxTitle of [undefined, 0, -5, NaN, 'abc']) {
    const res = Validate.validate({ ...base, title: 'C'.repeat(200), maxTitle });
    assert.equal(res.ok, true, `maxTitle=${JSON.stringify(maxTitle)}`);
  }
});

test('tomt input giver fejl men ikke nedbrud', () => {
  const res = Validate.validate(undefined);
  assert.equal(res.ok, false);
  assert.ok(res.errors.length >= 2);
});

test('input ændres ikke (ingen mutation af sælgerens tekst)', () => {
  const input = { title: '  Titel med mellemrum  ', description: 'Tekst', priceDkk: 100, maxTitle: 60 };
  const snapshot = JSON.stringify(input);
  Validate.validate(input);
  assert.equal(JSON.stringify(input), snapshot);
});

test('beskeder er på dansk og nævner feltet konkret', () => {
  const res = Validate.validate({ title: 'D'.repeat(61), description: '', priceDkk: 0, maxTitle: 60 });
  assert.equal(res.errors.length, 3);
  for (const e of res.errors) assert.ok(/[æøåÆØÅ]/.test(e.message) || /Overskriften|Beskrivelsen|Skriv en pris/.test(e.message));
});
