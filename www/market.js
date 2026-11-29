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
    if (/DKK|(^|[\d\s])KR\b|KR\.|,-/.test(s)) return 'DKK'; // også "1.500kr"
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
      // "12,50" og "1,5" er decimaler; "1,200" er tusinder
      s = after === 1 || after === 2 ? s.replace(',', '.') : s.split(',').join('');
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
    // Uden valutategn regnes prisen som kroner, også når tallet læses ("1.200" = 1200).
    const currency = detectCurrency(t) || 'DKK';
    const value = parseNumber(m[0].trim(), currency);
    if (!(value > 0)) return null;
    return { value, currency };
  }

  /* ---------- stand ---------- */
  function conditionFromText(t) {
    const s = String(t || '').toLowerCase();
    if (/for parts|not working|defekt|reservedel/.test(s)) return 'defekt';
    if (/brand new|new \(other\)|new with|open box|^new\b|\bny\b|ubrugt|sealed|uåbnet/.test(s)) return 'ny';
    return 'brugt';
  }

  /* ---------- sikre links ---------- */
  // Kun https-links til selve salgssiden. Alt andet (javascript:, fremmede værter)
  // afvises, så et skrabet kort aldrig kan køre kode i appen. Søgeparametre fjernes.
  function safeListingUrl(href, base, hostRe) {
    try {
      const u = new URL(String(href || '').trim(), base);
      if (u.protocol !== 'https:' || !hostRe.test(u.hostname)) return '';
      return u.origin + u.pathname;
    } catch (e) {
      return '';
    }
  }
  const EBAY_HOST = /(^|\.)ebay\.(?:com|de|co\.uk|dk|fr|it|es|nl|at|ch|ie|ca|com\.au|se|pl|be)$/i;
  const DBA_HOST = /(^|\.)dba\.dk$/i;
  const GUL_HOST = /(^|\.)guloggratis\.dk$/i;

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
      if (!price) continue;
      const subEl = c.querySelector('.s-card__subtitle, .SECONDARY_INFO');
      const url = safeListingUrl(href, base || 'https://www.ebay.com', EBAY_HOST);
      if (!url) continue;
      out.push({ kilde: 'eBay', titel, pris: price.value, valuta: price.currency, url, stand: conditionFromText(subEl ? subEl.textContent : ''), type: 'udbudt' });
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
      const url = safeListingUrl(a.getAttribute('href'), 'https://www.dba.dk', DBA_HOST);
      if (!url) continue;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      out.push({ kilde: 'DBA', titel, pris: price.value, valuta: 'DKK', url, stand: conditionFromText(titel), type: 'udbudt' });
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
      // "500 kr." er en pris; "6340 Kruså" er et postnummer og en by.
      const priceEl = [...art.querySelectorAll('p')].find((p) => /\d\s*kr\.?(?![a-zæøå])/i.test(p.textContent));
      if (!priceEl) continue;
      const price = parsePrice(priceEl.textContent);
      if (!price) continue;
      const url = safeListingUrl(a.getAttribute('href'), 'https://www.guloggratis.dk', GUL_HOST);
      if (!url) continue;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      if (!titel) continue;
      out.push({ kilde: 'GulogGratis', titel, pris: price.value, valuta: price.currency, url, stand: conditionFromText(titel), type: 'udbudt' });
    }
    return out;
  }

  /* ---------- samme vare? ---------- */
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // "AT-FS750/48" -> mønstre, der også finder "AT FS750 48", "FS750/48", men ikke "FS750/480" eller "FS750/16"
  function modelPatterns(model) {
    const chunks = String(model || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!chunks.length || !/\d/.test(chunks.join(''))) return [];
    const variants = [chunks];
    // Uden "AT-" - men kun hvis resten stadig ligner et modelnummer (bogstaver og tal).
    // Ellers bliver "iPad 2020" til "2020", som også passer på alt andet fra 2020.
    const rest = chunks.slice(1).join('');
    if (chunks.length > 1 && /^[a-z]{1,4}$/.test(chunks[0]) && /[a-z]/.test(rest) && /\d/.test(rest)) variants.push(chunks.slice(1));
    return variants
      .filter((c) => c.join('').length >= 4)
      .map((c) => new RegExp('(?<![a-z0-9])' + c.map(esc).join('[\\s\\-/_.]*') + '(?![0-9])', 'i'));
  }
  const modelVariants = (model) => modelPatterns(model).map(String);

  // "Skuffer til Pax garderobe", "Ear pads for WH-1000XM4": tilbehør TIL varen, ikke varen selv.
  // Kun de sidste ord lige før varen tæller. Salgstekst ("til salg", "for sale", "klar til brug",
  // "til god pris", "for 2024", "perfect for travel") er ikke tilbehør. "Perfect for Sony …" er stadig
  // tilbehør, fordi ordet efter "for" står lige foran varen.
  const SALES_TALK = / (?:til salg|for sale|til brug|til afhentning|til (?:god|fast|billig|rimelig|halv) pris|for (?:19|20)\d\d|(?:perfect|perfekt|great|ideal|ideel|good|super) (?:for|til) [a-zæøå0-9]+(?= [a-zæøå0-9]))(?= )/g;
  const ACCESSORY_WORDS = new Set(['til', 'for', 'fits', 'passer', 'compatible', 'kompatibel', 'kompatible']);
  const flat = (s) => ' ' + String(s).toLowerCase().replace(/[^a-z0-9æøåäö]+/g, ' ') + ' ';
  function accessoryBefore(prefix) {
    const t = flat(prefix).replace(SALES_TALK, ' ');
    return t.trim().split(' ').filter(Boolean).slice(-3).some((w) => ACCESSORY_WORDS.has(w));
  }

  function makeMatcher(ident, lang) {
    const pats = modelPatterns(ident.model);
    if (pats.length) {
      return (title) => {
        const s = String(title);
        const m = pats.map((re) => re.exec(s)).find(Boolean);
        return !!m && !accessoryBefore(s.slice(0, m.index));
      };
    }
    const base = lang === 'da' ? (ident.searchQueryDa || ident.vare || ident.product) : (ident.searchQuery || ident.product || ident.vare);
    const words = String(base || '').toLowerCase().split(/[^a-z0-9æøåäö]+/)
      .filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w) && !DESCRIPTOR.test(w));
    if (!words.length) return () => false;
    const digitWords = words.filter((w) => /\d/.test(w));
    const brand = String(ident.maerke || ident.brand || '').toLowerCase().split(/[^a-z0-9æøå]+/).filter((w) => w.length >= 2);
    // Mærket tæller ikke som et træf: "IKEA kontorstol" må ikke passe på "IKEA Billy reol".
    const content = words.filter((w) => !brand.includes(w));
    const need = content.length ? content : words;
    return (title) => {
      const t = flat(title);
      if (!digitWords.every((w) => t.includes(' ' + w + ' '))) return false;
      // Mærket skal med, hvis vi kender det; ellers skal de fleste ord passe.
      if (brand.length && !brand.every((w) => t.includes(w))) return false;
      const hits = need.filter((w) => t.includes(w)).length;
      const first = Math.min(...words.map((w) => t.indexOf(w)).filter((i) => i >= 0));
      if (isFinite(first) && accessoryBefore(t.slice(0, first + 1)) && !words.some((w) => / (til|for) /.test(' ' + w + ' '))) return false;
      // Søgesiden har allerede sorteret efter relevans; her fjernes kun det, der tydeligt er noget andet.
      return need.length <= 2 ? hits >= 1 : hits / need.length >= 0.5;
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
  // Kun værten og stien tjekkes (søgeordet står i adressens søgeparametre), og
  // søgeordet fjernes fra titlen først: "iRobot Roomba | eBay" er ikke en robot-spærring.
  function looksBlocked(res, query) {
    let where = String(res.finalUrl || '');
    // GulogGratis har søgeordet i selve stien (/kategori/q-<søgeord>) - det fjernes også.
    try { const u = new URL(where); where = u.hostname + u.pathname.replace(/\/q-[^/]*/i, '/q-'); } catch (e) { /* behold teksten */ }
    let t = String(res.title || '').toLowerCase();
    const q = String(query || '').toLowerCase().trim();
    if (q) t = t.split(q).join(' ');
    return /^signin\.|\/signin|captcha|splashui|challenge|\/login\b/i.test(where) ||
      /sign in|log ind|captcha|security measure|pardon our interruption|are you a robot|not a robot|robot check|er du en robot|robot-?tjek/i.test(t);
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
    const queries = { ebay: query, dba: queryDa, gul: queryDa };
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
        if (looksBlocked(res, queries[key])) { sources[key] = { ok: false, url, error: 'Siden bad om login eller robot-tjek' }; return; }
        const found = parse(res.html);
        const matched = found.filter((c) => matchers[key](c.titel) && c.stand !== 'defekt' && !isVehiclePart(ident, c));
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
      // Manuelle rækker har eget id: to ens indtastninger er to observationer.
      const k = c.url || (c.manual && c.id) || c.titel + c.pris;
      if (seen.has(k)) return false;
      seen.add(k);
      const ck = norm(c.titel) + '|' + c.pris + '|' + c.valuta;
      const first = cross.get(ck);
      if (first && first !== c.kilde) return false;
      if (!first) cross.set(ck, c.kilde);
      return true;
    });
  }

  const api = { parsePrice, parseAmount: parseNumber, parseEbay, parseDba, parseGul, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, research, dedupComps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
