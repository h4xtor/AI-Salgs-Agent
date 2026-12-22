/* Prissøgning uden API.
   Appen åbner søgesiderne i en usynlig browser på telefonen og læser priserne her.
   Ingen AI rører tallene: priser, valuta og stand læses direkte fra siden. */
(function (root) {
  'use strict';

  const PriceFilter = root.PriceFilter || require('./price-filter.js');
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9æøå]/g, '');
  // Farver, materialer og løse beskrivelser: nyttige i søgningen, men skal ikke stå i titlen.
  const DESCRIPTOR = /^(m[øo]rke|lyse?)?(sort|hvid|gr[åa]|bl[åa]|r[øo]d|gr[øo]n|gul|brun|beige|pink|lilla|orange|black|white|gr[ae]y|blue|red|green|yellow|brown|navy|dark|light|svart|vit|r[öo]d|gr[öo]n)e?$|^(tr[æa]|wood|wooden|metal|metallic|plast|plastic|glas|glass|stof|fabric|l[æa]der|leather|denim|bomuld|cotton|uld|wool|eg|oak|fyr|pine|bambus|tr[äa])$/;
  const GENERIC = new Set(['the', 'and', 'with', 'for', 'new', 'used', 'med', 'til', 'og', 'ny', 'brugt', 'stk', 'inkl', 'incl', 'set', 'kit', 'sælges', 'sale', 'fin', 'god', 'stand', 'pæn', 'flot', 'good', 'condition']);

  /* ---------- pris ---------- */
  function detectCurrency(t) {
    const s = t.toUpperCase();
    if (/\bDKK\b/.test(s)) return 'DKK';
    if (/SEK/.test(s)) return 'SEK';
    if (/NOK/.test(s)) return 'NOK';
    if (/EUR|€/.test(s)) return 'EUR';
    if (/GBP|£/.test(s)) return 'GBP';
    if (/USD|US \$|\$/.test(s)) return 'USD';
    return /(?:\b|\d)KR\b|,-/.test(s) ? 'DKK' : '';
  }

  function parseNumber(raw) {
    let s = raw.replace(/[\s ]/g, '');
    const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
    if (lastDot >= 0 && lastComma >= 0) {
      const dec = lastDot > lastComma ? '.' : ',';
      const thou = dec === '.' ? ',' : '.';
      s = s.split(thou).join('').replace(dec, '.');
    } else if (lastComma >= 0) {
      const after = s.length - lastComma - 1;
      s = after === 2 ? s.replace(',', '.') : s.split(',').join('');
    } else if (lastDot >= 0) {
      const after = s.length - lastDot - 1;
      // "1.200 kr." er tusinder; "20.00" er decimaler
      if (after === 3) s = s.split('.').join('');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function parsePrice(text) {
    const t = String(text || '').trim();
    if (!t || /\b(?:cad|aud|nzd|hkd|sgd|chf|jpy|pln)\b|[a-z]{1,2}\s*\$/i.test(t.replace(/\bus\s*\$/gi, '$'))) return null;
    if (/–|\s-\s/.test(t) || /\b(?:from|fra|monthly|monatlich|installments?|afdrag|to|til)\b|\d\s*[-–—]\s*(?:[€£$]\s*)?\d|(?:\b(?:pr|per)\.?\s*|\/\s*)(?:mån(?:ed)?|md|mo(?:nth)?|monat)\b/i.test(t)) return null;
    const m = t.match(/\d[\d.,\s ]*/);
    if (!m) return null;
    const currency = detectCurrency(t);
    const value = parseNumber(m[0].trim());
    if (!(value > 0)) return null;
    return { value, currency: currency || 'DKK' };
  }

  /* ---------- stand ---------- */
  function conditionFromText(t) {
    const s = String(t || '').toLowerCase();
    if (/for parts|not working|defekt|reservedel/.test(s)) return 'defekt';
    if (/brand new|new \(other\)|new with|open box|^new\b|\bny\b|ubrugt|sealed|uåbnet/.test(s)) return 'ny';
    return 'brugt';
  }

  function advertisedCondition(text) {
    const title = fold(text);
    if (/\b(?:som ny|like new|wie neu)\b/.test(title)) return 'som ny';
    if (/\b(?:slidt|heavily used|poor condition|stark gebraucht)\b/.test(title)) return 'slidt';
    if (/\b(?:brugt|pre[ -]owned|used|gebraucht|god stand|good condition|guter zustand)\b/.test(title)) return 'brugt';
    const condition = conditionFromText(text);
    if (condition !== 'brugt') return condition;
    if (/\b(?:neu|unbenutzt)\b/.test(title)) return 'ny';
    return '';
  }

  /* ---------- eBay ---------- */
  // "Sold Dec 21, 2026" på kortet er det eneste bevis for, at varen er solgt til prisen.
  const soldOn = card => /\b(?:sold|solgt)\s+(?:[a-z]{3,9}\.?\s+\d{1,2},?|\d{1,2}\.?\s+[a-z]{3,9}\.?)\s+\d{4}\b/i.test(
    [...card.querySelectorAll('.s-card__caption, .s-item__caption, .s-item__title--tag')].map(el => el.textContent.replace(/\s+/g, ' ')).join(' '));

  function parseEbay(html, base) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    const cards = doc.querySelectorAll('li.s-card, li.s-item');
    for (const c of cards) {
      const a = c.querySelector('a[href*="/itm/"]');
      if (!a) continue;
      const href = a.getAttribute('href') || '';
      if (/\/itm\/123456(\D|$)/.test(href)) continue; // eBays pladsholder-kort
      const titleEl = c.querySelector('.s-card__title, .s-item__title');
      const priceEl = c.querySelector('.s-card__price, .s-item__price');
      if (!titleEl || !priceEl) continue;
      const titel = titleEl.textContent.replace(/Opens in a new window or tab/gi, '').replace(/^New Listing/i, '').replace(/\s+/g, ' ').trim();
      if (!titel || /^shop on ebay$/i.test(titel)) continue;
      const price = parsePrice(priceEl.textContent);
      const sold = soldOn(c);
      if (!price || (!sold && /\b(?:\d+\s+(?:bids?|gebote?)|place bid|auction)\b/i.test(c.textContent))) continue;
      // Ved "Best offer accepted" viser eBay kun den gamle udbudspris, streget over. Den rigtige salgspris er skjult.
      const offered = priceEl.matches('.strikethrough') || !!priceEl.querySelector('.strikethrough') || /best offer accepted/i.test(c.textContent);
      const subEl = c.querySelector('.s-card__subtitle, .SECONDARY_INFO');
      let url = href.replace(/\?.*$/, '');
      if (url.startsWith('/')) url = (base || 'https://www.ebay.com') + url;
      out.push({ kilde: 'eBay', titel, pris: price.value, valuta: price.currency, url, stand: conditionFromText(subEl ? subEl.textContent : ''), listedCondition: subEl?.textContent.trim() ? advertisedCondition(subEl.textContent) : '', type: sold && !offered ? 'solgt' : 'udbudt' });
    }
    return out;
  }

  /* ---------- DBA ---------- */
  function parseDba(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const art of doc.querySelectorAll('article')) {
      const a = art.querySelector('a[href*="/item/"]');
      const h = art.querySelector('h2, h3');
      if (!a || !h) continue;
      const priceLeaf = [...art.querySelectorAll('span, div, p')].find((e) => e.children.length === 0 && /^\s*[\d.\s ]+\s*kr\.?\s*$/i.test(e.textContent));
      if (!priceLeaf) continue;
      const price = parsePrice(priceLeaf.textContent);
      if (!price) continue;
      let url = a.getAttribute('href') || '';
      if (url.startsWith('/')) url = 'https://www.dba.dk' + url;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      // Størrelse og mærke står som små felter for sig selv. Titlen er ofte kun "Smuk kjole".
      const tags = [...art.querySelectorAll('span.mr-8')].map(el => el.textContent.trim()).filter(text => text && text.length < 40);
      out.push({ kilde: 'DBA', titel, ...(tags.length ? { tags } : {}), pris: price.value, valuta: 'DKK', url: url.replace(/\?.*$/, ''), stand: conditionFromText(titel), listedCondition: advertisedCondition(titel), type: 'udbudt' });
    }
    return out;
  }

  /* ---------- GulogGratis ---------- */
  // Private annoncer har et /annonce/-link. Kommercielle kort (fx PriceRunner med
  // nypriser og "På lager") har ikke noget annonce-link og må IKKE blandes ind i
  // brugte sammenligninger - de ville fordreje gennemsnitsprisen voldsomt.
  function parseGul(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const art of doc.querySelectorAll('article')) {
      const a = art.querySelector('a[href*="/annonce/"]');
      if (!a) continue;
      const h = art.querySelector('h4, h2, h3');
      if (!h) continue;
      const priceEl = [...art.querySelectorAll('p')].find((p) => /^\s*\d[\d.,\s]*kr\b/i.test(p.textContent));
      if (!priceEl) continue;
      const price = parsePrice(priceEl.textContent);
      if (!price) continue;
      let url;
      try { url = new URL(a.getAttribute('href'), 'https://www.guloggratis.dk'); } catch { continue; }
      if (!['https://www.guloggratis.dk', 'https://guloggratis.dk'].includes(url.origin) || url.username || url.password ||
          !/^\/annonce\/[^/]+(?:\/[^/]+)?\/?$/.test(url.pathname)) continue;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      if (!titel) continue;
      const conditionLabel = [...art.querySelectorAll('span, small, p')].find((node) => !node.children.length &&
        /^(?:(?:let )?brugt(?:,? (?:i )?god stand)?|god, men brugt|(?:næsten )?som ny|slidt|ubrugt|(?:helt )?ny|defekt)$/i.test(node.textContent.trim()));
      const listedCondition = advertisedCondition(conditionLabel?.textContent || titel);
      const stand = ['som ny', 'slidt'].includes(listedCondition) ? 'brugt' : listedCondition || 'brugt';
      out.push({ kilde: 'GulogGratis', titel, pris: price.value, valuta: price.currency, url: url.origin + url.pathname, stand, listedCondition, type: 'udbudt' });
    }
    return out;
  }

  /* ---------- samme vare? ---------- */
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const fold = (value) => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const chairType = /\b(?:(?:gamer|gaming)[ -]?(?:stol\w*|chair\w*|stuhl|stuhle)|(?:spille|kontor|skrivebords)stol\w*|(?:office|desk)[ -]chair\w*|(?:buro|dreh)stuhl)\b/;
  const wholeChair = new RegExp(chairType.source + '|\\b(?:stol(?:en)?|chair|stuhl)\\b');
  const chairParts = /\b(?:reservedele?|ersatz\w*|replacement\w*|compatible|kompatibel|covers?|overtræk|overtraek|skins?|pads?|nakkepude\w*|lændepude\w*|laendepude\w*|armlæn\w*|armlaen\w*|armrests?|armlehne\w*|casters?|hjul\w*|wheels?|headrests?|footrests?|sæde\w*|saede\w*|pistons?|gaslift\w*|cushions?|pillow\w*|kissen|rollen|bezug\w*|stuhlhussen|tapis|mat(?:te|ter|s)?|originalverpackung|armlehnpolster|fodstøtte|fodstotte|broken|defekt|rep(?:aration|aratur))\b/;
  const chairVariant = /^[\s.\-/]*(?:nanogen\b)/;
  const differentVariant = /^[\s.\-/]*(?:\+\s*$|(?:pro|max|ultra|mini|lite|fe|se|plus|mk\s*\d+|gen\s*\d+)\b)/;

  function isChair(ident) {
    const product = fold([ident.vare, ident.product, ident.typeDa].filter(Boolean).join(' '));
    return chairType.test(product) || (ident.itemType === 'furniture' && wholeChair.test(product));
  }

  function chairQuery(ident, lang) {
    const brand = String(ident.maerke || ident.brand || '').trim();
    const model = String(ident.model || '').trim();
    if (!brand || !model || !isChair(ident)) return '';
    const product = fold([ident.typeDa, ident.vare, ident.product].filter(Boolean).join(' '));
    const gaming = /gaming|gamer|spillestol/.test(product);
    const type = lang === 'da' ? (gaming ? 'gamerstol' : 'stol') : lang === 'de' ? (gaming ? 'Gamingstuhl' : 'Stuhl') : (gaming ? 'gaming chair' : 'chair');
    const brandName = /^secret[ .-]*lab$/i.test(brand) ? 'Secretlab' : brand;
    return [brandName, model, type].join(' ');
  }

  function fullChair(title, size) {
    const bundle = /\b(?:med|with|inkl|including|incl|mit)\b|\+/.exec(title);
    const main = bundle ? title.slice(0, bundle.index) : title;
    const listedSize = /\b(?:size|str|storrelse|grosse)\s*[:.]?\s*(small|regular|large|[srml]|xl)\b/.exec(main)?.[1] ||
      /\b(small|regular|xl)\b/.exec(main)?.[1];
    const sizeCode = (value) => ({ small: 's', regular: 'r', m: 'r', large: 'l' })[value] || value;
    return wholeChair.test(main) && !chairParts.test(main) &&
      !/\b(?:seats?|backrests?|back rest|chair base|stolebase|rygl[aæ]n\w*|sitzfl[aä]che|rucklehne)\b/.test(main) &&
      !/\b(?:broken|defekt|for parts|not working)\b/.test(title) &&
      (!size || !listedSize || sizeCode(listedSize) === sizeCode(fold(size).trim()));
  }

  // Whitespace and punctuation vary between titles. Drop a short SKU prefix only
  // when the remaining code starts with letters followed by digits.
  function modelPatterns(model) {
    const chunks = fold(model).match(/[a-z0-9]+/g) || [];
    const variants = [chunks];
    if (/^[a-z]{1,4}$/.test(chunks[0] || '') && /^[a-z]+\d/.test(chunks[1] || '')) variants.push(chunks.slice(1));
    return variants
      .filter((c) => c.join('').length >= 2)
      .map((c) => new RegExp('(?<![a-z0-9])' + c.map(esc).join('[\\s\\-/_.]*') + '(?![a-z0-9])'));
  }
  const modelVariants = (model) => modelPatterns(model).map(String);

  const FIXED_TOILET = /\b(?:toilet(?:tet)?|wc(?:-skål|skål)?)\b/i;
  const PORTABLE_TOILET = /camping|portable|kemisk|chemical|kompost|compost/i;
  const TOILET_PART = /\b(?:toiletsæde\w*|toiletbræt\w*|toiletlåg\w*|sæde\w*|cisterne\w*|skylleknap\w*|trykplade\w*|ventil\w*|pakning\w*|reservedel\w*|seat\w*|lid\w*|cistern\w*|tank\w*|valve\w*|flush button\w*|spare parts?)\b/i;
  const WALL_TOILET = /væghængt|vægmonteret|wall[ -](?:hung|mounted)/i;
  const FLOOR_TOILET = /gulvstående|gulvmonteret|floor[ -](?:standing|mounted)/i;

  function toiletComparable(ident) {
    // Limit this to sanitary fixtures. Parts and portable toilets have their own matches.
    const type = String(ident.typeDa || ident.vare || ident.product || '').trim();
    if (!FIXED_TOILET.test(type) || PORTABLE_TOILET.test(type) || TOILET_PART.test(type)) return () => true;
    const wantsWall = WALL_TOILET.test(type);
    const wantsFloor = FLOOR_TOILET.test(type);
    return (value) => {
      const title = String(value || '');
      // Included parts are fine; parts sold alone or for the named toilet are not.
      const offered = title.split(/\s+(?:med|inkl\.?|with|including|uden|without)\s+/i)[0];
      if (!FIXED_TOILET.test(offered) || PORTABLE_TOILET.test(offered) || TOILET_PART.test(offered)) return false;
      if (wantsWall && (!WALL_TOILET.test(offered) || FLOOR_TOILET.test(offered))) return false;
      if (wantsFloor && (!FLOOR_TOILET.test(offered) || WALL_TOILET.test(offered))) return false;
      return true;
    };
  }

  function makeMatcher(ident, lang) {
    const matches = sameItem(ident, lang);
    if (isChair(ident)) return matches; // stole har deres egne, strengere regler
    const reason = PriceFilter.reasonFor(ident);
    return (title) => matches(title) && !reason(title);
  }

  function sameItem(ident, lang) {
    const matchesFixture = toiletComparable(ident);
    const chair = isChair(ident);
    const brand = fold(ident.maerke || ident.brand).match(/[a-z0-9]+/g) || [];
    const brandName = brand.join('');
    const brandPattern = brand.length ? new RegExp('\\b' +
      (brandName === 'secretlab' ? 'secret[\\s.\\-]*lab' : brand.join('[\\s.\\-]*')) + '\\b') : null;
    const matchesBrand = (title) => !brandPattern || brandPattern.test(title);
    const pats = modelPatterns(ident.model);
    if (pats.length) return (title) => {
      if (!matchesFixture(title)) return false;
      if (ident.strip && (!/\btwinkly\s+line\b/i.test(title) ||
          (ident.strip.starter && !/\bstart(?:er)?\s*(?:kit|pakke|paket|set)\b/i.test(title)) ||
          /\b(?:extension|expansion|erweiterung\w*|forlængelse\w*|rallonge)\b/i.test(title))) return false;
      const t = fold(title);
      if ((chair || !/\d/.test(ident.model)) && !matchesBrand(t)) return false;
      if (chair && !fullChair(t, ident.details?.size || ident.size)) return false;
      return pats.some((re) => {
        const match = re.exec(t);
        if (!match) return false;
        const suffix = t.slice(match.index + match[0].length);
        return !differentVariant.test(suffix) && !(chair && chairVariant.test(suffix));
      });
    };
    const base = lang === 'da' ? (ident.searchQueryDa || ident.vare || ident.product) : (ident.searchQuery || ident.product || ident.vare);
    const words = String(base || '').toLowerCase().split(/[^a-z0-9æøåäö]+/)
      .filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w) && !DESCRIPTOR.test(w));
    if (!words.length) return () => false;
    const digitWords = words.filter((w) => /\d/.test(w));
    // Mærket alene er ikke nok: "SmartThings hub" må ikke prissættes efter en SmartThings-sensor.
    const stem = (w) => (w.length >= 5 ? w.replace(/(?:er|s|e)$/, '') : w);
    const typeWords = brandName ? [...new Set([base, ident.typeDa, ident.product].join(' ').toLowerCase().split(/[^a-z0-9æøåäö]+/)
      .filter((w) => w.length >= 3 && !brandName.includes(fold(w)) && !GENERIC.has(w) && !DESCRIPTOR.test(w)).map(stem))] : [];
    const model = fold(ident.model).trim();
    const shortModel = /^[a-z0-9]$/.test(model) ? model : '';
    const productWords = shortModel ? (fold([base, ident.product, ident.vare, ident.typeDa].filter(Boolean).join(' ')).match(/[a-z]+/g) || [])
      .filter((word) => word.length >= 3 && !brand.includes(word) && !GENERIC.has(word) && !DESCRIPTOR.test(word)) : [];
    return (title) => {
      if (!matchesFixture(title)) return false;
      const t = ' ' + String(title).toLowerCase().replace(/[^a-z0-9æøåäö]+/g, ' ') + ' ';
      if (!digitWords.every((w) => t.includes(' ' + w + ' '))) return false;
      if (shortModel) {
        const titleWords = ` ${fold(title).replace(/[^a-z0-9]+/g, ' ')} `;
        if (!titleWords.includes(` ${shortModel} `) || !productWords.some((word) => titleWords.includes(` ${word} `))) return false;
      }
      // Mærket skal med, hvis vi kender det; ellers skal de fleste ord passe.
      if (!matchesBrand(fold(title)) || (chair && !fullChair(fold(title), ident.details?.size || ident.size))) return false;
      if (typeWords.length && !typeWords.some((w) => t.includes(w))) return false;
      const hits = words.filter((w) => t.includes(w)).length;
      // "Skuffer til Pax garderobe", "cover for iPhone": tilbehør TIL varen, ikke varen selv.
      const first = Math.min(...words.map((w) => t.indexOf(w)).filter((i) => i >= 0));
      if (isFinite(first) && / (til|for|fits|passer|compatible|kompatibel) /.test(t.slice(0, first + 1)) && !words.some((w) => / (til|for) /.test(' ' + w + ' '))) return false;
      // Søgesiden har allerede sorteret efter relevans; her fjernes kun det, der tydeligt er noget andet.
      return words.length <= 2 ? hits >= 1 : hits / words.length >= 0.5;
    };
  }

  /* ---------- søge-adresser ---------- */
  function searchUrls(query) {
    const q = encodeURIComponent(String(query || '').trim());
    return {
      ebay: `https://www.ebay.com/sch/i.html?_nkw=${q}&_ipg=120`,
      sold: `https://www.ebay.com/sch/i.html?_nkw=${q}&_ipg=120&LH_Sold=1&LH_Complete=1`,
      dba: `https://www.dba.dk/recommerce/forsale/search?q=${q}`,
      gul: `https://www.guloggratis.dk/kategori/q-${q}`,
    };
  }

  /* Er siden en login- eller robot-side i stedet for søgeresultater? */
  function looksBlocked(res) {
    const url = String(res?.finalUrl || '').split(/[?#]/)[0];
    const title = String(res?.title || '');
    const htmlStart = String(res?.html || '').slice(0, 2000);
    return /signin\.|\/(?:signin|login|captcha|splashui|challenge)(?:\/|$)/i.test(url) ||
      /\bsign in\b|\blog ind\b|captcha|are you a robot|not a robot|robot check|robot-?tjek|verify you are human|security measure|pardon our interruption/i.test(title) ||
      /captcha-delivery\.com|geo\.captcha|cf-challenge|px-captcha/i.test(`${url} ${htmlStart}`);
  }

  function isVehiclePart(ident, comp) {
    if (ident?.itemType !== 'vehicle') return false;
    const title = String(comp?.titel || '');
    if (/reservedel|for parts|tilbeh[oø]r|\bdel til\b/i.test(title)) return true;
    // Prisgrænsen gælder kun kroner (DKK/SEK/NOK). En pris i USD/EUR/GBP er
    // et langt større beløb og må ikke sorteres fra som reservedel.
    const price = Number(comp?.pris);
    const kroner = !comp?.valuta || /^(DKK|SEK|NOK)$/i.test(comp.valuta);
    if (kroner && Number.isFinite(price) && price > 0 && price < 1000) return true;
    return false;
  }

  /**
   * Søger på eBay (solgte først), DBA og GulogGratis via fetchPage(url) -> {html, finalUrl, title}.
   * Returnerer {comps, sources:{sold:{ok,found,matched,error}, ebay:{...}, dba:{...}, gul:{...}}, wide}
   * Giver den præcise søgning intet, prøves mærke + varetype. Så er wide = true, og fundene er kun lignende varer.
   */
  async function research(ident, fetchPage) {
    const exact = await searchSites(ident, fetchPage);
    if (exact.comps.length || ident.customSearch || !Object.values(exact.sources).some((s) => s.ok)) return exact;
    const brand = ident.maerke || ident.brand, en = [brand, ident.product].filter(Boolean).join(' '), da = [brand, ident.typeDa].filter(Boolean).join(' ');
    if (!brand || !ident.typeDa || !ident.product || isChair(ident)) return exact;
    if (norm(da) === norm(ident.searchQueryDa) && norm(en) === norm(ident.searchQuery)) return exact;
    const wide = await searchSites({ ...ident, model: '', searchQuery: en, searchQueryDa: da }, fetchPage);
    return wide.comps.length ? { ...wide, wide: true } : exact;
  }

  async function searchSites(ident, fetchPage) {
    const query = ident.searchQuery || ident.model || ident.vare;
    const queryDa = ident.searchQueryDa || query;
    const urls = { sold: searchUrls(query).sold, ebay: searchUrls(query).ebay, dba: searchUrls(queryDa).dba, gul: searchUrls(queryDa).gul };
    const english = makeMatcher(ident, 'en');
    const matchers = { sold: english, ebay: english, dba: makeMatcher(ident, 'da'), gul: makeMatcher(ident, 'da') };
    const sources = {};
    const all = [];
    const jobs = [
      ['sold', urls.sold, (h) => parseEbay(h)],
      ['dba', urls.dba, (h) => parseDba(h)],
      ['gul', urls.gul, (h) => parseGul(h)],
    ];
    const run = async ([key, url, parse]) => {
      try {
        let res;
        try {
          res = await fetchPage(url);
        } catch (e1) {
          // Ét ekstra forsøg ved netværksfejl/timeout (mobilnet er ustabilt).
          // Login-/robot-sider retry'es IKKE - de kræver brugerens egen handling.
          await new Promise((r) => setTimeout(r, 700));
          res = await fetchPage(url);
        }
        if (looksBlocked(res)) {
          sources[key] = { ok: false, blocked: true, url, error: 'Siden bad om login eller robot-tjek. Åbn søgelinket selv, og tilføj en pris manuelt.' };
          return;
        }
        if (/^error page\b|webpage (?:is )?not available|websiden er ikke tilgængelig|^about:blank$/i.test(res.title) ||
            String(res.finalUrl || '').startsWith('chrome-error:')) {
          sources[key] = { ok: false, url, error: 'Søgesiden kunne ikke åbnes' };
          return;
        }
        const found = parse(res.html);
        const matched = found.filter((c) => matchers[key]([c.titel, ...(c.tags || [])].join(' ')) && c.stand !== 'defekt' && !isVehiclePart(ident, c));
        sources[key] = { ok: true, url, found: found.length, matched: matched.length };
        all.push(...matched);
      } catch (e) {
        sources[key] = { ok: false, url, error: (e && e.message) || 'Siden kunne ikke hentes' };
      }
    };
    await Promise.all(jobs.map(async (job) => {
      await run(job);
      if (job[0] !== 'sold') return;
      // Beder eBay om login eller robot-tjek, spørges der ikke igen.
      if (sources.sold.blocked) { sources.ebay = sources.sold; delete sources.sold; }
      // Aktive eBay-annoncer hentes kun, når der er for få solgte.
      else if (all.filter((c) => c.type === 'solgt').length < 3) await run(['ebay', urls.ebay, (h) => parseEbay(h)]);
    }));
    // Samme annonce kan optræde to gange (samme URL). Samme vare kan også være
    // annonceret på flere platforme med samme titel og pris - den tæller kun én gang
    // på tværs af kilder. Ens annoncer fra samme kilde (fx flere stk. hos samme
    // forhandler) beholdes: de er reelle, separate udbud.
    const comps = dedupComps(all).map((c) => ({ ...c, priceEvidence: 'listing-card' }));
    return { comps, sources, query };
  }

  // Dubletfilter (bruges også af dyb søgning på tværs af runder).
  function dedupComps(all) {
    const seen = new Set();
    const cross = new Map();
    return all.filter((c) => {
      const gulKey = c.kilde === 'GulogGratis' && !c.manual ? comparableKey(c.url) : '';
      const k = gulKey || c.url || c.titel + c.pris;
      if (seen.has(k)) return false;
      seen.add(k);
      const ck = norm(c.titel) + '|' + c.pris + '|' + c.valuta;
      const first = cross.get(ck);
      if (first && first !== c.kilde) return false;
      if (!first) cross.set(ck, c.kilde);
      return true;
    });
  }


  function comparableKey(link) {
    let url;
    try { url = new URL(link); } catch (_) { return ''; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    const host = url.hostname.replace(/^www\./, '');
    if (/^ebay\.(?:com|de|co\.uk)$/.test(host)) {
      const item = /^\/itm\/(?:[^/]+\/)?(\d+)\/?$/.exec(url.pathname);
      return item ? 'ebay/' + item[1] : '';
    }
    if (host === 'dba.dk' && /^\/recommerce\/forsale\/item\/\d+\/?$/.test(url.pathname)) return host + url.pathname.replace(/\/$/, '');
    if (host === 'guloggratis.dk' && /^\/annonce\/[^/]+/.test(url.pathname)) return host + '/' + url.pathname.split('/')[2];
    return '';
  }

  function pricePool(ident, comps, target, rates) {
    if (target === 'defekt') return { pool: [], reason: 'damaged', count: 0 };
    const matches = makeMatcher(ident, 'da');
    const candidates = dedupComps(comps.filter((c) => !c.sandbox && !c.manual && (c.match === 'model' || c.match === 'similar' || !c.match) &&
      (c.priceEvidence === 'listing-card' || c.priceEvidence === 'market-api') && ['udbudt', 'solgt'].includes(c.type) && (c.listedCondition ?? c.stand) === target && matches(c.titel)));
    const seen = new Set();
    const pool = [];
    for (const comp of candidates) {
      const key = comparableKey(comp.url);
      const dkk = comp.pris * rates[comp.valuta];
      if (!key || seen.has(key) || !Number.isFinite(dkk) || dkk <= 0) continue;
      seen.add(key);
      pool.push({ ...comp, dkk, stand: target });
    }
    const danish = pool.filter((c) => c.valuta === 'DKK' && /^(?:dba\.dk|guloggratis\.dk)\//.test(comparableKey(c.url)));
    const selected = danish.length >= 3 ? danish : pool;
    if (selected.length < 3) return { pool: [], reason: 'few', count: selected.length };
    const values = selected.map((c) => c.dkk).sort((a, b) => a - b);
    const quartile = (q) => {
      const index = (values.length - 1) * q;
      const low = Math.floor(index);
      return values[low] + (values[Math.ceil(index)] - values[low]) * (index - low);
    };
    // Halt when the outer quarters disagree by >3x, before stripping outliers.
    if (quartile(0.75) > 3 * quartile(0.25) || (values.length === 3 && values[2] > 3 * values[0])) return { pool: [], reason: 'spread', count: selected.length };
    return { pool: selected, reason: '', count: selected.length };
  }

  const api = { isChair, chairQuery, pricePool, parsePrice, parseEbay, parseDba, parseGul, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, research, dedupComps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
