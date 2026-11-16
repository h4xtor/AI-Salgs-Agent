/* Prissøgning uden API.
   Appen åbner søgesiderne i en usynlig browser på telefonen og læser priserne her.
   Ingen AI rører tallene: priser, valuta og stand læses direkte fra siden. */
(function (root) {
  'use strict';

  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9æøå]/g, '');
  const GENERIC = new Set(['the', 'and', 'with', 'for', 'new', 'used', 'port', 'ports', 'switch', 'network', 'netværk', 'med', 'til', 'og', 'ny', 'brugt', 'stk', 'inkl', 'incl', 'set', 'kit']);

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
      let url = href.replace(/\?.*$/, '');
      if (url.startsWith('/')) url = (base || 'https://www.ebay.com') + url;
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
      let url = a.getAttribute('href') || '';
      if (url.startsWith('/')) url = 'https://www.dba.dk' + url;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      out.push({ kilde: 'DBA', titel, pris: price.value, valuta: 'DKK', url: url.replace(/\?.*$/, ''), stand: conditionFromText(titel), type: 'udbudt' });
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
    if (chunks.length > 1 && /^[a-z]{1,4}$/.test(chunks[0])) variants.push(chunks.slice(1)); // uden "AT-"
    return variants
      .filter((c) => c.join('').length >= 4)
      .map((c) => new RegExp('(?<![a-z0-9])' + c.map(esc).join('[\\s\\-/_.]*') + '(?![0-9])', 'i'));
  }
  const modelVariants = (model) => modelPatterns(model).map(String);

  function makeMatcher(ident) {
    const pats = modelPatterns(ident.model);
    if (pats.length) return (title) => pats.some((re) => re.test(String(title)));
    const words = String(ident.product || ident.vare || '').toLowerCase().split(/[^a-z0-9æøå]+/)
      .filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w));
    if (!words.length) return () => false;
    const digitWords = words.filter((w) => /\d/.test(w));
    return (title) => {
      const t = ' ' + String(title).toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ') + ' ';
      if (!digitWords.every((w) => t.includes(' ' + w + ' '))) return false;
      const hits = words.filter((w) => t.includes(w)).length;
      return hits / words.length >= 0.6;
    };
  }

  /* ---------- søge-adresser ---------- */
  function searchUrls(query) {
    const q = encodeURIComponent(String(query || '').trim());
    return {
      ebay: `https://www.ebay.com/sch/i.html?_nkw=${q}&_ipg=120`,
      dba: `https://www.dba.dk/recommerce/forsale/search?q=${q}`,
    };
  }

  /* Er siden en login- eller robot-side i stedet for søgeresultater? */
  function looksBlocked(res) {
    const u = String(res.finalUrl || ''), t = String(res.title || '');
    return /signin\.|\/signin|captcha|splashui|challenge/i.test(u) || /sign in|log ind|captcha|robot|security measure|pardon our interruption/i.test(t);
  }

  /**
   * Søger på eBay og DBA via fetchPage(url) -> {html, finalUrl, title}.
   * Returnerer {comps, sources:{ebay:{ok,found,matched,error}, dba:{...}}}
   */
  async function research(ident, fetchPage) {
    const query = ident.searchQuery || ident.model || ident.vare;
    const urls = searchUrls(query);
    const match = makeMatcher(ident);
    const sources = {};
    const all = [];
    const jobs = [
      ['ebay', urls.ebay, (h) => parseEbay(h)],
      ['dba', urls.dba, (h) => parseDba(h)],
    ];
    await Promise.all(jobs.map(async ([key, url, parse]) => {
      try {
        const res = await fetchPage(url);
        if (looksBlocked(res)) { sources[key] = { ok: false, url, error: 'Siden bad om login eller robot-tjek' }; return; }
        const found = parse(res.html);
        const matched = found.filter((c) => match(c.titel) && c.stand !== 'defekt');
        sources[key] = { ok: true, url, found: found.length, matched: matched.length };
        all.push(...matched);
      } catch (e) {
        sources[key] = { ok: false, url, error: (e && e.message) || 'Siden kunne ikke hentes' };
      }
    }));
    // samme annonce kan optræde to gange
    const seen = new Set();
    const comps = all.filter((c) => { const k = c.url || c.titel + c.pris; if (seen.has(k)) return false; seen.add(k); return true; });
    return { comps, sources, query };
  }

  const api = { parsePrice, parseEbay, parseDba, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, research };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
