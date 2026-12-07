'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { formatStatus, nextStatus } = require('../www/market-login.js');

test('formatStatus: ingen status = ikke logget ind', () => {
  assert.strictEqual(formatStatus(null), 'Ikke logget ind');
  assert.strictEqual(formatStatus({}), 'Ikke logget ind');
});

test('formatStatus: ok viser Logget ind, ellers Åbnet', () => {
  assert.strictEqual(formatStatus({ at: new Date(2026, 11, 7, 10).getTime(), ok: true }), 'Logget ind 7. dec.');
  assert.strictEqual(formatStatus({ at: new Date(2026, 0, 3, 10).getTime(), ok: false }), 'Åbnet 3. jan.');
});

test('nextStatus: nyt objekt, gammelt urørt', () => {
  const prev = { dba: { at: 1, ok: true } };
  const out = nextStatus(prev, 'gul', false, 999);
  assert.notStrictEqual(out, prev);
  assert.strictEqual(prev.gul, undefined);
  assert.deepStrictEqual(out, { dba: { at: 1, ok: true }, gul: { at: 999, ok: false } });
});

test('nextStatus: overskriver platform og tåler null', () => {
  assert.deepStrictEqual(nextStatus({ dba: { at: 1, ok: false } }, 'dba', true, 2), { dba: { at: 2, ok: true } });
  assert.deepStrictEqual(nextStatus(null, 'ebay', true, 5), { ebay: { at: 5, ok: true } });
});
