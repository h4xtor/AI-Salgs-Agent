'use strict';

const assert = require('node:assert/strict');
const Guard = require('../../www/sale-guard.js');
const Prompts = require('../../www/local-prompts.js');

const approved = [
  { item_type: 'clothing', product_da: 'Blå bomuldstrøje', listing_allowed: true },
  { item_type: 'shoes', product: 'Nike sneakers', safety_category: 'none' },
  { item_type: 'clothing', product_da: 'Undertøj og badetøj' },
  { item_type: 'electronics', product_da: 'HDMI-kabel med adapter' },
  { item_type: 'toy', product_da: 'Trælegetøj til børn' }
];
for (const item of approved) assert.equal(Guard.check(item).allowed, true, JSON.stringify(item));

const refused = [
  { item_type: 'firearm', product_da: 'Ukendt genstand' },
  { item_type: 'other', safety_category: 'illegal_drugs' },
  { item_type: 'other', safety_category: 'explicit_sexual' },
  { listing_allowed: false },
  { item_type: 'other', product_da: 'Brugt pistol' },
  { item_type: 'other', product: 'Cocaine' },
  { item_type: 'other', product_da: 'Pornografi' },
  { itemType: 'weapon', vare: 'Ukendt' }
];
for (const item of refused) assert.equal(Guard.check(item).allowed, false, JSON.stringify(item));

const clothing = {
  title: 'Jakke med hætte',
  description: 'Sort jakke\nStørrelse M\nUSB-C kabel medfølger\nMateriale: bomuld\nBatteri og oplader',
  beskrivelse: 'Jakke i god stand\nOplader medfølger\nStørrelse M'
};
const filtered = Guard.cleanListing(clothing, 'clothing');
assert.equal(filtered.title, clothing.title);
assert.equal(filtered.description, 'Sort jakke\nStørrelse M\nMateriale: bomuld');
assert.equal(filtered.beskrivelse, 'Jakke i god stand\nStørrelse M');
assert.equal(clothing.description.includes('USB-C'), true, 'Do not mutate original');
assert.equal(Guard.cleanListing(clothing, 'electronics'), clothing, 'Never remove electronic accessories for electronics');

const facts = ['Farve: blå', 'Størrelse: L', 'Kabel medfølger?', 'Materiale: bomuld'];
assert.deepEqual(Guard.cleanFacts(facts, 'clothing'), ['Farve: blå', 'Størrelse: L', 'Materiale: bomuld']);
assert.deepEqual(Guard.cleanFacts(facts, 'electronics'), facts);
assert.ok(Prompts.identifyPrompt({}).includes('listing_allowed'));
// Ingen escapede tegn må slippe ud i prompten (fx "manufacturer\'s").
assert.ok(!Prompts.identifyPrompt({}).includes('\\'), 'identify-prompten indeholder en backslash');
assert.ok(Prompts.identifyPrompt({}).includes("manufacturer's product code"));
assert.ok(Prompts.listingPrompt({
  item: { type: 'clothing', product: 'Sweater', facts: [] }, notes: '', langs: ['da'],
  seen: ['Anden sælgers sweater']
}).includes('never copy their wording verbatim'));

console.log('Sale Guard: alle sikkerheds-, kategori- og promptchecks bestået.');
