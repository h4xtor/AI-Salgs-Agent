const { chromium } = require('playwright');
const fx = require('./fixtures.js');
const path = require('node:path');
const { root } = require('../browser');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FEJL:', m); } };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent('<html><body></body></html>');
  await p.addScriptTag({ path: path.join(root, 'item-names.js') });
  await p.addScriptTag({ path: path.join(root, 'price-filter.js') });
  await p.addScriptTag({ path: path.join(root, 'market.js') });
  console.log('[Priser]');
  const cases = [['DKK 1,075.27', 1075.27, 'DKK'], ['$20.00', 20, 'USD'], ['1.200 kr.', 1200, 'DKK'], ['EUR 12,50', 12.5, 'EUR'], ['2.500 kr.', 2500, 'DKK'], ['750 kr.', 750, 'DKK'], ['DKK 372.99', 372.99, 'DKK'], ['£1,200', 1200, 'GBP'], ['SEK 1 250', 1250, 'SEK']];
  for (const [t, v, c] of cases) { const r = await p.evaluate((t) => Market.parsePrice(t), t); ok(r && Math.abs(r.value - v) < 0.001 && r.currency === c, `"${t}" → ${v} ${c} (fik ${JSON.stringify(r)})`); }
  ok(await p.evaluate(() => Market.parsePrice('DKK 100.00 to DKK 200.00')) === null, 'prisinterval springes over');
  console.log('[Samme model]');
  const m = await p.evaluate(() => { const f = Market.makeMatcher({ model: 'AT-FS750/48' }); return ['Allied Telesis AT-FS750 48 port', 'AT-FS750/16 switch', 'FS750/48 webs', 'AT-FS750/480 x', 'Netgear FS750T2', 'AT-FS750/48 48-Port', 'xAT-FS750/48'].map(f); });
  ok(JSON.stringify(m) === '[true,false,true,false,false,true,true]', 'matcher: ' + JSON.stringify(m));
  const m2 = await p.evaluate(() => { const f = Market.makeMatcher({ model: '', product: 'Sony PlayStation 5 Slim disc' }); return ['PS5 Sony PlayStation 5 Slim Disc edition', 'Sony PlayStation 4 slim']. map(f); });
  ok(JSON.stringify(m2) === '[true,false]', 'matcher uden modelnummer: ' + JSON.stringify(m2));
  console.log('[eBay-side]');
  const e = await p.evaluate((h) => Market.parseEbay(h), fx.ebay);
  ok(e.length === 8, `8 annoncer læst (pladsholder og prisinterval sprunget over): ${e.length}`);
  ok(e[0].titel === 'Allied Telesis AT-FS750/48-Port 10/100 Mbps WebSmart Switch' && e[0].pris === 372.99 && e[0].stand === 'brugt' && e[0].url === 'https://www.ebay.com/itm/111', 'første annonce korrekt: ' + JSON.stringify(e[0]));
  ok(e.find((x) => x.url.endsWith('/333')).stand === 'ny', '"New (Other)" = ny');
  ok(e.find((x) => x.url.endsWith('/888')).stand === 'defekt', '"For parts" = defekt');
  console.log('[DBA-side]');
  const d = await p.evaluate((h) => Market.parseDba(h), fx.dba);
  ok(d.length === 3 && d[1].pris === 1200 && d[1].url === 'https://www.dba.dk/recommerce/forsale/item/2', 'DBA: 3 annoncer, 1.200 kr. læst rigtigt: ' + JSON.stringify(d[1]));
  console.log('[Hele søgningen]');
  const r = await p.evaluate(async ([eb, db]) => Market.research({ model: 'AT-FS750/48', searchQuery: 'Allied Telesis AT-FS750/48' }, async (u) => u.includes('ebay') ? { html: eb, finalUrl: u, title: 'x | eBay' } : { html: db, finalUrl: u, title: 'DBA' }), [fx.ebay, fx.dba]);
  ok(r.comps.length === 4, '4 sammenlignelige (3 eBay + 1 DBA): ' + r.comps.map((c) => c.pris).join(', '));
  ok(r.sources.ebay.found === 8 && r.sources.ebay.matched === 3 && r.sources.dba.matched === 1, 'kilde-tal: ' + JSON.stringify(r.sources));
  const blocked = await p.evaluate(async (db) => Market.research({ model: 'AT-FS750/48' }, async (u) => u.includes('ebay') ? { html: '<html></html>', finalUrl: 'https://signin.ebay.com/ws/x', title: 'Sign in or Register | eBay' } : { html: db, finalUrl: u, title: 'DBA' }), fx.dba);
  ok(!blocked.sources.ebay.ok && /login/.test(blocked.sources.ebay.error) && blocked.sources.dba.ok, 'login-side genkendes, DBA bruges stadig');
  const unavailable = await p.evaluate(async () => Market.research({ model: 'AT-FS750/48' },
    async (u) => ({ html: '<p>net::ERR_NAME_NOT_RESOLVED</p>', finalUrl: u, title: 'Webpage not available' })));
  ok(Object.values(unavailable.sources).every((source) => !source.ok && /ikke åbnes/.test(source.error)),
    'Androids netværksfejlside tæller ikke som tomt søgeresultat');
  ok(await p.evaluate(() => Market.searchUrls('Allied Telesis AT-FS750/48').ebay) === 'https://www.ebay.com/sch/i.html?_nkw=Allied%20Telesis%20AT-FS750%2F48&_ipg=120', 'eBay-søgeadresse');
  console.log('[Dubletter]');
  const dbaCard = (id, title, price) => `<article><h2>${title}</h2><span>${price}</span><a href="/recommerce/forsale/item/${id}">x</a></article>`;
  const gulCard = (id, title, price) => `<article><a href="/annonce/${id}/slug"><h4>${title}</h4><p>${price}</p></a></article>`;
  const wrap = (body) => `<html><body>${body}</body></html>`;
  const dupIdent = { vare: 'Kontorstol', searchQuery: 'office chair', searchQueryDa: 'kontorstol' };
  const crossDup = await p.evaluate(async ([ident, dba, gul]) => {
    const fetchPage = async (u) => ({ html: u.includes('ebay') ? '<html></html>' : u.includes('guloggratis') ? gul : dba, finalUrl: u, title: 'x' });
    return Market.research(ident, fetchPage);
  }, [dupIdent, wrap(dbaCard(11, 'Kontorstol sort', '200 kr.')), wrap(gulCard('a1', 'Kontorstol sort', '200 kr.'))]);
  ok(crossDup.comps.length === 1, 'samme titel+pris på tværs af DBA/GG tæller kun én gang: ' + crossDup.comps.length);
  const sameSource = await p.evaluate(async ([ident, dba]) => {
    const fetchPage = async (u) => ({ html: u.includes('ebay') ? '<html></html>' : u.includes('guloggratis') ? '<html></html>' : dba, finalUrl: u, title: 'x' });
    return Market.research(ident, fetchPage);
  }, [dupIdent, wrap(dbaCard(11, 'Kontorstol sort', '200 kr.') + dbaCard(12, 'Kontorstol sort', '200 kr.'))]);
  ok(sameSource.comps.length === 2, 'ens annoncer fra samme kilde beholdes (reelle separate udbud): ' + sameSource.comps.length);
  const diffPrice = await p.evaluate(async ([ident, dba, gul]) => {
    const fetchPage = async (u) => ({ html: u.includes('ebay') ? '<html></html>' : u.includes('guloggratis') ? gul : dba, finalUrl: u, title: 'x' });
    return Market.research(ident, fetchPage);
  }, [dupIdent, wrap(dbaCard(11, 'Kontorstol sort', '200 kr.')), wrap(gulCard('a1', 'Kontorstol sort', '250 kr.'))]);
  ok(diffPrice.comps.length === 2, 'samme titel men forskellig pris beholdes: ' + diffPrice.comps.length);
  console.log('[Netværks-retry]');
  const retryIdent = { vare: 'Kontorstol', searchQuery: 'office chair', searchQueryDa: 'kontorstol' };
  const dbaOne = wrap(dbaCard(11, 'Kontorstol sort', '200 kr.'));
  const flaky = await p.evaluate(async ([ident, dba]) => {
    let n = 0;
    const r = await Market.research(ident, async (u) => {
      if (u.includes('dba')) { n++; if (n === 1) throw new Error('Siden svarede ikke i tide'); return { html: dba, finalUrl: u, title: 'x' }; }
      return { html: '<html></html>', finalUrl: u, title: 'x' };
    });
    return { ok: r.sources.dba.ok, matched: r.sources.dba.matched, attempts: n };
  }, [retryIdent, dbaOne]);
  ok(flaky.ok && flaky.matched === 1 && flaky.attempts === 2, 'DBA-timeout → ét retry → resultat (forsøg: ' + flaky.attempts + ')');
  const dead = await p.evaluate(async (ident) => {
    let n = 0;
    const r = await Market.research(ident, async (u) => { if (u.includes('dba')) { n++; throw new Error('netværk nede'); } return { html: '<html></html>', finalUrl: u, title: 'x' }; });
    return { ok: r.sources.dba.ok, attempts: n, error: r.sources.dba.error };
  }, retryIdent);
  ok(!dead.ok && dead.attempts === 2 && /netværk/.test(dead.error), 'vedvarende fejl → højst 2 forsøg, pæn fejl: ' + dead.error);
  const noRetryBlocked = await p.evaluate(async (ident) => {
    let n = 0;
    const r = await Market.research(ident, async (u) => { if (u.includes('dba')) { n++; return { html: '<html></html>', finalUrl: 'https://www.dba.dk/login', title: 'Log ind' }; } return { html: '<html></html>', finalUrl: u, title: 'x' }; });
    return { ok: r.sources.dba.ok, attempts: n };
  }, retryIdent);
  ok(!noRetryBlocked.ok && noRetryBlocked.attempts === 1, 'login-side retry\'es ikke (forsøg: ' + noRetryBlocked.attempts + ')');
  console.log(`\nResultat: ${pass} bestået, ${fail} fejlet`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
