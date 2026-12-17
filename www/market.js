/* Prissøgning uden API.
   Appen åbner søgesiderne i en usynlig browser på telefonen og læser priserne her.
   Ingen AI rører tallene: priser, valuta og stand læses direkte fra siden. */
(function (root) {
  'use strict';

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
    if (/for parts|not working|does not work|defekt|reservedel|reparationsobjekt|til reparation|skal repareres|virker ikke|i stykker|ikke funktionel|\bbroken\b/.test(s)) return 'defekt';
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
      if (!price || /\b(?:\d+\s+(?:bids?|gebote?)|place bid|auction)\b/i.test(c.textContent)) continue;
      const subEl = c.querySelector('.s-card__subtitle, .SECONDARY_INFO');
      let url = href.replace(/\?.*$/, '');
      if (url.startsWith('/')) url = (base || 'https://www.ebay.com') + url;
      out.push({ kilde: 'eBay', titel, pris: price.value, valuta: price.currency, url, stand: conditionFromText(subEl ? subEl.textContent : ''), listedCondition: subEl?.textContent.trim() ? advertisedCondition(subEl.textContent) : '', type: 'udbudt' });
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
      out.push({ kilde: 'DBA', titel, pris: price.value, valuta: 'DKK', url: url.replace(/\?.*$/, ''), stand: conditionFromText(titel), listedCondition: advertisedCondition(titel), type: 'udbudt' });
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

  /* ---------- Facebook Marketplace ---------- */
  // Kun når sælgeren selv er logget ind på Facebook i appen. Søgesiden bygges i
  // browseren, så kortene har ingen faste klassenavne: et kort er et link til
  // /marketplace/item/<id>, og teksterne i det står i rækkefølgen pris, titel, sted.
  const FB_PRICE = /^(?:DKK|SEK|NOK|EUR|€|kr\.?)\s*\d[\d.,\s\u00a0]*$|^\d[\d.,\s\u00a0]*\s*(?:kr\.?|DKK|SEK|NOK|EUR|€|,-)$/i;
  const FB_NOISE = /^(?:nedsat|prisnedsættelse|nyhed|ny opslået|just listed|sponsored|sponsoreret|gratis fragt|free shipping|shipping available|forsendelse tilgængelig|afhentning|local pickup|pending|afventer|solgt|sold|tilgængelig|available)$/i;
  function facebookCardTexts(a) {
    const out = [];
    const skip = new Set();
    for (const e of a.querySelectorAll('span, div')) {
      if (skip.has(e)) continue;
      const text = e.textContent.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (!e.children.length) out.push(text);
      else if (text.length <= 32 && FB_PRICE.test(text) && ![...e.children].some((c) => FB_PRICE.test(c.textContent.replace(/\s+/g, ' ').trim()))) {
        out.push(text);
        e.querySelectorAll('span, div').forEach((c) => skip.add(c));
      }
    }
    return out;
  }
  function parseFacebook(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/marketplace/item/"]')) {
      const id = /\/marketplace\/item\/(\d{5,})/.exec(a.getAttribute('href') || '')?.[1];
      if (!id || seen.has(id)) continue;
      const texts = facebookCardTexts(a);
      const priceIndex = texts.findIndex((t) => FB_PRICE.test(t));
      if (priceIndex < 0) continue; // "Gratis" og kort uden pris tæller ikke
      const price = parsePrice(texts[priceIndex]);
      // Ved nedsat pris står den gamle pris lige efter den nye; den springes over.
      let titel = texts.slice(priceIndex + 1).find((t) => !FB_PRICE.test(t) && !FB_NOISE.test(t) && !/^[\d.,\s]+$/.test(t) && t.length > 2);
      if (!titel) {
        const alt = (a.querySelector('img[alt]')?.getAttribute('alt') || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        const cleaned = alt.replace(/\s+(?:i|in)\s+[A-ZÆØÅ][^,]{1,30}$/, '').trim();
        if (cleaned.length > 2 && !FB_PRICE.test(cleaned) && !FB_NOISE.test(cleaned)) titel = cleaned;
      }
      if (!price || !titel) continue;
      seen.add(id);
      out.push({ kilde: 'Facebook', titel, pris: price.value, valuta: price.currency, url: 'https://www.facebook.com/marketplace/item/' + id + '/',
        stand: conditionFromText(titel), listedCondition: advertisedCondition(titel), type: 'udbudt' });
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

  const WANTED_AD = /\b(?:købes|koebes|søges|soeges|ønskes|oenskes|eftersøges|vil købe|wanted|looking for)\b/i;
  const EMPTY_BOX_AD = /\b(?:tom\s*(?:æske|kasse|kuffert|emballage)|kun\s*(?:æske|kasse|kuffert|manual|emballage)|empty\s*box|box\s*only|manual\s+(?:til|for)|brugsanvisning(?:\s+til)?)\b/i;
  const ACCESSORY_NOUN = /\b(?:oplader\w*|chargers?|strømforsyning\w*|power\s*suppl(?:y|ies)|adapters?|kabler|kabels?|cables?|ledninger?|covers?|etui\w*|panserglas\w*|skærmbeskyttelse\w*|screen\s*protectors?|batteri\w*|batteries|reservedel\w*|tilbehør|accessories|accessory|spare\s*parts?|ørepuder|ear\s*pads?|fjernbetjening\w*|remote\s*controls?|støvsugerposer|vægbeslag|wall\s*mounts?|docking\w*|knivsliber\w*|knife\s*sharpeners?)\b/i;

  function isAccessoryOrWanted(ident, title) {
    const rawTitle = String(title || '');
    const identText = fold([ident?.vare, ident?.product, ident?.typeDa, ident?.searchQuery, ident?.searchQueryDa].filter(Boolean).join(' '));
    if (WANTED_AD.test(rawTitle) && !WANTED_AD.test(identText)) return true;
    const offered = rawTitle.split(/\s+(?:med|inkl\.?|with|including|uden|without)\s+|\s+\+\s+/i)[0];
    if (EMPTY_BOX_AD.test(offered) && !EMPTY_BOX_AD.test(identText)) return true;
    if (ident?.itemType === 'vehicle_part' || ACCESSORY_NOUN.test(identText)) return false;
    const acc = offered.match(ACCESSORY_NOUN);
    if (acc && !identText.includes(fold(acc[0]))) return true;
    if (!/\b(?:til|for)\b/.test(identText)) {
      const m = offered.match(/\b(?:til|for|fits|passer(?:\s+til)?|compatible(?:\s+with)?|kompatibel(?:\s+med)?)\s+/i);
      if (m && m.index > 1) {
        const before = fold(offered.slice(0, m.index));
        const brand = fold(ident?.maerke || ident?.brand || '');
        const model = fold(ident?.model || '');
        if ((!brand || !before.includes(brand)) && (!model || !before.includes(model))) return true;
      }
    }
    return false;
  }

  function makeMatcher(ident, lang) {
    const matchesFixture = toiletComparable(ident);
    const chair = isChair(ident);
    const brand = fold(ident.maerke || ident.brand).match(/[a-z0-9]+/g) || [];
    const brandName = brand.join('');
    const brandPattern = brand.length ? new RegExp('\\b' +
      (brandName === 'secretlab' ? 'secret[\\s.\\-]*lab' : brand.join('[\\s.\\-]*')) + '\\b') : null;
    const matchesBrand = (title) => !brandPattern || brandPattern.test(title);
    const pats = modelPatterns(ident.model);
    if (pats.length) return (title) => {
      if (!matchesFixture(title) || isAccessoryOrWanted(ident, title)) return false;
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
      if (!matchesFixture(title) || isAccessoryOrWanted(ident, title)) return false;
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
      dba: `https://www.dba.dk/recommerce/forsale/search?q=${q}`,
      gul: `https://www.guloggratis.dk/kategori/q-${q}`,
      facebook: `https://www.facebook.com/marketplace/search/?query=${q}`,
    };
  }

  /* Er siden en login- eller robot-side i stedet for søgeresultater? */
  function looksBlocked(res) {
    const url = String(res?.finalUrl || '').split(/[?#]/)[0];
    const title = String(res?.title || '');
    const html = String(res?.html || '');
    const htmlStart = html.slice(0, 2000);
    if (/signin\.|\/(?:signin|login|captcha|splashui|challenge|checkpoint)(?:\/|$|\.php)/i.test(url) ||
      /\bsign in\b|\blog ind\b|\blog in\b|captcha|are you a robot|not a robot|robot check|robot-?tjek|verify you are human|security measure|pardon our interruption/i.test(title) ||
      /captcha-delivery\.com|geo\.captcha|cf-challenge|px-captcha/i.test(`${url} ${htmlStart}`)) return true;
    if (/facebook\.com/i.test(url) && !/\/marketplace\/item\/\d{5,}/.test(html)) {
      return /(?:name=["']pass["']|action=["'][^"']*\/login|\/checkpoint\/|you must log in to continue|du skal logge ind|log into facebook|confirm your identity|bekræft din identitet)/i.test(html);
    }
    return false;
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
   * Søger på eBay, DBA og GulogGratis via fetchPage(url) -> {html, finalUrl, title}.
   * Returnerer {comps, sources:{ebay:{ok,found,matched,error}, dba:{...}, gul:{...}}}
   * Med options.facebook (sælgeren er logget ind på Facebook i appen) søges også
   * Facebook Marketplace via options.fetchFacebook(url), som bruger sælgerens egen session.
   */
  async function research(ident, fetchPage, options = {}) {
    const query = ident.searchQuery || ident.model || ident.vare;
    const queryDa = ident.searchQueryDa || query;
    const urls = { ebay: searchUrls(query).ebay, dba: searchUrls(queryDa).dba, gul: searchUrls(queryDa).gul };
    const matchers = { ebay: makeMatcher(ident, 'en'), dba: makeMatcher(ident, 'da'), gul: makeMatcher(ident, 'da') };
    const sources = {};
    const all = [];
    const jobs = [
      ['ebay', urls.ebay, (h) => parseEbay(h)],
      ['dba', urls.dba, (h) => parseDba(h)],
      ['gul', urls.gul, (h) => parseGul(h)],
    ];
    if (options.facebook && typeof options.fetchFacebook === 'function') {
      urls.facebook = searchUrls(queryDa).facebook;
      matchers.facebook = makeMatcher(ident, 'da');
      jobs.push(['facebook', urls.facebook, (h) => parseFacebook(h), options.fetchFacebook]);
    }
    await Promise.all(jobs.map(async ([key, url, parse, fetcher = fetchPage]) => {
      try {
        let res;
        try {
          res = await fetcher(url);
        } catch (e1) {
          // Facebook prøves kun én gang: en afvist session skal ikke hamres på igen.
          if (key === 'facebook') throw e1;
          // Ét ekstra forsøg ved netværksfejl/timeout (mobilnet er ustabilt).
          // Login-/robot-sider retry'es IKKE - de kræver brugerens egen handling.
          await new Promise((r) => setTimeout(r, 700));
          res = await fetcher(url);
        }
        if (looksBlocked(res)) {
          sources[key] = { ok: false, url, loginRequired: key === 'facebook', error: key === 'facebook'
            ? 'Facebook bad om login eller bekræftelse. Log ind på Facebook igen under Salgssider.'
            : 'Siden bad om login eller robot-tjek. Åbn søgelinket selv, og tilføj en pris manuelt.' };
          return;
        }
        if (/^error page\b|webpage (?:is )?not available|websiden er ikke tilgængelig|^about:blank$/i.test(res.title) ||
            String(res.finalUrl || '').startsWith('chrome-error:')) {
          sources[key] = { ok: false, url, error: 'Søgesiden kunne ikke åbnes' };
          return;
        }
        const found = parse(res.html);
        const matched = found.filter((c) => matchers[key](c.titel) && c.stand !== 'defekt' && !isVehiclePart(ident, c));
        sources[key] = { ok: true, url, found: found.length, matched: matched.length };
        all.push(...matched);
      } catch (e) {
        sources[key] = { ok: false, url, error: (e && e.message) || 'Siden kunne ikke hentes', loginRequired: key === 'facebook' && e?.code === 'LOGIN' };
      }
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
    const fb = /^(?:m\.|web\.)?facebook\.com$/.test(host) && /^\/marketplace\/item\/(\d+)\/?$/.exec(url.pathname);
    if (fb) return 'facebook.com/marketplace/item/' + fb[1];
    return '';
  }

  function pricePool(ident, comps, target, rates) {
    if (target === 'defekt') return { pool: [], reason: 'damaged', count: 0 };
    const matches = makeMatcher(ident, 'da');
    const candidates = dedupComps(comps.filter((c) => !c.sandbox && !c.manual && (c.match === 'model' || c.match === 'similar' || !c.match) &&
      (c.priceEvidence === 'listing-card' || c.priceEvidence === 'market-api') && c.type === 'udbudt' && (c.listedCondition ?? c.stand) === target && matches(c.titel)));
    const seen = new Set();
    const pool = [];
    for (const comp of candidates) {
      const key = comparableKey(comp.url);
      const dkk = comp.pris * rates[comp.valuta];
      if (!key || seen.has(key) || !Number.isFinite(dkk) || dkk <= 0) continue;
      seen.add(key);
      pool.push({ ...comp, dkk, stand: target });
    }
    const danish = pool.filter((c) => c.valuta === 'DKK' && /^(?:dba\.dk|guloggratis\.dk|facebook\.com)\//.test(comparableKey(c.url)));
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

  const api = { isChair, chairQuery, pricePool, parsePrice, parseEbay, parseDba, parseGul, parseFacebook, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, research, dedupComps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
