// Gammel tilstand må aldrig blandes med en ny vare: tilbage-knappen, gamle opslag,
// manuelle priser og dyb søgning. Kører appen i en browser med simuleret telefon.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { serveApp } = require('../browser');
const { makeImages } = require('../claude-flow/mkimg');
const fx = require('./fixtures.js');
const replies = JSON.parse(fs.readFileSync(path.join(__dirname, 'model-replies.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FEJL:', m); } };
const LABEL = { w: 1659, h: 2212, lines: [{ text: 'Brand: Allied Telesis', conf: 0.9, box: [300, 400, 500, 80] }, { text: 'Model AT-FS750/48', conf: 0.95, box: [320, 1500, 520, 60] }] };

function phoneMock({ ident, listing, ebay, dba, ocr, confirmFirst }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  localStorage.setItem('sr.onboarded', 'true');
  localStorage.setItem('sr.marketsSeen', 'true');
  if (confirmFirst) localStorage.setItem('sr.settings', JSON.stringify({ confirmFirst: true }));
  window.__pub = []; window.__fetched = []; window.__hold = false;
  window.__LOCALAI_MOCK = {
    status: async () => ({ downloaded: true, partialBytes: 0, loaded: true, backend: 'gpu' }),
    addListener: async () => ({ remove() {} }), load: async () => ({ backend: 'gpu' }),
    ocr: async ({ images }) => ({ images: images.map((_, i) => (i === 0 ? ocr : { w: 100, h: 100, lines: [] })), ms: 1, engine: 'mock' }),
    generate: async ({ images }) => { await sleep(20); return { text: images.length ? ident : listing }; },
    fetchPage: async ({ url }) => {
      window.__fetched.push(url);
      // Prissøgningen kan holdes tilbage, så testen kan trykke tilbage midt i en kørsel.
      while (window.__hold) await sleep(20);
      await sleep(20);
      return { html: url.includes('ebay') ? ebay : url.includes('guloggratis') ? '<html></html>' : dba, finalUrl: url, title: 'x' };
    },
    openPublisher: async (o) => { window.__pub.push(o); return { closed: true }; },
  };
}

(async () => {
  const { server, url } = await serveApp();
  const [photoA, photoB] = await makeImages();
  const browser = await chromium.launch();
  const mk = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'da-DK' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.route('**/v6/latest/DKK', (r) => r.fulfill({ json: fx.erapi }));
    await page.addInitScript(phoneMock, { ident: replies.ident, listing: replies.listing, ebay: fx.ebay, dba: fx.dba, ocr: LABEL, confirmFirst: !!opts.confirmFirst });
    await page.goto(url);
    await page.waitForSelector('#btn-camera');
    return { ctx, page, errors };
  };
  const addPhoto = async (page, file) => { await page.setInputFiles('#file-camera', file); await page.waitForSelector('.shot'); };

  try {
    console.log('\n[S1] Tilbage efter "Ny vare" viser aldrig den gamle vares tjek-skærm');
    let t = await mk({ confirmFirst: true });
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
    await t.page.click('#btn-confirm');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    await t.page.click('#btn-home');
    await addPhoto(t.page, photoB);
    let staleConfirm = false;
    // Tryk tilbage gennem appens egen historik (ikke ud af appen til en tom side).
    for (let i = 0; i < 6 && await t.page.evaluate(() => navDepth > 0); i++) {
      await t.page.goBack(); await t.page.waitForTimeout(120);
      if (await t.page.locator('#btn-confirm').count()) { staleConfirm = true; break; }
    }
    ok(!staleConfirm, 'den gamle vares "Er det rigtigt?"-skærm kommer ikke tilbage med det nye foto');
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();

    console.log('\n[S1b] Tjek-skærm → Tilbage → nyt foto → tilbage viser ikke den gamle tjek-skærm');
    t = await mk({ confirmFirst: true });
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
    await t.page.click('[aria-label="Tilbage"]');
    await t.page.waitForSelector('#btn-run');
    await t.page.click('[aria-label="Fjern billede 1"]');
    await addPhoto(t.page, photoB);
    staleConfirm = false;
    for (let i = 0; i < 6 && await t.page.evaluate(() => navDepth > 0); i++) {
      await t.page.goBack(); await t.page.waitForTimeout(120);
      if (await t.page.locator('#btn-confirm').count()) { staleConfirm = true; break; }
    }
    ok(!staleConfirm, 'efter fotoskift kommer den gamle tjek-skærm ikke tilbage');
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();

    console.log('\n[S2] Tilbage fra "Arbejder" til tjek-skærmen stopper prissøgningen');
    t = await mk({ confirmFirst: true });
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#btn-confirm', { timeout: 10000 });
    await t.page.evaluate(() => { window.__hold = true; });
    await t.page.click('#btn-confirm');
    await t.page.waitForSelector('#btn-stop');
    await t.page.waitForFunction(() => window.__fetched.length >= 3);
    await t.page.goBack();
    await t.page.waitForSelector('#btn-confirm');
    await t.page.fill('#c-query', 'Allied Telesis AT-FS750/48 switch');
    await t.page.evaluate(() => { window.__hold = false; });
    await t.page.click('#btn-confirm');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    const usedQuery = await t.page.evaluate(() => state.result.ident.searchQuery);
    ok(usedQuery === 'Allied Telesis AT-FS750/48 switch', 'resultatet har det rettede søgeord: ' + usedQuery);
    const searched = await t.page.evaluate(() => window.__fetched.filter((u) => u.includes('ebay')).map((u) => decodeURIComponent(u)));
    ok(searched.length === 2 && searched[1].includes('AT-FS750/48 switch'), 'priserne er faktisk søgt igen med det rettede søgeord: ' + JSON.stringify(searched));
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();

    console.log('\n[S3] Et gammelt opslag udgives aldrig med en anden vares fotos');
    t = await mk();
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    const dataA = await t.page.evaluate(() => state.photos[0].dataUrl);
    await t.page.goBack(); await t.page.waitForSelector('#btn-run');
    await t.page.click('[aria-label="Fjern billede 1"]');
    await addPhoto(t.page, photoB);
    const dataB = await t.page.evaluate(() => state.photos[0].dataUrl);
    await t.page.click('.hist-item');
    await t.page.waitForSelector('#btn-publish');
    await t.page.click('.tabs button:has-text("DBA")');
    await t.page.click('#btn-publish');
    await t.page.waitForFunction(() => window.__pub.length === 1, null, { timeout: 10000 });
    const script = await t.page.evaluate(() => window.__pub[0].script);
    ok(dataA !== dataB, 'testen bruger to forskellige fotos');
    ok(!script.includes(dataB), 'DBA får ikke den nye vares foto');
    ok(script.includes(dataA), 'DBA får den rigtige vares foto i fuld størrelse');
    await t.page.click('#btn-fix');
    await t.page.waitForSelector('#btn-confirm');
    const fixPhoto = await t.page.evaluate(() => state.photos[0].dataUrl);
    ok(fixPhoto !== dataB, '"Forkert vare? Ret og søg igen" bruger ikke den nye vares foto');
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();

    console.log('\n[S4] Manuel sammenligning forstår danske tal');
    t = await mk();
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#price-input', { timeout: 15000 });
    const addComp = async (price, currency = 'DKK') => {
      await t.page.evaluate(() => { document.querySelector('#manual-comp').open = true; });
      await t.page.fill('#mc-title', 'Allied Telesis AT-FS750/48 manuel ' + price);
      await t.page.fill('#mc-price', price);
      await t.page.selectOption('#mc-currency', currency);
      await t.page.click('#btn-add-comp');
      return t.page.evaluate(() => { const m = state.result.comps.filter((c) => c.manual); return m.length ? m[m.length - 1].pris : null; });
    };
    ok(await addComp('1.299') === 1299, '"1.299" kr. = 1.299 kr. (ikke 1,30 kr.)');
    ok(await addComp('1.299,50') === 1299.5, '"1.299,50" kr. godtages');
    ok(await addComp('149,95') === 149.95, '"149,95" kr. = 149,95 kr.');
    ok(await addComp('12.50', 'USD') === 12.5, '"12.50" USD = 12,50 USD');
    ok(await addComp('1.299,-') === 1299, '"1.299,-" kr. = 1.299 kr.');
    const manualCount = await t.page.evaluate(() => state.result.comps.filter((c) => c.manual).length);
    ok(manualCount === 5, 'alle fem manuelle sammenligninger er gemt: ' + manualCount);

    console.log('\n[S5] Den viste udenlandske pris er den, der udfyldes');
    const priceMatch = await t.page.evaluate(() => [149, 1000, 3333, 25000].every((d) => {
      const usd = convertedPrice('ebay', d), sek = convertedPrice('tradera', d);
      return platformPrice('ebay', d).main === `${fmt(usd)} USD` && platformPrice('tradera', d).main === `${fmt(sek)} SEK`;
    }));
    ok(priceMatch, 'visning og udfyldning bruger samme afrunding for USD og SEK');
    await t.page.evaluate(() => setPrice(1000));
    const filled = await t.page.evaluate(() => { const d = publishData('dba'); return [d.priceForeign, d.priceSek, convertedPrice('ebay', 1000), convertedPrice('tradera', 1000)]; });
    ok(filled[0] === filled[2] && filled[1] === filled[3], 'formularen får de viste priser: ' + JSON.stringify(filled));

    console.log('\n[S6] Dyb søgning beholder manuelle priser, der tilføjes undervejs');
    await t.page.evaluate(() => { window.__hold = true; });
    await t.page.click('#btn-deep-search');
    await t.page.waitForFunction(() => window.__fetched.length > 0);
    const before = await t.page.evaluate(() => window.__fetched.length);
    await t.page.waitForFunction((n) => window.__fetched.length > n - 1, before);
    await addComp('777');
    const refreshBlocked = await t.page.evaluate(async () => { const n = window.__fetched.length; await refreshPrices(); return window.__fetched.length === n; });
    ok(refreshBlocked, '"Opdater priser" starter ikke, mens dyb søgning kører');
    await t.page.evaluate(() => { window.__hold = false; });
    await t.page.waitForFunction(() => !deepSearching, null, { timeout: 20000 });
    const kept = await t.page.evaluate(() => state.result.comps.filter((c) => c.manual).map((c) => c.pris));
    ok(kept.includes(777), 'manuel pris tilføjet under dyb søgning er bevaret: ' + JSON.stringify(kept));
    ok(kept.length === 6, 'alle seks manuelle priser er bevaret: ' + kept.length);
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();

    console.log('\n[S7] Tilbehør i beskrivelsen stopper ikke udgivelsen, et våben i overskriften gør');
    t = await mk();
    await addPhoto(t.page, photoA);
    await t.page.click('#btn-run');
    await t.page.waitForSelector('#btn-publish', { timeout: 15000 });
    await t.page.click('.tabs button:has-text("DBA")');
    await t.page.fill('#l-desc', 'Pæn og velholdt. Medfølger pistol og lanse fra den gamle højtryksrenser. Kan afhentes i Kolding.');
    await t.page.click('#btn-publish');
    await t.page.waitForFunction(() => window.__pub.length === 1, null, { timeout: 10000 }).catch(() => {});
    ok(await t.page.evaluate(() => window.__pub.length) === 1, 'salgssiden åbnes, selv om beskrivelsen nævner "pistol og lanse"');
    await t.page.waitForFunction(() => !publishing, null, { timeout: 10000 });
    await t.page.fill('#l-title', 'Glock 17 pistol');
    await t.page.click('#btn-publish');
    await t.page.waitForTimeout(400);
    ok(await t.page.evaluate(() => window.__pub.length) === 1, 'et våben i overskriften stopper stadig udgivelsen');
    ok(t.errors.length === 0, 'ingen JS-fejl: ' + t.errors.join(' | '));
    await t.ctx.close();
  } catch (e) {
    fail++; console.log('  ✗ FEJL: testen stoppede:', e.message);
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  process.exit(fail ? 1 : 0);
})();
