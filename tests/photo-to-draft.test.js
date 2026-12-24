const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const sharp = require('sharp');
const { serveApp } = require('./browser');
const markets = require('./lokal-flow/fixtures');

let browser, http;
const baseline = process.env.SALGS_FLOW_BASELINE === '1';
const url = () => http.url;
const words = {
  laptop: { product: 'Northstar N14-82 laptop', product_da: 'Northstar N14-82 bærbar computer', product_type_da: 'Bærbar computer', item_type: 'electronics', category: 'Computer', brand: 'Northstar', model: 'N14-82', attributes: { colour: 'Sort' }, condition_guess: 'new', condition_notes: 'Ridse ved hjørnet', facts: ['512 GB storage', 'Charger included', 'Works perfectly'], missing: [], confidence: 0.95 },
  shoes: { product: 'Running shoes', product_da: 'Løbesko', product_type_da: 'Løbesko', item_type: 'shoes', brand: '', model: '', attributes: { size: 'EU 41' }, facts: [], missing: [], confidence: 0.93 },
  chair: { product: 'IKEA KQ-247 swivel chair', product_da: 'IKEA KQ-247 kontorstol', product_type_da: 'Kontorstol', item_type: 'furniture', brand: 'IKEA', model: 'KQ-247', facts: ['Leather', 'In perfect condition'], missing: [], confidence: 0.96 },
};
const legacyListing = { da: { title: 'Flot vare', description: 'Virker perfekt. Oplader medfølger. Pris: 999 kr.' } };
const asLabels = (...values) => values.map((text, i) => ({ text, conf: 0.98, box: [100, 70 + i * 58, 410, 39] }));
const laptopLines = asLabels('Brand: Northstar', 'Model: N14-82', 'Storage: 512 GB', 'RAM: 16 GB');
const marketHTML = markets.ebay.replaceAll('AT-FS750/48', 'N14-82').replaceAll('AT-FS750 48', 'N14-82 48');

before(async () => { http = await serveApp(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await new Promise(resolve => http ? http.server.close(resolve) : resolve()); });

function installMock({ ident, answer, ocr, minHeight, listing, ebay }) {
  window.flow = { calls: [], reads: [], exports: [], fetches: [] };
  const measure = async (data) => Promise.all(data.map(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return { w: img.naturalWidth, h: img.naturalHeight };
  }));
  window.__LOCALAI_MOCK = {
    status: async () => ({ downloaded: true, loaded: true, backend: 'cpu', freeBytes: 50e9 }),
    ocr: async ({ images }) => {
      const dims = await measure(images);
      window.flow.reads.push(dims);
      return { engine: 'fixture', images: dims.map((dim, i) => ({ ...dim, lines: !minHeight || dim.h >= minHeight ? ocr[i] || [] : [] })) };
    },
    generate: async ({ images, prompt }) => {
      window.flow.calls.push({ dims: await measure(images), prompt });
      return { text: images.length && answer || JSON.stringify(images.length ? ident : listing), ms: 0 };
    },
    fetchPage: async ({ url }) => { window.flow.fetches.push(url); return { html: url.includes('ebay') ? ebay : '<html></html>', finalUrl: url }; },
    openPublisher: async (payload) => { window.flow.exports.push(payload); return { closed: true }; },
  };
}

async function photo(name, { width = 1800, height = 1200, orientation = 1, blur = false, label = '' } = {}) {
  const artwork = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#cbd5dc"/><rect x="5%" y="12%" width="90%" height="76%" rx="30" fill="#323a42"/><rect x="11%" y="20%" width="65%" height="45%" fill="#f5f5f5"/><text x="14%" y="39%" font-size="60" fill="#121517">${label}</text></svg>`);
  let image = sharp(artwork);
  if (blur) image = image.blur(12);
  return { name: name + '.jpg', mimeType: 'image/jpeg', buffer: await image.withMetadata({ orientation }).jpeg().toBuffer() };
}

async function session(t, options) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, locale: 'da-DK', permissions: ['clipboard-read', 'clipboard-write'] });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.route('**/*', route => route.request().url().startsWith(url() + '/') ? route.continue() : route.abort());
  await page.route('**/v6/latest/DKK', route => route.fulfill({ json: markets.erapi })); // deterministiske kurser i tests
  await page.addInitScript(custom => {
    localStorage.setItem('sr.onboarded', 'true');
    localStorage.setItem('sr.marketsSeen', 'true');
    localStorage.setItem('sr.marketsGuide', 'true');
    if (!localStorage.getItem('sr.settings')) localStorage.setItem('sr.settings', JSON.stringify({
      provider: 'local', platforms: { ebay: false, dba: true, gul: false, tradera: false }, ...custom,
    }));
  }, options.settings || {});
  await page.addInitScript(installMock, { ocr: [], listing: legacyListing, ebay: marketHTML, ...options });
  await page.goto(url());
  return page;
}
const slidePrice = (page, part) => page.locator('#price-slide').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, String(part));
const publishTab = page => page.evaluate(() => { publish([state.tab]); });
const searches = page => page.evaluate(() => [state.pendingIdent.searchQuery, state.pendingIdent.searchQueryDa]);

async function run(page) {
  await page.locator('#btn-run').click();
  await page.locator('#btn-confirm, #l-title').first().waitFor({ timeout: 12000, state: 'visible' });
  if (!await page.locator('#btn-confirm').count()) return false;
  await openDetails(page);
  return true;
}
// Kortet viser kun det vigtigste. Resten ligger bag “Ret eller tilføj oplysninger”.
async function openDetails(page) {
  await page.locator('#confirm-details').evaluate(el => { el.open = true; });
}
async function approve(page) {
  await page.locator('#finish-photos').click();
}
async function listing(page) {
  await page.locator('#l-title').waitFor();
  const { reads, calls } = await page.evaluate(() => window.flow);
  return { title: await page.inputValue('#l-title'), desc: await page.inputValue('#l-desc'), price: await page.inputValue('#price-input'), reads, imageInputs: calls.filter(x => x.dims.length).map(x => x.dims), modelCalls: calls.length };
}

test('sharp label gives a copy-ready grounded draft and protects edits and price', async t => {
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  await page.locator('#f-notes').fill('Kun strømkabel medfølger.');
  await page.locator('#f-stand').selectOption('Brugt, god stand');
  if (await run(page)) await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  console.log(JSON.stringify({ case: 'sharp', ...draft }));
  if (baseline) return;
  assert.match(draft.title, /Bærbar computer.*Northstar.*N14-82/i);
  assert.match(draft.desc, /Lagerplads: 512 GB/);
  assert.match(draft.desc, /RAM: 16 GB/);
  assert.match(draft.desc, /Ridse ved hjørnet/);
  assert.match(draft.desc, /Kun strømkabel medfølger/);
  assert.match(draft.desc, /Brugt, god stand/);
  assert.doesNotMatch(draft.desc, /oplader|perfekt|999 kr/i);
  assert.ok(Number(draft.price) > 0);
  assert.doesNotMatch(await page.locator('#panel-price').innerText(), /Ikke valgt/);
  if (process.env.SALGS_DRAFT_SCREENSHOT) await page.screenshot({ path: process.env.SALGS_DRAFT_SCREENSHOT, fullPage: true });
  await slidePrice(page, 90);
  const selected = await page.inputValue('#price-input');
  assert.ok(Number(selected) > 0);
  await page.locator('#l-title').fill('Min egen titel');
  await page.locator('#l-desc').fill('Min egen tekst med kvittering.');
  await page.locator('#btn-regenerate-listings').click();
  await page.getByText('Udkastet er opdateret', { exact: true }).waitFor();
  assert.equal(await page.inputValue('#l-title'), 'Min egen titel');
  assert.equal(await page.inputValue('#l-desc'), 'Min egen tekst med kvittering.');
  assert.equal(await page.inputValue('#price-input'), selected);
  await page.getByRole('button', { name: 'Kopiér beskrivelse', exact: true }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Min egen tekst med kvittering.');
  await publishTab(page); // Only the local fixture records the draft payload.
  await page.locator('#parcel-choice').selectOption('1', { timeout: 3000 });
  await page.locator('#parcel-use').click();
  await page.waitForFunction(() => window.flow.exports.length === 1);
  const exports = await page.evaluate(() => window.flow.exports);
  assert.equal(exports.length, 1);
  assert.match(exports[0].script, /Min egen titel/);
  assert.match(exports[0].script, /Min egen tekst med kvittering/);
  const saved = await page.evaluate(async () => {
    await draftWrites;
    return (await DraftPictures.read(photoKey(state.result.id)))[0];
  });
  assert.ok(exports[0].script.includes(saved));
  await page.reload(); // appen åbner igen på det samme trin
  await page.locator('#l-title').waitFor();
  assert.equal(await page.inputValue('#l-title'), 'Min egen titel');
  assert.equal(await page.inputValue('#l-desc'), 'Min egen tekst med kvittering.');
  assert.equal(await page.inputValue('#price-input'), selected);
  page.once('dialog', dialog => { assert.match(dialog.message(), /haft varen åben på DBA før/); dialog.accept(); });
  await publishTab(page);
  await page.waitForFunction(() => window.flow.exports.length === 1);
  assert.ok(await page.evaluate(image => window.flow.exports[0].script.includes(image), saved));
  assert.deepEqual(await page.evaluate(() => {
    state.result.priceDkk = 1056;
    settings.rates = { USD: 6.5, SEK: 0.65 };
    const data = publishData('dba');
    return [data.priceForeign, platformPrice('ebay', 1056).main, data.priceSek, platformPrice('tradera', 1056).main];
  }), [160, '160 USD', 1600, '1.600 SEK']);
  page.once('dialog', dialog => dialog.accept());
  assert.equal(await page.evaluate(async () => {
    const id = state.result.id;
    removeHistory(id);
    await draftWrites;
    return await DraftPictures.read(photoKey(id));
  }), undefined);
});

test('EXIF rotation and saved draft preserve the large label image', async t => {
  const page = await session(t, { ident: words.shoes, ocr: [asLabels('Size: EU 42')], minHeight: 2200 });
  await page.locator('#file-camera').setInputFiles(await photo('shoes-rotated', { width: 3400, height: 2200, orientation: 6, label: 'SIZE EU 42' }));
  await page.locator('.shot').waitFor();
  await page.locator('#f-notes').fill('Købt hos lokal butik.');
  await page.reload();
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  console.log(JSON.stringify({ case: 'rotated-reloaded', ...draft }));
  if (baseline) return;
  assert.deepEqual(draft.reads[0], [{ w: 1656, h: 2560 }]);
  assert.match(draft.desc, /løbesko i størrelse EU 42/);
  assert.match(draft.desc, /Købt hos lokal butik/);
  assert.doesNotMatch(draft.desc, /EU 41/);
});

test('multiple pictures prioritize the label, and conflicting storage stays open until corrected', async t => {
  const page = await session(t, { ident: words.laptop, ocr: [asLabels('Storage: 256 GB'), asLabels('Long promotional headline with dozens of characters and extra symbols and 2025 marketing terms'), laptopLines] });
  await page.locator('#file-gallery').setInputFiles(await Promise.all([
    photo('overview', { label: 'STORAGE 256 GB' }),
    photo('box', { width: 800, height: 1600 }),
    photo('label', { label: 'MODEL N14-82 512 GB' }),
  ]));
  await page.locator('.shot').last().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 3);
  const review = await run(page);
  if (review) {
    if (!baseline) {
      assert.equal(await page.inputValue('#c-storage'), '');
      await page.locator('#c-storage').fill('256 GB');
    }
    await page.locator('#btn-confirm').click();
  }
  const draft = await listing(page);
  console.log(JSON.stringify({ case: 'multiple', review, ...draft }));
  if (baseline) return;
  assert.ok(review);
  assert.equal(draft.reads[0].length, 3);
  assert.deepEqual([draft.imageInputs[0].length, draft.imageInputs[0][0].h], [1, 1280]); // alle tre fotos i ét billede
  assert.match(draft.desc, /Lagerplads: 256 GB/);
  assert.doesNotMatch(draft.desc, /512 GB/);
});

test('blurred or unreadable text leaves important guesses for review', async t => {
  const page = await session(t, { ident: words.chair });
  await page.locator('#file-camera').setInputFiles(await photo('unreadable', { blur: true }));
  await page.locator('.shot').waitFor();
  const review = await run(page);
  if (review) {
    await page.locator('#c-model').fill('');
    await page.locator('#c-brand').fill('');
    await page.locator('#btn-confirm').click();
  }
  const draft = await listing(page);
  console.log(JSON.stringify({ case: 'unreadable', review, ...draft }));
  if (baseline) return;
  assert.ok(review);
  assert.match(draft.title, /Kontorstol/i);
  assert.doesNotMatch(draft.title + draft.desc, /KQ-247|IKEA|læder|perfekt|oplader|999 kr|Stand: (?:Ny|Som ny)/i);
  assert.equal(draft.price, '');
});

test('cloud uses the same seller-grounded Danish draft and keeps selected facts', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines],
    settings: { provider: 'anthropic', anthropic: { key: 'test-key', model: 'fixture', baseUrl: url() } } });
  const requests = [];
  await page.route(url() + '/v1/messages', async route => {
    const message = route.request().postDataJSON();
    requests.push(message);
    const text = message.tools ? JSON.stringify({ comps: [], nypris: null }) : JSON.stringify(words.laptop);
    await route.fulfill({ json: { content: [{ type: 'text', text }] } });
  });
  await page.locator('#file-camera').setInputFiles(await photo('laptop-cloud', { label: 'MODEL N14-82' }));
  await page.locator('.shot').waitFor();
  await page.locator('#f-notes').fill('Lagerplads: 256 GB');
  assert.equal(await run(page), true, 'sælgeren godkender altid varen');
  await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.equal(requests.length, 1); // Only vision: prices come from the phone browser (fetchPage) and the Danish copy is not model-generated.
  assert.equal(requests.filter(m => m.messages[0].content.some(part => part.type === 'image')).length, 1);
  assert.match(draft.title, /Northstar N14-82/);
  assert.match(draft.desc, /Lagerplads: 256 GB/);
  assert.doesNotMatch(draft.desc, /512 GB|oplader|perfekt|Stand: Ny/i);
  assert.ok(Number(draft.price) > 0);
});

test('vision-only brand stays in review and a later manual detail correction wins', async t => {
  if (baseline) return;
  const ident = { ...words.laptop, brand: 'Northstar', model: '', product_da: 'Northstar bærbar computer' };
  const page = await session(t, { ident, ocr: [asLabels('Storage: 512 GB')] });
  await page.locator('#file-camera').setInputFiles(await photo('uncertain-brand'));
  await page.locator('.shot').waitFor();
  await page.locator('#f-notes').fill('Lagerplads: 256 GB; RAM: 16 GB | Kvittering medfølger.');
  assert.equal(await run(page), true);
  assert.equal(await page.inputValue('#c-brand'), 'Northstar');
  assert.equal(await page.inputValue('#c-storage'), '256 GB');
  await page.locator('#c-brand').fill('');
  assert.equal((await searches(page))[1], 'bærbar computer');
  await page.locator('#c-storage').fill('1 TB');
  await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.equal(draft.title, 'Bærbar computer');
  assert.match(draft.desc, /Lagerplads: 1 TB/);
  assert.match(draft.desc, /RAM: 16 GB \| Kvittering medfølger\./);
  assert.doesNotMatch(draft.title + draft.desc, /Northstar|256 GB|512 GB/);
});

test('a corrected model or known serial cannot survive after it is removed from the draft', async t => {
  if (baseline) return;
  for (const scenario of [
    { model: 'N14-8Z', line: 'Model: N14-82', expectedValue: 'N14-82' },
    { model: '9C4JK01', line: 'S/N: 9C4JK01', expectedValue: '' },
    { model: '8H7JK02', line: 'S/N:', next: ['8H7JK02'], expectedValue: '' },
  ]) {
    const ident = { ...words.laptop, product_type_da: '', model: scenario.model,
      product_da: 'Northstar ' + scenario.model + ' bærbar computer', label_text: scenario.next?.join(' ') || '' };
    const page = await session(t, { ident, ocr: [asLabels('Brand: Northstar', scenario.line, ...(scenario.next || []))] });
    await page.locator('#file-camera').setInputFiles(await photo('old-vision-reply'));
    await page.locator('.shot').waitFor();
    assert.equal(await run(page), true);
    assert.equal(await page.inputValue('#c-model'), scenario.expectedValue);
    await page.locator('#c-model').fill('');
    await page.locator('#btn-confirm').click();
    const draft = await listing(page);
    assert.match(draft.title, /bærbar computer Northstar/i);
    assert.doesNotMatch(draft.title + draft.desc, /N14-82|N14-8Z|9C4JK01|8H7JK02/);
    if (!scenario.expectedValue) assert.doesNotMatch(await page.evaluate(() => JSON.stringify(state.result.ident)), new RegExp(scenario.model));
  }
});

test('the observed Makita model and compound rating reach the Danish draft', async t => {
  if (baseline) return;
  const ident = {
    product: 'Drill: Makita DHP482Z', product_da: 'Boremaskine: Makita DHP482Z',
    product_type_da: 'Boremaskine', item_type: 'tool', brand: 'Makita', model: 'DHP482Z',
    attributes: { colour: 'sort' }, condition_guess: 'used', missing: ['Er batteri og oplader inkluderet?'],
  };
  const ocr = [asLabels('Makita', 'MODEL: DHP482Z', '18V 0-1900 min-1')];
  const page = await session(t, { ident, ocr });
  await page.locator('#file-camera').setInputFiles(await photo('makita-rating', { orientation: 6, label: '18V 0-1900 min-1' }));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  assert.equal(await page.inputValue('#c-voltage'), '18V');
  assert.equal(await page.inputValue('#c-speed'), '0-1900 min-1');
  await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.equal(draft.title, 'Boremaskine Makita DHP482Z');
  assert.match(draft.desc, /Spænding: 18V\nOmdrejningstal: 0-1900 min-1/);
  assert.doesNotMatch(draft.desc, /batteri|oplader|Stand: (?:Ny|Som ny)/i);
});

test('a first camera photo without a MIME type is shown and survives a reload', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop });
  const { buffer } = await photo('camera');
  await page.locator('#file-camera').evaluate((input, encoded) => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], 'camera', { type: '' }));
    input.files = files.files;
    if (input.files[0].type !== '') throw new Error('Camera fixture has a MIME type');
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, buffer.toString('base64'));
  await page.locator('.shot img').waitFor({ timeout: 2000 });
  await page.reload();
  await page.locator('.shot img').waitFor({ timeout: 2000 });
  assert.equal(await page.locator('.shot img').count(), 1);
});

test('the first camera photo appears and survives a reload while the full draft write is pending', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop });
  await page.evaluate(() => {
    window.DraftPictures.write = () => new Promise(() => {});
  });
  await page.locator('#file-camera').setInputFiles(await photo('camera'));
  await page.locator('.shot img').waitFor({ timeout: 2000 });
  await page.reload();
  await page.locator('.shot img').waitFor({ timeout: 2000 });
  assert.equal(await page.locator('.shot img').count(), 1);
});

test('a newer full photo draft wins when the compact fallback runs out of storage', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.shoes, ocr: [[], asLabels('Size: EU 42')] });
  await page.locator('#file-gallery').setInputFiles(await photo('first'));
  await page.locator('.shot').waitFor();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'sr.draft') throw new DOMException('Fixture quota', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await page.locator('#file-gallery').setInputFiles(await photo('second', { width: 2200, height: 3400 }));
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  await page.reload();
  await page.locator('.shot').first().waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.equal(draft.reads[0].length, 2);
  assert.deepEqual(draft.reads[0][1], { w: 1656, h: 2560 });
  assert.match(draft.desc, /i størrelse EU 42/);
});

test('overview shows honest opened/draft status and items can be removed', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  page.on('dialog', d => d.accept());
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await slidePrice(page, 90);
  await publishTab(page);
  await page.locator('#parcel-manual').click({ timeout: 3000 });
  await page.waitForFunction(() => window.flow.exports.length === 1);
  // Forsiden → overblik: DBA er åbnet (ikke "udgivet" - det ved appen ikke).
  await page.locator('#btn-home').click();
  await page.locator('#btn-overview').click();
  await page.locator('.overview-row').waitFor();
  assert.match(await page.locator('.chip').first().textContent(), /DBA: åbnet/);
  assert.ok((await page.locator('#app').innerText()).includes('Udgivet?'));
  // Åbn varen fra overblikket.
  await page.locator('.overview-row .hist-item').click();
  await page.locator('#l-title').waitFor();
  // Tilbage til overblik og fjern varen.
  await page.locator('#btn-home').click();
  await page.locator('#btn-overview').click();
  await page.locator('.overview-del').click();
  await page.waitForFunction(() => document.querySelectorAll('.overview-row').length === 0);
  assert.ok((await page.locator('#app').innerText()).includes('Ingen varer endnu'));
  await page.locator('#btn-overview-back').click();
  assert.equal(await page.locator('.hist-item').count(), 0);
});

test('home: the latest items lead to the list, where one can be removed', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.chair });
  page.on('dialog', d => d.accept());
  await page.locator('#file-camera').setInputFiles(await photo('chair', { blur: true }));
  await page.locator('.shot').waitFor();
  const review = await run(page);
  if (review) {
    await page.locator('#c-model').fill('');
    await page.locator('#c-brand').fill('');
    await page.locator('#btn-confirm').click();
  }
  await page.locator('#l-title').waitFor();
  await page.locator('#btn-home').click();
  assert.equal(await page.locator('.hist-item').count(), 1);
  await page.getByRole('button', { name: 'Se alle' }).click();
  await page.locator('.overview-del').click();
  await page.waitForFunction(() => document.querySelectorAll('.hist-item').length === 0);
  await page.locator('#tab-sell').click();
  assert.equal(await page.locator('.hist-item').count(), 0);
});

test('a broken history item shows a safe error screen instead of a blank app', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.addInitScript(() => {
    localStorage.setItem('sr.history', JSON.stringify([{ id: 'bad1', name: 'Ødelagt vare', ts: Date.now(), thumb: '', listings: { dba: null }, ident: {}, comps: [], priceDkk: 0 }]));
  });
  await page.reload();
  await page.locator('.hist-item').click();
  await page.locator('text=Noget gik galt ved visningen').waitFor();
  await page.locator('button:has-text("Til forsiden")').click();
  await page.locator('.brand').waitFor();
});

test('corrupted persisted data does not break the app', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('sr.history', JSON.stringify('ødelagt streng'));
    localStorage.setItem('sr.settings', JSON.stringify([1, 2, 3]));
    localStorage.setItem('sr.errors', JSON.stringify({ nope: true }));
  });
  await page.reload();
  await page.locator('.brand').waitFor();
  assert.equal(await page.locator('.hist-item').count(), 0);
  assert.equal(errors.length, 0);
});

test('typing in a draft does not rewrite the whole history on every keystroke', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await page.evaluate(() => {
    window.__histWrites = 0;
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (String(k).endsWith('sr.history')) window.__histWrites++; return orig.call(this, k, v); };
  });
  await page.locator('#l-title').fill('');
  await page.locator('#l-title').pressSequentially('Min lange titel her', { delay: 20 });
  await page.waitForTimeout(600); // debounce-flush
  const writes = await page.evaluate(() => window.__histWrites);
  assert.ok(writes >= 1 && writes <= 2, 'historikken skrives højst et par gange under typing (målt: ' + writes + ')');
  // Reload flusher straks via pagehide - redigeringen må ikke gå tabt.
  await page.reload();
  await page.locator('#l-title').waitFor();
  assert.equal(await page.inputValue('#l-title'), 'Min lange titel her');
});

test('history flushes when the app is hidden (Android may kill without pagehide)', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await page.locator('#l-title').fill('Titel før baggrund');
  // Ingen reload: flush skal ske øjeblikkeligt ved visibilitychange → hidden.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sr.history') || '[]'));
  assert.ok(stored.some((it) => it.listings && Object.values(it.listings).some((l) => l && l.titel === 'Titel før baggrund')),
    'redigeringen er skrevet til lageret uden reload');
});

test('condition chosen on the finished listing changes only the condition text', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').fill('Min egen titel');
  await page.locator('#l-desc').fill('Min egen tekst.\nKøber betaler fragt.');
  const own = () => page.evaluate(() => [state.result.listings[state.tab].titel, state.result.listings[state.tab].beskrivelse]);
  const pf = await page.evaluate(() => window.Publishers.SITES[state.tab].lang);
  assert.equal(pf, 'da');
  await page.locator('#r-stand').selectOption('Defekt eller til reservedele');
  assert.deepEqual(await own(), ['Min egen titel - Defekt', 'Min egen tekst.\nStand: Defekt eller til reservedele.\nKøber betaler fragt.']);
  await page.locator('#r-stand').selectOption('Brugt, god stand');
  assert.deepEqual(await own(), ['Min egen titel', 'Min egen tekst.\nStand: Brugt, god stand.\nKøber betaler fragt.']);
  await page.locator('#r-stand').selectOption('');
  assert.deepEqual(await own(), ['Min egen titel', 'Min egen tekst.\nKøber betaler fragt.']);
});

test('Tradera Google button hands two photos and Swedish text in SEK to the browser and never publishes', async t => {
  if (baseline) return;
  const page = await session(t, { answer: 'Item: kick scooter\nBrand: none\nModel: none\nColour: dark blue\nMaterial: metal\nAllowed: yes',
    settings: { platforms: { ebay: false, dba: false, gul: false, tradera: true, facebook: false } } });
  await page.evaluate(() => {
    const ai = window.__LOCALAI_MOCK;
    ai.status = async () => ({ downloaded: true, loaded: true, backend: 'cpu', totalRam: 5600000000 });
    local.status = { downloaded: true, totalRam: 5600000000 };
    // Appens loginvindue melder, at sælgeren trykkede på Traderas Google-knap.
    ai.openPublisher = async (payload) => { flow.exports.push(payload); return { closed: true, google: true }; };
    ai.savePhotos = async ({ images }) => { flow.saved = images.length; return { saved: images.length }; };
    ai.traderaWindow = async (o) => { (flow.tabs ||= []).push({ ...o, clip: await navigator.clipboard.readText() }); };
  });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.locator('#file-gallery').setInputFiles(await Promise.all([photo('front'), photo('back', { width: 1200, height: 1600 })]));
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await page.locator('#price-input').fill('300');
  await page.locator('#price-input').dispatchEvent('change');
  await publishTab(page);
  await page.waitForFunction(() => flow.tabs?.length === 1, null, { timeout: 8000 });
  const read = await page.evaluate(() => ({ flow, google: localStorage.getItem('sr.market.tradera.google'), data: publishData('tradera') }));
  assert.deepEqual(read.flow.exports.map(x => x.url), ['https://www.tradera.com/selling/new']);
  assert.equal(read.flow.saved, 2);
  assert.deepEqual(read.flow.tabs.map(x => x.listing), [true]);
  assert.equal(read.data.title, 'Sparkcykel, mörkblå');
  assert.match(read.data.description, /^Sparkcykel\.\nFärg: mörkblå\n/);
  assert.equal(read.flow.tabs[0].clip, read.data.title, 'titlen kopieres sidst og ligger øverst');
  assert.ok(Number.isInteger(read.data.priceSek) && read.data.priceSek > 0);
  assert.match(dialogs.join('\n'), new RegExp(`De 2 billeder[^]*Pris \\(${read.data.priceSek} SEK\\)`));
  assert.match(dialogs.join('\n'), /Appen udgiver aldrig/);
  assert.equal(read.google, 'true');
  // Næste gang går Tradera direkte til browseren uden appens loginvindue.
  await publishTab(page);
  await page.waitForFunction(() => flow.tabs.length === 2, null, { timeout: 8000 });
  assert.equal(await page.evaluate(() => flow.exports.filter(x => x.url.includes('tradera')).length), 1);
});

test('Tradera API prepares two photos, Swedish text and SEK price and publishes only on the seller tap', async t => {
  if (baseline) return;
  const page = await session(t, { answer: 'Item: kick scooter\nBrand: none\nModel: none\nColour: dark blue\nMaterial: metal\nAllowed: yes',
    settings: { platforms: { ebay: false, dba: false, gul: false, tradera: true, facebook: false } } });
  await page.evaluate(() => {
    const ai = window.__LOCALAI_MOCK;
    ai.status = async () => ({ downloaded: true, loaded: true, backend: 'cpu', totalRam: 5600000000 });
    local.status = { downloaded: true, totalRam: 5600000000 };
    ai.openPublisher = async (payload) => { flow.exports.push(payload); return { closed: true }; };
    ai.traderaWindow = async (o) => { (flow.tabs ||= []).push(o); flow.connected = true; };
    flow.api = [];
    // Serveren svarer som Tradera-relayet. Sælgeren er ikke forbundet endnu.
    window.__TRADERA_MOCK = { tradera: async ({ path, data }) => {
      flow.api.push({ path, data });
      return ({
        status: { connected: !!flow.connected },
        start: { url: 'https://api.tradera.com/token-login?appId=1008513&pkey=p&skey=s' },
        categories: { categories: [{ id: 11, path: 'Sport › Sparkcyklar' }, { id: 12, path: 'Sport › Cyklar' }] },
        conditions: { id: 7, values: ['Oanvänt', 'Mycket gott skick', 'Gott skick'], required: true },
        prepare: { requestId: 501, itemId: 9001, images: data.images?.length },
        publish: { committed: true },
      })[path];
    } };
  });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.locator('#file-gallery').setInputFiles(await Promise.all([photo('front'), photo('back', { width: 1200, height: 1600 })]));
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await page.locator('#price-input').fill('300');
  await page.locator('#price-input').dispatchEvent('change');
  await publishTab(page);
  await page.locator('#tradera-condition:not([disabled])').waitFor();
  await page.locator('#tradera-condition').selectOption('Gott skick');
  await page.locator('#tradera-prepare').click();
  await page.locator('#tradera-publish').waitFor();
  const read = await page.evaluate(() => ({ flow, data: publishData('tradera') }));
  assert.deepEqual(read.flow.tabs, [{ url: 'https://api.tradera.com/token-login?appId=1008513&pkey=p&skey=s' }]);
  assert.deepEqual(read.flow.exports, [], 'the app WebView is not used');
  const prep = read.flow.api.find(c => c.path === 'prepare').data;
  assert.equal(prep.title, 'Sparkcykel, mörkblå');
  assert.match(prep.description, /^Sparkcykel\.\nFärg: mörkblå\n/);
  assert.equal(prep.priceSek, read.data.priceSek);
  assert.ok(Number.isInteger(prep.priceSek) && prep.priceSek > 0);
  assert.equal(prep.categoryId, 11);
  assert.deepEqual(prep.condition, { id: 7, value: 'Gott skick' });
  assert.equal(prep.images.length, 2);
  assert.ok(prep.images.every(s => s.startsWith('/9j/')), 'raw JPEG base64 without data-URL prefix');
  assert.ok(!read.flow.api.some(c => c.path === 'publish'), 'nothing is published before the tap');
  assert.match(dialogs.join('\n'), /Skriv brugernavn og adgangskode til Tradera/);
  await page.locator('#tradera-later').click();
  await page.waitForFunction(() => !document.querySelector('#tradera-ready'));
  assert.ok(!(await page.evaluate(() => flow.api.some(c => c.path === 'publish'))), '"Ikke nu" never publishes');
});

test('publish blocks over-long title and empty description until the seller fixes them', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await slidePrice(page, 90);
  // DBA's grænse er 60 tegn (appens egen PLATFORMS.dba.maxTitle).
  await page.locator('#l-title').fill('X'.repeat(61));
  await publishTab(page);
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('61 tegn'));
  assert.equal((await page.evaluate(() => window.flow.exports)).length, 0);
  // Tom beskrivelse blokeres også.
  await page.locator('#l-title').fill('Min egen titel');
  await page.locator('#l-desc').fill('');
  await publishTab(page);
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Beskrivelsen er tom'));
  assert.equal((await page.evaluate(() => window.flow.exports)).length, 0);
  // Når felterne er gyldige, åbnes salgssiden som før.
  await page.locator('#l-desc').fill('Min egen tekst med kvittering.');
  await publishTab(page);
  await page.locator('#parcel-manual').click({ timeout: 3000 });
  await page.waitForFunction(() => window.flow.exports.length === 1);
  const exports = await page.evaluate(() => window.flow.exports);
  assert.match(exports[0].script, /Min egen titel/);
  assert.match(exports[0].script, /Min egen tekst med kvittering/);
});

test('refresh prices re-searches the market without a new AI call or touching seller edits', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await slidePrice(page, 90);
  const price = await page.inputValue('#price-input');
  assert.ok(Number(price) > 0);
  await page.locator('#l-title').fill('Min egen titel');
  const before = await page.evaluate(() => ({ fetches: window.flow.fetches.length, calls: window.flow.calls.length }));
  assert.equal(before.fetches, 7); // solgte og aktive på eBay og Tradera + DBA + GulogGratis + Vinted
  await page.locator('#btn-refresh-prices').click();
  await page.waitForFunction((n) => window.flow.fetches.length >= n + 3, before.fetches);
  const after = await page.evaluate(() => ({ fetches: window.flow.fetches.length, calls: window.flow.calls.length }));
  assert.equal(after.calls, before.calls); // ingen ny identifikation
  assert.equal(await page.inputValue('#price-input'), price); // sælgerens valgte pris bevaret
  assert.equal(await page.inputValue('#l-title'), 'Min egen titel'); // redigering bevaret
});

test('deep search runs multiple query rounds, dedupes and keeps the seller price', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await slidePrice(page, 90);
  const price = await page.inputValue('#price-input');
  const before = await page.evaluate(() => ({ fetches: window.flow.fetches.length, calls: window.flow.calls.length }));
  await page.evaluate(() => deepSearch());
  const after = await page.evaluate(() => ({ fetches: window.flow.fetches.length, calls: window.flow.calls.length }));
  assert.ok(after.fetches >= before.fetches + 6, 'mindst 2 runder × 3 kilder: ' + after.fetches);
  assert.equal(after.calls, before.calls); // ingen ny AI-identifikation
  assert.equal(await page.inputValue('#price-input'), price);
  // eBay-fixtures gentages pr. runde, men dubletfilteret tæller dem kun én gang.
  assert.equal(await page.locator('details.comps li.comp').count(), 3);
});

test('a saved manual comparison survives new price searches (review #47)', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await slidePrice(page, 90);
  // Gemte varer fra ældre udgaver kan have en sammenligning, sælgeren selv skrev.
  await page.evaluate(() => {
    const r = state.result;
    r.comps = [...r.comps, { titel: 'Northstar N14-82 set på Tradera', pris: 300, valuta: 'SEK', kilde: 'Tradera', stand: r.target, type: 'udbudt', manual: true, id: 'egen' }];
    render();
  });
  await page.waitForFunction(() => document.querySelectorAll('details.comps li.comp').length === 4);
  const compsText = () => page.locator('#price-source').textContent();
  assert.ok((await compsText()).includes('Manuelt tilføjet'));
  assert.ok((await compsText()).includes('udbudt · ny'), 'manuel stand = sælgerens stand (ny)');
  // "Opdater priser" må ikke fjerne den manuelle.
  await page.locator('#btn-refresh-prices').click();
  await page.waitForFunction(() => window.flow.fetches.length >= 6);
  await page.waitForFunction(() => document.querySelectorAll('details.comps li.comp').length === 4);
  assert.ok((await compsText()).includes('Manuelt tilføjet'), 'manuel overlever Opdater priser');
  // "Søg dybt" må heller ikke fjerne den.
  await page.evaluate(() => deepSearch());
  assert.equal(await page.locator('details.comps li.comp').count(), 4);
  assert.ok((await compsText()).includes('Manuelt tilføjet'), 'manuel overlever Søg dybt');
});

const twoLanguages = { en: { title: 'Northstar laptop', description: 'Laptop' }, sv: { title: 'Northstar bärbar dator', description: 'Bärbar dator' } };
test('swipes never leave the ad by accident: only from the left edge, and not on the price slider', async t => {
  if (baseline) return;
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines], listing: twoLanguages, settings: { platforms: { ebay: true, dba: true, gul: true, tradera: true } } });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  const swipe = (x1, y1, x2, y2, sel) => page.evaluate(([x1, y1, x2, y2, sel]) => {
    const el = document.querySelector(sel);
    const touch = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(x1, y1)], changedTouches: [touch(x1, y1)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(x2, y2)] }));
  }, [x1, y1, x2, y2, sel]);
  const stays = async () => assert.equal(await page.locator('#price-input').count(), 1);
  await swipe(100, 300, 105, 520, '.item-name'); await stays(); // lodret
  await swipe(50, 300, 250, 305, '#l-desc'); await stays(); // tekstfelt
  await swipe(50, 300, 300, 305, '#price-slide'); await stays();
  await swipe(5, 300, 300, 305, '.slide-pace'); await stays(); // prisskyderen, også helt ude ved kanten
  await swipe(60, 300, 300, 305, '.item-name'); await stays(); // midt på siden
  // I annonceteksten skifter et swipe sprog.
  const chosen = () => page.locator('.tabs [aria-selected=true]').getAttribute('aria-label');
  const first = await chosen();
  await swipe(300, 300, 60, 305, '#listing-text .card-title');
  assert.notEqual(await chosen(), first);
  await swipe(60, 300, 300, 305, '#listing-text .card-title');
  assert.equal(await chosen(), first);
  // Fra venstre kant går den tilbage, og kladden er der stadig.
  await swipe(5, 300, 250, 305, '.item-name');
  await page.locator('#btn-run').waitFor();
  assert.equal(await page.locator('.shot').count(), 1);
});

test('the price slider follows the found prices, and the typical price is in the middle', async t => {
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => {
    const s = { n: 9, min: 100, q1: 200, median: 300, q3: 500, max: 900 }, one = { n: 1, min: 300, q1: 300, median: 300, q3: 300, max: 300 };
    return [[0, 50, 75, 100].map(v => priceAt(v, s)), [100, 300, 600, 900, 5000, 1].map(v => onScale(v, s)), [0, 50, 100].map(v => priceAt(v, one)), [100, 300, 900].map(v => paceOf(v, s)), paceOf(300, { ...s, q1: 300 })];
  }), [[100, 300, 600, 900], [0, 50, 75, 100, 100, 0], [150, 300, 450], ['under', 'marked', 'over'], 'marked']);
});

test('ads for 1 kr. never set the lowest price', async t => {
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => {
    const ad = (pris, type = 'udbudt') => ({ pris, type, valuta: 'DKK', stand: 'brugt', kilde: 'DBA' });
    const { n, min } = computeStats([1, 1, 20, 300, 320, 340, 500].map(p => ad(p)), 'brugt');
    return [n, Math.round(min), computeStats([ad(1), ad(1)], 'brugt'), computeStats([ad(20, 'solgt'), ad(300, 'solgt'), ad(320, 'solgt')], 'brugt').n];
  }), [4, 270, null, 3]);
});

test('one lonely word from Google is checked by the phone, and all photos are shown together', async t => {
  const page = await session(t, { answer: 'Item: tool kit\nGroup: tool\nBrand: IFIXIT\nModel: none\nColour: black\nMaterial: fabric\nSize: 30 x 20 x 10\nWeight: 1\nAllowed: yes', ocr: [asLabels('IFIXIT')] });
  assert.deepEqual(await page.evaluate(() => [
    { labels: ['loudspeaker'], entities: [], hints: ['Logo'] }, // et lukket iFixit-sæt på S24 23.12.2026
    { labels: ['loudspeaker'], entities: ['Loudspeaker', 'JBL'] }, { labels: ['loudspeaker'], entities: ['JBL'] },
    { labels: ['loudspeaker'], entities: ['Tool kit'] }, { labels: ['loudspeaker'], hints: ['JBL Loudspeaker for sale'] },
  ].map(r => photoMatch(r).strong)), [false, true, true, false, true]);
  await page.locator('#file-gallery').setInputFiles([await photo('closed'), await photo('open'), await photo('bits')]);
  await page.waitForFunction(() => state.photos.length === 3);
  assert.equal(await run(page), true);
  const [call] = await page.evaluate(() => flow.calls);
  assert.deepEqual([call.dims.length, call.dims[0].w, call.dims[0].h], [1, 1280, 1280]);
  assert.match(call.prompt, /made of 3 photos of the SAME second-hand item/);
  assert.deepEqual(await page.evaluate(() => [state.pendingIdent.typeDa, state.pendingIdent.itemType, state.pendingIdent.maerke]), ['værktøjssæt', 'tool', 'IFIXIT']);
});

test('sites with the same text are one choice, and an edit reaches all of them', async t => {
  const page = await session(t, { ident: words.laptop, ocr: [laptopLines], listing: twoLanguages, settings: { platforms: { facebook: true, ebay: true, dba: true, gul: true, tradera: true } } });
  await page.locator('#file-camera').setInputFiles(await photo('laptop', { label: 'NORTHSTAR MODEL N14-82 512 GB' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  const names = () => page.locator('.tabs button').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
  assert.deepEqual((await names()).map(n => n.split(', ').length).sort(), [1, 1, 3]);
  await page.locator('.tabs button', { hasText: 'DBA' }).click();
  await page.fill('#l-title', 'Min egen titel');
  assert.deepEqual(await page.evaluate(() => ['facebook', 'dba', 'gul', 'ebay'].map(k => state.result.listings[k].titel === 'Min egen titel')), [true, true, true, false]);
});

test('toilet photo flow uses only complete matching fixtures for a price suggestion', async t => {
  const page = await session(t, {
    ident: { product: 'FixtureCo WC-1234 floor-standing toilet', product_da: 'FixtureCo WC-1234 gulvstående toilet', product_type_da: 'Gulvstående toilet', item_type: 'other', brand: 'FixtureCo', model: 'WC-1234', attributes: {}, missing: [], confidence: 0.96 },
    ocr: [asLabels('Brand: FixtureCo', 'Model: WC-1234')],
    ebay: markets.ebay
      .replace('Allied Telesis AT-FS750/48-Port 10/100 Mbps WebSmart Switch', 'FixtureCo WC-1234 gulvstående toilet med cisterne')
      .replace('Allied Telesis AT-FS750/48 48-Port 10/100 Mbps WebSmart Switch - INCL RACK EARS', 'FixtureCo WC-1234 gulvstående toilet med sæde')
      .replace('Allied Telesis AT-FS750 48 port 10/100TX WebSmart switch with 2 SFP combo ports', 'FixtureCo WC-1234 toiletsæde soft close')
      .replace('Allied Telesis AT-FS708 8x100 Mb RJ45 Switch', 'FixtureCo WC-1234 væghængt toilet'),
  });
  await page.locator('#file-camera').setInputFiles(await photo('toilet-model-label', { label: 'FixtureCo WC-1234' }));
  await page.locator('.shot').waitFor();
  if (await run(page)) await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.match(draft.title, /Gulvstående toilet.*WC-1234/i);
  assert.ok(Number(draft.price) > 0);
  const links = await page.locator('a[href*="/itm/"]').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
  assert.ok(links.some(link => link.includes('/itm/111')) && links.some(link => link.includes('/itm/222')), JSON.stringify(links));
  assert.ok(!links.some(link => /\/itm\/(333|444)/.test(link)), JSON.stringify(links));
});

test('6 GB or less uses a single image, keeps OCR on both and accepts a Danish-only product', async t => {
  const page = await session(t, { ident: { product_type_da: 'Køkkenholder', item_type: 'kitchen' }, ocr: [asLabels('enje')] });
  await page.locator('#file-gallery').setInputFiles([await photo('first'), await photo('second')]);
  await page.waitForFunction(() => state.photos.length === 2);
  await page.evaluate(() => {
    const mock = window.__LOCALAI_MOCK;
    mock.status = async () => ({ downloaded: true, loaded: false, totalRam: 5600000000 });
    mock.load = async args => { window.loadArgs = args; return { backend: 'cpu' }; };
  });
  assert.equal(await run(page), true);
  assert.equal(await page.inputValue('#c-name'), 'Køkkenholder');
  assert.equal(await page.evaluate(() => flow.calls[0].prompt.includes('enje')), false);
  assert.equal(await page.evaluate(() => flow.calls[0].dims[0].h), 768);
  assert.equal(await page.evaluate(() => Ocr.verify({ maerke: 'enje' }, { lines: [{ text: 'enje' }] }).fieldSource.brand), 'ai');
  await page.fill('#c-name', 'Knivblok');
  assert.equal((await searches(page))[1], 'Knivblok');
  assert.deepEqual(await page.evaluate(() => [loadArgs.compact, flow.reads[0].length, flow.calls.length,
    flow.calls[0].dims.length, flow.calls[0].prompt.length < 1900, lightPhone({ totalRam: 6 * 1024 ** 3 }),
    lightPhone({ totalRam: 7.5e9 })]), [true, 2, 1, 1, true, true, false]);
});

const shelf = { product: 'Wooden shelf', product_da: 'Træhylde', product_type_da: 'Træhylde', item_type: 'furniture', category: 'Møbler > Hylder', brand: 'enje', model: '', missing: [], confidence: 0.5 };
const formFields = page => page.evaluate(() => {
  const { typeDa, itemType, kategori, weightKg, searchQuery, searchQueryDa } = state.pendingIdent;
  return { typeDa, itemType, kategori, weightKg, searchQuery, searchQueryDa };
});

test('a corrected item type replaces the old type in search, texts and categories', async t => {
  const page = await session(t, { ident: shelf, ocr: [asLabels('enje')], settings: { platforms: { ebay: true, dba: true, gul: true, tradera: true } },
    listing: { en: { title: 'Knife block', description: 'For knives' }, sv: { title: 'Knivblock', description: 'För knivar' } } });
  await page.locator('#file-camera').setInputFiles(await photo('type'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  await page.evaluate(() => { window.before = structuredClone(state.pendingIdent); });
  await page.selectOption('#c-type', 'decor');
  assert.equal((await formFields(page)).kategori, '', 'en ny varegruppe fjerner AI-kategorien fra den gamle');
  await page.evaluate(() => { state.pendingIdent = window.before; render(); });
  await page.fill('#c-name', 'Hylde');
  assert.equal((await formFields(page)).itemType, 'furniture', 'en kortere form af samme type beholder gruppen');
  await page.fill('#c-name', 'Knivblok');
  assert.deepEqual(await formFields(page), { typeDa: 'Knivblok', itemType: 'kitchen', kategori: '', weightKg: 2, searchQuery: 'knife block', searchQueryDa: 'Knivblok' });
  assert.equal(await page.inputValue('#c-type'), 'kitchen');
  await page.click('#btn-confirm');
  await page.locator('#l-title').waitFor();
  assert.doesNotMatch(await page.innerText('#app'), /Robotten er usikker/, 'sælgerens egen rettelse er ikke et usikkert gæt');
  const { calls, fetches } = await page.evaluate(() => flow);
  assert.ok(fetches.some(u => u.includes('ebay') && /knife(%20|\+)block/.test(u)), fetches.join('\n'));
  for (const site of ['dba', 'guloggratis']) assert.ok(fetches.some(u => u.includes(site) && u.includes('Knivblok')), fetches.join('\n'));
  const writing = calls.filter(c => !c.dims.length).at(-1).prompt;
  assert.match(writing, /"type":"kitchen","name_en":"knife block","name_sv":"knivblock"/);
  assert.doesNotMatch(writing, /Træhylde|Hylder|enje/);
  const data = await page.evaluate(() => publishData('dba'));
  assert.deepEqual([data.productType, data.itemType, data.title, data.brand], ['Knivblok', 'kitchen', 'Knivblok', '']);
  assert.doesNotMatch(data.categoryHint, /hylde|møbler/i);
});

test('a corrected type also wins over a wrong model and survives reading the photos again', async t => {
  const page = await session(t, { ident: { ...shelf, brand: '', model: 'XQ-91', product_da: 'Træhylde XQ-91' } });
  await page.locator('#file-camera').setInputFiles(await photo('again'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  await page.fill('#c-name', 'Knivblok');
  assert.equal((await formFields(page)).typeDa, 'Knivblok');
  await page.fill('#c-model', '');
  assert.equal((await searches(page))[0], 'knife block');
  await page.selectOption('#c-type', 'kitchen');
  await page.click('#btn-reanalyze');
  await page.waitForFunction(() => flow.calls.length === 2 && document.querySelector('#btn-confirm'));
  assert.deepEqual(await formFields(page), { typeDa: 'Knivblok', itemType: 'kitchen', kategori: '', weightKg: 2, searchQuery: 'knife block', searchQueryDa: 'Knivblok' });
});

test('short English answers become Danish item, group and search words without translation by the AI', async t => {
  const page = await session(t, { answer: '**Item:** Wooden knife block.\nBrand: none\nModel: none\nColour: Brown\nMaterial: Wood\nAllowed: yes. Write no only for a real firearm' });
  await page.locator('#file-camera').setInputFiles(await photo('short'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  assert.deepEqual(await formFields(page), { typeDa: 'knivblok', itemType: 'kitchen', kategori: '', weightKg: 2, searchQuery: 'knife block', searchQueryDa: 'knivblok' });
  assert.deepEqual(await page.evaluate(() => [state.pendingIdent.maerke, state.pendingIdent.model, state.pendingIdent.observedColour, state.pendingIdent.data]), ['', '', 'brun', ['Farve: brun', 'Materiale: træ']]);
  const read = await page.evaluate(() => ['Item: Flux capacitor\nModel: none\nAllowed: yes', 'Item: none\nAllowed: no', 'Item: gun', 'Item: handgun\nAllowed: yes', 'Item: glue gun', '{"product":"x"}']
    .map(text => readShortAnswer(text)).map(r => r && [r.listing_allowed, r.product_da, r.name_unknown]));
  assert.deepEqual(read, [[true, 'flux capacitor', true], [false, '', true], [false, 'gun', true], [false, 'handgun', true], [true, 'glue gun', true], null]);
});

test('short answers keep brand and model from the label, also when the item has no name', async t => {
  for (const [item, title] of [['cordless drill', /Makita.*DHP482Z/], ['none', /Makita.*DHP482Z/]]) {
    const page = await session(t, { answer: `Item: ${item}\nBrand: Makita\nModel: DHP482Z\nColour: teal\nMaterial: plastic\nAllowed: yes`, ocr: [asLabels('Makita', 'MODEL: DHP482Z')] });
    await page.locator('#file-camera').setInputFiles(await photo('brand-' + item.slice(0, 4)));
    await page.locator('.shot').waitFor();
    if (await run(page)) await page.click('#btn-confirm');
    await page.locator('#l-title').waitFor();
    assert.match(await page.inputValue('#l-title'), title);
    const ident = await page.evaluate(() => state.result.ident);
    assert.deepEqual([ident.maerke, ident.model, ident.searchQuery], ['Makita', 'DHP482Z', 'Makita DHP482Z']);
  }
});

test('on a small phone known items get English and Swedish texts without the AI', async t => {
  const page = await session(t, { answer: 'Item: kick scooter\nBrand: none\nModel: none\nColour: dark blue\nMaterial: metal\nAllowed: yes', settings: { platforms: { ebay: true, dba: true, gul: true, tradera: true } } });
  await page.evaluate(() => { window.__LOCALAI_MOCK.status = async () => ({ downloaded: true, loaded: true, backend: 'cpu', totalRam: 5600000000 }); local.status = { downloaded: true, totalRam: 5600000000 }; });
  await page.locator('#file-camera').setInputFiles(await photo('fixed'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.click('#btn-confirm');
  await page.locator('#l-title').waitFor();
  const read = await page.evaluate(() => ({ asked: flow.calls.length, ebay: state.result.listings.ebay, tradera: state.result.listings.tradera,
    other: [['defekt løbehjul'], ['løbehjul', 'mangler hjul'], ['løbehjul', '', 'blå med ridser']].map(([typeDa, notes = '', observedColour = '']) => fixedListing({ typeDa, vare: typeDa, data: [], observedColour }, { notes }, 'en')) }));
  assert.equal(read.asked, 1, 'kun billedet spørger AI');
  assert.deepEqual([read.ebay.titel, read.tradera.titel], ['Kick scooter, dark blue', 'Sparkcykel, mörkblå']);
  assert.match(read.tradera.beskrivelse, /^Sparkcykel\.\nFärg: mörkblå\n/);
  assert.deepEqual(read.other, [null, null, null], 'fejl og noter må ikke forsvinde');
});

test('an item outside the name list keeps its group and does not repeat the brand', async t => {
  const page = await session(t, { answer: 'Item: SmartThings Hub\nGroup: electronics\nBrand: SmartThings\nModel: none\nColour: blue and white\nMaterial: plastic\nAllowed: yes' });
  await page.locator('#file-camera').setInputFiles(await photo('hub'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  const fields = await formFields(page);
  assert.deepEqual([fields.typeDa, fields.itemType, fields.searchQuery, fields.searchQueryDa], ['hub', 'electronics', 'SmartThings hub', 'SmartThings hub']);
  assert.equal(await page.evaluate(() => readShortAnswer('Item: thing\nGroup: gun').item_type), 'other');
});

test('colours are Danish in the Danish text and unknown colours are left out', async t => {
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => ['light purple', 'Pink and yellow', 'dark blue', 'teal', 'none'].map((c) => {
    const da = normalizeColourDa(readShortAnswer('Item: mug\nColour: ' + c).attributes.colour);
    return [da, colourIn('en', da), colourIn('sv', da)];
  })), [['lyselilla', 'light purple', 'ljuslila'], ['lyserød og gul', 'pink and yellow', 'rosa och gul'], ['mørkeblå', 'dark blue', 'mörkblå'], ['', '', ''], ['', '', '']]);
});

test('a concrete product name wins over a vague type', async t => {
  const page = await session(t, { ident: { product: 'stol', product_da: 'stol', product_type_da: 'møbel', item_type: 'furniture', brand: '', model: '' } });
  await page.locator('#file-camera').setInputFiles(await photo('vague'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.click('#btn-confirm');
  await page.locator('#l-title').waitFor();
  assert.equal(await page.inputValue('#l-title'), 'Stol');
});

test('no screen asks the seller to search with Google Lens, and Tradera shows its fee', async t => {
  const page = await session(t, { ident: { product: 'poser', product_da: 'poser', product_type_da: 'poser', item_type: 'other', brand: '', model: '' } });
  await page.locator('#file-camera').setInputFiles(await photo('lens'));
  await page.locator('.shot').waitFor();
  assert.doesNotMatch(await page.locator('body').textContent(), /Google Lens/);
  await run(page);
  await page.locator('#c-name').waitFor({ state: 'attached' });
  assert.doesNotMatch(await page.locator('body').textContent(), /Google Lens/);
  await page.evaluate(() => { showMarkets = true; render(); });
  assert.match(await page.innerText('#market-tradera'), /10 % af salgsprisen/);
});

test('stray letters become a brand choice, never a brand', async t => {
  const page = await session(t, { ident: { ...shelf, product_da: 'enje træhylde', search_da: 'enje træhylde' }, ocr: [asLabels('enje', 'Made in Denmark', 'Model: KB-204')] });
  await page.locator('#file-camera').setInputFiles(await photo('noise'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  const prompt = await page.evaluate(() => flow.calls[0].prompt);
  assert.match(prompt, /KB-204/);
  assert.doesNotMatch(prompt, /enje/);
  assert.equal(await page.inputValue('#c-brand'), '');
  assert.doesNotMatch(await page.inputValue('#c-name') + await searches(page), /enje/);
  await page.click('.choice-chip:text-is("enje")');
  assert.equal(await page.inputValue('#c-brand'), 'enje');
  assert.equal(await page.evaluate(() => state.pendingIdent.fieldSource.brand), 'user');
});

for (const stage of ['load', 'generate']) test('bounded ' + stage + ' keeps the draft and allows manual continuation', async t => {
  const page = await session(t, { ident: words.chair });
  await page.locator('#file-camera').setInputFiles(await photo('slow'));
  await page.locator('.shot').waitFor();
  await page.evaluate(stage => {
    const mock = window.__LOCALAI_MOCK;
    mock.status = async () => ({ downloaded: true, loaded: stage !== 'load' });
    mock[stage] = args => { window.job = args.requestId; return new Promise(() => {}); };
    mock.cancelAnalysis = async args => { window.stopped = args.requestId; };
    const timer = window.setTimeout;
    window.setTimeout = (cb, ms, ...args) => timer(cb, [90000, 120000].includes(ms) ? 80 : ms, ...args);
  }, stage);
  await page.click('#btn-run');
  await page.waitForSelector('#manual-item', { timeout: 5000 });
  assert.ok(await page.evaluate(() => job && stopped === job && !running && state.photos.length === 1));
  await page.fill('#manual-item', 'Køkkenholder');
  await page.click('#btn-manual-item');
  await page.click('#btn-confirm');
  await page.waitForSelector('#l-title', { timeout: 7000 });
  assert.equal(await page.inputValue('#l-title'), 'Køkkenholder');
  assert.equal(await page.evaluate(() => state.result.thumbs.length), 1);
});

test('Stop cancels active native work and discards late results', async t => {
  const page = await session(t, { ident: words.laptop });
  await page.locator('#file-camera').setInputFiles(await photo('stop'));
  await page.locator('.shot').waitFor();
  await page.evaluate(() => {
    window.__LOCALAI_MOCK.generate = args => new Promise(resolve => { window.finish = resolve; window.job = args.requestId; });
    window.__LOCALAI_MOCK.cancelAnalysis = async args => { window.stopped = args.requestId; };
  });
  await page.click('#btn-run');
  await page.waitForFunction(() => window.job);
  // Bjælken tæller under billedanalysen, går aldrig tilbage og venter ved 99 %, til svaret er klar.
  const percent = seconds => page.evaluate(s => { stepStart.get('see').start = Date.now() - s * 1000; updateProgress(); return Number(document.querySelector('#job-progress').getAttribute('aria-valuenow')); }, seconds);
  const counted = [];
  for (const seconds of [0, 10, 20, 30, 60, 110, 5]) counted.push(await percent(seconds));
  assert.ok(counted.slice(1, 4).every((value, i) => value > counted[i]), counted.join());
  assert.deepEqual(counted.slice(-2), [99, 99], counted.join());
  assert.match(await page.innerText('#job-count'), /^99 % · 2 af 3 trin færdige/);
  assert.match(await page.innerText('#analysis-time'), /120 sek/);
  await page.click('#btn-stop');
  await page.evaluate(() => finish({ text: '{"product":"late"}' }));
  assert.ok(await page.evaluate(() => stopped === job && !running && state.photos.length === 1 && !state.pendingIdent));
  assert.equal(await page.locator('#btn-run').count(), 1);
});

test('DBA form checks two files and selected category, leaves ambiguous choices and login alone', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  const publisher = require('../www/publishers');
  const data = { productType: 'Kontorstol', title: 'Min stol', description: 'Beskrivelse', price: 250,
    images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] };
  await page.route('**/recommerce/create', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<input type="file" multiple><w-textfield name="title"></w-textfield><w-textarea></w-textarea>' +
    '<w-textfield label="Pris"></w-textfield><w-radio name="predicted-category">Reservedele</w-radio>' +
    '<w-radio name="predicted-category">Møbler › Kontorstole</w-radio><button>Udgiv</button>' }));
  await page.goto(url() + '/recommerce/create');
  await page.evaluate(() => {
    const timer = window.setTimeout;
    window.setTimeout = cb => timer(cb, 1);
    window.published = false;
    document.querySelector('button').onclick = () => { window.published = true; };
    for (const field of document.querySelectorAll('w-textfield,w-textarea,w-radio')) {
      field.attachShadow({ mode: 'open' }).innerHTML = field.matches('w-textarea') ? '<textarea></textarea>' :
        field.matches('w-radio') ? '<input type="radio">' : '<input>';
    }
  });
  const fill = async () => {
    await page.evaluate(() => { window.__saState = null; });
    await page.evaluate(publisher.script('dba', data));
    await page.waitForFunction(() => window.__saRunning === false);
  };
  await fill();
  assert.equal(await page.locator('input[type=file]').evaluate(el => el.files.length), 2);
  assert.equal(await page.locator('w-radio input:checked').count(), 1, await page.innerText('#__sa_banner'));
  assert.equal(await page.locator('w-radio').last().locator('input').isChecked(), true);
  assert.equal(await page.locator('w-textfield[name=title] input').inputValue(), 'Min stol');
  await page.evaluate(() => {
    document.querySelector('w-radio').textContent = 'Andet › Kontorstole';
    document.querySelectorAll('w-radio')[1].shadowRoot.querySelector('input').checked = false;
  });
  await fill();
  assert.equal(await page.locator('w-radio input:checked').count(), 0);
  assert.match(await page.innerText('#__sa_banner'), /Vælg hovedkategori/);
  assert.doesNotMatch(await page.innerText('#__sa_banner'), /Alt er udfyldt/);
  await page.evaluate(() => {
    document.querySelector('input[type=file]').value = '';
    document.body.appendChild(document.createElement('input')).type = 'password';
  });
  await fill();
  assert.equal(await page.locator('input[type=file]').evaluate(el => el.files.length), 0);
  assert.equal(await page.evaluate(() => window.published), false);
});

test('DBA start page without visible text opens the marketplace form', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/create-item/start', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<h3>Markedspladsen</h3><form action="/x/api/create" method="POST"><input type="hidden" name="adType" value="recommerce"></form>' +
    '<h3>Motor</h3><form action="/x/api/create" method="POST"><input type="hidden" name="adType" value="motor"></form>' }));
  await page.goto(url() + '/create-item/start');
  await page.evaluate(() => {
    window.sent = [];
    for (const form of document.forms) form.onsubmit = e => { e.preventDefault(); window.sent.push(form.elements.adType.value); };
  });
  await page.evaluate(require('../www/publishers').script('dba', { title: 'Min hub' }));
  await page.waitForFunction(() => window.__saRunning === false);
  assert.deepEqual(await page.evaluate(() => window.sent), ['recommerce']);
});

test('DBA category lists that appear one at a time are filled, with condition and photos', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/recommerce/create/1', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<input type="file" multiple><div id="photos"></div><div id="lists"></div><w-textfield name="title"></w-textfield><w-textarea></w-textarea>' +
    '<w-textfield label="Pris"></w-textfield><button>Fortsæt</button>' }));
  await page.goto(url() + '/recommerce/create/1');
  await page.evaluate(() => {
    window.clicks = 0;
    document.querySelector('button').onclick = () => { window.clicks++; };
    for (const field of document.querySelectorAll('w-textfield,w-textarea')) {
      field.attachShadow({ mode: 'open' }).innerHTML = field.matches('w-textarea') ? '<textarea></textarea>' : '<input>';
    }
    const steps = [['aria-label', 'Hovedkategori', ['Møbler og indretning', 'Elektronik og hvidevarer']],
      ['label', 'Underkategori', ['Computere', 'Andet elektronik']], ['label', 'Produktkategori', ['Skærme', 'Netværk']]];
    const add = ([attribute, label, options], changed) => {
      const host = document.createElement('w-select');
      host.setAttribute(attribute, label);
      host.attachShadow({ mode: 'open' }).innerHTML = '<select><option value="0"></option>' + options.map(o => `<option>${o}</option>`).join('') + '</select>';
      host.shadowRoot.querySelector('select').onchange = changed;
      document.querySelector('#lists').append(host);
    };
    const next = i => steps[i] && add(steps[i], () => setTimeout(() => {
      if (i === 1) add(['label', 'Stand', ['Helt ny - uåbnet/med prismærke', 'Brugt - men i god stand']]);
      next(i + 1);
    }, 400));
    next(0);
    document.querySelector('input[type=file]').onchange = e => [...e.target.files].forEach((_, i) => {
      document.querySelector('#photos').insertAdjacentHTML('beforeend', `<button type="button" aria-label="Rediger billede ${i + 1} af 2"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA="><img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA="></button>`); // sløret og skarpt billede, som på DBA
    });
  });
  const fill = require('../www/publishers').script('dba', { title: 'Min router', description: 'Virker', price: 200, condition: 'Brugt, god stand',
    productType: 'router', categoryPath: ['Elektronik og hvidevarer', 'Computere', 'Netværk'], images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] });
  await page.evaluate(fill);
  await page.waitForFunction(() => window.__saRunning === false);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('w-select')].map(h => h.shadowRoot.querySelector('select').value)),
    ['Elektronik og hvidevarer', 'Computere', 'Brugt - men i god stand', 'Netværk']);
  const banner = await page.innerText('#__sa_banner');
  assert.match(banner, /2 af 2 fotos vises/);
  assert.doesNotMatch(banner, /Tjek: /);
  // Når alt er udfyldt, går appen selv til fragttrinnet. Kun én gang, så sælgeren kan gå tilbage og rette.
  assert.equal(await page.evaluate(() => window.clicks), 1);
  await page.evaluate(fill);
  await page.waitForFunction(() => window.__saRunning === false);
  assert.equal(await page.evaluate(() => window.clicks), 1);
});

test('GulogGratis takes its own suggestion in the right group, then shipping and price', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/annonce/opret', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<main><section><input type="file" multiple><div id="photos"></div></section><section id="cat"></section><section id="rest"></section></main>' }));
  await page.goto(url() + '/annonce/opret');
  await page.evaluate(() => {
    window.clicks = [];
    document.addEventListener('click', e => window.clicks.push(e.target.innerText));
    const $ = s => document.querySelector(s);
    $('input[type=file]').onchange = e => {
      for (const _ of e.target.files) $('#photos').insertAdjacentHTML('beforeend',
        '<div role="button" aria-roledescription="sortable" style="width:9px;height:9px;background-image: url(&quot;https://assets.invalid/1.jpg&quot;)"></div>');
      $('#cat').innerHTML = ['Bolig & have / Andet', 'Elektronik / Andet', 'Elektronik / Telefon'].map((c, i) =>
        `<label><input type="radio" name="ai-category-suggestions" value="${i}">${c.replace(' / ', '\n/\n')}</label>`).join('');
      for (const radio of document.querySelectorAll('input[type=radio]')) radio.onchange = () => {
        const chosen = radio.parentNode.innerText.replace(/\s+/g, ' ').trim();
        $('#cat').innerHTML = `<button type="button">${chosen}</button>`;
        $('#rest').innerHTML = '<h3>Forsendelse<span>*</span></h3><fieldset><button type="button" id="ship"><span>Vælg</span></button></fieldset>' +
          '<input id="title"><textarea id="description"></textarea><div id="after"></div><button type="submit">Opret annonce</button>';
        $('#ship').onclick = () => {
          const dialog = document.createElement('dialog');
          dialog.innerHTML = '<h3>Forsendelse</h3><button type="button">Op til 1 kg</button><button type="button">1 - 2 kg</button>';
          $('#rest').append(dialog); dialog.show();
          // GulogGratis' reklame ligger også som åben dialog, sidst på siden.
          document.body.insertAdjacentHTML('beforeend', '<dialog open id="ad"><header><h2>Få flere fordele</h2><button type="button" title="Luk" onclick="this.closest(\'dialog\').close()">x</button></header><button type="button" onclick="window.clicks.push(\'reklame\')">Køb GG+</button></dialog>');
          for (const option of dialog.querySelectorAll('button')) option.onclick = () => {
            $('#ship').innerText = option.innerText; dialog.remove();
            $('#after').innerHTML = '<label for="price">Pris*</label><input id="price">';
          };
        };
      };
    };
  });
  await page.evaluate(require('../www/publishers').script('gul', { title: 'Min hub', description: 'Virker', price: 200, itemType: 'electronics',
    productType: 'hub', weightKg: 2, weightEstimated: true, images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] }));
  await page.waitForFunction(() => window.__saRunning === false);
  const banner = await page.innerText('#__sa_banner');
  assert.match(banner, /! Tjek: Kategori: Elektronik \/ Andet/);
  assert.match(banner, /Forsendelse · 1 - 2 kg \(skøn, tjek vægt\)/);
  assert.match(banner, /✓ 2 af 2 fotos vises/);
  assert.equal(await page.inputValue('#price'), '200');
  assert.equal(await page.evaluate(() => window.clicks.some(c => c === 'Opret annonce' || c === 'reklame')), false);
  assert.equal(await page.locator('#ad[open]').count(), 0);
});

// Vinduerne er aflæst i GulogGratis' egen kode 23.12.2026. Undersøgelsen vises til hver tiende.
const gulWindow = (title, text, extra = '') => `<dialog open><div><header><h2>${title}</h2><button type="button" title="Luk" onclick="this.closest('dialog').close()"></button></header><main><p>${text}</p>${extra}</main></div></dialog>`;
const gulPage = async (t, fill) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/annonce/opret', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<main><section><input type="file" multiple></section><section id="cat"></section><section id="rest"></section></main>' }));
  await page.goto(url() + '/annonce/opret');
  await page.evaluate(() => {
    window.showForm = name => {
      document.querySelector('#cat').innerHTML = '<button type="button" id="category">' + name + '</button>';
      document.querySelector('#rest').innerHTML = '<input id="title"><textarea id="description"></textarea><label for="price">Pris*</label><input id="price">';
    };
  });
  await page.evaluate(fill);
  return page;
};
const kit = { title: 'iFixit værktøjssæt', description: 'Virker', price: 300, itemType: 'tool', productType: 'værktøjssæt', searchQuery: 'iFixit tool kit', images: [] };

test('GulogGratis: its own pop-ups are closed and never stop the filling', async t => {
  for (const [title, text, extra] of [
    ['Har du et minut?', 'Vi vil gerne høre om din oplevelse af siden.', ''],
    ['Få flere fordele', 'Betal 49 kr. om måneden.', ''],
    ['SikkerHandel', 'Safepay Nordic beder dig logge ind med MitID.', '<button type="button" onclick="window.bad=1">Forbind med Safepay Nordic</button>'],
    ['Vind en præmie', 'Tilmeld nyhedsbrev', '<input type="email" name="email"><button type="submit" onclick="window.bad=1">Tilmeld mig</button>'],
  ]) {
    const page = await gulPage(t, () => showForm('Værktøj / Håndværktøj'));
    await page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), gulWindow(title, text, extra));
    await page.evaluate(require('../www/publishers').script('gul', kit));
    await page.waitForFunction(() => window.__saRunning === false, null, { timeout: 15000 });
    assert.equal(await page.locator('dialog[open]').count(), 0, title);
    assert.equal(await page.inputValue('#price'), '300', title);
    assert.equal(await page.evaluate(() => window.bad), undefined, title);
  }
});

test('GulogGratis: a bill, a login and a window the seller opened stay open', async t => {
  for (const [html, touched] of [
    [gulWindow('Ubetalt gebyr', 'Du skylder 25 kr.'), false],
    [gulWindow('Velkommen', 'Log ind', '<input type="password">'), false],
    [gulWindow('SikkerHandel', 'Forbind din profil'), true],
  ]) {
    const page = await gulPage(t, () => showForm('Værktøj / Håndværktøj'));
    await page.evaluate(require('../www/publishers').script('gul', kit));
    await page.waitForFunction(() => window.__saRunning === false, null, { timeout: 15000 });
    if (touched) await page.mouse.click(5, 5);
    await page.evaluate(html => document.body.insertAdjacentHTML('beforeend', html), html);
    await page.waitForTimeout(700);
    assert.equal(await page.locator('dialog[open]').count(), 1);
  }
});

test('GulogGratis: without a suggestion the category comes from the site\'s own list, and a late choice still fills the rest', async t => {
  const page = await gulPage(t, () => {
    const levels = { '': ['Elektronik', 'Værktøj & byggematerialer'], 'Værktøj & byggematerialer': ['Byggematerialer', 'Værktøj'], 'Værktøj': ['Elværktøj', 'Håndværktøj'] };
    document.querySelector('#cat').innerHTML = '<button type="button" id="own">Vælg selv kategori</button>';
    document.querySelector('#own').onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = '<header><button type="button" title="Luk"></button></header><ul></ul>';
      document.body.append(dialog); dialog.show();
      const add = (name, path) => { for (const text of levels[name]) {
        const li = document.createElement('li'); li.innerHTML = '<button type="button">' + text.replace('&', '&amp;') + '</button>';
        li.firstChild.onclick = () => { if (levels[text]) add(text, [...path, text]); else { dialog.remove(); showForm([...path, text].slice(1).join(' / ')); } };
        dialog.querySelector('ul').append(li);
      } };
      add('', []);
    };
    // Ventetiden på forslaget springes over i testen.
    const now = Date.now; let skip = 0; Date.now = () => now() + skip; setTimeout(() => { skip = 25000; }, 1500);
  });
  await page.evaluate(require('../www/publishers').script('gul', { ...kit, productType: 'håndværktøj' }));
  await page.waitForFunction(() => document.querySelector('#price')?.value === '300', null, { timeout: 15000 });
  assert.equal(await page.innerText('#category'), 'Værktøj / Håndværktøj');
});

// Listerne er aflæst på de rigtige sider 23.12.2026 med tre udskårne træaber.
const monkeys = { title: 'Træfigurer af aber', description: 'Virker', price: 270, priceForeign: 39, itemType: 'decor', productType: 'træfigurer af aber',
  searchQuery: 'wooden monkey figurines', condition: 'Brugt, god stand', images: [] };

test('GulogGratis fills product type and condition and recognises its own shortened category', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/annonce/opret', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<main><section id="cat"></section><section id="rest"></section><input id="title"><textarea id="description"></textarea><label for="price">Pris*</label><input id="price"></main>' }));
  const lists = { 'Produkttype*': ['Andet brugskunst', 'Bordfad', 'Figurer', 'Globus', 'Ur', 'Vase'], 'Varens stand': ['Næsten som ny', 'Ny', 'Defekt', 'God, men brugt', 'Slidt'] };
  const attempt = async data => {
    await page.goto(url() + '/annonce/opret');
    await page.evaluate(lists => {
      const $ = s => document.querySelector(s);
      $('#cat').innerHTML = ['Til børn / Legetøj / Figurer', 'Bolig & have / Indretning / Brugskunst'].map(c => `<label><input type="radio" name="ai-category-suggestions">${c}</label>`).join('');
      for (const radio of document.querySelectorAll('input[type=radio]')) radio.onchange = () => {
        $('#cat').innerHTML = `<button type="button" id="category">${radio.parentNode.innerText.split(' / ').slice(1).join(' / ')}</button>`;
        Object.entries(lists).forEach(([name, options], i) => {
          $('#rest').insertAdjacentHTML('beforeend', `<label for="b${i}">${name}</label><button type="button" id="b${i}">Vælg</button>`);
          $('#b' + i).onclick = () => {
            const dialog = document.createElement('dialog');
            dialog.innerHTML = `<h3>${name.replace('*', '')}</h3>` + options.map(o => `<button type="button">${o}</button>`).join('');
            document.body.append(dialog); dialog.show();
            for (const option of dialog.querySelectorAll('button')) option.onclick = () => { $('#b' + i).innerText = option.innerText; dialog.remove(); };
          };
        });
      };
    }, lists);
    await page.evaluate(require('../www/publishers').script('gul', data));
    await page.waitForFunction(() => window.__saRunning === false, null, { timeout: 25000 });
    return [await page.innerText('#category'), await page.innerText('#b0'), await page.innerText('#b1'), await page.evaluate(() => [__saState.done.cat, __saState.log.find(l => l.key === 'ptype').guess])];
  };
  assert.deepEqual(await attempt(monkeys), ['Indretning / Brugskunst', 'Figurer', 'God, men brugt', [true, false]]);
  assert.deepEqual(await attempt({ ...monkeys, productType: 'saltsten' }), ['Indretning / Brugskunst', 'Andet brugskunst', 'God, men brugt', [true, true]]);
});

test('eBay takes the suggestion that fits the item best, never spare parts', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/sl/prelist/identify', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<div role="dialog"><div class="category-picker__suggested-section"></div></div>' }));
  for (const [data, options, wanted] of [
    [monkeys, ['Collectibles > Animals > Wild Animals > Elephants > Figurines', 'Collectibles > Decorative Collectibles > Sculptures & Figurines', 'Collectibles > Animals > Wild Animals > Monkeys'], 1],
    [{ ...monkeys, productType: 'støvsuger', searchQuery: 'Miele vacuum cleaner' }, ['Home > Vacuum Parts & Accessories', 'Home > Floor Care'], 1],
  ]) {
    await page.goto(url() + '/sl/prelist/identify');
    await page.evaluate(options => {
      window.picked = [];
      options.forEach((text, i) => {
        const b = Object.assign(document.createElement('button'), { type: 'button', className: 'se-field-card__body', innerText: text });
        b.onclick = () => { window.picked.push(i); document.querySelector('[role=dialog]').remove(); };
        document.querySelector('.category-picker__suggested-section').append(b);
      });
    }, options);
    await page.evaluate(require('../www/publishers').script('ebay', data));
    await page.waitForFunction(() => window.picked.length, null, { timeout: 8000 });
    assert.deepEqual(await page.evaluate(() => window.picked), [wanted]);
  }
});

test('the parcel is set without a question when size and weight are known, otherwise the seller is asked', async t => {
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => {
    const read = readParcel('30 x 15 x 15 cm\nWeight: 0.5 kg');
    const r = itemType => ({ ident: { itemType } });
    const d = { itemType: 'decor', sizeCm: [], weightKg: 2 };
    return [read, autoParcel(r('decor'), ['dba', 'gul'], { ...d, packedSizeCm: read.cm }), autoParcel(r('decor'), ['dba', 'gul'], d),
      autoParcel(r('furniture'), ['dba'], { ...d, packedSizeCm: read.cm }), autoParcel(r('decor'), ['dba'], { ...d, packedSizeCm: [150, 80, 80] })];
  }), [{ cm: [30, 15, 15], kg: 0.5 }, { dba: 'Ekstra lille', gul: 2 }, null, null, null]);
});

test('the condition is suggested on the card, never as new or broken, and the seller can change it', async t => {
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => ['', 'brugt', 'ny', 'slidt', 'defekt'].map(stand_gaet => {
    state.stand = '';
    suggestStand({ stand_gaet });
    return state.stand;
  })), ['Brugt, god stand', 'Brugt, god stand', 'Som ny', 'Brugt, slidt', '']);
  assert.equal(await page.evaluate(() => { state.stand = 'Ny'; suggestStand({ stand_gaet: 'slidt' }); return state.stand; }), 'Ny');
});

test('DBA shipping step takes the smallest box that fits and leaves the terms to the seller', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  const sizes = ['Ekstra lille', 'Lille', 'Mellem', 'Stor', 'Ekstra stor', 'Jeg kan ikke sende varen'];
  await page.route('**/recommerce/delivery/1', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<form>' + sizes.map((s, i) => `<w-card><w-radio name="package-size" aria-labelledby="r${i}">.</w-radio><h3 id="r${i}">${s}</h3></w-card>`).join('') +
    '<w-button type="submit" role="button">Fortsæt</w-button></form>' }));
  for (const [d, wanted] of [
    [{ weightKg: 0.5, sizeCm: [20, 20, 10] }, 'Ekstra lille'],
    [{ weightKg: 0.5, parcelSize: 'Mellem' }, 'Mellem'],
    [{ weightKg: 0.5, manualParcel: true }, ''],
    [{ weightKg: 0.5, packedSizeCm: [15, 30, 45] }, 'Ekstra lille'],
    [{ weightKg: 0.5, packedSizeCm: [25, 16, 29] }, 'Lille'],
    [{ weightKg: 6, packedSizeCm: [25, 15, 10] }, 'Mellem'],
    [{ weightKg: 0.5, packedSizeCm: [120, 35, 40] }, ''],
    [{ weightKg: 1.5, sizeCm: [30, 20, 25] }, 'Stor'],
    [{ weightKg: 12 }, 'Stor'],
    [{ weightKg: 2, sizeCm: [120, 30, 60] }, 'Jeg kan ikke sende varen'],
    [{ weightKg: 20, itemType: 'furniture' }, 'Jeg kan ikke sende varen'],
    [{ weightKg: 0 }, ''],
  ]) {
    await page.goto(url() + '/recommerce/delivery/1');
    await page.evaluate(() => {
      window.sent = 0;
      document.querySelector('w-button').onclick = () => { window.sent++; };
      for (const r of document.querySelectorAll('w-radio')) r.onclick = () => { r.checked = true; };
    });
    await page.evaluate(require('../www/publishers').script('dba', { weightEstimated: true, ...d }));
    await page.waitForFunction(() => window.__saRunning === false, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('w-radio')].filter(r => r.checked).map(r => r.nextSibling.innerText).join()), wanted);
    assert.equal(await page.evaluate(() => window.__saState.progress), wanted ? 100 : 20);
    assert.equal(await page.evaluate(() => window.sent), 0);
  }
});

test('size and weight are read from the short photo answer', async t => {
  if (baseline) return;
  const page = await session(t, {});
  assert.deepEqual(await page.evaluate(() => readParcel('Size: 25 x 15 x 10 cm\nWeight: 0.5 kg')), {cm:[25,15,10],kg:0.5});
  assert.deepEqual(await page.evaluate(() => readParcel('Size: 25,1 × 10 × 12 cm\nWeight: 550 g')), {cm:[26,10,12],kg:0.55});
  assert.equal(await page.evaluate(() => readParcel('Size: 25 x 15 x 10 mm\nWeight: 0.5 kg')), null);
  const read = (size, weight) => page.evaluate(([s, w]) => { const r = readShortAnswer(`Item: mug\nSize: ${s}\nWeight: ${w}`); return [r.size_cm, r.weight_kg]; }, [size, weight]);
  assert.deepEqual(await read('15 x 10,5 x 10 cm', '350 g'), [[15, 10.5, 10], 0.35]);
  assert.deepEqual(await read('none', 'unknown'), [[], 0]);
});

test('Start forfra cancels a scan and clears just the active draft', async t => {
  const page = await session(t, {});
  await page.evaluate(() => {
    state.photos = [{ dataUrl: 'fixture', thumb: 'fixture' }];
    state.notes = 'LED';
    state.pendingIdent = { vare: 'LED' };
    running = true;
    state.stepSet = 'localSee';
    go('working');
  });
  page.once('dialog', d => d.dismiss());
  await page.click('#btn-home');
  assert.equal(await page.evaluate(() => running), true);
  page.once('dialog', d => d.accept());
  await page.click('#btn-home');
  assert.deepEqual(await page.evaluate(() => [screen, state.photos.length, state.notes, running, state.pendingIdent]), ['home', 0, '', false, null]);
});

test('eBay recognises the LED category and continues to the condition without publishing', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body:
    '<div role="dialog"><div class="category-picker__suggested-section"><button class="se-field-card__body">Home &amp; Garden &gt; Lamps, Lighting &amp; Ceiling Fans &gt; String Lights, Fairy Lights</button></div></div>' +
    '<button type="button" id="skip">Continue without match</button><button type="submit" onclick="window.sent=true">List item</button>' }));
  await page.goto('https://www.ebay.com/sl/prelist/identify');
  await page.evaluate(() => {
    document.querySelector('.se-field-card__body').onclick = () => document.querySelector('[role=dialog]').remove();
    document.querySelector('#skip').onclick = () => {
      document.body.insertAdjacentHTML('beforeend', '<label><input type="radio" name="condition">New</label><button type="button" onclick="window.next=true">Continue to listing</button>');
    };
  });
  await page.evaluate(require('../www/publishers').script('ebay', { productType: 'LED-strip', condition: 'Ny' }));
  await page.waitForFunction(() => window.next, null, {timeout: 5000});
  assert.deepEqual(await page.evaluate(() => [document.querySelector('input').checked, !!window.sent]), [true, false]);
});

test('eBay AddItem populates the new draft, skips paid subtitle and protects revise mode', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body:
    '<input name="title" value="Twinkly Line"><input name="subtitle"><input name="price" aria-label="Item price"><input type="file" accept="image/*" multiple>' +
    '<button onclick="window.sent=true">List it</button>' }));
  for (const mode of ['ReviseItem', 'AddItem']) {
    await page.goto('https://www.ebay.com/lstng?draftId=4321&mode=' + mode);
    await page.evaluate(require('../www/publishers').script('ebay', { title: 'Twinkly Line LED', searchQuery: 'Twinkly Line', priceForeign: 29,
      images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] }));
    await page.waitForFunction(() => !window.__saRunning);
    assert.deepEqual(await page.evaluate(() => [...Array.from(document.querySelectorAll('input:not([type=file])'), e => e.value),
      document.querySelector('[type=file]').files.length, !!window.sent]), mode === 'AddItem' ?
      ['Twinkly Line LED', '', '29', 2, false] : ['Twinkly Line', '', '', 0, false]);
  }
});

test('eBay fills Type, saves iframe text, guides missing fields and respects a manual price', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 384, height: 660 } });
  t.after(() => page.close());
  await page.route('https://www.ebay.com/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<input name=title value="Twinkly Line"><input name=price value="40.00"><button name="attributes.Type" type=button aria-expanded=false aria-controls=options aria-label=Type></button>' +
    '<div id=options hidden><div role=menuitemradio>Garland</div><div role=menuitemradio>LED strip</div></div>' +
    '<div class=summary__description><button aria-label="Edit Description">Edit</button><button aria-label="Description - edit">—</button></div>' +
    '<div style="height:1500px"></div><input required aria-label="Postnummer"><div style="height:900px"></div><input required aria-label="Adresse">' +
    '<button onclick="window.sent=true">List it</button>' }));
  await page.goto('https://www.ebay.com/lstng?draftId=4321&mode=AddItem');
  await page.evaluate(() => {
    const type = document.querySelector('[name="attributes.Type"]');
    type.onclick = () => { type.setAttribute('aria-expanded','true'); document.querySelector('#options').hidden = false; };
    document.querySelector('#options').onclick = e => {
      type.textContent = e.target.innerText;
      type.setAttribute('aria-expanded','false');
      document.querySelector('#options').hidden = true;
    };
    document.querySelector('[aria-label="Edit Description"]').onclick = () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role','dialog');
      dialog.innerHTML = '<iframe id="se-rte-frame__sidepane" aria-label="Description"></iframe><button type=button>Done</button>';
      document.body.append(dialog);
      const frame = dialog.firstChild;
      frame.contentDocument.body.innerHTML = '<div role=textbox aria-label="Description" contenteditable=true></div>';
      let text = '';
      frame.contentDocument.body.addEventListener('focusout', () => { text = frame.contentDocument.body.innerText; }); // som eBay
      dialog.lastChild.onclick = () => {
        dialog.remove();
        const saved = document.createElement('iframe');
        saved.id = 'se-rte-frame__summary';
        document.querySelector('.summary__description').replaceChildren(saved);
        saved.contentDocument.body.innerText = text;
      };
    };
  });
  await page.evaluate(require('../www/publishers').script('ebay', { productType: 'LED-strip', title: 'Twinkly Line LED', searchQuery: 'Twinkly Line', priceForeign: 29, description: 'LED light strip', images: [], compactGuide: true }));
  await page.waitForFunction(() => !window.__saRunning && scrollY > 700, null, {timeout: 9500});
  assert.equal(await page.inputValue('[name=price]'), '40.00');
  assert.equal(await page.innerText('[name="attributes.Type"]'), 'LED strip');
  assert.equal(await page.evaluate(() => window.__saState.done.desc), true);
  await page.locator('#__sa_banner button').click();
  await page.waitForFunction(() => scrollY > 1800, null, {timeout: 2500});
  assert.equal(await page.evaluate(() => !!window.sent), false);
});

test('eBay condition step waits for a chosen condition and never guesses one', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/sl/prelist/identify', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<fieldset><legend>Select the condition of your item</legend>' + ['New', 'Open box', 'Used'].map(c =>
      `<label><input type="radio" name="condition">${c}</label>`).join('') + '</fieldset><button type="button">Continue to listing</button>' }));
  for (const [condition, checked, clicks] of [['', 0, 0], ['Brugt, god stand', 1, 1]]) {
    await page.goto(url() + '/sl/prelist/identify');
    // Som på eBay: det første tryk bliver overhørt, det næste fører videre.
    await page.evaluate(() => { window.clicks = -1; document.querySelector('button').onclick = () => { if (++window.clicks) history.pushState({}, '', '/sl/list'); }; });
    await page.evaluate(require('../www/publishers').script('ebay', { title: 'Hub', condition }));
    await page.waitForFunction(() => window.__saRunning === false, null, { timeout: 30000 });
    assert.equal(await page.locator('input:checked').count(), checked);
    assert.equal(await page.evaluate(() => window.clicks), clicks || -1);
  }
});

for (const english of [false, true]) test('Facebook A36 ' + (english ? 'EN' : 'DA') + ' chooses category, condition and saves two individual photo previews without publishing', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<input type=file><div data-type=container id=composer>' +
    '<div>Kategori</div><div><div data-action-id id=category><span>Vælg</span></div></div>' +
    '<div>Stand</div><div><div data-action-id id=condition><span>Vælg</span></div></div>' +
    '<input aria-label="Hvad sælger du?"><input aria-label="Pris (kr.)"><textarea aria-label="Beskrivelse"></textarea>' +
    '<div data-action-id id=add><span>Tilføj billeder</span></div>' +
    '<button onclick="window.submitted=true">Offentliggør</button></div><div id=dialog></div>' }));
  await page.goto('https://www.facebook.com/marketplace/selling/item/');
  await page.evaluate(() => {
    const form = document.getElementById('composer');
    const overlay = document.getElementById('dialog');
    const file = document.querySelector('input[type=file]');
    const show = (name, action) => {
      overlay.innerHTML = '<div data-action-id><span>' + name + '</span></div>';
      overlay.firstChild.onclick = () => { overlay.innerHTML = ''; action(); };
    };
    for (const [id, label] of [['category', 'Elektronik og computere'], ['condition', 'Brugt – god']]) {
      const el = document.getElementById(id);
      el.onclick = () => {
        show(label, () => { el.textContent = label; history.replaceState({}, '', '/marketplace/selling/item/'); });
        if (id === 'category') { history.replaceState({}, '', '/'); overlay.prepend('Skift kategori'); }
      };
    }
    document.getElementById('add').onclick = () => show('Overfør billede', () => { file.accept = 'image/*'; file.value = ''; });
    window.sent = [];
    file.onchange = () => {
      window.sent.push([file.files.length, file.files[0].name]);
      history.replaceState({}, '', '/');
      form.remove();
      overlay.innerHTML = '<img width=120><div role=button>Gem</div>';
      const photo = overlay.firstChild;
      photo.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==#' + window.sent.length;
      overlay.lastChild.onclick = () => {
        history.replaceState({}, '', '/marketplace/selling/item/');
        form.append(photo); overlay.innerHTML = ''; document.body.append(form);
      };
    };
  });
  if (english) await page.evaluate(() => {
    const translations = { 'Kategori':'Category', 'Stand':'Condition', 'Vælg':'Select', 'Skift kategori':'Change Category',
      'Tilføj billeder':'Add photos', 'Overfør billede':'Upload photo', 'Gem':'Save', 'Brugt – god':'Used - Good',
      'Elektronik og computere':'Electronics & computers', 'Hvad sælger du?':'What are you selling?', 'Pris (kr.)':'Price (kr.)', 'Beskrivelse':'Description' };
    const translate = () => {
      for (const e of document.querySelectorAll('div,span,input,textarea')) {
        if (translations[e.ariaLabel]) e.ariaLabel = translations[e.ariaLabel];
        for (const node of e.childNodes) if (node.nodeType === 3 && translations[node.nodeValue]) node.nodeValue = translations[node.nodeValue];
      }
    };
    translate();
    new MutationObserver(translate).observe(document.body, { childList: true, subtree: true });
  });
  await page.evaluate(en => {
    const label = document.createElement('div');
    label.innerHTML = en ? '<div role="switch" aria-checked="false" aria-label="Offer shipping" id="offer">Offer shipping</div>' :
      '<label><input type="checkbox" id="offer">Tilbyder forsendelse</label>';
    if (en) {
      const el = label.firstChild;
      el.style.position = 'relative';
      el.innerHTML = '<div>Offer shipping</div><div style="width:32px;height:21px"></div><div style="width:22px;height:21px;margin-top:-21px"></div>';
      el.onclick = () => setTimeout(() => {
        el.lastChild.style.marginLeft = el.lastChild.offsetLeft ? '0px' : '10px';
      }, 50);
    }
    label.insertAdjacentHTML('beforeend', '<label><input type="checkbox" id="unrelated">Gratis forsendelse</label>');
    document.getElementById('composer').append(label);
  }, english);
  const script = require('../www/publishers').script('facebook', {
    title: 'SmartThings Hub', productType: 'hub', itemType: 'electronics', price: 190, condition: 'Brugt, god stand',
    description: 'En hub til hjemmet.', images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='],
  });
  await page.evaluate(script);
  await page.waitForFunction(() => window.__saRunning === false, null, {timeout: 11000});
  assert.deepEqual(await page.evaluate(() => [window.sent, !!window.submitted, window.__saState.done.img, document.images.length]),
    [[[1,'vare-1.jpg'],[1,'vare-2.jpg']], false, true, 2]);
  assert.equal(await page.innerText('#category'), english ? 'Electronics & computers' : 'Elektronik og computere');
  assert.equal(await page.innerText('#condition'), english ? 'Used - Good' : 'Brugt – god');
  assert.equal(await page.inputValue('input[aria-label^="Pri"]'), '190');
  const offered = () => page.evaluate(() => {
    const el = document.getElementById('offer');
    return el.checked || el.lastChild?.offsetLeft === 10;
  });
  await page.waitForFunction(() => window.__saState.done.offerShipping, null, { timeout: 2500 });
  assert.equal(await offered(), true);
  assert.equal(await page.isChecked('#unrelated'), false);
  await page.locator('#__sa_banner b').click();
  await page.click('#offer');
  await page.evaluate(() => document.body.append(document.createElement('input')));
  await page.waitForTimeout(650);
  assert.equal(await page.locator('#__sa_banner').count(), 0);
  assert.equal(await offered(), false);
});

test('Facebook mobile item form uses the Danish fields only on creation, never publishes or touches location', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  const data = { title: 'SmartThings Hub', price: 190, description: 'En hub til hjemmet.',
    itemType: 'electronics', images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] };
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    '<input type=file style="display:none"><div role=button>Offentliggør</div>' +
    '<input type=text aria-label="Hvad sælger du?"><input type=text aria-label="Pris (kr.)">' +
    '<input type=text value="Lokation"><textarea aria-label="Beskrivelse"></textarea>' +
    '<div class="photo-preview"></div><button>Offentliggør</button>' }));
  const script = require('../www/publishers').script('facebook', data);
  for (const path of ['selling/item/42', 'selling/item/']) {
    await page.goto('https://www.facebook.com/marketplace/' + path);
    await page.evaluate(() => {
      window.sent = [];
      window.clicks = 0;
      document.addEventListener('click', () => window.clicks++);
      document.querySelector('input[type=file]').onchange = e => {
        window.sent.push(...Array.from(e.target.files, f => f.name));
        for (const f of e.target.files) {
          const img = document.createElement('img');
          img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
          document.querySelector('.photo-preview').append(img);
        }
      };
    });
    await page.evaluate(script);
    await page.waitForFunction(() => !window.__saRunning, null, {timeout: 6000});
    const active = path.endsWith('/');
    assert.equal(await page.inputValue('[aria-label="Hvad sælger du?"]'), active ? data.title : '');
    assert.equal(await page.inputValue('[aria-label="Pris (kr.)"]'), active ? '190' : '');
    assert.equal(await page.inputValue('textarea'), active ? data.description : '');
    assert.equal(await page.inputValue('[value="Lokation"]'), 'Lokation');
    assert.deepEqual(await page.evaluate(() => window.sent), active ? ['vare-1.jpg','vare-2.jpg'] : []);
    assert.equal(await page.evaluate(() => window.clicks), 0);
  }
});

for (const [site, path, currency, amount] of [
  ['facebook', '/marketplace/create/item', 'DKK', 250],
  ['gul', '/annonce/opret', 'DKK', 250], ['dba', '/recommerce/create', 'DKK', 250],
  ['ebay', '/sl/list', 'USD', 35], ['tradera', '/selling/new', 'SEK', 370],
]) test(site + ' selects details and two photos, advances to review only and respects edits', async t => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  t.after(() => page.close());
  const data = { productType: 'Kontorstol', title: 'Min stol', description: 'En brugt stol', price: 250,
    priceSek: 370, priceForeign: 35, brand: 'Møbel', model: 'K-42', size: 'L', condition: 'Brugt, god stand',
    images: ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg=='] };
  const tradera = site === 'tradera';
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    (site === 'gul' ? '<dialog open id="cookies">Cookie-samtykke<button type=button>Accepter</button></dialog>' +
      '<dialog open id="tip">Tips til din annonce<button type=button onclick="this.parentNode.remove()">Luk</button></dialog>' : '') +
    '<form><input type=file multiple><div class="photo-preview"></div>' +
    '<select required name="mainCategory"><option value="">Vælg</option><option>Møbler</option></select>' +
    '<select required name="subCategory"><option value="">Vælg</option><option>Tilbehør</option><option>Kontorstole</option></select>' +
    '<select name="condition"><option>Ny</option><option>Brugt</option></select><input name="brand"><input name="model">' +
    '<select name="size"><option>M</option><option>L</option></select>' +
    (tradera ? '<input id="shortDescription"><div contenteditable="true" id="tip-tap-editor"></div>' :
      '<input name="title" id="title"><textarea id="description"></textarea>') +
    '<label>' + currency + '<input type=number id="' + (tradera ? 'openingBid' : 'price') + '"></label>' +
    '<input aria-label="Postnummer" required><button type="button" id="review">Forhåndsvis annonce</button>' +
    '<button type="button" id="pay">Betal</button><button type="submit">Udgiv</button></form>' }));
  await page.goto((site === 'facebook' ? 'https://www.facebook.com' : url()) + path);
  await page.evaluate(() => {
    const timer = window.setTimeout;
    window.setTimeout = (cb, ms) => timer(cb, Math.min(ms, 20));
    window.clicks = [];
    window.uploads = 0;
    document.addEventListener('click', e => {
      if (e.target.matches('button')) window.clicks.push(e.target.innerText);
    });
    document.querySelector('form').onsubmit = e => e.preventDefault();
    document.querySelector('input[type=file]').onchange = e => {
      window.uploads++;
      for (const file of e.target.files) {
        const img = document.createElement('img');
        img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
        document.querySelector('.photo-preview').append(img);
      }
    };
  });
  const script = require('../www/publishers').script(site, data);
  await page.evaluate(script);
  if (site === 'gul') {
    assert.deepEqual(await page.evaluate(() => [window.clicks, window.uploads]), [[], 0]);
    await page.evaluate(() => document.getElementById('cookies').remove());
  }
  await page.waitForFunction(() => window.__saState?.done?.price && !window.__saRunning, null, { timeout: 5000 });
  const tip = site === 'gul' ? ['Luk'] : [];
  assert.deepEqual(await page.evaluate(() => window.clicks), tip);
  assert.match(await page.innerText('#__sa_banner'), /Postnummer/);
  assert.deepEqual(await page.locator('select').evaluateAll(els => els.map(el => el.value)), ['Møbler', 'Kontorstole', 'Brugt', 'L']);
  assert.equal(await page.inputValue('[type=number]'), String(amount));
  assert.equal(await page.inputValue('[name=brand]'), data.brand);
  assert.equal(await page.inputValue('[name=model]'), data.model);
  await page.fill('[aria-label=Postnummer]', '6000');
  await page.waitForFunction(() => window.__saState.done.review, null, { timeout: 2000 })
    .catch(async () => assert.fail(await page.innerText('#__sa_banner')));
  const field = page.locator('#title,#shortDescription');
  assert.equal(await field.inputValue(), data.title);
  await field.fill('Mit eget valg');
  await page.evaluate(script);
  await page.waitForFunction(() => !window.__saRunning);
  assert.equal(await field.inputValue(), 'Mit eget valg');
  assert.deepEqual(await page.evaluate(() => [window.clicks, window.uploads]), [[...tip, 'Forhåndsvis annonce'], 1]);
});

test('low confidence OCR automatically checks a possible zero and preserves disagreement', async t => {
  const page = await session(t, { ident: { ...words.laptop, model: 'AOB128' }, ocr: [asLabels('Model: AOB128')] });
  await page.locator('#file-camera').setInputFiles(await photo('label', { width: 1024, height: 768 }));
  await page.locator('.shot').waitFor();
  await page.evaluate(() => {
    const read = window.__LOCALAI_MOCK.ocr;
    window.__LOCALAI_MOCK.ocr = async payload => {
      const result = await read(payload);
      result.images[0].lines = [{ text: window.flow.reads.length === 1 ? 'Model: AOB128' : 'Model: A0B128', conf: 0.84 }];
      return result;
    };
  });
  assert.equal(await run(page), true);
  assert.deepEqual(await page.evaluate(() => window.flow.reads.map(r => r[0].w)), [1024, 2048]);
  assert.match(await page.innerText('body'), /AOB128.*A0B128/);
});

test('explicit OCR retry enlarges a barely readable label once and preserves the original', async t => {
  const page = await session(t, { ident: words.laptop, minHeight: 1400, ocr: [laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('label', { width: 1250, height: 850 }));
  await page.locator('.shot').waitFor();
  await page.evaluate(() => {
    const read = window.__LOCALAI_MOCK.ocr;
    window.__LOCALAI_MOCK.ocr = async payload => {
      const response = await read(payload);
      if (!response.images[0].lines.length) response.images[0].lines = [{ text: 'Nort', conf: 0.8 }];
      return response;
    };
  });
  assert.equal(await run(page), true);
  const original = await page.evaluate(() => state.photos[0].ocrUrl);
  await page.locator('#btn-reanalyze').click();
  await page.locator('#btn-confirm').waitFor();
  await openDetails(page);
  await page.locator('#btn-reanalyze').click();
  await page.locator('#btn-confirm').waitFor();
  assert.deepEqual(await page.evaluate(() => window.flow.reads), [[{ w: 1250, h: 850 }], [{ w: 2500, h: 1700 }]]);
  assert.ok(await page.evaluate(() => state.pendingIdent.ocr.lineCount > 1));
  assert.ok(await page.evaluate(src => state.photos[0].ocrUrl === src, original));
});

test('OCR only retries failed or changed images and preserves the photo index', async t => {
  const page = await session(t, { ident: words.laptop });
  const result = await page.evaluate(async () => {
    await draftReady;
    const calls = [];
    window.__LOCALAI_MOCK.ocr = async ({ images }) => {
      calls.push(images);
      return { images: images.map(src => src === 'label' && calls.length === 1 ?
        { error: 'unreadable', lines: [] } : { lines: [{ text: src }] }) };
    };
    state.photos = [{ dataUrl: 'overview' }, { dataUrl: 'label' }];
    const first = await runOcr();
    const second = await runOcr();
    state.photos.reverse();
    state.photos[1].ocrUrl = 'new';
    const third = await runOcr();
    await runOcr();
    return { calls, incomplete: first.incomplete, complete: !second.incomplete, lines: third.lines.map(l => [l.img, l.text]) };
  });
  assert.deepEqual(result, { calls: [['overview', 'label'], ['label'], ['new']], incomplete: true,
    complete: true, lines: [[0, 'label'], [1, 'new']] });
});

test('confirm: add photo and re-analyze preserves manual edits, stand and notes', async t => {
  if (baseline) return;
  const page = await session(t, { ident: { ...words.laptop, model: 'N14-80' }, ocr: [[], laptopLines] });
  await page.locator('#file-camera').setInputFiles(await photo('overview'));
  await page.locator('.shot').waitFor();
  assert.equal(await run(page), true);
  // Ret mærke, farve, stand og noter før nærfoto tilføjes og analysen køres igen.
  await page.locator('#c-brand').fill('Lenovo');
  await page.locator('#c-colour').fill('Antracit');
  await page.locator('#c-stand').getByRole('button', { name: 'Som ny' }).click();
  await page.locator('#c-notes').fill('Original kasse medfølger.');
  await page.locator('#file-gallery').setInputFiles(await photo('label', { label: 'MODEL N14-82' }));
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  await page.evaluate(lines => {
    // The bridge receives only the new close-up, not the cached overview.
    const read = window.__LOCALAI_MOCK.ocr;
    window.__LOCALAI_MOCK.ocr = async payload => {
      const response = await read(payload);
      response.images.at(-1).lines = lines;
      return response;
    };
    const generate = window.__LOCALAI_MOCK.generate;
    window.__LOCALAI_MOCK.generate = (payload) => {
      window.__LOCALAI_MOCK.generate = generate;
      throw new Error('Temporary model error');
    };
  }, laptopLines);
  await page.locator('#btn-reanalyze').click();
  await page.getByRole('button', { name: 'Prøv igen', exact: true }).click();
  await page.locator('#btn-confirm').waitFor({ timeout: 10000 });
  assert.equal(await page.inputValue('#c-brand'), 'Lenovo');
  assert.equal(await page.inputValue('#c-colour'), 'Antracit');
  assert.equal(await page.locator('#c-stand [aria-pressed=true]').innerText(), 'Som ny');
  assert.equal(await page.inputValue('#c-notes'), 'Original kasse medfølger.');
  assert.equal(await page.inputValue('#c-model'), 'N14-82');
  await page.locator('#btn-confirm').click();
  const draft = await listing(page);
  assert.match(draft.title, /Lenovo N14-82/);
  assert.deepEqual(draft.reads.map(batch => batch.length), [1, 1]);
  assert.match(draft.desc, /Original kasse medfølger/);
  assert.match(draft.desc, /Farve på billederne: Antracit/);
  assert.match(draft.desc, /Stand: Som ny/);
  assert.match(await page.locator('#price-source').innerText(), /eBay/);
});

test('confirm: conflicting OCR values offer one-tap choices and noprice guide leads forward', async t => {
  if (baseline) return;
  const page = await session(t, {
    ident: { ...words.laptop, model: 'N14-82' },
    ocr: [asLabels('Model: N14-82', 'Storage: 256 GB'), asLabels('Model: N14-84', 'Storage: 512 GB')],
    ebay: '<html></html>',
  });
  await page.locator('#file-gallery').setInputFiles([await photo('p1'), await photo('p2')]);
  await page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  assert.equal(await run(page), true);
  await page.locator('#model-warn .choice-chip', { hasText: 'N14-82' }).click();
  assert.equal(await page.inputValue('#c-model'), 'N14-82');
  await page.locator('.choice-chip', { hasText: '512 GB' }).click();
  assert.equal(await page.inputValue('#c-storage'), '512 GB');
  await page.locator('#btn-confirm').click();
  await page.locator('#noprice-guide').waitFor();
  assert.match(await page.locator('#panel-price-warn').innerText(), /Skriv en pris/);
  await page.locator('#btn-focus-price').click();
  await page.locator('#price-input').fill('1200');
  assert.equal(await page.locator('#panel-price-warn').isVisible(), false);
});

test('quick vision reads a photo locally and asks for review without a large model', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => {
    local.status.downloaded = false;
    localAi().labelPhoto = async () => ({ labels: ['Vehicle', 'Bicycle', 'Product', 'Wheel'] });
  });
  await page.locator('#file-camera').setInputFiles(await photo('quick'));
  await approve(page);
  await page.locator('#btn-confirm').waitFor({ timeout: 5000 });
  assert.match(await page.inputValue('#c-name'), /cykel/i);
  assert.equal(await page.evaluate(() => window.flow.calls.length), 0);
});

test('quick vision does not guess when labels disagree', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => {
    local.status.downloaded = false;
    localAi().labelPhoto = async () => ({ labels: ['Bicycle', 'Chair'] });
  });
  await page.locator('#file-gallery').setInputFiles(await photo('unclear'));
  await approve(page);
  assert.match(await page.locator('#clip-question').innerText(), /cykel og stol/);
  await page.locator('#clip-skip').click();
  await page.locator('#manual-item').waitFor({ timeout: 5000 });
  assert.equal(await page.inputValue('#manual-item'), '');
});

test('auto mode prefers downloaded model over bag label and stops for review', async t => {
  const page = await session(t, { settings: { quickVision: true }, answer: 'Item: knife block' });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => { localAi().labelPhoto = async () => ({ labels: ['Bag'] }); });
  await page.locator('#file-camera').setInputFiles(await photo('block'));
  await approve(page);
  await page.locator('#btn-confirm').waitFor({ timeout: 5000 });
  assert.match(await page.inputValue('#c-name'), /knivblok/i);
  assert.equal(await page.evaluate(() => window.flow.calls.length), 1);
});

test('generic bag label does not override a product code', async t => {
  const page = await session(t, { settings: { quickVision: true }, ocr: [asLabels('Model: 1EAPG-500')] });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => {
    local.status.downloaded = false;
    localAi().labelPhoto = async () => ({ labels: ['Bag'] });
  });
  await page.locator('#file-camera').setInputFiles(await photo('ambiguous'));
  await approve(page);
  await page.locator('#manual-item').waitFor({ timeout: 5000 });
  assert.equal(await page.inputValue('#manual-item'), '');
});

test('an uncertain photo can be reframed and rescanned without changing the listing photo', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => {
    local.status.downloaded = false;
    localAi().labelPhoto = async () => ({ labels: window.flow.reads.length === 1 ? ['Bicycle', 'Chair'] : ['knife block'] });
  });
  await page.locator('#file-camera').setInputFiles(await photo('unclear', { width: 900, height: 1300 }));
  await approve(page);
  await page.locator('#clip-item').click({ timeout: 5000 });
  await page.locator('#cancel-selection').click();
  assert.equal(await page.evaluate(() => window.flow.reads.length), 1);
  await approve(page); // spørger kun én gang om samme foto
  await page.locator('#frame-item').click();
  const original = await page.evaluate(() => state.photos[0].dataUrl);
  const handle = await page.locator('[data-side="rb"]').boundingBox();
  await page.mouse.move(handle.x + 20, handle.y + 20);
  await page.mouse.down();
  await page.mouse.move(handle.x - 26, handle.y - 36, { steps: 4 });
  await page.mouse.up();
  await page.locator('#scan-selection').click();
  await page.locator('#btn-confirm').waitFor({ timeout: 5000 });
  await openDetails(page);
  assert.match(await page.inputValue('#c-name'), /knivblok/i);
  assert.equal(await page.locator('#frame-item').isVisible(), false);
  await page.getByRole('button', { name: 'knivsæt', exact: true }).click({ timeout: 3000 });
  assert.equal(await page.inputValue('#c-name'), 'knivsæt');
  assert.match((await searches(page))[0], /knife set/);
  assert.equal(await page.evaluate(() => state.photos[0].dataUrl), original);
  const [first, second] = await page.evaluate(() => window.flow.reads);
  assert.ok(second[0].w < first[0].w * .6 && second[0].h < first[0].h * .6);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test('an uncertain Google answer offers related items without preselecting a product', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  await page.waitForFunction(() => local.status);
  await page.evaluate(async () => {
    localAi().labelPhoto = async () => ({ labels: [] });
    account.request = async () => ({ available: true, labels: ['kitchen utensil'], entities: ['Kitchen', 'Japanese kitchen knife'] });
    state.photos = [{ dataUrl: 'fixture', thumb: '' }];
    state.stepSet = 'localSee';
    try { await quickIdentification('fixture', null, true); } catch (e) { fail(e); }
  });
  assert.equal(await page.inputValue('#manual-item'), '');
  await page.getByRole('button', { name: 'knivblok', exact: true }).click({ timeout: 3000 });
  assert.equal(await page.inputValue('#c-name'), 'knivblok');
  assert.match((await searches(page))[0], /knife block/);
});

test('photos wait for approval, the same photo never costs two lookups, and the step survives a restart', async t => {
  const page = await session(t, {});
  await page.waitForFunction(() => local.status);
  const relay = `
    relayReady = true;
    localAi().labelPhoto = async () => ({ labels: [] });
    window.lookups = [];
    const find = VisionLookup.find;
    VisionLookup.find = photo => find(photo, async request => { lookups.push(request.image.length); return { available: true, labels: ['nike running shoes'], used: 719 }; });
    lookupPhoto = photo => VisionLookup.find(photo);
    render();`;
  await page.evaluate(relay);
  await page.click('#intro-search');
  assert.doesNotMatch(await page.innerText('body'), /cloudflare|900 opslag|google vision/i);
  await page.locator('#file-camera').setInputFiles(await photo('first'));
  await page.locator('#finish-photos').waitFor();
  await page.locator('#file-gallery').setInputFiles([await photo('side', { width: 1200 }), await photo('label', { width: 1000 })]);
  await page.locator('.collection .shot').nth(2).waitFor();
  assert.match(await page.innerText('.photo-count'), /Er billederne gode\?\s*3 af 8/);
  await page.waitForTimeout(5200); // der er ingen nedtælling mere
  assert.deepEqual(await page.evaluate(() => [screen, lookups.length, flow.exports.length]), ['home', 0, 0]);
  await approve(page);
  await page.locator('#btn-confirm').waitFor();
  assert.match(await page.innerText('#confirm-summary'), /sneakers/i);
  await page.locator('#c-size').getByRole('button', { name: '39', exact: true }).click();
  await page.locator('#c-gender').getByRole('button', { name: 'Dame' }).click();
  assert.match(await page.innerText('#confirm-name'), /str\. 39/);

  await page.reload(); // Android lukkede appen
  await page.locator('#btn-confirm').waitFor();
  assert.match(await page.innerText('#confirm-name'), /str\. 39/);
  assert.equal(await page.locator('#c-gender [aria-pressed=true]').innerText(), 'Dame');
  await page.waitForFunction(() => local.status);
  await page.evaluate(relay);
  await page.evaluate(() => reanalyzeFromConfirm(true));
  await page.locator('#btn-confirm').waitFor();
  assert.equal(await page.evaluate(() => lookups.length), 0);
  assert.equal(await page.locator('#c-size [aria-pressed=true]').innerText(), '39');
});

test('Vision usage warns at 720, stops at 900 or when the relay says stop, and then the phone takes over', async t => {
  const page = await session(t, { settings: { visionConsent: true } });
  await page.waitForFunction(() => local.status);
  const result = await page.evaluate(async () => {
    relayReady = true;
    const seen = [];
    const ask = (n, used) => VisionLookup.find({ dataUrl: 'foto ' + n }, async () => ({ available: true, labels: [], used }));
    await ask(1, 719); seen.push(VisionLookup.usage());
    await ask(2, 720); seen.push(VisionLookup.usage(), visionNotice().innerText);
    await ask(3, 900); seen.push(VisionLookup.usage().stopped);
    LS.set('sr.vision-usage', null);
    await VisionLookup.find({ dataUrl: 'foto 4' }, async () => { throw Object.assign(new Error('x'), { code: '429' }); }).catch(() => {});
    seen.push(VisionLookup.usage().stopped, visionNotice().innerText);
    return seen;
  });
  assert.deepEqual(result.slice(0, 2).map(u => [u.warn, u.stopped]), [[false, false], [true, false]]);
  assert.match(result[2], /180 billedsøgninger tilbage/);
  assert.deepEqual([result[3], result[4]], [true, true]);
  assert.match(result[5], /genkendes på telefonen/);
  await page.evaluate(() => { window.asked = 0; lookupPhoto = async () => { window.asked++; }; localAi().labelPhoto = async () => ({ labels: ['dress'] }); local.status.downloaded = false; render(); });
  await page.locator('#file-camera').setInputFiles(await photo('dress'));
  await approve(page);
  await page.locator('#btn-confirm').waitFor();
  assert.match(await page.innerText('#confirm-name'), /kjole/i);
  assert.equal(await page.evaluate(() => window.asked), 0);
});

test('approved photos go through price and copy but no marketplace opens by itself', async t => {
  const page = await session(t, {});
  await page.waitForFunction(() => local.status);
  await page.evaluate(words => {
    relayReady = true;
    localAi().labelPhoto = async () => ({ labels: [] });
    LS.set('sr.market.dba', true);
    window.flow.scans = 0;
    quickIdentification = async (image, ocr, web) => {
      if (!web) throw Error('missing consent');
      window.flow.scans++;
      return { ...normalizeIdent(words.shoes, 'Running shoes'), webMatch: true };
    };
    research = async () => ({ comps: [120,140,160].map((pris,i) => ({
      pris, stand: 'brugt', valuta: 'DKK', match: 'similar', titel: 'Løbesko ' + i, kilde: 'DBA', type: 'udbudt',
    })) });
    render();
  }, words);
  await page.locator('#intro-search').click({ timeout: 3000 });
  await page.locator('#file-gallery').setInputFiles([await photo('front'), await photo('side'), await photo('label')]);
  await page.locator('.collection .shot').nth(2).waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Brug billede 2 som hovedfoto' }).click();
  await approve(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => [flow.scans, state.result.priceDkk > 0, flow.exports.length]), [1, true, 0]);
  await page.locator('#btn-publish-all').click();
  await page.waitForFunction(() => window.flow.exports.length === 1, null, {timeout: 3000});
  assert.equal(await page.locator('#parcel-dialog').count(), 0);
  assert.equal(await page.evaluate(() => state.result.parcelChoices.dba), 'Ekstra lille');
  assert.equal(await page.evaluate(() => publishData('dba').images.length), 3);
  await page.evaluate(() => render());
  assert.equal(await page.evaluate(() => flow.exports.length), 1);
});

test('LED starter kit uses the two labels and excludes unrelated lights and extensions', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  const result = await page.evaluate(async () => {
    account.request = async () => ({ available: true, labels: ['Twinkly'], entities: ['Twinkly Line Kit Adhesive Magnetic LED Light Strip'] });
    const lines = [['LED STRIP', 'line', 'STARTERKIT', 'APP CONTROLLED'], ['Www.twinkly', '1.5 m/5 ft', 'Wi-Fi + Bluetooth®']]
      .flatMap((rows, img) => rows.map(text => ({ img, text, conf: text === 'STARTERKIT' ? 0.68 : 0.8 })));
    const id = await quickIdentification('fixture', { lines, fullSize: [true, true], imageCount: 2 }, true);
    const match = Market.makeMatcher(id, 'en');
    return [id.searchQuery, danishTitle(id), ...['Twinkly Line Starter Kit 1.5m', 'Twinkly Line Extension Kit', 'Twinkly Strings Starter Kit'].map(match)];
  });
  assert.deepEqual(result, ['Twinkly Line', 'Twinkly Line LED-strip 1,5 m startpakke', true, false, false]);
});

test('Vision waits for both label photos before pricing a product, never a generic box', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  const result = await page.evaluate(async () => {
    const identify = async (label, photos) => {
      account.request = async () => ({ available: true, labels: [label], entities: [] });
      const lines = photos.flatMap((rows, img) => rows.map(text => ({ img, text, conf: 0.81 })));
      const ocr = Promise.resolve({ lines, fullSize: photos.map(() => true), imageCount: photos.length });
      try {
        const id = await quickIdentification('fixture', ocr, true);
        return [id.webMatch, id.searchQuery, id.searchQueryDa, id.model, danishDrafts(id, {}).dba];
      } catch (e) { if (e.kind === 'manual') return 'manual'; throw e; }
    };
    const shots = [['Hub', 'SmartThings'], ['SmartThings Hub. It connects wirelessly with a wide']];
    return [
      await identify('cobalt blue', shots), await identify('box', [[],shots[1]]),
      await identify('box', [['Works with SmartThings Hub']]), await identify('chair', shots),
      await identify('blue sweater', [['TOMMY HILFIGER'], ['Size: M']]),
    ];
  });
  for (const row of result.slice(0, 2)) {
    assert.deepEqual(row.slice(0, 4), [true, 'SmartThings hub', 'SmartThings hub', '']);
    assert.match(row[4].beskrivelse, /forbinder kompatible enheder/);
    assert.doesNotMatch(row[4].beskrivelse, /kasse|stand|Samsung|blå/i);
  }
  assert.deepEqual(result.slice(2, 4), ['manual','manual']);
  assert.equal(result[4][1], 'Tommy Hilfiger sweater');
  assert.match(result[4][4].beskrivelse, /Tommy Hilfiger i størrelse M\. Farven er blå/);
});

test('an unsure image search hands the photo to the phone model with the hints, a sure one does not', async t => {
  const page = await session(t, { settings: { visionConsent: true, quickVision: true },
    ident: { product: 'wooden monkey figurines', product_da: 'træfigurer af aber', product_type_da: 'træfigurer', item_type: 'decor', brand: '', model: '' } });
  await page.waitForFunction(() => local.status);
  await page.evaluate(() => { relayReady = true; localAi().labelPhoto = async () => ({ labels: [] }); render(); });
  await page.locator('#file-gallery').setInputFiles(await photo('abe'));
  await page.locator('.collection .shot').waitFor();
  const attempt = web => page.evaluate(async web => {
    flow.calls = [];
    document.querySelector('#toast').textContent = '';
    lookupPhoto = async () => { if (web.code) throw Object.assign(new Error('x'), { code: web.code }); return { available: true, ...web }; };
    await runPipeline({ web: true });
    return { screen, vare: state.pendingIdent?.vare, prompts: flow.calls.map(c => c.prompt), toast: document.querySelector('#toast').textContent, error: state.error?.message };
  }, web);
  const unsure = await attempt({ labels: ['chainsaw carving'], entities: [], hints: ['Figurine', 'Wood carving'] });
  assert.deepEqual([unsure.screen, unsure.vare, unsure.prompts.length], ['confirm', 'træfigurer af aber', 1]);
  assert.match(unsure.prompts[0], /often wrong[\s\S]*chainsaw carving; Figurine; Wood carving/);
  const sure = await attempt({ labels: ['external hard drive'], entities: ['External hard drive'] });
  assert.deepEqual([sure.screen, sure.vare, sure.prompts.length], ['confirm', 'ekstern harddisk', 0]);
  const denied = await attempt({ code: '403' });
  assert.deepEqual([denied.screen, denied.vare], ['confirm', 'træfigurer af aber']);
  assert.match(denied.toast, /adgang til billedsøgning skal fornyes/);
  assert.doesNotMatch(denied.prompts[0], /reverse image search/);
  await page.evaluate(() => { localAi().generate = async () => { throw new Error('nede'); }; });
  const broken = await attempt({ labels: ['chainsaw carving'], entities: [] });
  assert.deepEqual([broken.screen, /Google fandt ingen entydig/.test(broken.error)], ['error', true]);
});

test('Web Detection identifies a drive before local bag guesses and sends only one photo', async t => {
  const page = await session(t, { settings: { quickVision: true } });
  const result = await page.evaluate(async () => {
    const calls = [];
    localAi().labelPhoto = async () => { throw Error('local guess must not run'); };
    account.request = async (path, data) => {
      calls.push([path, data]);
      return { available: true, labels: ['external hard drive'] };
    };
    const ident = await quickIdentification('fixture', null, true);
    return [ident.itemType, ident.vare, calls];
  });
  assert.deepEqual(result, ['electronics', 'ekstern harddisk', [['/v1/listings/web-labels', { image: 'fixture', consent: true }]]]);
});

test('Test update asks before downloading, supports later and distinguishes failure', async t => {
  const page = await session(t, {});
  await page.evaluate(async () => {
    window.installs = [];
    window.updater = {
      checkRelease: async () => ({ available: true, version: 'test', code: 123 }),
      installRelease: async item => window.installs.push(item.code),
    };
    await runUpdate(null, updater);
  });
  await page.getByText('Ny version tilgængelig').waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Senere' }).click();
  await page.locator('#release-dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => installs), []);
  await page.evaluate(() => runUpdate(null, updater));
  await page.getByRole('button', { name: 'Opdater nu' }).click();
  await page.locator('#release-dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => installs), [123]);

  await page.evaluate(async () => {
    await runUpdate(document.createElement('button'), { checkRelease: async () => ({ available: false }) });
  });
  assert.match(await page.innerText('#toast'), /nyeste version/);
  await page.evaluate(() => runUpdate(document.createElement('button'), { checkRelease: async () => { throw Error(); } }));
  assert.match(await page.innerText('#toast'), /Kunne ikke/);
});

test('two price groups ask the seller, asking prices are cut 10 %, defect items get no price', async t => {
  const page = await session(t, { ident: words.shoes, ocr: [[]] });
  await page.locator('#file-camera').setInputFiles(await photo('groups'));
  await page.locator('.shot').waitFor();
  await page.evaluate(() => {
    research = async ident => ({ comps: [100, 110, 120, 600, 650, 700].map((pris, i) => ({
      pris, stand: 'brugt', valuta: 'DKK', match: ident.model ? 'model' : 'similar', titel: 'Løbesko ' + i, kilde: 'DBA', type: 'udbudt', id: 'g' + i, url: 'https://www.dba.dk/recommerce/forsale/item/' + i,
    })) });
  });
  await run(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#noprice-guide').waitFor();
  assert.match(await page.innerText('#noprice-guide'), /To forskellige prisniveauer/);
  assert.equal(await page.inputValue('#price-input'), '');
  await page.locator('[data-group=high]').click();
  assert.equal(await page.inputValue('#price-input'), '590'); // 650 minus 10 %
  await page.evaluate(() => { setStand(state.result, 'Defekt eller til reservedele'); render(); });
  assert.equal(await page.inputValue('#price-input'), '');
  assert.match(await page.innerText('#noprice-guide'), /defekt vare/i);
  await page.evaluate(() => { setStand(state.result, 'Brugt, god stand'); render(); });
  assert.equal(await page.inputValue('#price-input'), '590');
  await page.locator('#btn-refresh-prices').evaluate(el => el.scrollIntoView());
});

test('a known part number without exact matches still gets a price, new goods never pose as used, and RAM facts reach the listings', async t => {
  const page = await session(t, {});
  const r = await page.evaluate(() => {
    const ident = { vare: 'RAM-modul SK hynix HMA81GU6CJR8N-XN', product: 'SK hynix 8GB DDR4 UDIMM', typeDa: 'RAM-modul', itemType: 'electronics', maerke: 'SK hynix', model: 'HMA81GU6CJR8N-XN',
      data: ['8 GB'], details: {}, fieldSource: { model: 'label' }, observedColour: 'grøn', ramFacts: '8 GB DDR4-3200 UDIMM' };
    const comp = (pris, match, stand = 'brugt') => ({ pris, stand, match, valuta: 'DKK', type: 'udbudt', kilde: 'DBA', titel: 'x', id: pris + match });
    const similar = [300, 310, 320, 330].map(p => comp(p, 'similar'));
    const assess = (id, comps) => { const { stats, priceCheck } = assessPrice(id, comps, 'brugt'); return stats ? [stats.n, Math.round(stats.median), stats.similar, stats.onlyNew] : priceCheck; };
    settings.platforms = { ...settings.platforms, dba: true };
    settings.quickVision = true;
    const kettle = { ...ident, typeDa: 'elkedel', vare: 'Bodum elkedel', product: 'kettle', data: [], maerke: 'Bodum', model: '11138' };
    return { ram: assess(ident, [comp(280, 'model'), ...similar]), none: assess(ident, similar), exact: assess(ident, [280, 290, 300].map(p => comp(p, 'model')).concat(similar)),
      other: assess(kettle, similar), used: assess(kettle, [comp(3000, 'model'), comp(5000, 'model', 'ny'), comp(5100, 'model', 'ny')]), onlyNew: assess(kettle, [comp(5000, 'model', 'ny')]),
      title: danishTitle(ident), text: danishDrafts(ident, { stand: '', shipping: 'koeber' }).dba.beskrivelse, en: fixedListing(ident, { notes: '' }, 'en'), renamed: danishDrafts({ ...ident, typeDa: 'vase' }, { stand: '' }).dba.beskrivelse };
  });
  assert.deepEqual([r.ram, r.none, r.exact, r.other], [[5, 279, true, false], [4, 284, true, false], [3, 261, false, false], [4, 284, true, false]]);
  assert.deepEqual([r.used, r.onlyNew], [[1, 2700, false, false], [1, 4500, false, true]]);
  assert.equal(r.title, 'RAM-modul 8 GB DDR4-3200 UDIMM SK hynix HMA81GU6CJR8N-XN');
  assert.match(r.text, /Specifikation: 8 GB DDR4-3200 UDIMM/);
  assert.doesNotMatch(r.text, /grøn/);
  if (r.en) assert.match(r.en.title, /SK hynix HMA81GU6CJR8N-XN 8 GB DDR4-3200 UDIMM RAM module/);
  assert.doesNotMatch(r.renamed, /DDR4/);
});

test('furniture suggests pickup, and pickup reaches the text, the form and the foreign sites', async t => {
  const page = await session(t, { ident: { product: 'Dining table', product_da: 'spisebord', product_type_da: 'spisebord', item_type: 'furniture', brand: '', model: '' }, ocr: [[]] });
  await page.locator('#file-camera').setInputFiles(await photo('table'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#price-input').fill('900');
  assert.match(await page.innerText('#ship-pickup'), /forslag/);
  await page.locator('#btn-publish-all').click();
  assert.match(await page.innerText('#parcel-opinion'), /foreslår Kun afhentning/);
  await page.locator('#parcel-pickup').click();
  await page.waitForFunction(() => window.flow.exports.length >= 1 && !publishing);
  const sent = await page.evaluate(() => [flow.exports[0].script, Object.keys(state.result.listingOpened), state.result.shipping, state.result.uploadChoices.ebay]);
  assert.match(sent[0], /"pickupOnly":true/);
  assert.match(sent[0], /Kun afhentning\./);
  assert.doesNotMatch(sent[0], /Køber betaler fragt/);
  assert.ok(!sent[1].includes('ebay') && !sent[1].includes('tradera'));
  assert.deepEqual(sent.slice(2), ['afhentning', false]);
  await page.locator('#ship-send').click();
  assert.match(await page.inputValue('#l-desc'), /Køber betaler fragt|Buyer pays/);
});

test('login check: green only on the sales form, robot checks stay yellow, one site out leaves the rest usable, once a day', async t => {
  const page = await session(t, {});
  const states = await page.evaluate(() => {
    const at = (key, url, extra) => loginState(key, { url, ...extra });
    return [at('dba', 'https://www.dba.dk/create-item/start'), at('dba', 'https://www.dba.dk/create-item/start', { loginLink: true }),
      at('dba', 'https://www.dba.dk/auth/login'), at('ebay', 'https://signin.ebay.com/ws/x'), at('ebay', 'https://www.ebay.com/splashui/captcha'),
      at('ebay', 'https://www.ebay.com/sl/prelist/suggest'), at('ebay', 'https://www.ebay.com/lstng'),
      at('gul', 'https://www.guloggratis.dk/annonce/opret', { failed: true }), at('facebook', 'https://www.facebook.com/marketplace/create/item', { password: true })];
  });
  assert.deepEqual(states, ['ok', 'unknown', 'login', 'login', 'unknown', 'unknown', 'ok', 'unknown', 'login']);
  await page.evaluate(async () => {
    window.checked = [];
    localAi().checkLogin = async ({ url }) => { checked.push(url); return { url: url.includes('dba') ? 'https://www.dba.dk/auth/login' : url }; };
    settings.favourite = 'gul';
    settings.platforms = { ebay: true, dba: true, gul: true, tradera: false, facebook: false };
    for (const key of ['dba', 'gul', 'ebay']) LS.set('sr.market.' + key, true);
    await checkLogins();
    await checkLogins();
  });
  assert.equal(await page.evaluate(() => checked.length), 3);
  assert.match(await page.evaluate(() => checked[0]), /guloggratis/);
  assert.match(await page.innerText('#login-notice'), /logget ud af DBA/);
  assert.equal(await page.locator('#btn-camera').isEnabled(), true);
  assert.deepEqual(await page.evaluate(() => ['gul', 'ebay', 'dba'].map(k => loginInfo(k).state)), ['ok', 'unknown', 'login']);
});

test('a sales page that crashes leaves the app open, keeps the draft and does not move to the next site', async t => {
  const page = await session(t, { ident: words.shoes, ocr: [[]], settings: { platforms: { ebay: false, dba: true, gul: true, tradera: false, facebook: false } } });
  await page.locator('#file-camera').setInputFiles(await photo('crash'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#l-title').waitFor();
  const read = await page.evaluate(async () => {
    const opened = [];
    window.confirm = () => true;
    state.result.priceDkk = 100;
    choosePickup(state.result);
    localAi().openPublisher = async ({ url }) => { opened.push(url); return { closed: true, next: false, crashed: true }; };
    await publish(['dba', 'gul']);
    return { opened: opened.length, toast: document.querySelector('#toast').textContent, title: state.result.listings.dba.titel, busy: publishing };
  });
  assert.equal(read.opened, 1);
  assert.match(read.toast, /DBA gik ned\. Din kladde er gemt/);
  assert.ok(read.title);
  assert.equal(read.busy, false);
});

test('cookies: only the necessary ones are ever chosen, with one clear button or Didomi', async t => {
  const page = await session(t, {});
  const pressed = await page.evaluate(async () => {
    const run = async html => {
      document.body.innerHTML = html; window.hit = ''; window.__saCookies = false;
      for (const b of document.querySelectorAll('button')) b.onclick = () => { window.hit += b.innerText; };
      (0, eval)(Publishers.cookieScript());
      await new Promise(r => setTimeout(r, 50));
      return window.hit;
    };
    const box = no => `<div><p>Vi bruger cookies</p><button>Accepter alle</button><button>${no}</button></div>`;
    const out = [];
    for (const no of ['Kun nødvendige', 'Afvis alle', 'Decline All', 'Tillad kun nødvendige cookies', 'Tillad nødvendige og valgfrie cookies']) out.push(await run(box(no)));
    out.push(await run('<div><p>Vilkår</p><button>Afvis alle</button></div>'), await run(box('Afvis alle') + box('Afvis alle')));
    window.Didomi = { notice: { isVisible: () => true }, setUserDisagreeToAll: () => { window.hit = 'didomi'; } };
    out.push(await run('<div>Cookies<button>Godkänn</button></div>'));
    return out;
  });
  assert.deepEqual(pressed, ['Kun nødvendige', 'Afvis alle', 'Decline All', 'Tillad kun nødvendige cookies', '', '', '', 'didomi']);
});

test('login setup opens the login form itself and sends the cookie choice for every sales page', async t => {
  const page = await session(t, {});
  const opened = await page.evaluate(async () => {
    const calls = [];
    settings.cookies = 'ask'; // gammelt valg fra tidligere versioner
    localAi().openPublisher = async o => { calls.push([o.url, o.setup, o.cookieScript === Publishers.cookieScript()]); return { closed: true }; };
    localAi().traderaWindow = undefined;
    for (const key of PUB_ORDER) await setupMarket(key);
    return Object.fromEntries(PUB_ORDER.map((key, i) => [key, calls[i]]));
  });
  assert.deepEqual(opened.gul, ['https://www.guloggratis.dk/annonce/opret', true, true]);
  assert.deepEqual(opened.facebook, ['https://www.facebook.com/marketplace/create/item', true, true]);
  assert.ok(Object.values(opened).every(c => c?.[1] && c[2]));
  assert.equal(await page.locator('#cookie-choice').count(), 0);
});

test('the seller marks where an item is live, and it is not uploaded there again by accident', async t => {
  const page = await session(t, { ident: words.shoes, ocr: [[]] });
  await page.locator('#file-camera').setInputFiles(await photo('live'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#price-input').fill('300');
  await page.evaluate(() => { state.result.listingOpened = { dba: Date.now() }; persistResult(state.result); go('overview'); });
  await page.locator('[data-site=dba]').click();
  assert.match(await page.innerText('[data-site=dba]'), /✓ DBA: udgivet/);
  await page.evaluate(() => openHistory(state.result.id));
  assert.equal(await page.isChecked('#upload-dba'), false);
  await page.locator('#upload-quick button', { hasText: 'Ingen' }).click();
  assert.equal(await page.locator('#btn-publish-all').isDisabled(), true);
  await page.locator('#upload-quick button', { hasText: 'Alle' }).click();
  page.once('dialog', dialog => { assert.match(dialog.message(), /allerede udgivet på DBA/); dialog.dismiss(); });
  await page.locator('#btn-publish-all').click();
  assert.equal(await page.evaluate(() => flow.exports.length), 0);
});

test('clothes that are like new still get a price from used sales, new prices never lift used clothes', async t => {
  const page = await session(t, {});
  const [likeNew, used, lamp] = await page.evaluate(() => {
    const comp = (pris, stand) => ({ pris, stand, valuta: 'DKK', match: 'similar', type: 'solgt', kilde: 'eBay' });
    const dress = { itemType: 'clothing', maerke: 'Ganni', model: '' };
    const worn = [comp(200, 'brugt'), comp(210, 'brugt'), comp(220, 'brugt')];
    return [assessPrice(dress, worn, 'ny'), assessPrice(dress, [...worn, comp(900, 'ny')], 'brugt'),
      assessPrice({ itemType: 'other', maerke: 'IKEA', model: '' }, worn, 'ny')].map(x => x.stats?.median || 0);
  });
  assert.deepEqual([likeNew, used, lamp], [210, 210, 0]);
});

test('a lost answer when publishing on Tradera is told as uncertain, a busy or logged-out Tradera is not', async t => {
  const page = await session(t, {});
  const told = [];
  page.on('dialog', d => { told.push(d.message()); d.accept(); });
  const out = await page.evaluate(async () => {
    askTradera = async () => ({ categoryId: 11 });
    confirmTraderaPublish = async () => true;
    const draft = { title: 'x', description: 'y', priceSek: 10, images: ['data:image/jpeg;base64,/9j/'] };
    const run = code => traderaByApi({ tradera: async ({ path }) => {
      if (path === 'publish') throw Object.assign(new Error(''), { code });
      return { status: { connected: true }, categories: { categories: [{ id: 11 }] }, prepare: { requestId: 1, images: 1 } }[path];
    } }, draft, false);
    const lost = await run('NETWORK');
    const busy = await run('busy');
    const toast = document.querySelector('#toast').textContent;
    // Tradera uden login må ikke stoppe rækken før eBay.
    localAi().traderaWindow = async () => {};
    const away = await traderaByApi({ tradera: async ({ path }) => ({ status: { connected: false }, start: { url: 'https://api.tradera.com/x' } })[path] }, draft, true);
    return { lost, busy, toast, away };
  });
  assert.deepEqual(out.away, { loginRequired: true, next: true });
  assert.deepEqual([out.lost, out.busy], [{ unsure: true, next: false }, { next: false }]);
  assert.match(told.join(), /ved ikke, om annoncen blev udgivet/);
  assert.match(out.toast, /travlt/);
});

test('an item the seller calls a copy stops before any sales site opens', async t => {
  const page = await session(t, { ident: words.shoes, ocr: [[]] });
  await page.locator('#file-camera').setInputFiles(await photo('copy'));
  await page.locator('.shot').waitFor();
  await run(page);
  await page.locator('#btn-confirm').click();
  await page.locator('#price-input').fill('300');
  await page.evaluate(() => { state.result.notes = 'Det er en kopi'; });
  page.once('dialog', d => { assert.match(d.message(), /kopi/i); d.dismiss(); });
  await page.locator('#btn-publish-all').click();
  assert.equal(await page.evaluate(() => flow.exports.length), 0);
});
