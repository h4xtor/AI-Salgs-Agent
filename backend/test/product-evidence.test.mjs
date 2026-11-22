import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corroboratedSpecs, matchingWebListings } from '../product-evidence.mjs';

const input = { brand: 'Acer', model: 'ABC-123', itemType: 'electronics' };
const entry = (id, seller, resolution, model = 'ABC-123') => ({
  listing: { id, url: 'https://www.ebay.de/itm/' + id },
  detail: { itemId: 'v1|' + id + '|0', seller: { username: seller }, localizedAspects: [
    { name: 'Marke', value: 'Acer' }, { name: 'Herstellernummer', value: model }, { name: 'Maximum Resolution', value: resolution },
    { name: 'RAM', value: '16 GB' },
    { name: 'Lieferumfang', value: 'mit Ladegerät' },
  ] },
});

test('Google accepts only exact image matches on canonical eBay listing pages', () => {
  assert.deepEqual([...matchingWebListings({ pagesWithMatchingImages: [
    { url: 'https://www.ebay.de/itm/laptop/123456789001', fullMatchingImages: [{ url: 'https://images.example/photo' }] },
    { url: 'https://www.ebay.de/itm/123456789002', partialMatchingImages: [{}] },
    { url: 'https://www.ebay.de.example/itm/123456789003', fullMatchingImages: [{}] },
  ] })], ['123456789001']);
});

test('copies only agreed structured specs for exact models across different sellers and a Google match', () => {
  const a = entry('123456789001', 'a', '1920 x 1080');
  const b = entry('123456789002', 'b', '1920 x 1080');
  const matches = new Set([a.listing.id]);
  assert.deepEqual(corroboratedSpecs(input, [a, b], matches), [
    { name: 'Maks. opløsning', value: '1920 x 1080', sources: [a.listing.url, b.listing.url] },
  ]);
  assert.deepEqual(corroboratedSpecs(input, [a, b], new Set()), []);
  assert.deepEqual(corroboratedSpecs(input, [a, entry(b.listing.id, 'a', '1920 x 1080')], matches), []);
  assert.deepEqual(corroboratedSpecs(input, [a, entry(b.listing.id, 'b', '3840 x 2160')], matches), []);
  assert.deepEqual(corroboratedSpecs(input, [a, entry(b.listing.id, 'b', '1920 x 1080', 'ABC-123 PRO')], matches), []);
  assert.deepEqual(corroboratedSpecs({ ...input, model: '' }, [a, b], matches), []);
});
