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
    openPublisher: async (o) => { window.__pub.push(o); await sleep(30); window.__pubDone++; return { closed: true }; },
    deleteModel: async () => { st.downloaded = false; st.loaded = false; },
    load: async () => { await sleep(30); st.loaded = true; return { backend: 'gpu', ms: 30 }; },
    ocr: async ({ images }) => ({ images: images.map((_, i) => (i === 0 ? ocr : { w: 100, h: 100, lines: [] })), ms: 30, engine: 'mock-mlkit' }),
    generate: async ({ images, prompt, system }) => { window.__calls.push({ n: images.length, prompt, system }); await sleep(40); return { text: images.length ? ident : listing, ms: 40 }; },
    fetchPage: async ({ url }) => {
      window.__fetched.push(url); await sleep(30);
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
      ident: opts.ident || replies.ident, listing: opts.listing || replies.listing, ebay: fx.ebay, dba: fx.dba,
      downloaded: opts.downloaded !== false, onboarded: opts.onboarded !== false, legacy: !!opts.legacy,
      configuration: opts.configuration, ocr: LABEL,
    });
    await page.goto(url);
    return { ctx, page, errors, dialogs };
  };
  const addPhoto = async (page) => { await page.setInputFiles('#file-camera', photo); await page.waitForSelector('.shot'); };

  try {
    console.log('\n[L1] Lokal tilstand åbner uden login');
    let t = await mk({ onboarded: false, downloaded: false });
    await t.page.waitForSelector('#m-pick', { timeout: 10000 });
    ok(await t.page.locator('#btn-login').count() === 0, 'ingen login-skærm uden serveradresse');
    ok(await t.page.evaluate(() => window.SalgsAccount.mode === 'local' && !window.SalgsAccount.server), 'appen står i lokal tilstand');
    ok(await t.page.locator('#m-pick option').count() === 2, 'første start viser begge gratis modeller');
    const intro = await t.page.locator('#app').innerText();
    ok(intro.includes('Din AI kører på telefonen') && intro.includes('Vælg én af de to gratis modeller') &&
      intro.includes('Prisopslag bruger nettet') && intro.includes('trykke Udgiv på salgssiden') && intro.includes('log ind direkte på salgssiden'),
      'velkomsten forklarer lokal AI, modelvalg, prisopslag og udgivelse');
    ok(!intro.split('\n').some(line => line.trim() === 'null'), 'velkomsten viser ingen tom downloadfejl');
    await t.page.click('#btn-download');
    await t.page.waitForSelector('#btn-onboard', { timeout: 10000 });
    await t.page.click('#btn-onboard');
    await t.page.waitForSelector('#btn-camera');
    ok(true, 'efter modelvalg er kameraet klar');
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
    await t.ctx.close();

    console.log('\n[L2] Hele flowet på telefonen: billede → lokal annonce → brugeråbnede prissøgninger');
    t = await mk({});
    await t.page.waitForSelector('#btn-camera');
    await addPhoto(t.page);
    ok(await t.page.locator('#home-visual').count() === 0, 'billedsøgning (kræver server) vises ikke');
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    ok((await t.page.evaluate(() => window.__fetched)).length === 0, 'standardkladden sender ingen søgeord til markedspladser');
    ok((await t.page.inputValue('#l-title')).startsWith('Allied Telesis AT-FS750/48'), 'lokal annonce er klar uden prissøgning');
    ok(await t.page.inputValue('#price-input') === '', 'der gættes ikke en pris');
    ok(await t.page.locator('#facebook-export, a[href*="facebook.com"]').count() === 0, 'standardappen viser ikke Facebook Marketplace-kladden');
    const links = await t.page.locator('#local-price-links a').evaluateAll(nodes => nodes.map(a => ({
      host: new URL(a.href).host, href: a.href, rel: a.rel,
    })));
    ok(links.map(l => l.host).join(',') === 'www.dba.dk,www.guloggratis.dk,www.ebay.com,www.tradera.com,www.vinted.dk', 'resultatet viser fem officielle, brugeråbnede søgelinks');
    ok(links.every(l => decodeURIComponent(l.href).includes('Allied Telesis AT-FS750/48') &&
      l.rel.includes('noreferrer') && !l.href.includes('data:image')), 'søgelinkene har kun vareoplysninger, uden foto eller henviser');
    ok(await t.page.locator('#btn-refresh-prices, #btn-deep-search').count() === 0, 'lokal pilot kan ikke starte appens gamle automatisk prisopslag');
    await t.page.fill('#price-input', '150');
    await t.page.locator('.item-name').click();
    const price = await t.page.inputValue('#price-input');
    ok(Number(price) === 150, 'brugeren kan stadig selv sætte en pris: ' + price + ' kr.');
    ok(await t.page.locator('#btn-confirm').count() === 0, 'bekræftet vare går direkte til lokal annonce uden login');
    ok((await t.page.inputValue('#l-title')).startsWith('Allied Telesis AT-FS750/48'), 'annoncen har den rigtige vare');
    ok(t.dialogs.length === 0, 'ingen spørgsmål om at sende billeder til Google');
    ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));

    console.log('\n[L3] Salgssiderne åbner med den lokale konto');
    await t.page.click('.tabs button:has-text("DBA")');
    await t.page.click('#btn-publish');
    await t.page.waitForFunction(() => window.__pubDone === 1, null, { timeout: 10000 });
    let pub = await t.page.evaluate(() => window.__pub);
    ok(pub.length === 1 && pub[0].url === 'https://www.dba.dk/create-item/start', 'DBA-opslag åbner DBAs opret-side');
    ok(pub[0].account === LOCAL_ACCOUNT, 'salgssiden får den faste lokale konto (godkendes af Android-delen)');
    ok(pub[0].script.includes('"price":' + price), 'udfylderen får prisen');
    await t.page.evaluate(() => { window.__pub = []; window.__pubDone = 0; });
    await t.page.click('#btn-publish-all');
    await t.page.waitForFunction(() => window.__pubDone === 3, null, { timeout: 15000 });
    pub = await t.page.evaluate(() => window.__pub.map((p) => p.title));
    ok(JSON.stringify(pub) === '["DBA","GulogGratis","eBay"]', 'Lav opslag på alle: én side ad gangen ' + JSON.stringify(pub));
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
    await t.page.waitForSelector('.hist-item', { timeout: 10000 }).catch(() => {});
    ok(await t.page.locator('.hist-item').count() === 1, 'gammel historik er stadig synlig');
    await t.ctx.close();
  } catch (e) {
    fail++;
    console.log('TESTFEJL', e);
  }

  await browser.close();
  server.close();
  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  process.exit(fail ? 1 : 0);
})();
