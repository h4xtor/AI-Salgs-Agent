import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { reserve, webHints } from './worker.mjs';

test('one shared budget for 900 distinct requests, no charge on replay, next month resets', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const take = db.prepare(reserve);
  const spend = (month, nonce) => take.run({ '?1': month, '?2': nonce }).changes;
  const attempts = await Promise.all(Array.from({ length: 1020 }, async (_, i) => spend('2026-12', 'request-' + i)));
  assert.equal(attempts.reduce((sum, n) => sum + n, 0), 900);
  assert.equal(spend('2026-12', 'next'), 0);
  assert.equal(spend('2027-01', 'request-0'), 0);
  assert.equal(spend('2027-01', 'next'), 1);
  db.close();
});

test('reject unsigned requests before looking up device or accessing Vision', async () => {
  const response = await worker.fetch(new Request('https://test.invalid/web', { method: 'POST' }), {});
  assert.equal(response.status, 401);
});

test('hints keep low-scored entities and page titles without markup, and tolerate an empty answer', () => {
  assert.deepEqual(webHints({
    webEntities: [{ description: 'Three wise monkeys', score: 0.41 }, { score: 0.9 }],
    pagesWithMatchingImages: [{ pageTitle: '<b>Three wise</b> monkeys &amp; stand | eBay' }, {}],
  }), ['Three wise monkeys', 'Three wise monkeys stand | eBay']);
  assert.deepEqual(webHints({}), []);
});
