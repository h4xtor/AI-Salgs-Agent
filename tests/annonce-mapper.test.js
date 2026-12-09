'use strict';

// Platformsmappere: kladde -> felter pr. salgsside. Ingen DOM, ingen netværk.
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const M = require(path.join(__dirname, '..', 'www', 'annonce-mapper.js'));

const ident = { maerke: 'Bosch', model: 'GSR 12V-15', kategori: 'boremaskine', farve: 'blå', searchQuery: 'Bosch GSR 12V-15' };
const comps = [{ titel: 'Bosch GSR 12V-15 boremaskine' }, { titel: 'Bosch GSR 12V-15 med kuffert' }];

function draft(extra) {
  return M.buildDraft({
    ident,
    priceDkk: 850,
    condition: 'Brugt, god stand',
    notes: 'Fungerer perfekt.',
    comps,
    photos: ['data:image/jpeg;base64,AA=='],
    ...extra,
  });
}

test('kladden lærer titelrækkefølgen fra de bedste annoncer', () => {
  const d = draft();
  assert.equal(d.learned.brandFirst, true);
  assert.equal(d.title, 'Bosch GSR 12V-15');
  assert.match(d.description, /Bosch GSR 12V-15 – Brugt, god stand\./);
  assert.match(d.description, /Farve: blå\./);
  assert.equal(d.priceDkk, 850);
});

test('overskriften klippes til platformens grænse uden at brække ord', () => {
  const d = draft({ title: 'Bosch Professional GSR 12V-15 boremaskine med 2 batterier, lader og kuffert i god stand' });
  const dba = M.mapListing('dba', d);
  const tradera = M.mapListing('tradera', d);
  assert.ok(dba.title.length <= 60, `dba titel var ${dba.title.length}`);
  assert.ok(tradera.title.length <= 80);
  assert.ok(!/\s$/.test(dba.title));
  assert.equal(M.clipTitle('kort titel', 60), 'kort titel');
});

test('DBA og GulogGratis får danske stande og hele kroner', () => {
  const d = draft();
  const dba = M.mapListing('dba', d);
  const gul = M.mapListing('gul', d);
  assert.equal(dba.condition, 'Brugt');
  assert.equal(gul.condition, 'God, men brugt');
  assert.equal(dba.price, 850);
  assert.equal(dba.currency, 'DKK');
  assert.ok(Number.isInteger(dba.price));
  assert.equal(dba.publish, true);
});

test('Tradera får SEK og eBay USD ud fra de medsendte kurser', () => {
  const d = draft();
  const tradera = M.mapListing('tradera', d, { rates: { DKK: 1, SEK: 0.62, USD: 6.9 } });
  assert.equal(tradera.currency, 'SEK');
  assert.equal(tradera.price, 1370); // 850 / 0,62 = 1371 -> rundet til 10
  assert.equal(tradera.price % 10, 0);
  const ebay = M.mapListing('ebay', d, { rates: { DKK: 1, USD: 6.9 } });
  assert.equal(ebay.currency, 'USD');
  assert.equal(ebay.price, 125); // 123,2 -> nærmeste 5
});

test('ukendt stand på en side giver en advarsel, ikke en gættet værdi', () => {
  const d = draft({ condition: 'helt ny' });
  const m = M.mapListing('dba', d);
  assert.ok(m.warnings.some((w) => /findes ikke på DBA/.test(w)));
});

test('Sellpy er reference, ikke udgivelseskanal', () => {
  const d = draft();
  const m = M.mapListing('sellpy', d);
  const plan = M.openPlan('sellpy', d);
  assert.equal(m.publish, false);
  assert.equal(plan.publish, false);
  assert.equal(plan.mode, 'deeplink');
  assert.ok(m.warnings.some((w) => /opkøber/.test(w)));
});

test('Vinted og Facebook åbnes som deling, DBA/Gul/Tradera som webview', () => {
  const d = draft();
  assert.equal(M.openPlan('dba', d).mode, 'webview');
  assert.equal(M.openPlan('dba', d).fillScript, true);
  assert.equal(M.openPlan('vinted', d).mode, 'share');
  assert.equal(M.openPlan('facebook', d).mode, 'share');
  assert.equal(M.openPlan('vinted', d).fillScript, false);
  assert.match(M.openPlan('vinted', d).url, /items\/new/);
});

test('der er kopierbare felter til sider uden automatisk udfyldning', () => {
  const fields = M.openPlan('vinted', draft()).fields;
  const keys = fields.map((f) => f.key);
  assert.deepEqual(keys, ['title', 'description', 'price', 'category', 'condition']);
  assert.equal(fields.find((f) => f.key === 'price').value, '850');
});

test('mapperne muterer aldrig den delte kladde', () => {
  const d = draft();
  const before = JSON.stringify(d);
  M.mapAll(d);
  M.openPlan('facebook', d);
  assert.equal(JSON.stringify(d), before);
  assert.ok(!Object.isFrozen(d));
});

test('validering stopper tom pris og tom overskrift før siden åbnes', () => {
  const d = draft({ priceDkk: 0 });
  d.title = '';
  const v = M.validate(d, M.PLATFORMS.dba);
  assert.equal(v.ok, false);
  const fields = v.errors.map((e) => e.field);
  assert.ok(fields.includes('price'));
  assert.ok(fields.includes('title'));
});

test('platformslisten dækker de seks sider fra opgaven plus eBay', () => {
  const ids = M.platformList().map((p) => p.id);
  for (const id of ['dba', 'gul', 'tradera', 'vinted', 'facebook', 'sellpy', 'ebay']) {
    assert.ok(ids.includes(id), id);
  }
});
