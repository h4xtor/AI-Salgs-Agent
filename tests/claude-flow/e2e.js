const { chromium } = require('playwright');
const path = require('node:path');
const { serveApp } = require('../browser');
const { installAccountFixture, signInFixture } = require('../account-fixture');
const { serveMock } = require('./mock');
const { makeImages } = require('./mkimg');
const fx = require('../lokal-flow/fixtures');
let API;
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓', msg); } else { fail++; console.log('  ✗ FEJL:', msg); } };
const setMode = (page, m) => page.evaluate(([u, m]) => {
  window.__priceOutage = m.fail === 'research';
  return fetch(u + '/__mode', { method: 'POST', body: JSON.stringify(m) });
}, [API, m]);
const getLog = async (page) => (await (await fetch(API + '/__log')).json());

(async () => {
  const web = await serveApp();
  const mock = await serveMock();
  API = mock.url;
  const [photoA, photoB] = await makeImages();
  const browser = await chromium.launch();
  const mk = async (seed, scanLabel = false) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'], locale: 'da-DK' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text() + ' @ ' + JSON.stringify(m.location())); });
    page.on('dialog', (d) => d.accept());
    await page.route('**/v6/latest/DKK', (r) => r.fulfill({ json: fx.erapi })); // deterministiske kurser i tests
    seed = seed || { provider: 'anthropic' };
    if (seed) await page.addInitScript((s) => { if (!localStorage.getItem('sr.settings')) localStorage.setItem('sr.settings', JSON.stringify(s)); }, seed);
    await page.addInitScript(installAccountFixture);
    await page.addInitScript(() => {
      window.__priceFixture = ({ model }) => [100, 110, 120, 135, 40].map((price, i) => ({
        id: 'price-' + i, match: 'model', kilde: 'eBay DE', titel: model + ' #' + i,
        pris: price, valuta: 'USD', url: 'https://www.ebay.de/itm/12345678900' + i,
        type: 'udbudt', stand: i < 3 ? 'ny' : 'brugt', checkedAt: new Date().toISOString(),
      }));
    });
    if (scanLabel) await page.addInitScript(() => {
      window.__LOCALAI_MOCK = {
        ocr: async ({ images }) => ({ images: images.map((_, i) => ({
          lines: i === 0 ? [{ text: 'Allied Telesis', conf: 0.99 }, { text: 'Model: AT-FS750/48', conf: 0.99 }] : [],
        })) }),
      };
    });
    await page.goto(web.url);
    await signInFixture(page);
    await page.waitForSelector('#btn-camera');
    return { ctx, page, errors };
  };
  const seed = { provider: 'anthropic', anthropic: { key: 'test-key', model: 'claude-sonnet-5-5', baseUrl: API }, platforms: { ebay: true, dba: true, gul: true, tradera: true } };

  console.log('\n[1] Forside uden nøgle');
  let t = await mk();
  await t.page.screenshot({ path: path.join(__dirname, 'shots/01-home-nokey.png') });
  ok(await t.page.locator('text=Indsæt din API-nøgle').count() === 1, 'viser besked om manglende nøgle');
  ok(await t.page.locator('#btn-camera').count() === 1, 'har "Tag billede"-knap');
  ok(await t.page.locator('#file-camera').getAttribute('capture') === 'environment', 'kamera-input bruger bagkameraet');

  console.log('\n[2] Indstillinger via skærmen');
  await t.page.click('[aria-label="Indstillinger"]');
  await t.page.fill('#s-key', 'abc-123');
  await t.page.locator('details >> text=Avanceret').click();
  await t.page.fill('#s-base', API);
  await t.page.screenshot({ path: path.join(__dirname, 'shots/02-settings.png'), fullPage: true });
  await t.page.click('#btn-test');
  await t.page.waitForSelector('#toast.show');
  ok((await t.page.textContent('#toast')).includes('virker'), 'test af forbindelse lykkes: ' + (await t.page.textContent('#toast')));
  ok(await t.page.evaluate(() => JSON.parse(localStorage.getItem('sr.settings')).anthropic.key) === 'abc-123', 'nøglen gemmes');
  await t.page.click('#btn-settings-back');
  ok(await t.page.locator('text=Indsæt din API-nøgle').count() === 0, 'advarslen forsvinder med nøgle');
  await t.ctx.close();

  console.log('\n[2b] Sky: svar og rettet model på tjek-skærmen bruges (Codex-review)');
  t = await mk(seed);
  await setMode(t.page, { missing: true });
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.waitForSelector('#btn-confirm', { timeout: 20000 });
  await t.page.fill('#c-q0', '48 porte, 1U');
  await t.page.fill('#c-model', 'AT-FS750/48-XX');
  const nLog = (await getLog()).length;
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 20000 });
  const after = (await getLog()).slice(nLog);
  ok(after.some((e) => (e.userText || '').includes('48 porte, 1U')), 'brugerens svar kommer med i sky-annoncen');
  ok(await t.page.evaluate(() => window.__accountCalls.some((call) => call.path === '/v1/listings/prices' && call.data.model === 'AT-FS750/48-XX')), 'prisopslaget bruger den rettede model');
  await t.page.click('.tabs button:has-text("DBA")');
  ok((await t.page.inputValue('#l-desc')).includes('48 porte, 1U'), 'brugerens svar kommer med i DBA-udkastet med sky-AI');
  ok(!after.some((e) => e.tools && e.tools.length && /AT-FS750\/48 sold/.test(e.userText || '')), 'de gamle søgeord sendes ikke længere');
  await setMode(t.page, {});
  ok(t.errors.length === 0, 'ingen JS-fejl');
  await t.ctx.close();

  console.log('\n[3] Hele flowet: billeder → resultat');
  t = await mk(seed, true);
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.setInputFiles('#file-gallery', [photoB]);
  await t.page.waitForFunction(() => document.querySelectorAll('.shot').length === 2);
  ok(true, '2 billeder tilføjet');
  await t.page.selectOption('#f-stand', 'Ny');
  await t.page.fill('#f-notes', 'følger med strømkabel. Æøå');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/03-home-photos.png'), fullPage: true });
  const logBefore = (await getLog()).length;
  await t.page.click('#btn-run');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/04-working.png') });
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 20000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/05-result.png'), fullPage: true });
  ok((await t.page.textContent('.item-name')).includes('AT-FS750/48'), 'varen genkendes');
  ok(await t.page.inputValue('#price-input') === '650', 'valgt pris = 650 kr (normalt salg = midtpris 726 minus 10 %): ' + await t.page.inputValue('#price-input'));
  const stats = await t.page.textContent('.stats');
  ok(/fra 3 (?:danske )?annoncer/.test(stats) && (await t.page.textContent('.range')).includes('653'), 'viser midtpris 653 af 3 aktuelle annoncer: ' + stats.trim());
  ok(await t.page.locator('details.comps li').count() === 5, '5 sammenligninger fra prisopslaget kan inspiceres');
  await t.page.click('.tabs button:has-text("eBay")');
  ok((await t.page.textContent('#panel-price')).includes('Pris: 98 USD'), 'eBay-pris 98 USD: ' + (await t.page.textContent('#panel-price')));
  ok((await t.page.textContent('#panel-price')).includes('bud fra ca. 88 USD') && !(await t.page.textContent('#panel-price')).includes('null'), 'eBay-minimumsbud 88 USD, ingen "null"-tekst');
  ok(await t.page.inputValue('#l-title') .then(v => v.startsWith('Allied Telesis AT-FS750/48')), 'eBay-overskrift udfyldt');
  const lg = await getLog();
  const flow = lg.slice(logBefore).filter(l => l.url === '/v1/messages');
  ok(flow.length === 2, 'to AI-kald til syn og annoncetekst (' + flow.length + ')');
  ok(flow[0].images === 2 && flow[0].imgOk, 'billederne sendes som JPEG base64 til visionskaldet');
  ok(await t.page.evaluate(() => window.__accountCalls.some((call) => call.path === '/v1/listings/prices')), 'prissøgning går direkte gennem den godkendte backend');
  ok(flow[0].headers.ver === '2023-06-01' && flow[0].headers.dangerous === 'true' && flow[0].model === 'claude-sonnet-5-5', 'rigtige headers og model');

  console.log('\n[4] Prisskilt og faner');
  await t.page.click('.seg button:has-text("God tid")');
  ok(await t.page.inputValue('#price-input') === '720', 'God tid (få annoncer: +10 %) → 720');
  await t.page.click('.seg button:has-text("Hurtigt salg")');
  ok(await t.page.inputValue('#price-input') === '590', 'Hurtigt salg (få annoncer: -10 %) → 590');
  await t.page.click('[aria-label="Hæv prisen"]');
  ok(await t.page.inputValue('#price-input') === '600', '+ Dyrere → 600');
  await t.page.fill('#price-input', '999');
  ok((await t.page.textContent('#panel-price')).includes('Pris: 150 USD'), 'manuel pris 999 → 150 USD i eBay-panelet: ' + (await t.page.textContent('#panel-price')));
  ok((await t.page.textContent('#fx-hint')).includes('exchangerate-api.com, 2026-11-23'), 'valutakurser vises med kilde og dato: ' + (await t.page.textContent('#fx-hint')));
  await t.page.click('.tabs button:has-text("DBA")');
  ok((await t.page.textContent('#panel-price')) === 'Pris: 999 kr.', 'DBA viser præcis "Pris: 999 kr."');
  ok((await t.page.inputValue('#l-desc')).includes('Æøå'), 'æøå vises korrekt');
  await t.page.click('.tabs button:has-text("Tradera")');
  ok((await t.page.textContent('#panel-price')).includes('SEK') && !(await t.page.textContent('#panel-price')).includes('null'), 'Tradera viser SEK uden "null": ' + (await t.page.textContent('#panel-price')));
  await t.page.click('.tabs button:has-text("eBay")');
  await t.page.fill('#l-title', 'x'.repeat(85));
  ok(await t.page.locator('.counter.over').count() === 1, 'tegntæller markerer for lang eBay-titel');
  await t.page.fill('#l-title', 'Min titel');
  await t.page.click('[aria-label="Kopiér overskrift"]');
  ok(await t.page.evaluate(() => navigator.clipboard.readText()) === 'Min titel', 'kopiér overskrift lægger teksten på udklipsholderen');
  await t.page.click('[aria-label="Kopiér beskrivelse"]');
  ok((await t.page.evaluate(() => navigator.clipboard.readText())).includes('Buyer pays shipping'), 'kopiér beskrivelse virker');
  await t.page.screenshot({ path: path.join(__dirname, 'shots/06-result-edited.png'), fullPage: true });

  console.log('\n[5] Historik overlever genstart');
  await t.page.reload();
  await signInFixture(t.page);
  await t.page.waitForSelector('#price-input');
  await t.page.evaluate(() => go('overview'));
  ok(await t.page.locator('.hist-item').count() === 1, 'seneste vare ligger i historikken');
  ok((await t.page.textContent('.hist-price')).includes('999'), 'gemt pris (ændret) huskes: ' + (await t.page.textContent('.hist-price')));
  await t.page.click('.hist-item');
  ok(await t.page.inputValue('#price-input') === '999', 'åbner varen igen med ændret pris');
  await t.page.click('.tabs button:has-text("eBay")');
  ok(await t.page.inputValue('#l-title') === 'Min titel', 'ændret overskrift huskes');
  ok(t.errors.length === 0, 'ingen JS-fejl i konsollen' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
  await t.ctx.close();

  console.log('\n[6] Sikkerhedskontrol før sky-AI');
  t = await mk(seed);
  await t.page.evaluate(() => { window.__moderationStatus = 422; });
  const beforeModeration = (await getLog()).length;
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.waitForSelector('text=Billedet blev afvist af sikkerhedskontrollen');
  ok((await getLog()).length === beforeModeration, 'afvist billede sendes ikke til sky-AI');
  await setMode(t.page, {});
  await t.ctx.close();

  console.log('\n[7] Fejlvej: afvist nøgle');
  t = await mk(seed);
  await setMode(t.page, { fail: '401' });
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.waitForSelector('.notice.warn', { timeout: 10000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/07-error-auth.png') });
  ok((await t.page.textContent('.notice.warn')).includes('API-nøglen blev afvist'), 'fejlen forklarer hvad der er galt');
  ok(await t.page.locator('button:has-text("Åbn indstillinger")').count() === 1, 'tilbyder at åbne indstillinger');
  await t.page.click('button:has-text("Tilbage til billederne")');
  ok(await t.page.locator('.shot').count() === 1, 'billederne er bevaret efter fejl');
  await setMode(t.page, {});
  await t.ctx.close();

  console.log('\n[8] Delvis fejl: annoncerne fejler, priserne virker');
  t = await mk(seed);
  await setMode(t.page, { fail: 'listings' });
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 20000 });
  ok(Number(await t.page.inputValue('#price-input')) > 0, 'prisen udfyldes automatisk');
  await t.page.click('.tabs button:has-text("DBA")');
  ok((await t.page.inputValue('#l-title')).length > 0, 'DBA-udkastet vises trods fejl på de udenlandske annoncer');
  ok(await t.page.locator('button:has-text("Skriv annoncerne igen")').count() === 1, 'viser "Skriv annoncerne igen"');
  await setMode(t.page, {});
  await t.page.click('button:has-text("Skriv annoncerne igen")');
  await t.page.click('.tabs button:has-text("eBay")', { timeout: 10000 });
  ok((await t.page.inputValue('#l-title')).startsWith('Allied Telesis AT-FS750/48'), 'eBay-annoncen skrives ved andet forsøg');
  await t.ctx.close();

  console.log('\n[9] Delvis fejl: prissøgning fejler');
  t = await mk(seed);
  await setMode(t.page, { fail: 'research' });
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('.item-name', { timeout: 20000 });
  await t.page.screenshot({ path: path.join(__dirname, 'shots/08-result-noprice.png'), fullPage: true });
  ok(await t.page.locator('text=Ingen priser fundet').count() === 1, 'forklarer at der ingen priser er');
  await t.page.click('.tabs button:has-text("eBay")');
  await t.page.fill('#price-input', '500');
  ok((await t.page.textContent('#panel-price')).includes('76 USD'), 'egen pris kan skrives ind (500 kr → 76 USD)');
  await setMode(t.page, {});
  await t.ctx.close();

  console.log('\n[10] OpenAI-kompatibel (OpenRouter)');
  t = await mk({ provider: 'openai', openai: { key: 'or-key', model: 'google/gemini-x:online', baseUrl: API + '/v1' }, platforms: { ebay: true, dba: false, gul: false, tradera: false } });
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 20000 });
  ok(Number(await t.page.inputValue('#price-input')) > 0, 'pris udfyldt via chat/completions');
  const oa = (await getLog()).filter(l => l.url === '/v1/chat/completions');
  ok(oa.length >= 2 && oa[0].headers.auth === 'Bearer or-key' && oa[0].images === 1, 'Bearer-nøgle og billede sendt i image_url-format');
  ok(await t.page.locator('.tabs button').count() === 1, 'kun valgte sider får faner (kun eBay)');
  await t.ctx.close();

  console.log('\n[11] Billedgrænse og fjernelse');
  t = await mk(seed);
  await t.page.setInputFiles('#file-gallery', Array(10).fill(photoA));
  await t.page.waitForFunction(() => document.querySelectorAll('.shot').length === 8);
  await t.page.waitForTimeout(500);
  ok(await t.page.locator('.shot').count() === 8, 'højst 8 billeder');
  await t.page.click('.shot button >> nth=0');
  ok(await t.page.locator('.shot').count() === 7, 'fjern-knap virker');
  await t.ctx.close();

  console.log('\n[12] Androids tilbage-knap');
  t = await mk(seed, true);
  await t.page.setInputFiles('#file-camera', photoA);
  await t.page.waitForSelector('.shot');
  await t.page.click('#btn-run');
  await t.page.click('#btn-confirm');
  await t.page.waitForSelector('#price-input', { timeout: 20000 });
  await t.page.goBack();
  ok(await t.page.locator('.photo-steps [aria-current]').innerText().then(x => x.includes('Foto')) && await t.page.locator('#price-input').count() === 0, 'tilbage fra resultat går til forsiden (ikke en tom side)');
  await t.page.goForward();
  ok(await t.page.locator('#price-input').count() === 1, 'frem igen viser resultatet');
  await t.page.click('[aria-label="Indstillinger"]');
  await t.page.goBack();
  ok(await t.page.locator('#price-input').count() === 1, 'tilbage fra indstillinger går til resultatet');
  ok(t.errors.length === 0, 'ingen JS-fejl' + (t.errors.length ? ': ' + t.errors.join(' | ') : ''));
  await t.ctx.close();

  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  await browser.close();
  web.server.close();
  mock.server.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TESTFEJL', e); process.exit(2); });
