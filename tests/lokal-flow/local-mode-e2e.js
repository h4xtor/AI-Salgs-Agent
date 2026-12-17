// Lokal tilstand: en APK uden serveradresse skal virke helt uden login og uden backend.
// Kører appen i en browser med simuleret telefon (lokal AI, tekstlæser, usynlig browser og salgsside-vindue).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { serveApp } = require('../browser');
const { makeImages } = require('../claude-flow/mkimg');
const fx = require('./fixtures.js');
const replies = JSON.parse(fs.readFileSync(path.join(__dirname, 'model-replies.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FEJL:', m); } };
const LOCAL_ACCOUNT = 'a:' + '0'.repeat(64);
const LABEL = { w: 1659, h: 2212, lines: [{ text: 'Brand: Allied Telesis', conf: 0.9, box: [300, 400, 500, 80] }, { text: 'Model AT-FS750/48', conf: 0.95, box: [320, 1500, 520, 60] }, { text: 'Power 100-240VAC~, 50-60Hz, 1.5A', conf: 0.9, box: [320, 1580, 700, 60] }] };

function phoneMock({ ident, listing, ebay, dba, downloaded, onboarded, legacy, configuration, ocr }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = { downloaded, loaded: false };
  const L = {};
  if (onboarded) localStorage.setItem('sr.onboarded', 'true');
  if (onboarded && !legacy) localStorage.setItem('sr.marketsSeen', 'true');
  if (legacy) {
    // Data fra en ældre udgave uden login (2.5.1): skal stadig være der i lokal tilstand.
    localStorage.setItem('sr.history', JSON.stringify([{ id: 'r1', ts: 1, name: 'Gammel vare', thumb: '', thumbs: [], comps: [], listings: {}, ident: {} }]));
  }
  window.__calls = []; window.__fetched = []; window.__pub = []; window.__pubDone = 0; window.__dialogs = [];
  window.__configuration = configuration;
  window.__LOCALAI_MOCK = {
    status: async () => ({ downloaded: st.downloaded, bytes: st.downloaded ? 3659530240 : 0, partialBytes: 0, loaded: st.loaded, backend: st.loaded ? 'gpu' : 'ingen', freeBytes: 52e9, totalRam: 11.4e9, availRam: 6e9 }),
    addListener: async (ev, fn) => { L[ev] = fn; return { remove() { delete L[ev]; } }; },
    download: async ({ expectedBytes, url, fileName }) => { window.__dl = { url, fileName, expectedBytes }; for (let i = 1; i <= 5; i++) { await sleep(40); L.downloadProgress && L.downloadProgress({ bytes: expectedBytes * i / 5, total: expectedBytes }); } st.downloaded = true; return { bytes: expectedBytes }; },
    cancelDownload: async () => {},
    openPublisher: async (o) => {
      window.__pub.push(o); await sleep(30); window.__pubDone++;
      return { closed: true, next: !!o.hasNext && !window.__stop, confirmed: !!window.__confirmed };
    },
    deleteModel: async () => { st.downloaded = false; st.loaded = false; },
    load: async () => { await sleep(30); st.loaded = true; return { backend: 'gpu', ms: 30 }; },
    ocr: async ({ images }) => ({ images: images.map((_, i) => (i === 0 ? ocr : { w: 100, h: 100, lines: [] })), ms: 30, engine: 'mock-mlkit' }),
    generate: async ({ images, prompt, system }) => { window.__calls.push({ n: images.length, prompt, system }); await sleep(40); return { text: images.length ? ident : listing, ms: 40 }; },
    fetchPage: async ({ url, account }) => {
      window.__fetched.push(url); await sleep(30);
      if (url.startsWith('https://www.facebook.com/')) window.__fbAccount = account;
      const isEbay = url.includes('ebay');
      return { html: isEbay ? ebay : dba, finalUrl: url, title: isEbay ? 'x | eBay' : 'x | DBA' };
    },
  };
}

(async () => {
  const { server, url } = await serveApp();
  const [photo] = await makeImages();
  const browser = await chromium.launch();
  const mk = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'], locale: 'da-DK' });
    const page = await ctx.newPage();
    const errors = [];
    const dialogs = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    await page.route('**/v6/latest/DKK', (r) => r.fulfill({ json: fx.erapi })); // deterministiske kurser i tests
    await page.addInitScript(phoneMock, {
      ident: opts.ident || replies.ident, listing: opts.listing || replies.listing, ebay: opts.ebay ?? fx.ebay, dba: opts.dba ?? fx.dba,
      downloaded: opts.downloaded !== false, onboarded: opts.onboarded !== false, legacy: !!opts.legacy,
      configuration: opts.configuration, ocr: opts.ocr ?? LABEL,
    });
    await page.goto(url);
    return { ctx, page, errors, dialogs };
  };
  const addPhoto = async (page) => { await page.setInputFiles('#file-camera', photo); await page.waitForSelector('.shot'); };

  try {
    console.log('\n[L1] Lokal tilstand åbner uden login');
    let t = await mk({ onboarded: false, downloaded: false });
    await t.page.waitForSelector('#markets-continue', { timeout: 5000 });
    ok(await t.page.locator('.market-row').count() === 4 && !await t.page.locator('#btn-camera').count(), 'fire salgssider vises før kameraet');
    ok(await t.page.locator('.market-row input:checked').count() === 4, 'alle fire salgssider er tilvalgt fra start');
    await t.page.click('#market-login-dba');
    await t.page.waitForFunction(() => window.__pubDone === 1);
    ok(await t.page.evaluate(() => {
      const p = window.__pub[0];
      return p.setup && !p.script && !p.images && new URL(p.url).hostname === 'www.dba.dk' && p.account === window.SalgsAccount.id;
    }), 'login bruger samme profil uden annonce eller udfylder');
    ok(!(await t.page.innerText('#market-dba')).includes('Bekræftet af dig'), 'Luk er ikke en loginbekræftelse');
    await t.page.evaluate(() => { window.__confirmed = true; });
    await t.page.click('#market-login-dba');
    await t.page.waitForSelector('#market-dba :text("Bekræftet af dig")');
    ok((await t.page.innerText('#markets-next')).includes('GulogGratis'), 'næste valgte salgsside efter DBA er GulogGratis');
    ok((await t.page.innerText('#market-facebook')).includes('log ind for at slå det til'), 'Facebook er kun prissøgning og slået fra uden login');
    await t.page.click('#market-login-facebook');
    await t.page.waitForSelector('#market-facebook :text("Med i prissøgningen")');
    ok(await t.page.evaluate(() => {
      const p = window.__pub.at(-1);
      return p.setup && !p.script && p.url === 'https://www.facebook.com/marketplace/' && p.account === window.SalgsAccount.id;
    }), 'Facebook-login åbner Marketplace med samme profil uden udfylder');
    await t.page.click('#market-facebook-off');
    await t.page.waitForSelector('#market-facebook :text("log ind for at slå det til")');
    ok(true, 'Facebook-søgning kan slås fra igen');
    await t.page.uncheck('#market-ebay input');
    await t.page.click('#markets-continue');
    await t.page.waitForSelector('#m-pick', { timeout: 10000 });
    ok(await t.page.locator('#btn-login').count() === 0, 'ingen login-skærm uden serveradresse');
    ok(await t.page.evaluate(() => window.SalgsAccount.mode === 'local' && !window.SalgsAccount.server), 'appen står i lokal tilstand');
    ok(await t.page.locator('#m-pick option').count() === 2, 'første start viser begge gratis modeller');
    const intro = await t.page.locator('#app').innerText();
    ok(intro.includes('Din AI kører på telefonen') && intro.includes('Vælg én af de to gratis modeller') &&
      intro.includes('Prisopslag bruger nettet') && intro.includes('trykke Udgiv på salgssiden'),
      'velkomsten forklarer lokal AI, modelvalg, prisopslag og udgivelse');
    ok(!intro.split('\n').some(line => line.trim() === 'null'), 'velkomsten viser ingen tom downloadfejl');
    await t.page.click('#btn-download');
    await t.page.waitForSelector('#btn-onboard', { timeout: 10000 });
    await t.page.click('#btn-onboard');
    await t.page.waitForSelector('#btn-camera');
    ok(true, 'efter modelvalg er kameraet klar');
    await t.page.reload();
    await t.page.click('[aria-label="Indstillinger"]');
    ok(!await t.page.isChecked('#market-ebay input') && (await t.page.innerText('#market-dba')).includes('Bekræftet af dig'), 'valg og egen bekræftelse huskes i Indstillinger');
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
    await t.ctx.close();

    console.log('\n[L2] Hele flowet på telefonen: billede → pris fra eBay og DBA → annonce');
    t = await mk({});
    await t.page.waitForSelector('#btn-camera');
    await addPhoto(t.page);
    ok(await t.page.locator('#home-visual').count() === 0, 'billedsøgning (kræver server) vises ikke');
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    ok(await t.page.locator('#btn-confirm').count() === 0, 'bekræftet vare går direkte til pris og annonce uden login');
    const fetched = await t.page.evaluate(() => window.__fetched);
    ok(fetched.some((u) => u.startsWith('https://www.ebay.com/')) && fetched.some((u) => u.startsWith('https://www.dba.dk/')), 'søgte priser direkte på eBay og DBA: ' + fetched.length + ' sider');
    ok(!fetched.some((u) => u.includes('facebook.com')), 'Facebook søges ikke uden login');
    const price = await t.page.inputValue('#price-input');
    ok(Number(price) > 0, 'prisforslag kan bruges med ét tryk: ' + price + ' kr.');
    ok((await t.page.inputValue('#l-title')).startsWith('Allied Telesis AT-FS750/48'), 'annoncen har den rigtige vare');
    ok(t.dialogs.length === 0, 'ingen spørgsmål om at sende billeder til Google');
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));

    console.log('\n[L2b] Logget ind på Facebook: prissøgningen tager Facebook med');
    await t.page.evaluate(() => { window.__confirmed = true; window.__fetched = []; });
    await t.page.click('[aria-label="Indstillinger"]');
    await t.page.click('#market-login-facebook');
    await t.page.waitForSelector('#market-facebook :text("Med i prissøgningen")');
    await t.page.click('#btn-settings-back');
    await t.page.click('#btn-refresh-prices');
    await t.page.waitForSelector('.stats:has-text("Facebook:")', { timeout: 10000 });
    const fb = await t.page.evaluate(() => ({ urls: window.__fetched.filter((u) => u.includes('facebook.com')), account: window.__fbAccount, id: window.SalgsAccount.id }));
    ok(fb.urls.length === 1 && fb.urls[0].startsWith('https://www.facebook.com/marketplace/search/?query='), 'ét opslag på Facebook Marketplace');
    ok(fb.account === fb.id, 'Facebook-opslaget bruger sælgerens egen salgsside-profil');
    ok((await t.page.innerText('#price-source')).includes('Prisforslaget bygger på '), 'viser hvor mange priser forslaget bygger på');
    await t.page.evaluate(() => { window.__fetched = []; });
    await t.page.click('#btn-deep-search');
    await t.page.waitForFunction(() => !document.querySelector('#btn-deep-search')?.disabled, null, { timeout: 15000 });
    const deepFb = await t.page.evaluate(() => window.__fetched.filter((u) => u.includes('facebook.com')));
    ok(deepFb.length === 1, 'dyb søgning laver højst ét opslag på Facebook Marketplace: ' + deepFb.length);
    ok(true, 'Facebook vises blandt priskilderne');
    // L3 tæller salgsside-vinduer fra nul.
    await t.page.evaluate(() => { window.__pub = []; window.__pubDone = 0; window.__confirmed = false; });
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));

    console.log('\n[L3] Salgssiderne åbner med den lokale konto');
    await t.page.click('.tabs button:has-text("DBA")');
    await t.page.click('#btn-publish');
    await t.page.waitForFunction(() => window.__pubDone === 1, null, { timeout: 10000 });
    let pub = await t.page.evaluate(() => window.__pub);
    ok(pub.length === 1 && pub[0].url === 'https://www.dba.dk/create-item/start', 'DBA-opslag åbner DBAs opret-side');
    ok(pub[0].account === LOCAL_ACCOUNT, 'salgssiden får den faste lokale konto (godkendes af Android-delen)');
    ok(pub[0].script.includes('"price":' + price), 'udfylderen får prisen');
    await t.page.evaluate(() => { window.__stop = true; window.__pub = []; window.__pubDone = 0; });
    await t.page.click('#btn-publish-all');
    await t.page.waitForFunction(() => window.__pubDone > 0 && !publishing);
    ok(await t.page.evaluate(() => window.__pub.length === 1 && window.__pub[0].hasNext), 'Luk stopper ved første side og bevarer kladden');
    await t.page.evaluate(() => { window.__stop = false; });
    await t.page.evaluate(() => { window.__pub = []; window.__pubDone = 0; });
    await t.page.click('#btn-publish-all');
    await t.page.waitForFunction(() => window.__pubDone === 4, null, { timeout: 15000 });
    pub = await t.page.evaluate(() => window.__pub.map((p) => p.title));
    ok(JSON.stringify(pub) === '["DBA","GulogGratis","Tradera","eBay"]', 'Lav opslag på alle: én side ad gangen ' + JSON.stringify(pub));
    await t.page.uncheck('#upload-tradera');
    await t.page.evaluate(() => { window.__pub = []; window.__pubDone = 0; });
    await t.page.click('#btn-publish-all');
    await t.page.waitForFunction(() => window.__pubDone === 3 && !publishing);
    ok(await t.page.evaluate(() => settings.platforms.tradera && !window.__pub.some(p => p.title === 'Tradera')), 'fravalg på enkelt vare ændrer ikke indstillinger');
    ok(t.dialogs.length === 0, 'ingen Google-billedkontrol før salgssiden i lokal tilstand');

    console.log('\n[L4] Indstillinger og genstart');
    await t.page.click('[aria-label="Indstillinger"]');
    await t.page.waitForSelector('#btn-clear');
    ok(await t.page.locator('#btn-logout').count() === 0, 'ingen "Log ud"-knap uden server');
    await t.page.reload();
    await t.page.waitForSelector('.hist-item', { timeout: 10000 }).catch(() => {});
    ok(await t.page.locator('#btn-login').count() === 0, 'genstart åbner direkte uden login');
    ok(await t.page.locator('.hist-item').count() >= 1, 'varen er gemt i historikken efter genstart');
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
    await t.ctx.close();

    console.log('\n[L5] Opgradering fra 2.5.1 beholder gemte varer');
    t = await mk({ legacy: true });
    await t.page.evaluate(() => {
      localStorage.setItem('sr.marketsSeen', 'true');
      localStorage.setItem('sr.settings', JSON.stringify({ platforms: { dba: true, gul: true, ebay: true, tradera: false } }));
    });
    await t.page.reload();
    ok(!await t.page.isChecked('#market-tradera input'), 'fravalg bevares i login-guiden ved opdatering');
    await t.page.click('#markets-continue');
    await t.page.waitForSelector('.hist-item', { timeout: 10000 }).catch(() => {});
    ok(await t.page.locator('.hist-item').count() === 1, 'gammel historik er stadig synlig');
    await t.ctx.close();

    console.log('\n[L6] Secretlab-pris: reservedele tæller ikke, utilstrækkelige priser giver tomt skilt');
    const chair = JSON.stringify({
      product: 'Secretlab Titan Evo gaming chair', product_da: 'spillestol SECRET LAB TITAN EVO',
      product_type_da: 'spillestol', item_type: 'other', brand: 'SECRET LAB', model: 'TITAN EVO',
      condition_guess: 'used', search_en: 'Secret Lab Titan Evo', search_da: 'Secret Lab Titan Evo',
    });
    const partCards = Array.from({ length: 20 }, (_, i) =>
      `<article><h2>Nakkepude til Secretlab Titan Evo stol</h2><a href="/recommerce/forsale/item/${800 + i}">Se</a><span>${180 + i * 8} kr.</span></article>`).join('');
    const chairCards = [1900, 2400, 2700].map((amount, i) =>
      `<article><h2>Secretlab Titan Evo gamingstol i god stand</h2><a href="/recommerce/forsale/item/${900 + i}">Se</a><span>${amount} kr.</span></article>`);
    for (const cards of [chairCards, chairCards.slice(0, 1)]) {
      t = await mk({ ident: chair, ocr: { lines: [] }, ebay: '', dba: partCards + cards.join('') });
      await t.page.waitForSelector('#btn-camera');
      await addPhoto(t.page);
      ok(!(await t.page.locator('#app').innerText()).split('\n').some(line => line.trim() === 'null'), 'forsiden viser ingen null');
      await t.page.click('#btn-run');
      await t.page.locator('#c-model').waitFor();
      await t.page.click('#btn-confirm');
      await t.page.waitForSelector('#price-input');
      const shown = await t.page.inputValue('#price-input');
      const body = await t.page.locator('#app').innerText();
      ok((await t.page.evaluate(() => window.__fetched)).some((url) => url.includes('Secretlab%20TITAN%20EVO%20gamerstol')), 'DBA-søgning bruger mærke, model og varetype');
      ok(!body.includes('Nakkepude til Secretlab'), 'reservedele vises ikke som sammenligninger');
      if (cards.length === 3) {
        ok(shown === '2400' && body.includes('af 3 annoncer'), 'tre hele stole giver 2.400 kr. i denne test');
      } else {
        ok(shown === '' && body.includes('Intet sikkert prisforslag'), 'én hel stol giver intet automatisk prisforslag');
        await t.page.fill('#price-input', '2150');
        await t.page.click('#btn-refresh-prices');
        await t.page.waitForFunction(() => document.querySelector('[role=status]')?.textContent.includes('Priser opdateret'));
        ok(await t.page.inputValue('#price-input') === '2150', 'valgt pris bevares ved ny søgning');
      }
      ok(t.errors.length === 0, 'ingen JavaScript-fejl i stoleflowet');
      await t.ctx.close();
    }
  } catch (e) {
    fail++;
    console.log('TESTFEJL', e);
  }

  await browser.close();
  server.close();
  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  process.exit(fail ? 1 : 0);
})();
