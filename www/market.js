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

  /* ---------- GulogGratis ---------- */
  // Private annoncer har et /annonce/-link. Kommercielle kort (fx PriceRunner med
  // nypriser og "På lager") har ikke noget annonce-link og må IKKE blandes ind i
  // brugte sammenligninger - de ville fordreje gennemsnitsprisen voldsomt.
  function parseGul(html, { publicEvidence = false } = {}) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const art of doc.querySelectorAll('article')) {
      const a = art.querySelector('a[href*="/annonce/"]');
      if (!a) continue;
      const h = art.querySelector('h4, h2, h3');
      if (!h) continue;
      const priceEl = [...art.querySelectorAll('p')].find((p) => publicEvidence
        ? /^\s*[\d.,\s]+\s*kr\.?\s*$/i.test(p.textContent) : /\d\s*kr\.?/i.test(p.textContent));
      if (!priceEl) continue;
      const price = parsePrice(priceEl.textContent);
      if (!price) continue;
      let url = a.getAttribute('href') || '';
      if (url.startsWith('/')) url = 'https://www.guloggratis.dk' + url;
      const titel = h.textContent.replace(/\s+/g, ' ').trim();
      if (!titel) continue;
      const tags = [...art.querySelectorAll('span, small, p')].filter(n => n.children.length === 0)
        .map(n => String(n.textContent).trim().toLowerCase());
      const evidence = /\b(?:brugt|som ny|ubrugt|defekt|helt ny)\b/i.exec(titel)?.[0]?.toLowerCase()
        || tags.find(x => /^(?:(?:let )?brugt(?:,? (?:i )?god stand)?|god, men brugt|(?:næsten )?som ny|slidt|ubrugt|helt ny|ny|defekt)$/i.test(x));
      if (publicEvidence && !evidence) continue;
      const stand = publicEvidence ? /^(?:næsten )?som ny$/i.test(evidence) ? 'brugt' : conditionFromText(evidence) : conditionFromText(titel);
      out.push({ kilde: 'GulogGratis', titel, pris: price.value, valuta: price.currency, url: url.replace(/\?.*$/, ''), stand, type: 'udbudt' });
    }
    return out;
  }

  // Public Vinted grid cards expose a seller-price field separate from buyer protection.
  function readVintedGridCard(doc,card) {
    const prefix = card.getAttribute('data-testid');
    if (!/^product-item-id-\d+$/.test(prefix || '')) return null;
    const node = suffix => card.querySelector(`[data-testid="${prefix}--${suffix}"]`);
    const link = node('overlay-link');
    const label = doc.getElementById(link?.getAttribute('aria-labelledby') || '');
    if (!label || !link.contains(label)) return null;
    const titel = label.textContent.split(/,\s*varemærke:/i)[0].trim();
    if (!titel || titel === label.textContent.trim()) return null;
    const [size,stand] = (node('description-subtitle')?.textContent || '').split('·').map(v=>v.trim());
    const sellerPrice = node('price-text')?.textContent.trim();
    const brand = node('description-title')?.textContent.trim();
    return {link,titel,sellerPrice,stand:stand || size || '',size:stand ? size.split('/')[0].trim() : '',brand};
  }

  // Browser listings only. Do not mix in current bids, shipping or buyer protection.
  function parseNordicCatalog(html, key) {
    const tradera = key === 'tradera';
    const origin = tradera ? 'https://www.tradera.com' : 'https://www.vinted.dk';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const hrefSelector = tradera ? 'a[href*="/item/"]' : 'a[href*="/items/"]';
    const legacy = 'article,[data-testid*="item-card"],li[data-item-id]';
    const cards = doc.querySelectorAll(tradera ? legacy : legacy+', [data-testid^="product-item-id-"]');
    const seen = new Set(), rows = [];
    for (const card of cards) {
      const grid = !tradera ? readVintedGridCard(doc,card) : null;
      const isGrid = !tradera && card.getAttribute('data-testid')?.startsWith('product-item-id-');
      if (isGrid && !grid) continue;
      const links = [...card.querySelectorAll(hrefSelector)];
      if (!links.length || (grid && grid.link !== links[0])) continue;
      let url;
      try { url = new URL(links[0].getAttribute('href'),origin); } catch { continue; }
      if (url.origin !== origin || url.username || url.password ||
          !(tradera ? /^\/item\/[0-9]+\/[0-9]+(?:\/[^/]+)?\/?$/ : /^\/items\/[0-9]+(?:-[^/]+)?\/?$/).test(url.pathname)) continue;
      // Reject composite containers with more than one offer.
      if (links.some(link => {
        try { return new URL(link.getAttribute('href'),origin).pathname !== url.pathname; } catch { return true; }
      })) continue;
      if (grid && !url.pathname.startsWith('/items/'+card.getAttribute('data-testid').slice('product-item-id-'.length)+'-')) continue;
      const titleEl = card.querySelector('h2,h3,h4,[itemprop="name"],[data-testid$="--title"]');
      const titel = (grid?.titel || titleEl?.textContent || links[0].getAttribute('title') || '').replace(/\s+/gu,' ').trim();
      if (!titel) continue;
      const priceNodes = [...card.querySelectorAll('p,span,[itemprop="price"]')].filter(n => n.children.length === 0);
      const tagged = priceNodes.filter(n => n.matches('[itemprop="price"],[data-testid="item-price"],[data-testid$="--price"]'));
      const acceptable = tradera ? /^(?:köp nu|fast pris)\s*:?\s*[\d.,\s]+\s*(?:kr\.?|SEK)$/i : /^[\d.,\s]+\s*(?:kr\.?|DKK)$/i;
      const rawPrices = grid ? [grid.sellerPrice] : (!tradera && tagged.length ? tagged : priceNodes).map(n=>n.textContent.trim());
      const found = [...new Set(rawPrices.filter(v=>typeof v==='string' && acceptable.test(v)))];
      if (found.length !== 1) continue;
      const p = parsePrice(found[0].replace(/^(?:köp nu|fast pris)\s*:?\s*/i,''));
      if (!p) continue;
      const text = (grid ? grid.stand : card.textContent).replace(/\s+/gu,' ');
      const cond = /defekt|reservedel|reservdel/i.test(text) ? 'defekt' :
        /ny med (?:prism[æä]rker|etikett)|ny uden prism[æä]rker|ny utan etikett|helt ny|oanvänd|ubrugt/i.test(text) ? 'ny' :
        /mycket gott skick|gott skick|begagnad|använd|meget god|god stand|som ny|brugt/i.test(text) ? 'brugt' : '';
      if (!cond || cond === 'defekt' || seen.has(url.pathname)) continue;
      seen.add(url.pathname);
      rows.push({kilde:tradera?'Tradera':'Vinted',titel,pris:p.value,valuta:tradera?'SEK':'DKK',
        url:url.origin+url.pathname,stand:cond,type:'udbudt',...(grid ? {size:grid.size, brand:grid.brand} : {})});
    }
    return rows;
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
    const matchesFixture = toiletComparable(ident);
    const pats = modelPatterns(ident.model);
    if (pats.length) return (title) => matchesFixture(title) && pats.some((re) => re.test(String(title)));
    const base = lang === 'da' ? (ident.searchQueryDa || ident.vare || ident.product) : (ident.searchQuery || ident.product || ident.vare);
    const words = String(base || '').toLowerCase().split(/[^a-z0-9æøåäö]+/)
      .filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w) && !DESCRIPTOR.test(w));
    if (!words.length) return () => false;
    const digitWords = words.filter((w) => /\d/.test(w));
    return (title) => {
      if (!matchesFixture(title)) return false;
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
      tradera: `https://www.tradera.com/search?q=${q}`,
      vinted: `https://www.vinted.dk/catalog?search_text=${q}`,
    };
  }

  /* Er siden en login- eller robot-side i stedet for søgeresultater? */
  function looksBlocked(res) {
    const u = String(res.finalUrl || ''), t = String(res.title || '');
    return /signin\.|\/signin|captcha|splashui|challenge/i.test(u) || /sign in|log ind|captcha|robot|security measure|pardon our interruption/i.test(t);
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
  async function research(ident, fetchPage, {sourceKeys = ['ebay','dba','gul'], retryNetwork = true} = {}) {
    const query = ident.searchQuery || ident.model || ident.vare;
    const queryDa = ident.searchQueryDa || query;
    const intl = searchUrls(query), local = searchUrls(queryDa);
    const urls = { ebay:intl.ebay,dba:local.dba,gul:local.gul,tradera:local.tradera,vinted:local.vinted };
    const dk = makeMatcher(ident, 'da');
    const matchers = { ebay: makeMatcher(ident, 'en'), dba: dk, gul: dk, tradera: dk, vinted: dk };
    const sources = {};
    const all = [];
    const jobs = [
      ['ebay', urls.ebay, (h) => parseEbay(h)],
      ['dba', urls.dba, (h) => parseDba(h)],
      ['gul', urls.gul, (h) => parseGul(h)],
      ['tradera', urls.tradera, (h) => parseNordicCatalog(h,'tradera')],
      ['vinted', urls.vinted, (h) => parseNordicCatalog(h,'vinted')],
    ].filter(([key]) => sourceKeys.includes(key));
    await Promise.all(jobs.map(async ([key, url, parse]) => {
      try {
        let res;
        try {
          res = await fetchPage(url,key);
        } catch (e1) {
          if (!retryNetwork || e1?.code === 'PUBLIC_MARKET_BLOCKED') throw e1;
          // Ét ekstra forsøg ved netværksfejl/timeout (mobilnet er ustabilt).
          // Login-/robot-sider retry'es IKKE - de kræver brugerens egen handling.
          await new Promise((r) => setTimeout(r, 700));
          res = await fetchPage(url,key);
        }
        if (looksBlocked(res)) { sources[key] = { ok: false, blocked: true, url, error: 'Siden bad om login eller robot-tjek' }; return; }
        const found = parse(res.html);
        const matched = found.filter((c) => matchers[key](key==='vinted' ? [c.titel,c.brand,c.size].filter(Boolean).join(' ') : c.titel) && c.stand !== 'defekt' && !isVehiclePart(ident, c));
        sources[key] = { ok: true, url, found: found.length, matched: matched.length };
        all.push(...matched);
      } catch (e) {
        sources[key] = { ok: false, blocked: e?.code === 'PUBLIC_MARKET_BLOCKED', url, error: (e && e.message) || 'Siden kunne ikke hentes' };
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

  const api = { parsePrice, parseEbay, parseDba, parseGul, conditionFromText, makeMatcher, modelVariants, searchUrls, looksBlocked, isVehiclePart, research, dedupComps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Market = api;
})(typeof window !== 'undefined' ? window : globalThis);
