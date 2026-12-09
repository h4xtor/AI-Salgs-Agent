'use strict';

// Relevans, prisleje og de tre prismodeller. Rene funktioner, ingen DOM.
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const P = require(path.join(__dirname, '..', 'www', 'price-model.js'));

const ident = { maerke: 'Bosch', model: 'GSR 12V-15', kategori: 'boremaskine' };

test('median og kvartiler regnes på sorterede værdier', () => {
  const s = P.stats([500, 100, 300, 200, 400]);
  assert.equal(s.n, 5);
  assert.equal(s.median, 300);
  assert.equal(s.q1, 200);
  assert.equal(s.q3, 400);
  assert.equal(s.min, 100);
  assert.equal(s.max, 500);
  assert.equal(s.outliersRemoved, 0);
});

test('tydelige haler fjernes med IQR, når der er mindst fem annoncer', () => {
  const s = P.stats([100, 110, 120, 130, 140, 5000]);
  assert.equal(s.outliersRemoved, 1);
  assert.equal(s.max, 140);
  assert.equal(s.n, 5);
});

test('reservedele, købes-annoncer, nypriser og dubletter ryger ud', () => {
  const items = [
    { titel: 'Bosch GSR 12V-15 boremaskine', pris: 800, url: 'https://a/1' },
    { titel: 'Bosch GSR 12V-15 - defekt', pris: 100, url: 'https://a/2' },
    { titel: 'Bosch GSR 12V-15 købes', pris: 500, url: 'https://a/3' },
    { titel: 'Bosch GSR 12V-15 nypris 1.499', pris: 1499, url: 'https://a/4' },
    { titel: 'Bosch GSR 12V-15 boremaskine', pris: 800, url: 'https://b/5' },
    { titel: 'Makita DDF482 boremaskine', pris: 700, url: 'https://a/6' },
  ];
  const r = P.analyse(items, ident, { condition: 'brugt, god stand' });
  assert.equal(r.pool.length, 1);
  const reasons = r.rejected.map((x) => x.reason);
  assert.ok(reasons.includes('reservedele'));
  assert.ok(reasons.includes('koebes-annonce'));
  assert.ok(reasons.includes('nypris-fra-butik'));
  assert.ok(reasons.includes('dublet-annonce'));
  assert.ok(reasons.includes('anden-vare'));
  assert.equal(r.needsBroadening, true);
  assert.equal(r.confidence, 'lav');
  assert.equal(r.stats.n, 1);
});

test('når der intet er fundet, siges det ærligt i stedet for at gætte', () => {
  const r = P.analyse([], ident, {});
  assert.equal(r.stats, null);
  assert.match(r.emptyReason, /Ingen sammenlignelige/);
  assert.equal(r.pool.length, 0);
});

test('brand og model giver høj matchscore - et andet mærke gør ikke', () => {
  assert.equal(P.scoreItem({ titel: 'Bosch GSR 12V-15 boremaskine' }, ident).score, 0.95);
  assert.equal(P.scoreItem({ titel: 'Bosch GSR 12V-15' }, { model: 'GSR 12V-15' }).score, 0.85);
  assert.ok(P.scoreItem({ titel: 'Makita DDF482 boremaskine' }, ident).score < 0.4);
  // FS750/48 må ikke matche FS750/480
  const p = P.modelPatterns('FS750/48');
  assert.ok(p.some((re) => re.test('FS750 48 switch')));
  assert.ok(!p.some((re) => re.test('FS750/480 switch')));
});

test('bredere søgning foreslås som mærke + kategori', () => {
  assert.equal(P.broadenQuery(ident), 'Bosch boremaskine');
});

test('tre prismodeller: hurtigt under markedet, maks over', () => {
  const stats = P.stats([100, 200, 300, 400, 500, 600]);
  const r = P.prismodeller(stats, { condition: 'brugt, god stand' });
  assert.deepEqual(r.order, ['hurtigt', 'marked', 'maks']);
  assert.ok(r.models.hurtigt.price < r.models.marked.price);
  assert.ok(r.models.maks.price > r.models.marked.price);
  assert.equal(r.models.marked.price, 350); // median
  assert.ok(Number.isInteger(r.models.hurtigt.price));
  assert.ok(Number.isInteger(r.models.maks.price));
});

test('med fire eller flere bruges P25/P75, ellers median -/+ procent', () => {
  const many = P.prismodeller({ n: 6, median: 500, q1: 400, q3: 600 }, {});
  assert.equal(many.models.hurtigt.price, 390); // 400 * 0,97
  assert.equal(many.models.marked.price, 500);
  assert.equal(many.models.maks.price, 620);   // 600 * 1,03
  assert.equal(many.usedQuartiles, true);

  const few = P.prismodeller({ n: 3, median: 500, q1: 400, q3: 600 }, {});
  assert.equal(few.models.hurtigt.price, 440); // 500 * 0,88
  assert.equal(few.models.marked.price, 500);
  assert.equal(few.models.maks.price, 550);    // 500 * 1,10
  assert.equal(few.usedQuartiles, false);
});

test('stand justerer prisen og forventet salgstid', () => {
  const stats = { n: 6, median: 500, q1: 400, q3: 600 };
  const ny = P.prismodeller(stats, { condition: 'Ny' });
  assert.equal(ny.factor, 1.35);
  assert.equal(ny.models.marked.price, 680); // 500 * 1,35 = 675 -> 680
  assert.equal(P.adjustForCondition(1000, 'brugt, slidt'), 850);
  assert.equal(P.adjustForCondition(1000, 'defekt'), 450);
  assert.equal(P.saleTime('brugt, slidt', 'maks'), '4-8 uger');
});

test('ukendt stand antages som brugt, god stand', () => {
  assert.equal(P.normaliseCondition('Som ny'), 'som ny');
  assert.equal(P.normaliseCondition('Defekt'), 'defekt eller til reservedele');
  assert.equal(P.conditionFactor('noget helt andet'), 1);
});
