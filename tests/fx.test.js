'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const Fx = require('../www/fx.js');

// Faktisk svar fra https://open.er-api.com/v6/latest/DKK hentet 23.11.2026
// (kun de felter modulet bruger). 1 DKK = 0.146911 USD osv.
const live = {
  result: 'success',
  base_code: 'DKK',
  time_last_update_unix: 1795392152,
  time_last_update_utc: 'Mon, 23 Nov 2026 00:02:32 +0000',
  rates: { USD: 0.146911, SEK: 1.500523, EUR: 0.133777, GBP: 0.112046, NOK: 1.433521 },
};

test('rigtigt svar vendes om til DKK pr. valuta-enhed og får dato', () => {
  const r = Fx.fromResponse(live);
  assert.ok(r);
  assert.equal(r.ratesAt, '2026-11-23');
  assert.equal(r.source, 'exchangerate-api.com');
  assert.equal(r.rates.DKK, 1);
  assert.ok(Math.abs(r.rates.USD - 6.8068) < 0.001, 'USD: ' + r.rates.USD);
  assert.ok(Math.abs(r.rates.NOK - 0.6976) < 0.001, 'NOK: ' + r.rates.NOK);
  assert.ok(Math.abs(r.rates.SEK - 0.6664) < 0.001, 'SEK: ' + r.rates.SEK);
  assert.ok(Math.abs(r.rates.EUR - 7.4751) < 0.001, 'EUR: ' + r.rates.EUR);
  assert.ok(Math.abs(r.rates.GBP - 8.9249) < 0.001, 'GBP: ' + r.rates.GBP);
});

test('appens fallback-kurser afviger mærkbart fra dagens (NOK ca. 11 %)', () => {
  const r = Fx.fromResponse(live);
  const fallbackNok = 0.63;
  assert.ok(Math.abs(r.rates.NOK - fallbackNok) / fallbackNok > 0.09);
});

test('ugyldige svar giver null (ingen halve kurser)', () => {
  assert.equal(Fx.fromResponse(null), null);
  assert.equal(Fx.fromResponse({}), null);
  assert.equal(Fx.fromResponse({ ...live, result: 'error' }), null);
  assert.equal(Fx.fromResponse({ ...live, base_code: 'USD' }), null);
  assert.equal(Fx.fromResponse({ ...live, rates: undefined }), null);
  assert.equal(Fx.fromResponse({ ...live, time_last_update_unix: 0 }), null);
  assert.equal(Fx.fromResponse({ ...live, time_last_update_unix: 'abc' }), null);
  assert.equal(Fx.fromResponse({ ...live, rates: { USD: 0, SEK: -1, EUR: NaN } }), null);
});

test('én brugbar kurs er ikke nok (mindst DKK + to)', () => {
  assert.equal(Fx.fromResponse({ ...live, rates: { USD: 0.146911 } }), null);
  const r = Fx.fromResponse({ ...live, rates: { USD: 0.146911, SEK: 1.500523 } });
  assert.ok(r);
  assert.equal(Object.keys(r.rates).length, 3);
});

test('refresh returnerer kurser ved vellykket kald', async () => {
  const calls = [];
  const r = await Fx.refresh(async (url, opts) => {
    calls.push({ url, signal: !!opts.signal });
    return { ok: true, json: async () => live };
  });
  assert.ok(r);
  assert.equal(r.ratesAt, '2026-11-23');
  assert.equal(calls[0].url, Fx.ENDPOINT);
  assert.equal(calls[0].signal, true);
});

test('refresh returnerer null ved fejl, HTTP-fejl og ugyldig JSON - kaster aldrig', async () => {
  assert.equal(await Fx.refresh(async () => { throw new Error('offline'); }), null);
  assert.equal(await Fx.refresh(async () => ({ ok: false, status: 500 })), null);
  assert.equal(await Fx.refresh(async () => ({ ok: true, json: async () => { throw new Error('bad json'); } })), null);
  assert.equal(await Fx.refresh(async () => ({ ok: true, json: async () => ({ result: 'error' }) })), null);
});

test('input-objektet ændres ikke', () => {
  const snapshot = JSON.stringify(live);
  Fx.fromResponse(live);
  assert.equal(JSON.stringify(live), snapshot);
});
