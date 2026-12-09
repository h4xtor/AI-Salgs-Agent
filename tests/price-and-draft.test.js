'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { root } = require('./browser');
const Market = require('../www/market.js');
const Validate = require('../www/listing-validate.js');
const SaleGuard = require('../www/sale-guard.js');
const LocalPrompts = require('../www/local-prompts.js');

let browser, page;

before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(root, 'market.js') });
});

after(async () => {
  await browser?.close();
});

test('Market.looksBlocked reagerer ikke falsk paa varenavne som "robot" i URL query eller titel', () => {
  assert.equal(Market.looksBlocked({
    finalUrl: 'https://www.ebay.com/sch/i.html?_nkw=Roborock%20robot%20vacuum',
    title: 'Roborock robot vacuum | eBay',
  }), false);
  assert.equal(Market.looksBlocked({
    finalUrl: 'https://www.ebay.com/splashui/challenge?ap=1',
    title: 'eBay',
  }), true);
  assert.equal(Market.looksBlocked({
    finalUrl: 'https://www.ebay.com/sch/i.html?_nkw=sony',
    title: 'Security Measure | Are you a robot?',
  }), true);
});

test('Market.isPartOrAccessory frasorterer reservedele, defekte varer og tomme aesker', () => {
  const ident = { vare: 'Sony WH-1000XM4 hovedtelefoner', itemType: 'electronics' };
  assert.equal(Market.isPartOrAccessory(ident, { titel: 'Sony WH-1000XM4 Bluetooth Headphones' }), false);
  assert.equal(Market.isPartOrAccessory(ident, { titel: 'Sony WH-1000XM4 empty box only' }), true);
  assert.equal(Market.isPartOrAccessory(ident, { titel: 'Sony WH-1000XM4 kun aeske / empty box' }), true);
  assert.equal(Market.isPartOrAccessory(ident, { titel: 'Oplader til Sony WH-1000XM4' }), true);
  assert.equal(Market.isPartOrAccessory(ident, { titel: 'Sony WH-1000XM4 defekt til reservedele' }), true);

  // Hvis selve varen der sælges ER en oplader, må opladere ikke filtreres fra.
  const chargerIdent = { vare: 'Apple USB-C oplader 67W', itemType: 'electronics' };
  assert.equal(Market.isPartOrAccessory(chargerIdent, { titel: 'Apple 67W USB-C oplader' }), false);
});

test('Market.isVehiclePart bruger krone-prisgraense uden at afvise udenlandske priser', () => {
  const car = { itemType: 'vehicle', vare: 'VW Golf 2018' };
  assert.equal(Market.isVehiclePart(car, { titel: 'VW Golf reservedel forlygte', pris: 1200, valuta: 'DKK' }), true);
  assert.equal(Market.isVehiclePart(car, { titel: 'VW Golf 2018', pris: 500, valuta: 'DKK' }), true);
  assert.equal(Market.isVehiclePart(car, { titel: 'VW Golf 2018', pris: 8500, valuta: 'EUR' }), false);
  assert.equal(Market.isVehiclePart(car, { titel: 'VW Golf 2018', pris: 120000, valuta: 'DKK' }), false);
});

test('Market.research tolererer DOM-parser-fejl paa ét site og fjerner defekte/tilbehoer-annoncer', async () => {
  const result = await page.evaluate(async () => {
    const ebayHtml = `<ul>
      <li class="s-card">
        <a href="https://www.ebay.com/itm/101"><span class="s-card__title">Northstar N14-82 Laptop 512GB</span></a>
        <span class="s-card__price">DKK 2.200,00</span>
        <span class="s-card__subtitle">Pre-Owned</span>
      </li>
      <li class="s-card">
        <a href="https://www.ebay.com/itm/102"><span class="s-card__title">Northstar N14-82 Defekt / til reservedele</span></a>
        <span class="s-card__price">DKK 350,00</span>
        <span class="s-card__subtitle">Used</span>
      </li>
      <li class="s-card">
        <a href="https://www.ebay.com/itm/103"><span class="s-card__title">Oplader til Northstar N14-82</span></a>
        <span class="s-card__price">DKK 150,00</span>
        <span class="s-card__subtitle">Brand New</span>
      </li>
      <li class="s-card">
        <a href="https://www.ebay.com/itm/104"><span class="s-card__title">Northstar N14-82 14 inch</span></a>
        <span class="s-card__price">DKK 2.400,00</span>
        <span class="s-card__subtitle">Pre-Owned</span>
      </li>
    </ul>`;
    const dbaHtml = `<main>
      <article>
        <a href="https://www.dba.dk/recommerce/forsale/item/999"><h2>Northstar N14-82 bærbar</h2></a>
        <span>2.100 kr.</span>
      </article>
      <article>
        <a href="https://www.dba.dk/recommerce/forsale/item/998"><h2>Northstar N14-82 tom æske</h2></a>
        <span>90 kr.</span>
      </article>
    </main>`;

    const OrigDOMParser = window.DOMParser;
    let gulCalls = 0;
    window.DOMParser = class {
      parseFromString(html, type) {
        if (String(html).includes('BROKEN_GUL_DOM')) {
          gulCalls += 1;
          throw new Error('Synthetic DOM structure error');
        }
        return new OrigDOMParser().parseFromString(html, type);
      }
    };

    try {
      const ident = { maerke: 'Northstar', model: 'N14-82', vare: 'Northstar N14-82', itemType: 'electronics' };
      const out = await Market.research(ident, async (url) => {
        if (url.includes('ebay.com')) return { html: ebayHtml, finalUrl: url, title: 'eBay search' };
        if (url.includes('dba.dk')) return { html: dbaHtml, finalUrl: url, title: 'DBA search' };
        return { html: '<!-- BROKEN_GUL_DOM -->', finalUrl: url, title: 'GulogGratis' };
      });
      return { out, gulCalls };
    } finally {
      window.DOMParser = OrigDOMParser;
    }
  });

  // parseGul fanger fejlen sikkert uden at vaelte eBay/DBA
  assert.equal(result.gulCalls, 1);
  assert.equal(result.out.sources.ebay.ok, true);
  assert.equal(result.out.sources.dba.ok, true);
  assert.equal(result.out.comps.length, 3);
  assert.deepEqual(
    result.out.comps.map((c) => c.pris).sort((a, b) => a - b),
    [2100, 2200, 2400],
  );
});

test('Market.research returnerer 0 fund ærligt naar markedet ingen sammenlignelige annoncer har', async () => {
  const out = await page.evaluate(async () => {
    const ident = { maerke: 'Ukendt', vare: 'Specialstol', searchQuery: 'Specialstol', itemType: 'furniture' };
    return Market.research(ident, async (url) => ({ html: '<html><body><p>Ingen resultater</p></body></html>', finalUrl: url, title: 'Tom søgning' }));
  });
  assert.equal(out.comps.length, 0);
  assert.equal(out.sources.ebay.ok, true);
  assert.equal(out.sources.ebay.matched, 0);
  assert.equal(out.sources.dba.matched, 0);
  assert.equal(out.sources.gul.matched, 0);
});

test('Identify-prompt og ListingValidate haandhæver felt-konfidens, accessories og pris=0 blokering', () => {
  const prompt = LocalPrompts.identifyPrompt({ hint: 'Testnote', category: 'electronics' });
  assert.equal(prompt.includes('\\'), false);
  assert.match(prompt, /"field_confidence"/);
  assert.match(prompt, /"accessories"/);
  assert.match(prompt, /category \+ brand/i);

  const cleanedFacts = SaleGuard.cleanFacts(['Oplader', 'USB-C kabel', 'Sort farve'], 'clothing');
  assert.deepEqual(cleanedFacts, ['Sort farve']);
  assert.deepEqual(SaleGuard.cleanFacts(['Oplader', 'Taske'], 'electronics'), ['Oplader', 'Taske']);

  const zeroPrice = Validate.validate({
    title: 'Sony WH-1000XM4',
    description: 'Kategori: Elektronik\nSynligt tilbehør: Etui\nStand: Brugt, god stand.\nKøber betaler fragt.',
    priceDkk: 0,
    maxTitle: 60,
  });
  assert.equal(zeroPrice.ok, false);
  assert.ok(zeroPrice.errors.some((e) => e.field === 'price'));

  const valid = Validate.validate({
    title: 'Sony WH-1000XM4',
    description: 'Kategori: Elektronik\nSynligt tilbehør: Etui\nStand: Brugt, god stand.\nKøber betaler fragt.',
    priceDkk: 1100,
    maxTitle: 60,
  });
  assert.equal(valid.ok, true);
});
