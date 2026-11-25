const card = (href, title, sub, price) => `<li class="s-card s-card--horizontal"><div class="su-card-container"><div class="su-card-container__content"><div class="su-card-container__header"><a class="s-card__link" href="${href}"><div class="s-card__title"><span class="su-styled-text primary default">${title}</span><span class="clipped">Opens in a new window or tab</span></div></a><div class="s-card__subtitle-row"><div class="s-card__subtitle"><span class="su-styled-text secondary default">${sub}</span></div></div></div><div class="su-card-container__attributes"><div class="su-card-container__attributes__primary"><div class="s-card__attribute-row"><span class="su-styled-text primary bold large-1 s-card__price">${price}</span></div><div class="s-card__attribute-row"><span class="su-styled-text secondary default">or Best Offer</span></div><div class="s-card__attribute-row"><span>+DKK 186.87 shipping</span></div></div></div></div></div></li>`;
exports.ebay = `<html><head><title>At-Fs750/48 for sale | eBay</title></head><body><ul class="srp-results">
${card('https://ebay.com/itm/123456', 'Shop on eBay', 'Brand New', '$20.00')}
${card('https://www.ebay.com/itm/111?_skw=x', 'Allied Telesis AT-FS750/48-Port 10/100 Mbps WebSmart Switch', 'Pre-Owned', 'DKK 372.99')}
${card('https://www.ebay.com/itm/222', 'Allied Telesis AT-FS750/48 48-Port 10/100 Mbps WebSmart Switch - INCL RACK EARS', 'Pre-Owned', 'DKK 665.26')}
${card('https://www.ebay.com/itm/333', 'Allied Telesis AT-FS750 48 port 10/100TX WebSmart switch with 2 SFP combo ports', 'New (Other)', 'DKK 232.97')}
${card('https://www.ebay.com/itm/444', 'Allied Telesis AT-FS708 8x100 Mb RJ45 Switch', 'Pre-Owned', 'DKK 216.77')}
${card('https://www.ebay.com/itm/555', 'FS750T2 NETGEAR PROSAFE FS750T2 48-PORT', 'Pre-Owned', 'DKK 186.87')}
${card('https://www.ebay.com/itm/666', 'ALLIED TELESIS AT-FS750/16 - Network Switch', 'Pre-Owned', 'DKK 216.77')}
${card('https://www.ebay.com/itm/777', 'Allied Telesis AT-FS750/48 lot of 3', 'Pre-Owned', 'DKK 100.00 to DKK 900.00')}
${card('https://www.ebay.com/itm/888', 'Allied Telesis AT-FS750/48 for parts', 'For parts or not working', 'DKK 50.00')}
${card('https://www.ebay.com/itm/999', 'Allied Telesis AT-FS750/480 fake', 'Pre-Owned', 'DKK 9,999.00')}
</ul></body></html>`;
const art = (id, price, title) => `<article class="relative isolate sf-search-ad card card--cardShadow sf-search-ad-bap g"><div><div><span>${price}</span></div><h2 class="h4 mb-0">${title}</h2><span class="whitespace-nowrap truncate mr-8">Kolding</span><span class="whitespace-nowrap">6. juli</span></div><a class="sf-search-ad-link absolute inset-0 z-10" href="/recommerce/forsale/item/${id}"><span class="sr-only">Gå til annoncen</span></a></article>`;
exports.dba = `<html><head><title>Allied telesis | Til salg | DBA</title></head><body>
${art(1, '100 kr.', 'Switch, Allied Telesis, Perfekt')}
${art(2, '1.200 kr.', 'Allied Telesis AT-FS750/48 48 porte')}
${art(3, '2.500 kr.', '3 stk. NYE Allied Telesis AT-MC102XL Media Convertere')}
</body></html>`;

// GulogGratis-søgeresultat (testdata). Strukturen er afsat fra en offentlig søgning
// 23.11.2026: private annoncer har /annonce/-link + h4 + pris-p; kommercielle
// PriceRunner-kort har IKKE annonce-link og skal frasorteres af parseGul.
const gulCard = (uuid, slug, title, price, extra = '') => `<article class="relative h-full"><a role="link" href="/annonce/${uuid}/${slug}"><figure><img alt="${title}"></figure><header><h4 class="m-0 truncate">${title}</h4><p class="m-0 flex h-5 items-center gap-2">${price}${extra}</p><p class="text-gray-warm m-0 truncate">5000 Odense C</p></header></a></article>`;
const prCard = (title, price) => `<article><figure><img alt="${title}"></figure><header><h4>${title}</h4><p><span>${price}</span><span>På lager</span></p><p><span>Butik </span><span>Fra PriceRunner</span></p></header></article>`;
exports.gul = `<html><head><title>kontorstol - Køb nyt, brugt eller lej på Gul&amp;Gratis</title></head><body>
${prCard('Ny kontorstol fra butik', '2.990 kr.')}
${gulCard('00000000-0000-4000-8000-000000000001', 'kontorstol-fra-ikea', 'Kontorstol fra Ikea.', '200 kr.')}
${gulCard('00000000-0000-4000-8000-000000000002', 'ikea-kontorstole', 'Ikea kontorstole', '400 kr.')}
${gulCard('00000000-0000-4000-8000-000000000003', 'sort-kontorstol', 'Sort kontorstol med netryg', '247,50 kr.', '<mark><span>SikkerHandel</span></mark>')}
${prCard('Robotplæneklipper ny', '327.495,82 kr.')}
<article><a href="/annonce/00000000-0000-4000-8000-000000000004/kontorstol-gives-vaek"><header><h4>Kontorstol gives væk</h4><p>Gives væk</p><p>5000 Odense C</p></header></a></article>
</body></html>`;

// Testsvar fra open.er-api.com. Kurserne svarer til appens indbyggede fallback,
// så eksisterende prisasserts i e2e er uændrede; produktion henter rigtige dagens kurser.
// time_last_update_unix = 2026-11-23T00:02:32Z (fast testdato).
exports.erapi = {
  result: 'success', base_code: 'DKK',
  time_last_update_unix: 1795392152, time_last_update_utc: 'Mon, 23 Nov 2026 00:02:32 +0000',
  rates: { USD: 1 / 6.6, SEK: 1 / 0.67, EUR: 1 / 7.46, GBP: 1 / 8.7, NOK: 1 / 0.63 },
};
