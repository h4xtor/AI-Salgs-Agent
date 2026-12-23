const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { serveApp } = require('../browser');
const { installAccountFixture, signInFixture } = require('../account-fixture');
const { makeImages } = require('../claude-flow/mkimg');
const fx = require('./fixtures.js');
const replies = JSON.parse(fs.readFileSync(path.join(__dirname, 'model-replies.json'), 'utf8'));
const LABEL = { w: 1659, h: 2212, lines: [{ text: 'Brand: Allied Telesis', conf: 0.9, box: [300, 400, 500, 80] }, { text: 'Model AT-FS750/48', conf: 0.95, box: [320, 1500, 520, 60] }, { text: 'Power 100-240VAC~, 50-60Hz, 1.5A', conf: 0.9, box: [320, 1580, 700, 60] }, { text: 'Serial SN: A04272R101300028', conf: 0.9, box: [320, 1660, 640, 60] }] };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FEJL:', m); } };

function mockScript({ ident, listing, ebay, dba, mode, downloaded, ocr }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = { downloaded, loaded: false };
  const L = {};
  window.__calls = []; window.__fetched = [];
  window.__priceOutage = mode === 'allblocked';
  window.__priceFixture = async (input) => {
    const ident = { model: input.model, maerke: input.brand, itemType: input.itemType,
      vare: input.product, searchQuery: input.query, searchQueryDa: input.itemType === 'furniture' ? 'kontorstol' : input.query };
    const r = await window.Market.research(ident, (url) => window.__LOCALAI_MOCK.fetchPage({ url }));
    return r.comps.map((comp) => ({ ...comp, match: input.model ? 'model' : 'similar', id: comp.url }));
  };
  window.__LOCALAI_MOCK = {
    status: async () => ({ downloaded: st.downloaded, bytes: st.downloaded ? 3486040064 : 0, partialBytes: 0, loaded: st.loaded, backend: st.loaded ? 'gpu' : 'ingen', freeBytes: 52e9, totalRam: 11.4e9, availRam: 6e9 }),
    addListener: async (ev, fn) => { L[ev] = fn; return { remove() { delete L[ev]; } }; },
    download: async ({ expectedBytes, url, fileName }) => { window.__dl = { url, fileName, expectedBytes }; for (let i = 1; i <= 5; i++) { await sleep(60); L.downloadProgress && L.downloadProgress({ bytes: expectedBytes * i / 5, total: expectedBytes }); } st.downloaded = true; return { bytes: expectedBytes }; },
    cancelDownload: async () => {},
    openPublisher: async (o) => { (window.__pub = window.__pub || []).push(o); await sleep(30); window.__pubDone = (window.__pubDone || 0) + 1; return { closed: true, next: !!o.hasNext }; },
    deleteModel: async () => { st.downloaded = false; st.loaded = false; },
    load: async () => { await sleep(50); st.loaded = true; return { backend: 'gpu', ms: 50 }; },
    generate: async ({ images, prompt, system }) => {
      window.__calls.push({ n: images.length, prompt, system });
      if (mode === 'hold') await new Promise((resolve) => { window.__release = resolve; });
      else await sleep(60);
      if (mode === 'genfail') throw new Error('Out of memory');
      if (mode === 'truncated' && images.length && !window.__t1) {
        window.__t1 = true;
        return { text: ident.slice(0, Math.floor(ident.length * 0.55)), ms: 60 };
      }
      if (mode === 'garbage1' && images.length && !window.__g1) {
        window.__g1 = true;
        return { text: 'Beklager, jeg kan ikke', ms: 60 };
      }
      if (mode === 'gpufallback' && images.length) {
        return { text: ident, ms: 60, backend: 'cpu', fallback: 'Grafikchippen fejlede (OpenCL). Skiftede til processoren.' };
      }
      return { text: images.length ? ident : listing, ms: 60 };
    },
    ...(ocr ? { ocr: async ({ images }) => { window.__ocrIn = images.map((x) => x.length); await sleep(30); if (ocr === 'throw') throw new Error('MlKitException: model not ready'); return { images: images.map((_, i) => (i === 0 ? ocr : { w: 100, h: 100, lines: [] })), ms: 30, engine: 'mock-mlkit' }; } } : {}),
    fetchPage: async ({ url }) => {
      window.__fetched.push(url); await sleep(40);
      const isEbay = url.includes('ebay');
      if ((mode === 'ebayblocked' || mode === 'allblocked') && isEbay) return { html: '<html></html>', finalUrl: 'https://signin.ebay.com/ws/eBayISAPI.dll?SignIn', title: 'Sign in or Register | eBay' };
      if (mode === 'allblocked' && !isEbay) throw new Error('Siden svarede ikke i tide');
      return { html: isEbay ? ebay : url.includes('guloggratis') ? '<html></html>' : dba, finalUrl: url, title: isEbay ? 'x | eBay' : 'x | DBA' };
    },
  };
}

(async () => {
  const { server, url } = await serveApp();
  const [photo, closeup] = await makeImages();
  const browser = await chromium.launch();
  const mk = async (opts) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'], locale: 'da-DK' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('dialog', (d) => d.accept());
    await page.route('**/v6/latest/DKK', (r) => r.fulfill({ json: fx.erapi })); // deterministiske kurser i tests
    if (!opts.auto) await page.addInitScript(() => { if (!localStorage.getItem('sr.settings')) localStorage.setItem('sr.settings', JSON.stringify({ confirmFirst: true })); });
    await page.addInitScript(mockScript, { ident: opts.ident || replies.ident, listing: opts.listing || replies.listing, ebay: opts.ebay || fx.ebay, dba: opts.dba || fx.dba, mode: opts.mode || '', downloaded: !!opts.downloaded, ocr: opts.ocr || null });
    await page.addInitScript(installAccountFixture, { onboarded: !opts.intro });
    await page.goto(url);
    if (!opts.noLogin) await signInFixture(page);
    return { ctx, page, errors };
  };
  const addPhoto = async (page) => { await page.setInputFiles('#file-camera', photo); await page.waitForSelector('.shot'); };
  const runToConfirm = async (page) => { await addPhoto(page); await page.selectOption('#f-stand', 'Ny'); await page.fill('#f-notes', 'følger med strømkabel'); await page.click('#btn-run'); await page.waitForSelector('#btn-confirm', { timeout: 10000 }); };

  console.log('\n[1] Første start: hent AI-model');
  let t = await mk({});
  await t.page.waitForSelector('#btn-open-model');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/01-home-nomodel.png') });
  ok((await t.page.textContent('.notice.warn')).includes('3,5 GB'), 'forsiden beder om at hente modellen (3,5 GB)');
  await addPhoto(t.page);
  ok(await t.page.isDisabled('#btn-run'), '"Lav annonce" er låst uden model');
  await t.page.click('#btn-open-model');
  await t.page.waitForSelector('#btn-download');
  ok((await t.page.textContent('.hint')).length > 0 && (await t.page.content()).includes('11,4 GB RAM'), 'model-skærm viser telefonens RAM');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/02-model.png') });
  await t.page.click('#btn-download');
  await t.page.waitForSelector('.progress');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/03-downloading.png') });
  await t.page.waitForSelector('text=AI-modellen er klar', { timeout: 5000 });
  const dl = await t.page.evaluate(() => window.__dl);
  ok(dl.fileName === 'gemma-4-E4B-it.litertlm' && dl.expectedBytes === 3486040064 && dl.url.endsWith('/gemma-4-E4B-it.litertlm'), 'henter E4B med rigtig størrelse og adresse');
  await t.page.click('[aria-label="Tilbage"]');
  ok(await t.page.locator('#btn-open-model').count() === 0 && !(await t.page.isDisabled('#btn-run')), 'efter download: advarsel væk, "Lav annonce" åben');
  await t.ctx.close();

  console.log('\n[2] Hele flowet med lokal AI');
  t = await mk({ downloaded: true });
  await runToConfirm(t.page);
  await t.page.screenshot({ path: path.join(__dirname, 'shots/04-confirm.png'), fullPage: true });
  ok(await t.page.inputValue('#c-model') === 'AT-FS750/48', 'modelnummer fra modellens rigtige svar: ' + await t.page.inputValue('#c-model'));
  ok(await t.page.inputValue('#c-query') === 'Allied Telesis AT-FS750/48', 'søgeord udfyldt');
  ok(!(await t.page.inputValue('#c-name')).includes('Serial'), 'varenavn uden serienummer');
  const c1 = await t.page.evaluate(() => window.__calls[0]);
  ok(c1.n === 1 && c1.prompt.includes('The seller says the condition is: Ny') && c1.prompt.includes('strømkabel'), 'billedet + stand + noter sendt til modellen');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/05-result.png'), fullPage: true });
  const fetched = await t.page.evaluate(() => window.__fetched);
  ok(fetched.length === 7 && ['_nkw=Allied%20Telesis%20AT-FS750%2F48&_ipg=120&LH_Sold=1', 'https://www.dba.dk/recommerce/forsale/search?q=', 'https://www.guloggratis.dk/kategori/q-', 'https://www.vinted.dk/catalog?search_text=', 'itemStatus=Ended']
    .every(part => fetched.filter(u => u.includes(part)).length === 1) && fetched.filter(u => /ebay|tradera/.test(u)).length === 4, 'søgte solgte og aktive varer på eBay og Tradera, og annoncer på DBA, GulogGratis og Vinted');
  ok(await t.page.inputValue('#price-input') === '470', 'pris 470 kr. (normalt salg = midt i prislejet, 519 minus 10 %): ' + await t.page.inputValue('#price-input'));
  const statsTxt = (await t.page.locator('.stats').allTextContents()).join(' | ');
  ok(/fra \d+ (?:danske )?annoncer/.test(statsTxt), 'viser hvor mange annoncer prisen bygger på');
  ok(!/solgt/.test(statsTxt) && /til salg nu/.test(await t.page.textContent('#price-source')), 'forklarer at priserne er fra aktive annoncer');
  ok(await t.page.locator('details.comps li').count() === 4, '4 sammenligninger i listen');
  await t.page.click('summary:has-text("Søg flere priser")');
  ok(await t.page.locator('a[aria-label^="Søg selv på"]').count() === 6, 'manuelle søge-links til alle seks sider (DBA, GulogGratis, eBay, Tradera, Vinted, Facebook)');
  ok((await t.page.getByRole('link', {name:'Søg selv på Vinted'}).getAttribute('href')).startsWith('https://www.vinted.dk/catalog?search_text='), 'Vinted åbnes kun via manuelt søgelink');
  ok((await t.page.getByRole('link', {name:'Søg selv på Facebook'}).getAttribute('href')).startsWith('https://www.facebook.com/marketplace/search/?query='), 'Facebook åbnes kun via manuelt søgelink');
  ok((await t.page.locator('a[aria-label="Søg selv på Tradera"]').getAttribute('href')).startsWith('https://www.tradera.com/search?q='), 'Tradera-link er manuel bruger-handoff');
  ok((await t.page.locator('a[aria-label="Søg selv på GulogGratis"]').getAttribute('href')).startsWith('https://www.guloggratis.dk/kategori/q-'), 'GulogGratis-link bruger den verificerede søgesti');
  const c2 = await t.page.evaluate(() => window.__calls[1]);
  ok(c2.n === 0 && c2.prompt.includes('"en"') && !c2.prompt.includes('"da"') && c2.prompt.includes('"sv"') && !/A04272|Serial/i.test(c2.prompt), 'engelsk og svensk uden serienummer');
  const tabs = await t.page.locator('.tabs button').evaluateAll(els => els.map(el => el.getAttribute('aria-label')));
  ok(JSON.stringify(tabs) === '["eBay","DBA","GulogGratis","Tradera"]', 'faner: ' + JSON.stringify(tabs));
  await t.page.click('.tabs button:has-text("eBay")');
  const enTitle = await t.page.inputValue('#l-title'), enDesc = await t.page.inputValue('#l-desc');
  ok(enTitle === 'Allied Telesis AT-FS750/48 Switch - New', 'eBay-titel: ' + enTitle);
  ok(enDesc.includes('Condition: New, unused.') && enDesc.endsWith('Buyer pays shipping. Ships from Denmark.') && !/Køber/.test(enDesc), 'eBay-tekst slutter med engelsk stand og fragt');
  await t.page.click('.tabs button:has-text("DBA")');
  const daDesc = await t.page.inputValue('#l-desc');
  ok(daDesc.includes('Stand: Ny.') && daDesc.endsWith('Køber betaler fragt.') && (daDesc.match(/Køber betaler fragt/g) || []).length === 1, 'DBA-tekst har valgt stand og fragt én gang');
  ok(daDesc.includes('følger med strømkabel'), 'DBA-udkastet bruger sælgerens note');
  ok((await t.page.textContent('#panel-price')) === 'Pris: 470 kr.', 'DBA-pris 470 kr.');
  await t.page.click('.tabs button:has-text("eBay")');
  ok((await t.page.textContent('#panel-price')).startsWith('Pris: 71 USD'), 'eBay-pris i dollars: ' + await t.page.textContent('#panel-price'));
  await t.page.evaluate(() => {
    const el = document.querySelector('.item-name');
    const touch = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(250, 300)], changedTouches: [touch(250, 300)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(50, 305)] }));
  });
  ok((await t.page.locator('.tabs button[aria-selected="true"]').getAttribute('aria-label')) === 'DBA', 'venstre-swipe skifter til næste platform (DBA)');
  await t.page.click('.tabs button:has-text("eBay")');
  ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
  await t.page.reload();
  await signInFixture(t.page);
  await t.page.waitForSelector('#price-input');
  ok(true, 'appen åbner igen på samme trin');
  await t.page.evaluate(() => go('overview'));
  ok(await t.page.locator('.hist-item').count() === 1, 'gemt i historikken');
  await t.ctx.close();

  console.log('\n[2b] Hurtigt salg / God tid / stop / kladde');
  t = await mk({ downloaded: true });
  await runToConfirm(t.page); await t.page.click('#btn-confirm'); await t.page.waitForSelector('#price-input', { timeout: 10000 });
  await t.page.click('.seg button:has-text("Hurtigt salg")');
  ok(await t.page.inputValue('#price-input') === '300', 'Hurtigt salg = nederste fjerdedel af prislejet (338 minus 10 % → 300): ' + await t.page.inputValue('#price-input'));
  await t.page.click('.seg button:has-text("God tid")');
  ok(await t.page.inputValue('#price-input') === '720', 'God tid = øverste fjerdedel (799 minus 10 % → 720): ' + await t.page.inputValue('#price-input'));
  const c2b = await t.page.evaluate(() => window.__calls[1]);
  ok(c2b.prompt.includes('følger med strømkabel') && c2b.prompt.includes('Titles other sellers use') && c2b.prompt.includes('not their specifications') && !/^Item: .*48-Port/m.test(c2b.prompt), 'annonce-AI får sælgerens note og andres titler kun som ordforråd, aldrig som varens fakta');
  await t.page.click('#btn-fix'); await t.page.waitForSelector('#btn-confirm');
  ok(await t.page.inputValue('#c-model') === 'AT-FS750/48', '"Forkert vare? Ret og søg igen" åbner rettelsen');
  await t.ctx.close();
  t = await mk({ downloaded: true, mode: 'hold' });
  await addPhoto(t.page);
  await t.page.reload(); await signInFixture(t.page); await t.page.waitForSelector('.shot');
  ok(await t.page.locator('.shot').count() === 1, 'billedet overlever, at appen genstartes (kladde)');
  await t.page.click('#btn-run');
  await t.page.waitForFunction(() => typeof window.__release === 'function');
  await t.page.click('#btn-stop');
  await t.page.evaluate(async () => { window.__release(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  ok(await t.page.locator('#btn-run').count() === 1 && await t.page.locator('#btn-confirm').count() === 0, 'Stop afbryder og bliver på forsiden');
  await t.ctx.close();

  console.log('\n[2c] Sikker vare: ét tryk på “Ja, det er den”');
  t = await mk({ downloaded: true, auto: true, ocr: LABEL });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  ok(!await t.page.locator('#confirm-details').evaluate((el) => el.open), 'rettelserne er foldet sammen, når varen er sikker');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok(/Buyer pays shipping/.test(await t.page.inputValue('#l-desc')), 'fragtvilkåret er allerede udfyldt');
  ok(/Anslået varevægt/.test(await t.page.textContent('#shipping-summary')), 'fragtoversigten viser, at vægten er et skøn');
  const pv = await t.page.inputValue('#price-input');
  const tv = await t.page.inputValue('#l-title');
  ok(pv === '600' && tv.includes('Allied Telesis AT-FS750/48'), 'ét tryk gav vare, prisforslag og annonce uden mellemtrin (brugt-pulje, midtpris 665 minus 10 % → 600): ' + pv + ' | ' + tv);
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[2d] Opslag på salgssiderne');
  t = await mk({ downloaded: true });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#btn-publish-all', { timeout: 10000 });
  await t.page.click('.tabs button:has-text("DBA")');
  const draftTitle = await t.page.inputValue('#l-title');
  await t.page.fill('#l-package-weight', '1.25');
  await t.page.click('#btn-publish');
  await t.page.selectOption('#parcel-choice', '1');
  await t.page.click('#parcel-use');
  await t.page.waitForFunction(() => window.__pub?.length === 1);
  let pub = await t.page.evaluate(() => window.__pub);
  ok(pub.length === 1 && pub[0].url === 'https://www.dba.dk/create-item/start' && pub[0].title === 'DBA', 'DBA-opslag åbner DBAs opret-side i appen');
  ok(/Allied Telesis/.test(draftTitle) && /AT-FS750\/48/.test(draftTitle) && pub[0].script.includes('"title":' + JSON.stringify(draftTitle)) && pub[0].script.includes('"price":600') && pub[0].script.includes('data:image/jpeg;base64,'), 'udfylderen får udkastets titel, den valgte pris og billedet i fuld størrelse');
  ok(await t.page.evaluate((src) => { try { new Function(src); return true; } catch (e) { return e.message; } }, pub[0].script) === true, 'udfylder-koden er gyldig JavaScript');
  ok(pub[0].script.includes('"weightKg":1.25') && pub[0].script.includes('"weightEstimated":false'),
    'sælgerens pakkevægt erstatter skønnet i salgssidens formular');
  // Vent til det første opslag er helt færdigt; ellers ignorerer appen (korrekt) det næste tryk som et dobbelttryk.
  await t.page.waitForFunction(() => window.__pubDone >= 1, null, { timeout: 10000 });
  await t.page.evaluate(() => { window.__pub = []; });
  await t.page.click('#btn-publish-all');
  await t.page.waitForFunction(() => (window.__pub || []).length === 4, null, { timeout: 15000 });
  pub = await t.page.evaluate(() => window.__pub.map((p) => p.title));
  ok(JSON.stringify(pub) === '["DBA","GulogGratis","Tradera","eBay"]', 'Lav opslag på alle: én side ad gangen i rækkefølge ' + JSON.stringify(pub));
  ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
  await t.ctx.close();

  console.log('\n[2e] Robusthed: afbrudt svar, ulæseligt svar, GPU-skift, fejlrapport');
  t = await mk({ downloaded: true, mode: 'truncated' });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok((await t.page.textContent('.item-name')).length > 0, 'svar klippet over midt i: varen reddes alligevel → ' + (await t.page.textContent('.item-name')));
  await t.ctx.close();
  t = await mk({ downloaded: true, auto: true, ocr: LABEL, mode: 'garbage1' });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok(await t.page.evaluate(() => window.__calls.filter((c) => c.n > 0).length) === 2, 'ulæseligt første svar: prøver automatisk igen og lykkes');
  await t.ctx.close();
  t = await mk({ downloaded: true, mode: 'gpufallback' });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok(await t.page.evaluate(() => JSON.parse(localStorage.getItem('sr.errors') || '[]').some((e) => e.step === 'gpu-fallback')), 'GPU-skift skrives i fejlloggen, men brugeren får sit resultat');
  await t.ctx.close();
  t = await mk({ downloaded: true, mode: 'genfail' });
  await addPhoto(t.page); await t.page.click('#btn-run'); await t.page.waitForSelector('text=Robotten stoppede', { timeout: 10000 });
  ok((await t.page.content()).includes('Teknisk: Out of memory'), 'fejlskærmen viser den tekniske årsag');
  await t.page.click('button:has-text("Kopiér fejlrapport")');
  ok((await t.page.evaluate(() => navigator.clipboard.readText())).includes('Out of memory'), 'fejlrapport kan kopieres');
  await t.ctx.close();


  console.log('\n[2f] Alle slags varer: kontorstol uden mærke og model (rigtige model-svar + rigtige DBA-annoncer)');
  const chair = JSON.parse(fs.readFileSync(path.join(__dirname, 'chair-replies.json'), 'utf8'));
  t = await mk({ downloaded: true, ident: chair.ident, listing: chair.listing, dba: fs.readFileSync(path.join(__dirname, 'fx-dba-kontorstol.html'), 'utf8') });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/04f-confirm-chair.png'), fullPage: true });
  ok(await t.page.inputValue('#c-name') === 'kontorstol', 'varen genkendt som kontorstol');
  ok(await t.page.inputValue('#c-model') === '' && await t.page.inputValue('#c-brand') === '', 'intet opdigtet mærke eller model');
  ok(await t.page.locator('text=Robotten mangler').count() === 1 && await t.page.locator('#c-q0').count() === 1, 'viser robottens spørgsmål');
  ok(await t.page.locator('dialog[open]').count() === 0, 'spørgsmålet popper ikke op');
  await t.page.locator('#confirm-details').evaluate((el) => { el.open = true; });
  await t.page.fill('#c-q0', 'højde og vippefunktion');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/05f-result-chair.png'), fullPage: true });
  const lp = await t.page.evaluate(() => window.__calls.filter((c) => !c.n).pop().prompt);
  await t.page.click('.tabs button:has-text("DBA")');
  ok(lp.includes('højde og vippefunktion') && (await t.page.inputValue('#l-desc')).includes('højde og vippefunktion'), 'svaret på spørgsmålet når både den engelske AI og det danske udkast');
  ok(!lp.includes('Synligt slid: empty') && !lp.includes('"empty"'), 'ingen "empty"-tekst sendt videre');
  const pr = Number(await t.page.inputValue('#price-input'));
  const comps = await t.page.locator('details.comps li').allTextContents();
  ok((pr === 0 || (pr >= 300 && pr <= 2500)), 'kun sammenlignelige kontorstole med passende stand kan give pris: ' + pr + ' kr');
  ok(comps.length > 0, 'kontorstole fra testmaterialet kan inspiceres');
  ok(comps.every((text) => !text.includes('AT-FS750') && text.includes('Lignende vare')), 'switche tælles ikke med, og kontorstolene markeres som lignende');
  ok((await t.page.inputValue('#l-title')).length > 0, 'annoncetitel skrevet: ' + await t.page.inputValue('#l-title'));
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[2g] Tekstlæser: modelnummer bekræftet på mærkaten');
  t = await mk({ downloaded: true, auto: true, ocr: LABEL });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  const c0 = await t.page.evaluate(() => ({ calls: window.__calls, ocrIn: window.__ocrIn }));
  const idc = c0.calls.find((c) => c.n > 0);
  ok(c0.ocrIn && c0.ocrIn[0] > 0, 'tekstlæseren fik billedet i høj opløsning');
  ok(idc.prompt.includes('Model AT-FS750/48') && idc.prompt.includes('text scanner'), 'AI-modellen fik den læste tekst som bevis');
  ok(idc.n === 1 && !idc.prompt.includes('LAST image'), 'lokal model får kun ét billede (ekstra udsnit gør den for langsom)');
  await t.page.click('.tabs button:has-text("DBA")');
  ok(!(await t.page.inputValue('#l-desc')).includes('A04272R101300028'), 'serienummer kommer ikke med i DBA-udkastet');
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[2g2] Fire billeder → lokal model får højst 2');
  t = await mk({ downloaded: true, auto: true, ocr: LABEL });
  await t.page.setInputFiles('#file-gallery', [closeup, photo, closeup, photo]);
  await t.page.waitForFunction(() => document.querySelectorAll('.shot img').length === 4);
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  const n4 = await t.page.evaluate(() => window.__calls.find((c) => c.n > 0).n);
  ok(n4 === 2, 'lokal model fik ' + n4 + ' af 4 billeder (det første + det med mærkaten)');
  await t.ctx.close();

  console.log('\n[2h] Tekstlæser: AI-ens modelnummer står IKKE på mærkaten → stop og spørg');
  const wrong = replies.ident.replace(/AT-FS750\/48/g, 'AT-FS750/24');
  t = await mk({ downloaded: true, auto: true, ident: wrong, ocr: LABEL });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/04h-confirm-unverified.png'), fullPage: true });
  ok(await t.page.locator('#model-warn').count() === 1, 'viser "Tjek modelnummeret"-advarsel i stedet for at køre videre');
  ok(await t.page.inputValue('#c-model') === 'AT-FS750/24', 'sletter ikke AI-ens bud, brugeren retter selv');
  const nCalls = await t.page.evaluate(() => window.__calls.length);
  const [closeupChooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.page.click('#btn-closeup')]);
  await closeupChooser.setFiles(closeup);
  await t.page.waitForFunction((n) => window.__calls.length > n, nCalls, { timeout: 10000 });
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  ok(await t.page.locator('.shot').count() === 2, '"Tag nærbillede og læs igen" tilføjer billedet og læser varen igen');
  await t.page.fill('#c-model', 'AT-FS750/48');
  ok(await t.page.inputValue('#c-name') === 'Allied Telesis AT-FS750/48 switch' && await t.page.inputValue('#c-query') === 'Allied Telesis AT-FS750/48', 'rettet model følger med i varenavn og søgeord');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok(true, 'efter rettelse kører appen videre til pris og annonce');
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[2i] Tekstlæser og AI er næsten enige → mærkatens nummer, men brugeren bekræfter');
  t = await mk({ downloaded: true, auto: true, ident: replies.ident.replace(/AT-FS750\/48/g, 'AT-FS760/48'), ocr: LABEL });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  ok(await t.page.locator('#model-warn').count() === 1 && /På mærkaten står der AT-FS750\/48/.test(await t.page.textContent('#model-warn')), 'nær-match: stopper og viser mærkatens nummer');
  ok(await t.page.inputValue('#c-model') === 'AT-FS750/48', 'modelfeltet er udfyldt med mærkatens nummer');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  const fetched2 = await t.page.evaluate(() => window.__fetched.join(' '));
  ok(/AT-FS750/.test(decodeURIComponent(fetched2)) && !/AT-FS760/.test(decodeURIComponent(fetched2)), 'prissøgningen bruger mærkatens nummer AT-FS750/48');
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[2j] Tekstlæseren fejler → brugeren bekræfter før prissøgning');
  t = await mk({ downloaded: true, auto: true, ocr: 'throw' });
  await addPhoto(t.page); await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
  ok(await t.page.locator('#model-warn').count() === 1 && await t.page.evaluate(() => window.__fetched.length) === 0, 'afventer bekræftelse uden at søge priser');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 10000 });
  const errs = await t.page.evaluate(() => JSON.parse(localStorage.getItem('sr.errors') || '[]').map((e) => e.where || e.ctx || JSON.stringify(e)).join(' '));
  ok(/ocr/.test(errs), 'fejlen er skrevet i fejlloggen');
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();
  console.log('\n[3] Få prissammenligninger');
  t = await mk({ downloaded: true, mode: 'ebayblocked' });
  await runToConfirm(t.page); await t.page.click('#btn-confirm'); await t.page.waitForSelector('#price-input', { timeout: 10000 });
  ok((await t.page.locator('details.comps li').count()) === 1, 'viser den ene sammenligning i testsvaret');
  ok(await t.page.locator('text=Få sammenligninger').count() === 1, 'advarer om få sammenligninger');
  await t.ctx.close();

  console.log('\n[4] Ingen søgesider virker');
  t = await mk({ downloaded: true, mode: 'allblocked' });
  await runToConfirm(t.page); await t.page.click('#btn-confirm'); await t.page.waitForSelector('.item-name', { timeout: 10000 });
  ok(await t.page.locator('text=Ingen priser fundet').count() === 1 && (await t.page.textContent('.notice.warn')).includes('Prisopslaget kunne ikke gennemføres'), 'forklarer at ingen priser kunne hentes');
  ok(await t.page.locator('#l-title').count() === 1, 'annoncerne er der stadig');
  await t.page.click('.tabs button:has-text("eBay")');
  await t.page.fill('#price-input', '450');
  ok((await t.page.textContent('#panel-price')).includes('68 USD'), 'egen pris kan skrives');
  await t.ctx.close();

  console.log('\n[5] AI-fejl');
  t = await mk({ downloaded: true, mode: 'genfail' });
  await addPhoto(t.page); await t.page.click('#btn-run'); await t.page.waitForSelector('text=Robotten stoppede', { timeout: 10000 });
  ok((await t.page.textContent('.notice.warn')).includes('fejlede'), 'fejlen vises i almindeligt sprog');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/06-error.png') });
  await t.ctx.close();

  console.log('\n[6] Ret modelnummer før søgning');
  t = await mk({ downloaded: true });
  await runToConfirm(t.page);
  await t.page.fill('#c-model', 'AT-FS750/16');
  await t.page.fill('#c-query', 'AT-FS750/16');
  await t.page.click('#btn-confirm'); await t.page.waitForSelector('#price-input', { timeout: 10000 });
  const f6 = await t.page.evaluate(() => window.__fetched);
  ok(f6[0].includes('AT-FS750%2F16'), 'søger på det rettede nummer');
  ok(await t.page.locator('details.comps li').count() === 1, 'kun /16-annoncen matcher');
  ok((await t.page.textContent('.item-name')).length > 0, 'resultat vist');
  await t.ctx.close();

  console.log('\n[7] Indstillinger');
  t = await mk({ downloaded: true });
  await t.page.click('[aria-label="Indstillinger"]');
  ok(await t.page.inputValue('#s-provider') === 'local', 'lokal er standard');
  ok((await t.page.textContent('#btn-model')).includes('klar'), 'viser at modellen er klar');
  ok(await t.page.locator('#s-key').count() === 0, 'ingen API-nøgle-felt i lokal tilstand');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/07-settings.png'), fullPage: true });
  await t.page.locator('.fold > summary').click();
  await t.page.selectOption('#s-provider', 'anthropic');
  ok(await t.page.locator('#s-key').count() === 1, 'Claude-valget viser nøglefelt');
  await t.page.selectOption('#s-provider', 'local');
  // Skiftet må ikke afhænge af browserens forsinkede toggle-hændelse, som kan komme efter optegningen på en langsom maskine.
  ok(await t.page.evaluate(async () => {
    state.advancedOpen = false; render();
    document.querySelector('.fold').open = true;
    const select = document.querySelector('#s-provider');
    select.dispatchEvent(new Event('change'));
    while (document.querySelector('#s-provider') === select) await new Promise(r => setTimeout(r, 5));
    return document.querySelector('.fold').open;
  }), 'menuen forbliver åben, når AI skiftes');
  await t.page.click('#btn-model'); await t.page.waitForSelector('#btn-delete-model');
  await t.page.click('#btn-delete-model'); await t.page.waitForSelector('#btn-download');
  ok(true, 'model kan slettes');
  ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
  await t.ctx.close();

  console.log('\n[8] Obligatorisk login og modelintro');
  t = await mk({ noLogin: true, intro: true });
  ok(await t.page.locator('#btn-camera').count() === 0 && await t.page.locator('#btn-open-model').count() === 0, 'kontoen låser kamera og modeller');
  await t.page.click('#btn-login');
  ok(/^\d{6}$/.test(await t.page.textContent('#login-pairing')), 'viser sekscifret browserkode');
  await t.page.click('#btn-login-finish');
  ok(await t.page.locator('text=Login er ikke færdigt').count() === 1, 'afviser at springe browserlogin over');
  await t.page.click('#btn-login-open');
  await t.page.click('#btn-login-finish');
  await t.page.click('#markets-continue');
  await t.page.waitForSelector('#m-pick');
  ok(await t.page.locator('#m-pick option').count() === 2, 'intro viser begge lokale modeller');
  ok(await t.page.locator('#btn-camera').count() === 0, 'kameraet kræver gennemført intro');
  await t.page.selectOption('#m-pick', 'e2b');
  await t.page.click('#btn-download');
  await t.page.waitForSelector('#btn-onboard');
  ok(await t.page.evaluate(() => window.__dl.fileName.includes('E2B')), 'kan hente den lille model');
  await t.page.click('#btn-onboard');
  await t.page.waitForSelector('#btn-camera');
  await t.page.click('[aria-label="Indstillinger"]');
  await t.page.click('#btn-logout');
  ok(await t.page.locator('#btn-login').count() === 1 && await t.page.locator('#btn-camera').count() === 0, 'log ud låser appen igen');
  await t.ctx.close();

  console.log('\n[9] Samtykke, billedmatch og kontrol før salgssiden');
  t = await mk({ downloaded: true, auto: true, ident: chair.ident, listing: chair.listing });
  await t.page.evaluate(() => {
    window.__visualResults = [{ id: '321', titel: 'Bürostuhl Drehstuhl', kilde: 'eBay DE',
      pris: 75, valuta: 'EUR', url: 'https://www.ebay.de/itm/123456789012', stand: 'brugt',
      type: 'udbudt', match: 'visual', checkedAt: '2026-11-20T12:00:00Z' }];
  });
  await addPhoto(t.page);
  await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm'); await t.page.locator('#confirm-details').evaluate((el) => { el.open = true; });
  ok(!(await t.page.isChecked('#c-visual')) && await t.page.evaluate(() => !window.__accountCalls.some((r) => r.path === '/v1/listings/visual')), 'intet foto sendes før samtykke');
  await t.page.check('#c-visual');
  await t.page.locator('#btn-reanalyze').click();
  await t.page.waitForSelector('#btn-confirm'); await t.page.locator('#confirm-details').evaluate((el) => { el.open = true; });
  ok(await t.page.isChecked('#c-visual'), 'samtykke bevares ved genanalyse');
  await t.page.uncheck('#c-visual');
  await t.page.locator('#btn-reanalyze').click();
  await t.page.waitForSelector('#btn-confirm'); await t.page.locator('#confirm-details').evaluate((el) => { el.open = true; });
  ok(!(await t.page.isChecked('#c-visual')), 'tilbagetrukket samtykke bevares ved genanalyse');
  await t.page.check('#c-visual');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input');
  const visual = await t.page.evaluate(() => window.__accountCalls.filter((r) => r.path === '/v1/listings/visual').map((r) => r.data));
  ok(visual.length === 1 && visual[0].consent && visual[0].model === '' && visual[0].image.startsWith('data:image/jpeg;base64,'), 'sender kun første foto med særskilt samtykke');
  ok((await t.page.textContent('.comp-meta')).includes('Billedmatch') && (await t.page.textContent('.comp-meta')).includes('Tjekket'), 'viser billedmatch og kildedato');
  ok(await t.page.inputValue('#price-input') === '', 'et visuelt match alene udfylder ingen pris');
  await t.page.fill('#price-input', '450');
  await t.page.evaluate(() => { window.__moderationStatus = 503; });
  await t.page.click('#btn-publish');
  await t.page.waitForSelector('text=Billedkontrollen kunne ikke gennemføres');
  ok(await t.page.evaluate(() => !window.__pub?.length), 'salgssiden åbnes ikke ved fejl i billedkontrollen');
  await t.page.evaluate(() => { window.__moderationStatus = 0; });
  await t.page.click('#btn-publish');
  await t.page.waitForFunction(() => window.__pub?.length === 1);
  ok(true, 'godkendt foto går videre til salgssiden');
  await t.ctx.close();

  t = await mk({ downloaded: true, auto: true, ocr: LABEL });
  await t.page.evaluate(() => {
    window.__visualSpecs = [{ name: 'Mærkeeffekt', value: '750 w', sources: [
      'https://www.ebay.de/itm/123456789001', 'https://www.ebay.de/itm/123456789002',
    ] }];
  });
  await addPhoto(t.page);
  await t.page.check('#home-visual');
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input');
  ok(await t.page.evaluate(() => window.__accountCalls.some((r) => r.path === '/v1/listings/visual' && r.data.model === 'AT-FS750/48')),
    'kan billedsøge efter en OCR-bekræftet model');
  ok(await t.page.evaluate(() => window.__calls.some((call) => !call.n && call.prompt.includes('Mærkeeffekt: 750 w'))),
    'kildevalideret specifikation udfylder annoncegrundlaget');
  ok((await t.page.inputValue('#l-desc')).includes('Rated power: 750 w'), 'det færdige udkast indeholder den tjekkede specifikation');
  ok(await t.page.locator('summary', { hasText: 'Produktdata med kilder' }).count() === 1, 'kan åbne kilderne til specifikationen');
  await t.ctx.close();

  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  await browser.close(); server.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TESTFEJL', e); process.exit(2); });
