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
