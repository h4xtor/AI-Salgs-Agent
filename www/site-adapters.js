/* Fælles søge-adaptere for prissøgning.
   Én adapter pr. site, samme kontrakt for alle:

     adapter = {
       id, name, method: 'html' | 'json' | 'deeplink',
       requiresLogin, verified,
       searchUrl(query) -> string,
       parse(html, ctx) -> [{ titel, pris, stand, url, billede, ... }],
       deepLink(query) -> string
     }

   runSearch() kalder alle adaptere parallelt med Promise.allSettled, så én
   site-fejl (login, robot-tjek, DOM-drift) aldrig vælter de andre. Der er
   timeout, ét retry ved netværksfejl (aldrig ved login/robot-side) og en
   lille in-memory cache, så gentagne scanninger af samme vare ikke hamrer
   siderne igen.

   Modulet bruger market.js til fælles pris-/stand-parsing og DOMParser.
   Det skal derfor indlæses EFTER market.js i index.html. */
(function (root) {
  'use strict';

  const DEFAULTS = Object.freeze({
    timeoutMs: 12000,
    retries: 1,
    retryDelayMs: 700,
    cacheTtlMs: 10 * 60 * 1000,
  });

  function market() {
    if (root.Market) return root.Market;
    if (typeof module !== 'undefined' && typeof require === 'function') {
      return require('./market.js');
    }
    throw new Error('market.js er ikke indlæst');
  }

  function parseHtml(html) {
    if (typeof root.DOMParser === 'undefined' && typeof DOMParser === 'undefined') {
      throw new Error('DOMParser mangler i dette miljø');
    }
    const Parser = root.DOMParser || DOMParser;
    return new Parser().parseFromString(String(html || ''), 'text/html');
  }

  function textOf(el) {
    return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function absolute(url, base) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\?.*$/, '');
    if (raw.startsWith('//')) return ('https:' + raw).replace(/\?.*$/, '');
    return (base.replace(/\/$/, '') + (raw.startsWith('/') ? raw : '/' + raw)).replace(/\?.*$/, '');
  }

  function imageOf(el, base) {
    if (!el) return '';
    const img = el.querySelector('img');
    const src = img && (img.getAttribute('src') || img.getAttribute('data-src') || img.getAttribute('data-lazy'));
    return src ? absolute(src, base) : '';
  }

  /* ---------- fælles annonce-form ---------- */
  function toItem(site, raw) {
    const price = Number(raw && raw.pris);
    return {
      site: site.id,
      siteName: site.name,
      kilde: site.name,
      titel: String((raw && raw.titel) || '').trim(),
      pris: Number.isFinite(price) ? price : 0,
      valuta: String((raw && raw.valuta) || 'DKK').toUpperCase(),
      stand: String((raw && raw.stand) || 'brugt'),
      url: String((raw && raw.url) || ''),
      billede: String((raw && raw.billede) || ''),
      beskrivelse: String((raw && raw.beskrivelse) || ''),
      kategori: String((raw && raw.kategori) || ''),
      dato: String((raw && raw.dato) || ''),
      solgt: raw && raw.solgt === true,
      type: String((raw && raw.type) || 'udbudt'),
    };
  }

  /* ---------- Tradera (SE) ---------- */
  function parseTradera(html, base) {
    const doc = parseHtml(html);
    const out = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/item/"]')) {
      const href = a.getAttribute('href') || '';
      if (/\/(category|search)\b/.test(href)) continue;
      const url = absolute(href, base || 'https://www.tradera.com');
      if (!url || seen.has(url)) continue;
      const card = a.closest('[class*="item-card"], [class*="card"], li, article') || a;
      const titleEl = card.querySelector('[class*="title"], h2, h3, h4') || a;
      const titel = textOf(titleEl);
      if (!titel) continue;
      const priceEl = card.querySelector('[class*="price"], [class*="Price"]');
      const price = market().parsePrice(textOf(priceEl));
      if (!price) continue;
      seen.add(url);
      out.push({
        titel,
        pris: price.value,
        valuta: /DKK/.test(textOf(priceEl)) ? 'DKK' : 'SEK',
        stand: market().conditionFromText(titel),
        url,
        billede: imageOf(card, base || 'https://www.tradera.com'),
        type: 'udbudt',
      });
    }
    return out;
  }

  /* ---------- Vinted (bootstrap-JSON i __NEXT_DATA__) ---------- */
  function deepFindItems(node, depth, out) {
    if (!node || typeof node !== 'object' || depth > 6 || out.length > 500) return out;
    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry && typeof entry === 'object' && typeof entry.title === 'string'
          && (entry.price || entry.total_item_price || entry.price_numeric)) {
          out.push(entry);
        } else {
          deepFindItems(entry, depth + 1, out);
        }
      }
      return out;
    }
    for (const value of Object.values(node)) deepFindItems(value, depth + 1, out);
    return out;
  }

  function vintedAmount(entry) {
    const raw = entry.price_numeric != null ? entry.price_numeric
      : typeof entry.price === 'object' && entry.price ? entry.price.amount : entry.total_item_price;
    const value = Number(String(raw == null ? '' : raw).replace(',', '.'));
    return Number.isFinite(value) ? value : 0;
  }

  function parseVinted(html, base) {
    const doc = parseHtml(html);
    const script = doc.querySelector('script#__NEXT_DATA__');
    const out = [];
    if (script && script.textContent) {
      let data = null;
      try { data = JSON.parse(script.textContent); } catch (e) { data = null; }
      if (data) {
        for (const entry of deepFindItems(data, 0, [])) {
          const pris = vintedAmount(entry);
          if (!(pris > 0)) continue;
          out.push({
            titel: String(entry.title).trim(),
            pris,
            valuta: 'DKK',
            stand: market().conditionFromText(String(entry.status || entry.title || '')),
            url: absolute(entry.url || (entry.path ? entry.path : ''), base || 'https://www.vinted.dk'),
            billede: absolute((entry.photo && (entry.photo.url || entry.photo.full_size_url)) || entry.image_url || '',
              base || 'https://www.vinted.dk'),
            beskrivelse: String(entry.brand_title || ''),
            type: 'udbudt',
          });
        }
      }
    }
    if (out.length) return out;
    // Reserve: almindelig DOM, hvis bootstrap-data ikke findes længere.
    for (const a of doc.querySelectorAll('a[href*="/items/"]')) {
      const href = a.getAttribute('href') || '';
      const url = absolute(href, base || 'https://www.vinted.dk');
      const card = a.closest('[class*="item"], li, article') || a;
      const titel = textOf(card.querySelector('[data-testid="product-item-title"], [class*="title"]') || a);
      const priceText = textOf(card.querySelector('[data-testid="product-item-price"], [class*="price"]'));
      const price = market().parsePrice(priceText);
      if (!titel || !price) continue;
      out.push({ titel, pris: price.value, valuta: 'DKK', stand: market().conditionFromText(titel), url, type: 'udbudt' });
    }
    return out;
  }

  /* ---------- Sellpy (opkøber/butik, fast pris) ---------- */
  function parseSellpy(html, base) {
    const doc = parseHtml(html);
    const out = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/product/"]')) {
      const url = absolute(a.getAttribute('href'), base || 'https://www.sellpy.com');
      if (!url || seen.has(url)) continue;
      const card = a.closest('[class*="product"], li, article') || a;
      const titel = textOf(card.querySelector('[class*="title"], h2, h3, h4') || a);
      const price = market().parsePrice(textOf(card.querySelector('[class*="price"]')));
      if (!titel || !price) continue;
      seen.add(url);
      out.push({
        titel, pris: price.value, valuta: 'DKK', stand: 'brugt', url,
        billede: imageOf(card, base || 'https://www.sellpy.com'),
        type: 'butik',
      });
    }
    return out;
  }

  /* ---------- adaptere ---------- */
  const SITES = [
    {
      id: 'dba',
      name: 'DBA',
      method: 'html',
      requiresLogin: false,
      verified: true,
      currency: 'DKK',
      searchUrl: (q) => 'https://www.dba.dk/recommerce/forsale/search?q=' + encodeURIComponent(q),
      parse: (html) => market().parseDba(html),
      deepLink: (q) => 'https://www.dba.dk/recommerce/forsale/search?q=' + encodeURIComponent(q),
    },
    {
      id: 'gul',
      name: 'GulogGratis',
      method: 'html',
      requiresLogin: false,
      verified: true,
      currency: 'DKK',
      searchUrl: (q) => 'https://www.guloggratis.dk/kategori/q-' + encodeURIComponent(q),
      parse: (html) => market().parseGul(html),
      deepLink: (q) => 'https://www.guloggratis.dk/kategori/q-' + encodeURIComponent(q),
    },
    {
      id: 'tradera',
      name: 'Tradera',
      method: 'html',
      requiresLogin: false,
      verified: false,
      currency: 'SEK',
      searchUrl: (q) => 'https://www.tradera.com/search?q=' + encodeURIComponent(q),
      parse: (html, ctx) => parseTradera(html, ctx && ctx.base),
      deepLink: (q) => 'https://www.tradera.com/search?q=' + encodeURIComponent(q),
    },
    {
      id: 'vinted',
      name: 'Vinted',
      method: 'json',
      requiresLogin: false,
      verified: false,
      currency: 'DKK',
      searchUrl: (q) => 'https://www.vinted.dk/catalog?search_text=' + encodeURIComponent(q),
      parse: (html, ctx) => parseVinted(html, ctx && ctx.base),
      deepLink: (q) => 'https://www.vinted.dk/catalog?search_text=' + encodeURIComponent(q),
    },
    {
      id: 'facebook',
      name: 'Facebook Marketplace',
      method: 'deeplink',
      requiresLogin: true,
      verified: false,
      currency: 'DKK',
      // Marketplace har ingen offentlig søge-API. Vi henter intet uden login og
      // omgår ingen bot-beskyttelse: brugeren får et deep link og kan selv
      // indtaste 1-3 priser, som indgår i beregningen som manuelle fund.
      searchUrl: () => '',
      parse: () => [],
      deepLink: (q) => 'https://www.facebook.com/marketplace/search/?query=' + encodeURIComponent(q),
    },
    {
      id: 'sellpy',
      name: 'Sellpy',
      method: 'html',
      requiresLogin: false,
      verified: false,
      currency: 'DKK',
      searchUrl: (q) => 'https://www.sellpy.com/dk/search?q=' + encodeURIComponent(q),
      parse: (html, ctx) => parseSellpy(html, ctx && ctx.base),
      deepLink: (q) => 'https://www.sellpy.com/dk/search?q=' + encodeURIComponent(q),
    },
  ];

  /* ---------- cache ---------- */
  function createCache(ttlMs) {
    const ttl = Number.isFinite(ttlMs) ? ttlMs : DEFAULTS.cacheTtlMs;
    const store = new Map();
    return {
      get(key) {
        const hit = store.get(key);
        if (!hit) return null;
        if (Date.now() - hit.at > ttl) { store.delete(key); return null; }
        return hit.value;
      },
      set(key, value) { store.set(key, { at: Date.now(), value }); },
      clear() { store.clear(); },
      size() { return store.size; },
    };
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function withTimeout(work, ms) {
    let timer = null;
    try {
      return await Promise.race([
        Promise.resolve().then(work),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Tidsgrænse: siden svarede ikke (' + ms + ' ms)')), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function emptySource(url) {
    return { ok: false, found: 0, url, error: '', empty: false, cached: false, ms: 0 };
  }

  // Nogle sider svarer ikke med en login-side, men med en bot-væg (fx DataDome).
  // Vi genkender den og stopper - vi omgår den ikke.
  const BOT_WALL = /datadome|captcha-delivery|geo\.captcha|cf-challenge|px-captcha/i;

  function botWall(res) {
    const hay = String((res && res.finalUrl) || '') + ' '
      + String((res && res.title) || '') + ' '
      + String((res && res.html) || '').slice(0, 2000);
    return BOT_WALL.test(hay);
  }

  /**
   * runSearch({ adapters, query, fetchPage, cache, timeoutMs, retries, manual })
   *   adapters: liste af adaptere (standard: SITES)
   *   fetchPage(url) -> { html, finalUrl, title }
   *   manual: { facebook: [{titel, pris, url}] } – priser brugeren selv har set
   * -> { query, items, sources }
   */
  async function runSearch(options) {
    const o = options || {};
    const query = String(o.query || '').trim();
    const adapters = Array.isArray(o.adapters) ? o.adapters : SITES;
    const config = { ...DEFAULTS, ...(o.config || {}) };
    const cache = o.cache || null;
    const manual = o.manual || {};
    const started = Date.now();
    const sources = {};

    if (!query) {
      for (const a of adapters) sources[a.id] = emptySource('');
      return { query: '', items: [], sources, ms: 0, error: 'Tom søgeforespørgsel' };
    }
    if (typeof o.fetchPage !== 'function' && adapters.some((a) => a.method !== 'deeplink')) {
      throw new Error('runSearch kræver fetchPage(url)');
    }

    const jobs = adapters.map(async (adapter) => {
      const source = emptySource('');
      const t0 = Date.now();
      try {
        if (adapter.method === 'deeplink') {
          source.url = adapter.deepLink(query);
          source.needsLogin = !!adapter.requiresLogin;
          source.error = adapter.requiresLogin
            ? adapter.name + ' kræver, at du er logget ind. Åbn siden selv, og indtast 1-3 priser manuelt.'
            : adapter.name + ' har ingen offentlig søgning. Åbn siden selv.';
          const hand = Array.isArray(manual[adapter.id]) ? manual[adapter.id] : [];
          const items = hand.map((raw) => toItem(adapter, raw)).filter((it) => it.pris > 0);
          if (items.length) { source.ok = true; source.found = items.length; source.error = ''; }
          return { adapter, source, items };
        }
        const url = adapter.searchUrl(query);
        source.url = url;
        const key = adapter.id + '|' + url;
        const cached = cache && cache.get(key);
        if (cached) {
          source.ok = true;
          source.found = cached.length;
          source.cached = true;
          return { adapter, source, items: cached };
        }
        let res = null;
        let lastError = null;
        for (let attempt = 0; attempt <= config.retries; attempt += 1) {
          try {
            res = await withTimeout(() => o.fetchPage(url), config.timeoutMs);
            lastError = null;
            break;
          } catch (err) {
            lastError = err;
            if (attempt < config.retries) await delay(config.retryDelayMs);
          }
        }
        if (!res) throw lastError || new Error('Siden kunne ikke hentes');
        if (market().looksBlocked(res) || botWall(res)) {
          source.needsManual = true;
          source.error = botWall(res)
            ? adapter.name + ' blokerede automatisk hentning (bot-beskyttelse). Åbn ' + adapter.name + ' selv, og indtast 1-3 priser manuelt.'
            : adapter.name + ' bad om login eller robot-tjek. Prøv selv siden i browseren.';
          return { adapter, source, items: [] };
        }
        const parsed = adapter.parse(res.html || '', { base: url }) || [];
        const items = parsed
          .map((raw) => toItem(adapter, raw))
          .filter((it) => it.titel && it.pris > 0);
        if (cache) cache.set(key, items);
        source.ok = true;
        source.found = items.length;
        source.empty = items.length === 0; // tomt resultat = mulig DOM-drift, vises i UI
        return { adapter, source, items };
      } catch (err) {
        source.error = (err && err.message) || 'Ukendt fejl';
        return { adapter, source, items: [] };
      } finally {
        source.ms = Date.now() - t0;
        sources[adapter.id] = source;
      }
    });

    const settled = await Promise.allSettled(jobs);
    const items = [];
    settled.forEach((result, index) => {
      const adapter = adapters[index];
      if (result.status === 'fulfilled') {
        items.push(...result.value.items);
      } else if (adapter) {
        // Skal ikke kunne ske (jobs fanger selv), men en adapter må aldrig tage de andre med.
        sources[adapter.id] = { ...emptySource(''), error: String(result.reason && result.reason.message || result.reason) };
      }
    });
    return { query, items, sources, ms: Date.now() - started };
  }

  const api = {
    DEFAULTS,
    SITES,
    createCache,
    runSearch,
    parseTradera,
    parseVinted,
    parseSellpy,
    toItem,
    withTimeout,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SiteAdapters = api;
})(typeof window !== 'undefined' ? window : globalThis);
