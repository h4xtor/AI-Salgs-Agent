/* Annoncekladde og platformsmappere.
   Bygger ÉT fælles kladde-objekt ud fra scanningen (OCR + vision-felter) og
   oversætter det til hver salgssides felter og grænser. Mapperne muterer
   aldrig kladden: de læser den og returnerer nye objekter.

   Kladden indeholder ingen opdigtede data. Felter, der ikke er kendt fra
   scanningen, står tomme, og platformen får en advarsel om det. */
(function (root) {
  'use strict';

  const CONDITION = Object.freeze({
    dba: {
      'ny': 'Ny',
      'som ny': 'Som ny',
      'brugt, god stand': 'Brugt',
      'brugt, slidt': 'Brugt',
      'defekt eller til reservedele': 'Defekt',
    },
    gul: {
      'ny': 'Ny',
      'som ny': 'Næsten som ny',
      'brugt, god stand': 'God, men brugt',
      'brugt, slidt': 'Slidt',
      'defekt eller til reservedele': 'Defekt',
    },
    tradera: {
      'ny': 'Nyskick',
      'som ny': 'Nyskick',
      'brugt, god stand': 'Mycket gott skick',
      'brugt, slidt': 'Gott skick',
      'defekt eller til reservedele': 'Defekt',
    },
    vinted: {
      'ny': 'Ny med mærkater',
      'som ny': 'Som ny',
      'brugt, god stand': 'God',
      'brugt, slidt': 'Tilfredsstillende',
      'defekt eller til reservedele': 'Defekt',
    },
    facebook: {
      'ny': 'Nyt',
      'som ny': 'Som nyt',
      'brugt, god stand': 'Brugt – god stand',
      'brugt, slidt': 'Brugt – slidt',
      'defekt eller til reservedele': 'Til dele/defekt',
    },
    ebay: {
      'ny': 'New',
      'som ny': 'New (Other)',
      'brugt, god stand': 'Pre-Owned',
      'brugt, slidt': 'Pre-Owned',
      'defekt eller til reservedele': 'For parts or not working',
    },
  });

  const PLATFORMS = Object.freeze({
    dba: {
      id: 'dba', name: 'DBA', maxTitle: 60, currency: 'DKK', publish: true,
      createUrl: 'https://www.dba.dk/create-item/start',
      searchUrl: (q) => 'https://www.dba.dk/recommerce/forsale/search?q=' + encodeURIComponent(q),
      prefill: 'webview', requiresLogin: true, fillScript: true,
    },
    gul: {
      id: 'gul', name: 'GulogGratis', maxTitle: 60, currency: 'DKK', publish: true,
      createUrl: 'https://www.guloggratis.dk/annonce/opret',
      searchUrl: (q) => 'https://www.guloggratis.dk/kategori/q-' + encodeURIComponent(q),
      prefill: 'webview', requiresLogin: true, fillScript: true,
    },
    tradera: {
      id: 'tradera', name: 'Tradera', maxTitle: 80, currency: 'SEK', publish: true,
      createUrl: 'https://www.tradera.com/selling/new',
      searchUrl: (q) => 'https://www.tradera.com/search?q=' + encodeURIComponent(q),
      prefill: 'webview', requiresLogin: true, fillScript: true,
    },
    vinted: {
      id: 'vinted', name: 'Vinted', maxTitle: 60, currency: 'DKK', publish: true,
      createUrl: 'https://www.vinted.dk/items/new',
      searchUrl: (q) => 'https://www.vinted.dk/catalog?search_text=' + encodeURIComponent(q),
      prefill: 'share', requiresLogin: true, fillScript: false,
    },
    facebook: {
      id: 'facebook', name: 'Facebook Marketplace', maxTitle: 80, currency: 'DKK', publish: true,
      createUrl: 'https://www.facebook.com/marketplace/create/item',
      searchUrl: (q) => 'https://www.facebook.com/marketplace/search/?query=' + encodeURIComponent(q),
      prefill: 'share', requiresLogin: true, fillScript: false,
    },
    sellpy: {
      id: 'sellpy', name: 'Sellpy', maxTitle: 60, currency: 'DKK', publish: false,
      createUrl: 'https://www.sellpy.com/dk',
      searchUrl: (q) => 'https://www.sellpy.com/dk/search?q=' + encodeURIComponent(q),
      prefill: 'none', requiresLogin: true, fillScript: false,
      note: 'Sellpy er en opkøber/butik: du sender en pose ind, og de sætter prisen. Brug deres priser som reference, ikke som udgivelseskanal.',
    },
    ebay: {
      id: 'ebay', name: 'eBay', maxTitle: 80, currency: 'USD', publish: true,
      createUrl: 'https://www.ebay.com/sl/prelist/suggest',
      searchUrl: (q) => 'https://www.ebay.com/sch/i.html?_nkw=' + encodeURIComponent(q),
      prefill: 'webview', requiresLogin: true, fillScript: true,
    },
  });

  const SHIP_TEXT = Object.freeze({
    pickup: 'Afhentning efter aftale.',
    shipping: 'Kan sendes.',
    both: 'Afhentning efter aftale, eller jeg sender den.',
  });

  const text = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const words = (v) => text(v).toLowerCase().split(/[^a-z0-9æøåäö]+/).filter(Boolean);

  function clipTitle(value, max) {
    const raw = text(value);
    const limit = Number(max);
    if (!Number.isFinite(limit) || limit <= 0 || raw.length <= limit) return raw;
    const cut = raw.slice(0, limit);
    const lastSpace = cut.lastIndexOf(' ');
    return (lastSpace > limit * 0.5 ? cut.slice(0, lastSpace) : cut).trim();
  }

  function roundForeign(value, currency) {
    if (currency === 'SEK') {
      const sek = Number(value);
      return Number.isFinite(sek) ? Math.max(10, Math.round(sek / 10) * 10) : 0;
    }
    if (currency === 'USD' || currency === 'EUR' || currency === 'GBP') {
      const amount = Number(value);
      const step = amount < 100 ? 1 : 5;
      return Number.isFinite(amount) ? Math.max(1, Math.round(amount / step) * step) : 0;
    }
    return Math.max(0, Math.round(Number(value) || 0));
  }

  function toCurrency(dkk, currency, rates) {
    const r = rates || { DKK: 1 };
    const rate = Number(r[currency]);
    if (!Number.isFinite(rate) || rate <= 0) return 0;
    return roundForeign(Number(dkk) / rate, currency);
  }

  /* Hvordan skriver de bedste annoncer titlen? Mærke først eller model først. */
  function learnFromComps(comps, ident) {
    const list = (Array.isArray(comps) ? comps : []).filter((c) => c && c.titel);
    const brand = words((ident && (ident.maerke || ident.brand)) || '')[0] || '';
    let brandFirst = 0;
    let total = 0;
    for (const c of list) {
      const first = words(c.titel)[0] || '';
      if (!first) continue;
      total += 1;
      if (brand && first === brand) brandFirst += 1;
    }
    return {
      samples: total,
      brandFirst: total > 0 && brandFirst / total >= 0.5,
      share: total ? brandFirst / total : 0,
    };
  }

  function buildDescription(draft) {
    const lines = [];
    const headline = [draft.brand, draft.model].filter(Boolean).join(' ');
    if (headline) lines.push(headline + (draft.condition ? ' – ' + draft.condition : '') + '.');
    if (draft.color) lines.push('Farve: ' + draft.color + '.');
    if (draft.measurements) lines.push('Mål: ' + draft.measurements + '.');
    if (draft.accessories) lines.push('Medfølger: ' + draft.accessories + '.');
    if (draft.notes) lines.push(draft.notes);
    if (draft.shipping) lines.push(draft.shipping);
    return lines.join('\n').trim();
  }

  /**
   * buildDraft({ ident, photos, priceDkk, condition, notes, measurements, color,
   *             accessories, comps, shipping })
   * -> fælles kladde. Ingen felter gættes.
   */
  function buildDraft(input) {
    const i = input || {};
    const ident = i.ident || {};
    const learned = learnFromComps(i.comps, ident);
    const brand = text(ident.maerke || ident.brand);
    const model = text(ident.model);
    const fallbackTitle = text(ident.titel || [brand, ident.vare || ident.kategori].filter(Boolean).join(' '));
    const baseTitle = text(i.title) || (learned.brandFirst
      ? [brand, model || fallbackTitle].filter(Boolean).join(' ')
      : [model || fallbackTitle, brand && model ? '(' + brand + ')' : ''].filter(Boolean).join(' '));
    const condition = text(i.condition) || 'brugt, god stand';
    const pickup = i.pickup !== false;
    const canShip = i.shipping !== false;
    const draft = {
      title: baseTitle || 'Vare',
      description: '',
      category: text(ident.kategori),
      brand,
      model,
      condition,
      color: text(i.color || ident.farve),
      measurements: text(i.measurements || ident.mal),
      accessories: text(i.accessories || ident.tilbehoer),
      notes: text(i.notes),
      priceDkk: Math.max(0, Math.round(Number(i.priceDkk) || 0)),
      tags: Array.isArray(i.tags) ? i.tags.map(text).filter(Boolean).slice(0, 10) : [],
      images: Array.isArray(i.photos) ? i.photos.filter((p) => typeof p === 'string' && p.startsWith('data:image/')).slice(0, 12) : [],
      shipping: pickup && canShip ? SHIP_TEXT.both : pickup ? SHIP_TEXT.pickup : canShip ? SHIP_TEXT.shipping : '',
      pickup,
      canShip,
      weightKg: Number(i.weightKg) || 0,
      searchQuery: text(ident.searchQuery || [brand, model || ident.vare].filter(Boolean).join(' ')),
      learned,
    };
    draft.description = buildDescription(draft);
    return draft;
  }

  /* Validering før en side åbnes: samme krav som listing-validate.js, men uden DOM. */
  function validate(draft, platform) {
    const errors = [];
    const warnings = [];
    if (!draft || typeof draft !== 'object') return { ok: false, errors: [{ field: 'draft', message: 'Kladden mangler.' }], warnings };
    const maxTitle = platform && platform.maxTitle ? platform.maxTitle : 0;
    if (!text(draft.title)) errors.push({ field: 'title', message: 'Overskriften er tom.' });
    else if (maxTitle && text(draft.title).length > maxTitle) errors.push({ field: 'title', message: 'Overskriften er for lang (' + text(draft.title).length + ' > ' + maxTitle + ').' });
    if (!text(draft.description)) errors.push({ field: 'description', message: 'Beskrivelsen er tom.' });
    if (!(Number(draft.priceDkk) > 0)) errors.push({ field: 'price', message: 'Der mangler en pris.' });
    if (!draft.images || !draft.images.length) warnings.push('Ingen billeder i kladden.');
    if (!text(draft.brand)) warnings.push('Mærke er ikke genkendt.');
    if (!text(draft.model)) warnings.push('Model er ikke genkendt.');
    return { ok: errors.length === 0, errors, warnings };
  }

  /**
   * mapListing(platformId, draft, { rates })
   * -> { platform, publish, title, description, price, currency, category,
   *      condition, tags, images, shipping, warnings }
   */
  function mapListing(platformId, draft, opts) {
    const platform = PLATFORMS[platformId];
    if (!platform) throw new Error('Ukendt platform: ' + platformId);
    const o = opts || {};
    const d = draft || {};
    const warnings = [];
    const title = clipTitle(d.title, platform.maxTitle);
    if (text(d.title).length > title.length) warnings.push('Overskriften er forkortet til ' + platform.maxTitle + ' tegn.');
    const conditionTable = CONDITION[platform.id] || {};
    const conditionKey = text(d.condition).toLowerCase();
    const condition = conditionTable[conditionKey] || text(d.condition);
    if (text(d.condition) && !conditionTable[conditionKey]) warnings.push('Standen "' + d.condition + '" findes ikke på ' + platform.name + '. Vælg den selv.');
    const price = platform.currency === 'DKK'
      ? roundForeign(d.priceDkk, 'DKK')
      : toCurrency(d.priceDkk, platform.currency, o.rates);
    if (!offersPublish(platform)) warnings.push(platform.note || platform.name + ' er ikke en udgivelseskanal.');
    return {
      platform: platform.id,
      name: platform.name,
      publish: platform.publish,
      title,
      description: text(d.description),
      price,
      currency: platform.currency,
      category: text(d.category),
      condition,
      tags: Array.isArray(d.tags) ? [...d.tags] : [],
      images: Array.isArray(d.images) ? [...d.images] : [],
      shipping: text(d.shipping),
      warnings,
    };
  }

  function offersPublish(platform) {
    return !!platform.publish;
  }

  /* Felter brugeren kan kopiere ét ad gangen, når siden ikke kan udfyldes automatisk. */
  function copyFields(mapped) {
    return [
      { key: 'title', label: 'Overskrift', value: mapped.title },
      { key: 'description', label: 'Beskrivelse', value: mapped.description },
      { key: 'price', label: 'Pris', value: mapped.price ? String(mapped.price) : '' },
      { key: 'category', label: 'Kategori', value: mapped.category },
      { key: 'condition', label: 'Stand', value: mapped.condition },
    ].filter((f) => f.value);
  }

  /**
   * openPlan(platformId, draft, { rates })
   * -> { platform, mode, url, requiresLogin, fields, shareText, publish }
   * mode: 'webview' (publishers.js udfylder), 'share' (Android share-sheet),
   *       'deeplink' (kun åbning) eller 'none'.
   */
  function openPlan(platformId, draft, opts) {
    const platform = PLATFORMS[platformId];
    if (!platform) throw new Error('Ukendt platform: ' + platformId);
    const mapped = mapListing(platformId, draft, opts);
    const mode = platform.prefill === 'webview' ? 'webview'
      : platform.prefill === 'share' ? 'share' : 'deeplink';
    const shareText = [mapped.title, '', mapped.description, '', mapped.price ? mapped.price + ' ' + mapped.currency : '']
      .join('\n').trim();
    return {
      platform: platform.id,
      name: platform.name,
      mode,
      url: platform.createUrl,
      requiresLogin: platform.requiresLogin,
      publish: platform.publish,
      fillScript: platform.fillScript && mode === 'webview',
      fields: copyFields(mapped),
      shareText,
      mapped,
    };
  }

  function platformList() {
    return Object.values(PLATFORMS).map((p) => ({
      id: p.id, name: p.name, maxTitle: p.maxTitle, currency: p.currency,
      publish: p.publish, prefill: p.prefill, requiresLogin: p.requiresLogin,
    }));
  }

  const api = {
    PLATFORMS,
    buildDraft,
    buildDescription,
    learnFromComps,
    clipTitle,
    mapListing,
    mapAll: (draft, opts) => Object.keys(PLATFORMS).map((id) => mapListing(id, draft, opts)),
    openPlan,
    copyFields,
    platformList,
    validate,
    toCurrency,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AnnonceMapper = api;
})(typeof window !== 'undefined' ? window : globalThis);
