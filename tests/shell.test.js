const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const { serveApp } = require('./browser');

let browser, http;
before(async () => { http = await serveApp(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await new Promise(resolve => http ? http.server.close(resolve) : resolve()); });

const comp = (kilde, pris, type = 'udbudt', extra = {}) => ({ kilde, pris, type, valuta: 'DKK', stand: 'brugt', match: 'model', titel: kilde + ' ' + pris, url: 'https://www.dba.dk/' + pris, id: kilde + pris, ...extra });
async function open(t, { reducedMotion = 'reduce', history = [], url = http.url } = {}) {
  const page = await browser.newPage({ reducedMotion, viewport: { width: 384, height: 782 } });
  t.after(() => page.close());
  await page.route('**/*', route => route.request().url().startsWith(url + '/') ? route.continue() : route.abort());
  await page.addInitScript((items) => {
    for (const key of ['sr.onboarded', 'sr.marketsSeen', 'sr.marketsGuide']) localStorage.setItem(key, 'true');
    localStorage.setItem('sr.history', JSON.stringify(items));
    window.__LOCALAI_MOCK = { status: async () => ({ downloaded: true, loaded: true, freeBytes: 50e9 }), fetchPage: async () => ({ html: '' }), openPublisher: async () => ({ closed: true }) };
  }, history);
  await page.goto(url);
  await page.locator('#btn-camera').waitFor();
  return page;
}
const saved = (comps, extra) => ({ id: 'a', ts: 1, name: 'RAM 8 GB', priceDkk: 360, strategy: 'marked', target: 'brugt', stand: 'Brugt, god stand', thumb: '', thumbs: [],
  ident: { vare: 'RAM', model: 'X1', maerke: 'SK hynix', itemType: 'electronics' }, comps, listings: { dba: { titel: 'RAM', beskrivelse: 'x' } }, ...extra });

test('back never closes the app: one step at a time, and it stays on the front page', async t => {
  const page = await open(t, { history: [saved([])] });
  const back = () => page.evaluate(() => window.appBack());
  await page.locator('#btn-overview').click();
  await page.locator('.hist-item').click();
  await page.locator('#price-input').waitFor();
  assert.equal(await back(), true);
  await page.locator('.overview-row').waitFor();
  await back();
  await page.locator('#btn-camera').waitFor();
  assert.equal(await back(), true);
  assert.match(await page.locator('#toast').innerText(), /forsiden/);
  assert.equal(await page.locator('#btn-camera').count(), 1);
});

test('back closes an open dialog before it leaves the screen', async t => {
  const page = await open(t);
  await page.evaluate(() => { go('settings'); const d = document.createElement('dialog'); document.body.append(d); d.showModal(); window.appBack(); });
  assert.deepEqual(await page.evaluate(() => [screen, document.querySelectorAll('dialog[open]').length]), ['settings', 0]);
});

test('the opening shows the name, leaves by itself and is skipped by a tap', async t => {
  const { server, url } = await serveApp({ opening: true });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const page = await open(t, { url, reducedMotion: 'no-preference' });
  assert.match(await page.locator('#opening').innerText(), /AI Salgs Agent/);
  await page.locator('#opening').waitFor({ state: 'detached', timeout: 4000 });
  // Med bevægelser slået fra i Android vises det færdige billede i stedet.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  assert.match(await page.locator('#opening').innerText(), /450 kr\.[\s\S]*AI Salgs Agent/);
  await page.locator('#opening').click({ position: { x: 20, y: 20 } });
  await page.locator('#opening').waitFor({ state: 'detached', timeout: 1000 });
});

test('a console is priced from the consoles, not from the games that carry its name', async t => {
  const page = await open(t);
  const prices = [70, 90, 135, 135, 240, 1300, 1400, 1500, 1600, 1700].map(p => comp('DBA', p));
  const [console5, bag] = await page.evaluate(list => ['spillekonsol', 'taske'].map(typeDa => assessPrice({ vare: 'Nintendo Switch', typeDa, itemType: 'electronics', maerke: 'Nintendo', model: 'Switch' }, list, 'brugt')), prices);
  assert.deepEqual([console5.stats?.n, console5.stats?.min, console5.priceCheck], [5, 1170, null]);
  assert.equal(bag.priceCheck.reason, 'groups', 'andre varer spørger stadig sælgeren');
});

test('Danish listings set the price, and every sales site shows its own price', async t => {
  const page = await open(t);
  const comps = [comp('DBA', 380), comp('DBA', 400), comp('DBA', 420), ...[150, 160, 170, 180].map(p => comp('Tradera', p, 'solgt', { soldAt: '2026-12-20T18:00:00Z' })), comp('eBay', 240)];
  const result = await page.evaluate(list => {
    const stats = computeStats(list, 'brugt');
    const few = computeStats(list.slice(2), 'brugt'); // kun én dansk annonce: så bruges de solgte
    state.result = { id: 'x', ident: { vare: 'RAM', model: 'X1', itemType: 'electronics' }, name: 'RAM', comps: list, stats, target: 'brugt', strategy: 'marked', priceDkk: 360, listings: {}, nypris: { pris: 350, valuta: 'DKK', kilde: 'Butik' }, sources: { gul: { ok: true }, vinted: { ok: false } } };
    go('result');
    return [stats.n, stats.danish, few.n, few.usedSold];
  }, comps);
  assert.deepEqual(result, [3, true, 4, true]);
  const rows = await page.locator('.site-row').evaluateAll(els => els.map(el => el.querySelector('.site-name').innerText + ' ' + el.querySelector('.site-price').innerText));
  assert.deepEqual(rows.map(r => r.replace(/\s+/g, ' ')), ['DBA 3 til salg nu 400 kr. typisk', 'Tradera 4 solgt 165 kr. solgt til', 'eBay 1 til salg nu 240 kr. typisk', 'Fra ny i butik Butik 350 kr.']);
  assert.match(await page.innerText('#price-source'), /Ingen fundet på GulogGratis[\s\S]*Kunne ikke læse Vinted/);
  assert.equal(await page.locator('#above-new').isVisible(), true, 'siger til, når prisen er højere end fra ny');
});
