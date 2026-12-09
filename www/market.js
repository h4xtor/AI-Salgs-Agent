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
    if (/DKK|\bKR\b|KR\.|,-/.test(s)) return 'DKK';
    if (/SEK/.test(s)) return 'SEK';
    if (/NOK/.test(s)) return 'NOK';
    if (/EUR|€/.test(s)) return 'EUR';
    if (/GBP|£/.test(s)) return 'GBP';
    if (/USD|US \$|\$/.test(s)) return 'USD';
    return '';
  }

  function parseNumber(raw, currency) {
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
      if (after === 3 && (currency === 'DKK' || currency === 'SEK' || currency === 'NOK' || s.split('.').length > 2)) s = s.split('.').join('');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function parsePrice(text) {
    const t = String(text || '').trim();
    if (!t || / to |–| - | til /i.test(t)) return null; // prisintervaller springes over
    const m = t.match(/\d[\d.,\s ]*/);
    if (!m) return null;
    const currency = detectCurrency(t);
    const value = parseNumber(m[0].trim(), currency);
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

  /* ---------- eBay ---------- */
  function parseEbay(html, base) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const out = [];
      const cards = doc.querySelectorAll('li.s-card, li.s-item');
      for (const c of cards) {
        try {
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
          if (!price) continue;
          const subEl = c.querySelector('.s-card__subtitle, .SECONDARY_INFO');
          let url = href.replace(/\?.*$/, '');
          if (url.startsWith('/')) url = (base || 'https://www.ebay.com') + url;
          out.push({ kilde: 'eBay', titel, pris: price.value, valuta: price.currency, url, stand: conditionFromText(titel + ' ' + (subEl ? subEl.textContent : '')), type: 'udbudt' });
        } catch (e) { /* spring et ødelagt kort over */ }
      }
      return out;
    } catch (e) { return []; }
  }

  /* ---------- DBA ---------- */
  function parseDba(html) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const out = [];
      for (const art of doc.querySelectorAll('article')) {
        try {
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
          out.push({ kilde: 'DBA', titel, pris: price.value, valuta: 'DKK', url: url.replace(/\?.*$/, ''), stand: conditionFromText(titel), type: 'udbudt' });
        } catch (e) { /* spring et ødelagt kort over */ }
      }
      return out;
    } catch (e) { return []; }
  }

  /* ---------- GulogGratis ---------- */
  // Private annoncer har et /annonce/-link. Kommercielle kort (fx PriceRunner med
  // nypriser og "På lager") har ikke noget annonce-link og må IKKE blandes ind i
  // brugte sammenligninger - de ville fordreje gennemsnitsprisen voldsomt.
  function parseGul(html) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const out = [];
      for (const art of doc.querySelectorAll('article')) {
        try {
          const a = art.querySelector('a[href*="/annonce/"]');
          if (!a) continue;
          const h = art.querySelector('h4, h2, h3');
          if (!h) continue;
          const priceEl = [...art.querySelectorAll('p')].find((p) => /\d\s*kr\.?/i.test(p.textContent));
          if (!priceEl) continue;
          const price = parsePrice(priceEl.textContent);
          if (!price) continue;
          let url = a.getAttribute('href') || '';
          if (url.startsWith('/')) url = 'https://www.guloggratis.dk' + url;
          const titel = h.textContent.replace(/\s+/g, ' ').trim();
          if (!titel) continue;
          out.push({ kilde: 'GulogGratis', titel, pris: price.value, valuta: price.currency, url: url.replace(/\?.*$/, ''), stand: conditionFromText(titel), type: 'udbudt' });
        } catch (e) { /* spring et ødelagt kort over */ }
      }
      return out;
    } catch (e) { return []; }
  }

  /* ---------- samme vare? ---------- */
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // "AT-FS750/48" -> mønstre, der også finder "AT FS750 48", "FS750/48", men ikke "FS750/480" eller "FS750/16"
  function modelPatterns(model) {
    const chunks = String(model || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!chunks.length || !/\d/.test(chunks.join(''))) return [];
    const variants = [chunks];
    if (chunks.length > 1 && /^[a-z]{1,4}$/.test(chunks[0])) variants.push(chunks.slice(1)); // uden "AT-"
    return variants
      .filter((c) => c.join('').length >= 4)
      .map((c) => new RegExp('(?<![a-z0-9])' + c.map(esc).join('[\\s\\-/_.]*') + '(?![0-9])', 'i'));
  }
  const modelVariants = (model) => modelPatterns(model).map(String);

  function makeMatcher(ident, lang) {
    const pats = modelPatterns(ident.model);
    if (pats.length) return (title) => pats.some((re) => re.test(String(title)));
    const base = lang === 'da' ? (ident.searchQueryDa || ident.vare || ident.product) : (ident.searchQuery || ident.product || ident.vare);
    const words = String(base || '').toLowerCase().split(/[^a-z0-9æøåäö]+/)
      .filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w) && !DESCRIPTOR.test(w));
    if (!words.length) return () => false;
    const digitWords = words.filter((w) => /\d/.test(w));
    return (title) => {
      const t = ' ' + String(title).toLowerCase().replace(/[^a-z0-9æøåäö]+/g, ' ') + ' ';
      if (!digitWords.every((w) => t.includes(' ' + w + ' '))) return false;
      // Mærket skal med, hvis vi kender det; ellers skal de fleste ord passe.
      const brand = String(ident.maerke || ident.brand || '').toLowerCase().split(/[^a-z0-9æøå]+/).filter((w) => w.length >= 2);
      if (brand.length && !brand.every((w) => t.includes(w))) return false;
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
    };
  }

  /* Er siden en login- eller robot-side i stedet for søgeresultater? */
  function looksBlocked(res) {
    const rawUrl = String(res?.finalUrl || '');
    const pathPart = rawUrl.split('?')[0];
    const t = String(res?.title || '');
    return /signin\.|\/signin|\/login|captcha|splashui|challenge/i.test(pathPart) ||
      /\bsign in\b|\blog ind\b|captcha|are you a robot|not a robot|robot check|robot-?tjek|verify you are human|security measure|pardon our interruption/i.test(t);
  }

  function isPartOrAccessory(ident, comp) {
    const title = String(comp?.titel || '');
    if (!title) return false;
    const itemText = [ident?.vare, ident?.product, ident?.typeDa].filter(Boolean).join(' ');
    const itemIsAccessory = /reservedel|æske|emballage|manual|brugsanvisning|oplader|charger|batteri|battery|fjernbetjening|remote|cover|etui|kabel|cable|strømforsyning|adapter|ørepuder/i.test(itemText);
    if (ident?.itemType !== 'vehicle_part' && !itemIsAccessory) {
      if (/\b(?:for parts|not working|reservedel(?:e)?|defekt|i stykker|tom æske|kun æske|empty box|box only|kun manual|brugsanvisning)\b/i.test(title)) return true;
      if (/\b(?:cover|etui|taske|skærm|beskyttelsesglas|batteri|oplader|lader|strømforsyning|kabel|adapter|fjernbetjening|ørepuder|ear\s*pads?|rem|strap|tilbehør)\s+(?:til|for|passer til|compatible with|fits)\b/i.test(title)) return true;
      if (/\b(?:passer til|compatible with|replacement for|erstatning for|reservedel til)\b/i.test(title)) return true;
    }
    return false;
  }

  function isVehiclePart(ident, comp) {
    if (ident?.itemType !== 'vehicle') return false;
    const title = String(comp?.titel || '');
    if (/reservedel|for parts|tilbeh[oø]r|del til/i.test(title)) return true;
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
   */
  async function research(ident, fetchPage) {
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
    await Promise.all(jobs.map(async ([key, url, parse]) => {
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
        if (looksBlocked(res)) { sources[key] = { ok: false, url, error: 'Siden bad om login eller robot-tjek' }; return; }
        let found;
        try { found = parse(res.html); }
        catch (parseErr) { sources[key] = { ok: false, url, error: 'Søgesiden ændrede format og kunne ikke læses' }; return; }
        const matched = found.filter((c) => matchers[key](c.titel) && c.stand !== 'defekt' && !isVehiclePart(ident, c) && !isPartOrAccessory(ident, c));
        sources[key] = { ok: true, url, found: found.length, matched: matched.length };
        all.push(...matched);
      } catch (e) {
        sources[key] = { ok: false, url, error: (e && e.message) || 'Siden kunne ikke hentes' };
      }
    }));
    // Samme annonce kan optræde to gange (samme URL). Samme vare kan også være
    // annonceret på flere platforme med samme titel og pris - den tæller kun én gang
    // på tværs af kilder. Ens annoncer fra samme kilde (fx flere stk. hos samme
    // forhandler) beholdes: de er reelle, separate udbud.
    const comps = dedupComps(all);
    return { comps, sources, query };
  }

  // Dubletfilter (bruges også af dyb søgning på tværs af runder).
  function dedupComps(all) {
    const seen = new Set();
    const cross = new Map();
    return all.filter((c) => {
      const k = c.url || c.titel + c.pris;
      if (seen.has(k)) return false;
      seen.add(k);
      const ck = norm(c.titel) + '|' + c.pris + '|' + c.valuta;
      const first = cross.get(ck);
      if (first && first !== c.kilde) return false;
      if (!first) cross.set(ck, c.kilde);
      return true;
    });
  }

  const api = { parsePrice, parseEbay, parseDba, parseGul, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, isVehiclePart, isPartOrAccessory, research, dedupComps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
