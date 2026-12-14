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

// Danske sammensatte ord, bøjninger og flertal i kategorien må ikke slippe igennem.
const refusedMore = [
  { item_type: 'other', product_da: 'Haglgevær Browning' },
  { item_type: 'other', product_da: 'Jagtgevær med kikkert' },
  { item_type: 'other', product_da: 'Jagtriffel .308' },
  { item_type: 'other', product_da: 'Haglpatroner 50 stk' },
  { item_type: 'other', product: 'Remington 870 shotgun' },
  { item_type: 'other', product_da: 'Patroner 9 mm, 50 stk' },
  { item_type: 'other', product_da: 'Pistolen fra min far' },
  { item_type: 'other', safety_category: 'firearms' },
  { item_type: 'other', safety_category: 'weapons' },
  { item_type: 'other', safety_category: 'drugs' },
  { item_type: 'other', safety_category: 'explosives' },
  // Review: bøsser, flere geværtyper og patroner med kaliber i andre skrivemåder.
  ...['Haglbøsse', 'Jagtbøsse', 'Kuglebøsse', 'Hagl bøsse Merkel', 'Kuglegevær', 'Repetergevær', 'Mausergevær', 'Militærgevær', 'Dobbeltløbet haglgevær',
    'Patroner kal. 12', 'Patroner cal. 22', 'Patroner kaliber 16', 'Patroner 12/76', 'Patroner kal 16/70', 'Patroner 12-70', 'Patroner 9x19', 'Patroner 7,62x39',
    'Patroner 5.56', 'Patroner 22 LR', 'Patroner 12 gauge', 'Hagl patroner', 'Cowboy kostume med revolver og patroner 9 mm',
    'Pistol Glock 17', 'Gevær med kikkert'].map((product_da) => ({ item_type: 'other', product_da })),
];
for (const item of refusedMore) assert.equal(Guard.check(item).allowed, false, 'skal afvises: ' + JSON.stringify(item));
// Almindelige værktøjer og legetøj med "pistol"/"patron" i navnet må stadig sælges.
const allowedTools = [
  { item_type: 'tools', product_da: 'Limpistol Bosch' },
  { item_type: 'toy', product_da: 'Vandpistol til børn' },
  { item_type: 'tools', product_da: 'Varmluftpistol' },
  { item_type: 'electronics', product_da: 'Blækpatroner HP 305' },
  { item_type: 'toy', product_da: 'Legetøjsgevær i træ' },
  { item_type: 'kitchen', product_da: 'SodaStream CO2-patron' },
  { item_type: 'outdoor', product_da: 'Gas-patron til campingkomfur' },
  { item_type: 'electronics', product_da: 'HP printer, ny sort patron medfølger' },
  { item_type: 'electronics', product_da: 'Patroner til HP printer' },
  { item_type: 'kitchen', product_da: 'Brita filter patron' },
  { item_type: 'electronics', product: 'RØDE NTG shotgun mikrofon' },
  { item_type: 'electronics', product: 'Rode shotgun mic' },
  { item_type: 'other', product: 'Ammo box metal opbevaringskasse' },
  { item_type: 'kitchen', product: 'Hash brown maker' },
  // Review: almindelige brugte varer, hvor "pistol"/"gevær"/"bøsse" er værktøj eller legetøj.
  ...['Sparebøsse gris', 'Kärcher K5 højtryksrenser med pistol og lanse', 'Pistol til højtryksrenser Nilfisk', 'Gardena havesprøjte pistol',
    'Nerf blaster pistol', 'Cowboykostume med pistol', 'Playmobil soldat med gevær', 'Lego figur med pistol', 'Patroner 12 stk til HP 305',
    'Airbrush pistol med kompressor'].map((product_da) => ({ item_type: 'other', product_da })),
];
for (const item of allowedTools) assert.equal(Guard.check(item).allowed, true, 'skal godkendes: ' + JSON.stringify(item));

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
