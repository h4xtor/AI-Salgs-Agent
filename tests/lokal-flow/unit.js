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
  console.log('[Priser uden mellemrum og postnumre]');
  const kr = await p.evaluate(() => [Market.parsePrice('1.500kr'), Market.parsePrice('750kr.'), Market.parsePrice('EUR 12,5'), Market.parseAmount('1,5', 'DKK')]);
  ok(kr[0].value === 1500 && kr[0].currency === 'DKK' && kr[1].value === 750 && kr[2].value === 12.5 && kr[2].currency === 'EUR' && kr[3] === 1.5, '"1.500kr" = 1.500 kr., "EUR 12,5" = 12,50 EUR, "1,5" = 1,5: ' + JSON.stringify(kr));
  const postal = await p.evaluate((h) => Market.parseGul(h), wrap(`<article><a href="/annonce/g1/sofa"><h4>Sofa gives væk</h4><p>6340 Kruså</p></a></article><article><a href="/annonce/g2/stol"><h4>Stol</h4><p>6340 Kruså</p><p>500 kr.</p></a></article>`));
  ok(postal.length === 1 && postal[0].pris === 500, 'GulogGratis: postnummer "6340 Kruså" læses ikke som pris: ' + JSON.stringify(postal.map((x) => x.pris)));
  console.log('[Spærrede sider]');
  const blockedCases = await p.evaluate(() => [
    Market.looksBlocked({ finalUrl: 'https://www.ebay.com/sch/i.html?_nkw=iRobot%20Roomba', title: 'iRobot Roomba for sale | eBay' }, 'iRobot Roomba'),
    Market.looksBlocked({ finalUrl: 'https://www.dba.dk/recommerce/forsale/search?q=robotpl%C3%A6neklipper', title: 'robotplæneklipper | Til salg | DBA' }, 'robotplæneklipper'),
    Market.looksBlocked({ finalUrl: 'https://www.ebay.com/sch/i.html?_nkw=challenge%20coin', title: 'challenge coin for sale | eBay' }, 'challenge coin'),
    Market.looksBlocked({ finalUrl: 'https://www.ebay.com/splashui/challenge?ap=1', title: 'Security Measure' }, 'x'),
    Market.looksBlocked({ finalUrl: 'https://www.ebay.com/x', title: 'Are you a robot?' }, 'x'),
    Market.looksBlocked({ finalUrl: 'https://www.dba.dk/login', title: 'Log ind' }, 'x'),
  ]);
  ok(JSON.stringify(blockedCases) === '[false,false,false,true,true,true]', 'robot/challenge i søgeordet er ikke en spærring, rigtige spærresider er: ' + JSON.stringify(blockedCases));
  const robotSearch = await p.evaluate(async (db) => Market.research({ vare: 'Robotplæneklipper', searchQuery: 'robot lawn mower', searchQueryDa: 'robotplæneklipper' }, async (u) => ({ html: u.includes('dba') ? db : '<html></html>', finalUrl: u, title: u.includes('dba') ? 'robotplæneklipper | Til salg | DBA' : 'robot lawn mower for sale | eBay' })), wrap(dbaCard(21, 'Robotplæneklipper Gardena', '1.200 kr.')));
  ok(robotSearch.sources.dba.ok && robotSearch.sources.ebay.ok && robotSearch.comps.length === 1, 'prissøgning på en robotplæneklipper virker: ' + JSON.stringify(robotSearch.sources));
  console.log('[Tilbehør og årstal]');
  const acc = await p.evaluate(() => { const f = Market.makeMatcher({ model: 'WH-1000XM4' }); return ['Sony WH-1000XM4 headphones', 'Replacement Ear Pads for Sony WH-1000XM4', 'Hard Case for Sony WH-1000XM4', 'Ørepuder til Sony WH-1000XM4', 'Sony WH-1000XM4 med etui', 'Sony WH-1000XM4 for sale'].map(f); });
  ok(JSON.stringify(acc) === '[true,false,false,false,true,true]', 'tilbehør "til/for" modellen tæller ikke som varen: ' + JSON.stringify(acc));
  const forSale = await p.evaluate(() => { const f = Market.makeMatcher({ model: 'NXT90' }); return ['Til salg: Emmaljunga NXT90', 'Barnevogn til salg Emmaljunga NXT90', 'Klar til brug Emmaljunga NXT90', 'For sale Emmaljunga NXT90', 'Regnslag til Emmaljunga NXT90', 'Kompatibel med Emmaljunga NXT90'].map(f); });
  ok(JSON.stringify(forSale) === '[true,true,true,true,false,false]', '"til salg"/"for sale" foran modellen er stadig varen: ' + JSON.stringify(forSale));
  const salesTalk = await p.evaluate(() => { const f = Market.makeMatcher({ model: 'WH-1000XM4' }); return ['Perfect for travel Sony WH-1000XM4', 'Sælges til god pris WH-1000XM4', 'Brand new for 2024: Sony WH-1000XM4', 'Perfekt til rejsen Sony WH-1000XM4', 'Etui til Sony WH-1000XM4', 'Ear pads perfect for Sony WH-1000XM4'].map(f); });
  ok(JSON.stringify(salesTalk) === '[true,true,true,true,false,false]', 'salgstekst ("perfect for travel", "til god pris", "for 2024") er ikke tilbehør: ' + JSON.stringify(salesTalk));
  const gulChallenge = await p.evaluate(() => Market.looksBlocked({ finalUrl: 'https://www.guloggratis.dk/kategori/q-Lego%20Challenge', title: 'Lego Challenge | GulogGratis' }, 'Lego Challenge'));
  ok(gulChallenge === false, 'GulogGratis-søgning på "Lego Challenge" er ikke en spærring');
  const year = await p.evaluate(() => { const f = Market.makeMatcher({ model: 'iPad 2020' }); return ['Apple iPad 2020 32GB', 'MacBook Air 2020', 'Samsung TV 2020'].map(f); });
  ok(JSON.stringify(year) === '[true,false,false]', 'et årstal alene matcher ikke andre varer: ' + JSON.stringify(year));
  const brandOnly = await p.evaluate(() => { const f = Market.makeMatcher({ maerke: 'IKEA', searchQueryDa: 'IKEA kontorstol' }, 'da'); return ['IKEA kontorstol Markus', 'IKEA Billy reol', 'Kontorstol IKEA sort']. map(f); });
  ok(JSON.stringify(brandOnly) === '[true,false,true]', 'mærket alene er ikke nok – varetypen skal også passe: ' + JSON.stringify(brandOnly));
  console.log('[Sikre links]');
  const ebayCard = (href, title, price) => `<li class="s-card"><a href="${href}">x</a><div class="s-card__title">${title}</div><div class="s-card__price">${price}</div></li>`;
  const evilEbay = await p.evaluate((h) => Market.parseEbay(h), wrap(ebayCard('javascript:alert(1)//itm/1', 'Allied Telesis AT-FS750/48', '$20.00') + ebayCard('//www.ebay.com/itm/555?hash=x', 'Allied Telesis AT-FS750/48 b', '$30.00') + ebayCard('https://evil.example/itm/2', 'Allied Telesis AT-FS750/48 c', '$40.00')));
  ok(evilEbay.length === 1 && evilEbay[0].url === 'https://www.ebay.com/itm/555', 'eBay: javascript:- og fremmede links afvises, //-link bliver https: ' + JSON.stringify(evilEbay.map((x) => x.url)));
  const hosts = await p.evaluate((h) => Market.parseEbay(h).map((x) => x.url), wrap(ebayCard('https://www.ebay.evil.com/itm/1', 'Allied Telesis AT-FS750/48', '$20.00') + ebayCard('https://ebay.com.attacker.io/itm/2', 'Allied Telesis AT-FS750/48 b', '$21.00') + ebayCard('https://www.ebay.de/itm/3', 'Allied Telesis AT-FS750/48 c', 'EUR 22,00')));
  ok(JSON.stringify(hosts) === '["https://www.ebay.de/itm/3"]', 'kun rigtige eBay-domæner godtages: ' + JSON.stringify(hosts));
  const evilDba = await p.evaluate((h) => Market.parseDba(h), wrap(`<article><h2>Stol</h2><span>200 kr.</span><a href="javascript:fetch('x')//item/1">x</a></article><article><h2>Stol 2</h2><span>300 kr.</span><a href="https://evil.example/item/2">x</a></article>` + dbaCard(3, 'Stol 3', '400 kr.')));
  ok(evilDba.length === 1 && evilDba[0].url === 'https://www.dba.dk/recommerce/forsale/item/3', 'DBA: kun links til dba.dk: ' + JSON.stringify(evilDba.map((x) => x.url)));
  const evilGul = await p.evaluate((h) => Market.parseGul(h), wrap(`<article><a href="javascript:x//annonce/1"><h4>Stol</h4><p>200 kr.</p></a></article>` + gulCard('b2', 'Stol 2', '300 kr.')));
  ok(evilGul.length === 1 && evilGul[0].url === 'https://www.guloggratis.dk/annonce/b2/slug', 'GulogGratis: kun links til guloggratis.dk: ' + JSON.stringify(evilGul.map((x) => x.url)));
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
