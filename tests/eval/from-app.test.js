'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const O = require(path.join(__dirname, '../../www/ocr.js'));
const { toEvalRow } = require('./from-app.js');

const L = (img, ...t) => t.map((text) => ({ text, img }));
const base = () => ({ model: 'AT-FS750/48', maerke: 'Allied Telesis', vare: 'x', searchQuery: '', searchQueryDa: '', data: [], sikkerhed: 0.9 });

test('eksakt match → model med kilde label, ingen tjek', () => {
  const id = O.verify(base(), { lines: [...L(0, 'Allied Telesis'), ...L(1, 'Model AT-FS750/48')], imageCount: 2 });
  const r = toEvalRow(id, { case_id: 'c1', imageIds: ['front', 'label'], latency_ms: 1200 });
  assert.equal(r.identification.model_code, 'AT-FS750/48');
  assert.equal(r.identification.source.model_code, 'label');
  assert.equal(r.identification.needs_user_check, false);
  assert.deepStrictEqual(r.ocr_by_image, { front: 'Allied Telesis', label: 'Model AT-FS750/48' });
  assert.deepStrictEqual(r.identification.confidence, {}, 'global confidence kopieres ikke');
});

test('O/0-forskel → mærkatens tekst, begge kandidater, kræver tjek', () => {
  const id = O.verify({ ...base(), model: 'A0B128' }, { lines: L(0, 'MODEL AOB128'), imageCount: 1 });
  const r = toEvalRow(id, { case_id: 'c2', imageIds: ['label'] });
  assert.equal(r.identification.model_code, 'AOB128');
  assert.deepStrictEqual(r.model_candidates, ['AOB128', 'A0B128']);
  assert.equal(r.identification.needs_user_check, true);
});

test('ingen kode → abstention med tom kandidatliste; OCR kørte men fandt intet = ""', () => {
  const id = O.verify({ ...base(), model: '', maerke: '' }, { lines: [], imageCount: 1 });
  const r = toEvalRow(id, { case_id: 'c3', imageIds: ['a'] });
  assert.equal(r.identification.model_code, null);
  assert.equal(r.identification.brand, null);
  assert.deepStrictEqual(r.model_candidates, []);
  assert.deepStrictEqual(r.ocr_by_image, { a: '' });
});

test('tekstlæser kørte ikke → ingen ocr_by_image', () => {
  const id = O.verify(base(), null);
  const r = toEvalRow(id, { case_id: 'c4', imageIds: ['a'] });
  assert.equal('ocr_by_image' in r, false);
});

test('fejlet kørsel → kun status og driftsmålinger', () => {
  const r = toEvalRow(null, { case_id: 'c5', status: 'timeout', latency_ms: 300000, attempts: 2 });
  assert.deepStrictEqual(Object.keys(r).sort(), ['attempts', 'case_id', 'cost_usd', 'latency_ms', 'status']);
});

test('størrelse læses fra fakta', () => {
  const r = toEvalRow({ ...base(), data: ['Farve: blå', 'Størrelse: M'] }, { case_id: 'c6' });
  assert.equal(r.identification.size, 'M');
});

test('udtrukket størrelse har forrang, og konflikt eller brugerrettelse scores som ukendt', () => {
  const id = { ...base(), data: ['Størrelse: EU 41'], details: { size: 'EU 42' }, fieldSource: { size: 'label' } };
  assert.equal(toEvalRow(id, { case_id: 'c7' }).identification.size, 'EU 42');
  const conflict = toEvalRow({ ...id, details: {}, detailConflicts: ['size'] }, { case_id: 'c8' });
  assert.equal(conflict.identification.size, null);
  assert.equal(conflict.identification.needs_user_check, true);
  const edited = toEvalRow({ ...id, fieldSource: { model: 'user', size: 'user' } }, { case_id: 'c9' });
  assert.equal(edited.identification.size, null);
  assert.equal(edited.identification.model_code, null);
});
