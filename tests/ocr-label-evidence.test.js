'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Ocr = require('../www/ocr.js');
const { toEvalRow } = require('./eval/from-app.js');

const lines = (img, ...texts) => texts.map((text) => ({ text, img }));
const ocr = (...imageLines) => ({ lines: imageLines.flat(), imageCount: imageLines.length });
const box = (text, coords) => ({ text, box: coords });

test('label facts preserve readable typed values and same-image continuations', () => {
  assert.deepEqual(Ocr.labelFacts([
    ...lines(0, 'Brand: Allied Telesis', 'Størrelse:', 'EU 42', 'Kapacitet: 2,0 Ah'),
    ...lines(1, 'Storage: 512 GB | RAM: 8 GB', 'Power: 45 W', 'Spænding: 100–240 V'),
  ]), {
    values: { brand: 'Allied Telesis', size: 'EU 42', capacity: '2,0 Ah', storage: '512 GB', ram: '8 GB', power: '45 W', voltage: '100–240 V' },
    conflicts: [],
  });
});

test('label facts omit ambiguous, unlabelled and cross-image continuation text', () => {
  assert.deepEqual(Ocr.labelFacts([
    ...lines(0, 'Body Size: M', 'Brand new', 'Storage: fast', 'RAM: 8', 'Model: 18 V', 'Capacity:'),
    ...lines(1, '2.0 Ah', '512 GB', '18 V', 'EU 42', 'Color: Purple'),
  ]), { values: {}, conflicts: [] });
});

test('the compound Makita rating read by ML Kit retains both exact values', () => {
  assert.deepEqual(Ocr.labelFacts(lines(0, 'MODEL: DHP482Z', '18V 0-1900 min-1', '18V MAX')), {
    values: { voltage: '18V', speed: '0-1900 min-1' }, conflicts: [],
  });
});

test('different label values stay in conflict even if a majority agrees', () => {
  assert.deepEqual(Ocr.labelFacts([
    ...lines(0, 'Storage: 512 GB', 'Size: EU 42', 'Power: 45 W'),
    ...lines(1, 'Storage: 256 GB', 'Size: EU 43', 'Power: 45w'),
    ...lines(2, 'Storage: 512 GB', 'Size: EU 42'),
  ]), { values: { power: '45 W' }, conflicts: ['size', 'storage'] });
});

test('a one-character label value survives flattening', () => {
  const result = { images: [{ lines: [box('Størrelse:', [20, 20, 70, 10]), box('M', [20, 31, 7, 10])] }] };
  assert.deepEqual(Ocr.labelFacts(Ocr.flatten(result)), { values: { size: 'M' }, conflicts: [] });
});

test('explicit model and fact evidence outrank generic OCR noise for photo selection', () => {
  const generic = lines(0, 'MADE IN 2024', 'CE A12345', 'CE A12345', '100% polyester');
  const typed = lines(0, 'Storage: 512 GB');
  const model = lines(0, 'Model: AT-FS750/48');
  assert.ok(Ocr.labelScore(model) > Ocr.labelScore(typed));
  assert.ok(Ocr.labelScore(typed) > Ocr.labelScore(generic));
  assert.equal(Ocr.labelScore([...model, ...model]), Ocr.labelScore(model));
  assert.equal(Ocr.labelScore([]), 0);
});

test('single identified label crop is padded, bounded and preferred to distant text', () => {
  const region = Ocr.labelRegion({ images: [
    { w: 900, h: 900, lines: [box('MADE IN 2024', [100, 200, 200, 30]), box('S/N Z213234', [200, 240, 200, 30])] },
    { w: 1000, h: 800, lines: [box('Storage: 512 GB', [870, 740, 140, 30]), box('MADE IN 2024', [10, 10, 120, 30])] },
  ] });
  assert.equal(region.img, 1);
  assert.equal(region.w0, 1000);
  assert.equal(region.h0, 800);
  assert.ok(region.x < 870 && region.y < 740);
  assert.equal(region.x + region.w, 1000);
  assert.ok(region.y + region.h <= 800);
  assert.ok(region.w < 250 && region.h < 120);
});

test('conflicting explicit model labels take precedence over an exact match', () => {
  const id = Ocr.verify({ model: 'SM-S921B/DS', vare: 'Telefon' }, ocr(
    lines(0, 'Model: SM-S921B/DS'),
    lines(1, 'Model no.', 'SM-S906B/DS'),
  ));
  assert.equal(id.model, 'SM-S921B/DS');
  assert.equal(id.fieldSource.model, 'label-conflict');
  assert.equal(id.modelUnverified, true);
  const row = toEvalRow(id, { case_id: 'conflict', imageIds: ['a', 'b'] });
  assert.equal(row.identification.source.model_code, 'label-conflict');
  assert.equal(row.identification.needs_user_check, true);
  assert.deepEqual(row.model_candidates, ['SM-S921B/DS']);
});

test('true model and a separately labelled part number can coexist', () => {
  const id = Ocr.verify({ model: 'SM-S921B/DS' }, ocr(
    lines(0, 'Model: SM-S921B/DS', 'P/N: GH82-33217A'),
  ));
  assert.equal(id.fieldSource.model, 'label');
  assert.equal(id.modelUnverified, false);
});

test('OCR returns full explicit model code punctuation and never verifies a substring', () => {
  const labelled = lines(0, 'Model: AT‐FS750/48');
  assert.deepEqual(Ocr.findCode('AT-FS750/48', labelled), { status: 'exact', match: 'AT‐FS750/48' });
  assert.notEqual(Ocr.findCode('FS750', labelled).status, 'exact');
  assert.equal(Ocr.modelFromLabels(lines(0, 'Model number: AB12345678901-CD12345678901/EF12345678901,') ), 'AB12345678901-CD12345678901/EF12345678901');
  assert.equal(Ocr.verify({ model: 'AT-FS750/48', product: 'Switch AT-FS750/48' }, ocr(labelled)).model, 'AT‐FS750/48');
  assert.equal(Ocr.verify({ model: 'FS750' }, ocr(labelled, lines(1, 'FS750'))).modelUnverified, true);
});

test('different model labels still require review when AI has no candidate', () => {
  const id = Ocr.verify({ model: '' }, ocr(lines(0, 'Model: DCD791'), lines(1, 'Model: DCD796')));
  assert.equal(id.model, 'DCD791');
  assert.equal(id.fieldSource.model, 'label-conflict');
  assert.equal(id.modelUnverified, true);
});

test('a spaced model on a nameplate keeps its printed spacing', () => {
  const label = lines(0, 'MODEL: EOS 250D', 'POWER: 18 W');
  assert.equal(Ocr.modelFromLabels(label), 'EOS 250D');
  assert.deepEqual(Ocr.findCode('EOS 250D', label), { status: 'exact', match: 'EOS 250D' });
  assert.notEqual(Ocr.findCode('250D', label).status, 'exact');
  assert.equal(Ocr.modelFromLabels(lines(0, 'MODEL: EOS 250D 18 W')), 'EOS 250D');
});

test('an empty brand field does not inherit an adjacent facts label', () => {
  assert.deepEqual(Ocr.labelFacts(lines(0, 'Brand:', 'Storage 512 GB')), {
    values: { storage: '512 GB' },
    conflicts: [],
  });
});

test('model labels with a colon can follow other printed text', () => {
  const label = lines(0, 'ALLIED TELESIS Model: AT-FS750/48');
  assert.equal(Ocr.modelFromLabels(label), 'AT-FS750/48');
  assert.notEqual(Ocr.findCode('FS750', label).status, 'exact');
});

test('spaces around a printed separator do not split the model code', () => {
  const label = lines(0, 'Model: AT-FS750 / 48');
  assert.equal(Ocr.modelFromLabels(label), 'AT-FS750 / 48');
  assert.deepEqual(Ocr.findCode('AT-FS750/48', label), { status: 'exact', match: 'AT-FS750 / 48' });
  assert.notEqual(Ocr.findCode('AT-FS750', label).status, 'exact');
});

test('serials are not model evidence and are excluded from prompt excerpts', () => {
  const lines = [{ text: 'S/N: 9C4JK01', img: 0 }, { text: 'Brand: ACME   IMEI: 990000001', img: 0 }];
  assert.equal(Ocr.findCode('9C4JK01', lines).status, 'none');
  assert.equal(Ocr.evidence(lines), 'Brand: ACME');
  const ident = Ocr.verify({ model: '9C4JK01', vare: 'ACME 9C4JK01', fieldSource: {} }, { lines });
  assert.equal(ident.model, '');
  assert.equal(ident.modelUnverified, true);
  assert.equal(ident.fieldSource.model, 'none');
});

test('model code labels and unlabelled variants require the full code', () => {
  for (const text of ['MODEL CODE: SM-S921B/DS', 'SM-S921B/DS', 'M/N: SM-S921B/DS']) {
    assert.notEqual(Ocr.findCode('SM-S921B', [{ text }]).status, 'exact');
    assert.equal(Ocr.findCode('SM-S921B/DS', [{ text }]).status, 'exact');
  }
});

test('unlabelled punctuation differences keep the OCR spelling and require review', () => {
  const result = Ocr.findCode('AB1234', [{ text: 'AB-1234' }]);
  assert.equal(result.status, 'confusable');
  assert.equal(result.match, 'AB-1234');
});
