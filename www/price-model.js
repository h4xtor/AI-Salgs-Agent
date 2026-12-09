/* Relevans og prisleje ud fra fundne annoncer.
   Modulet er bevidst uden DOM og uden netværk: det tager en liste annoncer ind
   (samme form som site-adapters.js leverer) og svarer på tre spørgsmål:
     1) Hvilke annoncer handler om samme vare? (matchscore pr. annonce)
     2) Hvad er prislejet? (median, trimmet gennemsnit, P25/P75, antal, lav/høj)
     3) Hvad er de tre prismodeller? (hurtigt salg, markedspris, maksimal pris)
   Ingen priser opfindes: findes der ikke nok sammenlignelige annoncer,
   returneres stats = null og en ærlig begrundelse i emptyReason. */
(function (root) {
  'use strict';

  // Standfaktor i forhold til "brugt, god stand" = 1,0.
  const CONDITION_FACTOR = Object.freeze({
    'ny': 1.35,
    'som ny': 1.15,
    'brugt, god stand': 1.0,
    'brugt, slidt': 0.85,
    'defekt eller til reservedele': 0.45,
  });

  const CONDITION_ALIASES = Object.freeze({
    'nys': 'ny', 'new': 'ny', 'ubrugt': 'ny',
    'somny': 'som ny', 'naesten som ny': 'som ny', 'as new': 'som ny',
    'brugt': 'brugt, god stand', 'god stand': 'brugt, god stand', 'brugt god stand': 'brugt, god stand',
    'slidt': 'brugt, slidt', 'brugt slidt': 'brugt, slidt', 'fair': 'brugt, slidt',
    'defekt': 'defekt eller til reservedele', 'reservedele': 'defekt eller til reservedele',
  });

  const SALE_TIME = Object.freeze({
    'ny': { hurtigt: '1-3 dage', marked: '1-2 uger', maks: '2-6 uger' },
    'som ny': { hurtigt: '1-3 dage', marked: '1-3 uger', maks: '3-6 uger' },
    'brugt, god stand': { hurtigt: '1-3 dage', marked: '1-2 uger', maks: '2-6 uger' },
    'brugt, slidt': { hurtigt: '2-5 dage', marked: '2-4 uger', maks: '4-8 uger' },
    'defekt eller til reservedele': { hurtigt: '1-2 uger', marked: '3-8 uger', maks: '2-6 måneder' },
  });

  const MIN_SCORE = 0.4;
  const MIN_COMPS = 3;
  const GENERIC = new Set([
    'the', 'and', 'with', 'for', 'new', 'used', 'med', 'til', 'og', 'ny', 'brugt',
    'stk', 'inkl', 'incl', 'set', 'kit', 'saelges', 'sælges', 'sale', 'fin', 'god',
    'stand', 'paen', 'pæn', 'flot', 'good', 'condition', 'item', 'vare',
  ]);
  const DESCRIPTOR = new Set([
    'sort', 'hvid', 'grå', 'graa', 'blå', 'blaa', 'rød', 'roed', 'grøn', 'groen',
    'gul', 'brun', 'beige', 'pink', 'lilla', 'orange', 'sølv', 'soelv', 'guld',
    'black', 'white', 'grey', 'gray', 'blue', 'red', 'green', 'yellow', 'brown',
    'træ', 'trae', 'wood', 'metal', 'plast', 'plastic', 'glas', 'glass', 'stof',
    'fabric', 'læder', 'laeder', 'leather', 'denim', 'bomuld', 'cotton', 'uld', 'wool',
  ]);

  const PARTS = /\b(reservedel|reservedele|dele|for parts|not working|defekt|defekte|i stykker|reparationsobjekt|til reparation|skal repareres|virker ikke|does not work)\b/;
  const WANTED = /\b(købes|koebes|søges|soeges|ønskes|oenskes|vil købe|vil koebe|wanted|looking for|eftersøges)\b/;
  const DEALER_NEW = /\b(nypris|vejl\.?\s?pris|vejledende|butikspris|fra ny|spritny|forseglet|sealed|brand new in box)\b/;

  const text = (v) => String(v == null ? '' : v).toLowerCase();
  const words = (v) => text(v).split(/[^a-z0-9æøåäöü]+/).filter(Boolean);
  const norm = (v) => words(v).join('');
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function normaliseCondition(value) {
    const key = text(value).trim();
    if (!key) return '';
    if (CONDITION_FACTOR[key]) return key;
    const compact = key.replace(/[^a-zæøå]/g, '');
    for (const [alias, canonical] of Object.entries(CONDITION_ALIASES)) {
      if (compact === alias.replace(/[^a-zæøå]/g, '')) return canonical;
    }
    return key;
  }

  function conditionFactor(condition) {
    const key = normaliseCondition(condition);
    return CONDITION_FACTOR[key] || 1;
  }

  function hasWord(haystack, word) {
    return new RegExp('(^|[^a-z0-9æøåäö])' + esc(word) + '([^a-z0-9æøåäö]|$)', 'i').test(haystack);
  }

  /* "AT-FS750/48" -> mønster der også finder "AT FS750 48" og "FS750/48",
     men ikke "FS750/480" eller "FS750/16". Samme idé som market.js. */
  function modelPatterns(model) {
    const chunks = words(model);
    if (!chunks.length || !/\d/.test(chunks.join(''))) return [];
    const variants = [chunks];
    if (chunks.length > 1 && /^[a-z]{1,4}$/.test(chunks[0])) variants.push(chunks.slice(1));
    return variants
      .filter((c) => c.join('').length >= 4)
      .map((c) => new RegExp('(^|[^a-z0-9])' + c.map(esc).join('[\\s\\-/_.]*') + '(?!\\d)', 'i'));
  }

  function categoryWords(ident) {
    const raw = [ident && ident.kategori, ident && ident.type, ident && ident.vare]
      .filter(Boolean).join(' ');
    return [...new Set(words(raw))]
      .filter((w) => w.length > 3 && !GENERIC.has(w) && !DESCRIPTOR.has(w) && !/^\d+$/.test(w));
  }

  /* 0 = tydeligt en anden vare. 1 = samme mærke og model. */
  function scoreItem(item, ident) {
    const title = String((item && item.titel) || '');
    if (!title) return { score: 0, basis: 'ingen' };
    const modelHit = modelPatterns(ident && ident.model).some((re) => re.test(title));
    const brandWords = words(ident && (ident.maerke || ident.brand)).filter((w) => w.length >= 2);
    const brandHit = brandWords.length > 0 && brandWords.every((w) => hasWord(title, w));
    const catWords = categoryWords(ident || {});
    const catHit = catWords.filter((w) => hasWord(title, w)).length;
    const catShare = catWords.length ? catHit / catWords.length : 0;

    if (modelHit && brandHit) return { score: 0.95, basis: 'model' };
    if (modelHit) return { score: 0.85, basis: 'model' };
    // Mærke + kategori er den brede fallback. Kategori alene er for usikkert,
    // medmindre varen slet ikke har et mærke at matche på.
    if (brandHit && catShare >= 0.5) return { score: 0.5 + 0.2 * catShare, basis: 'kategori' };
    if (catShare >= 0.6) return { score: brandWords.length ? 0.35 : 0.55, basis: 'kategori' };
    return { score: 0, basis: 'ingen' };
  }

  function detectionFlags(item) {
    const hay = text(item && item.titel) + ' ' + text(item && item.beskrivelse);
    return {
      parts: PARTS.test(hay),
      wanted: WANTED.test(hay),
      dealerNew: DEALER_NEW.test(hay),
      sold: (item && item.solgt === true) || (item && item.type === 'solgt'),
    };
  }

  function mean(values) {
    return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
  }

  /* Kvantil på et sorteret array (linear interpolation, som app.js bruger). */
  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  function trimmedMean(sorted, share) {
    if (!sorted.length) return 0;
    const cut = Math.floor(sorted.length * (share == null ? 0.1 : share));
    const kept = cut > 0 && sorted.length - 2 * cut >= 2 ? sorted.slice(cut, sorted.length - cut) : sorted;
    return mean(kept);
  }

  /* IQR-trimning: fjerner haler uden at smide hele udvalget væk. */
  function trimOutliers(sorted) {
    if (sorted.length < 5) return { kept: sorted, removed: [] };
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lo = q1 - 1.5 * iqr;
    const hi = q3 + 1.5 * iqr;
    const kept = sorted.filter((v) => v >= lo && v <= hi);
    if (kept.length < 3) return { kept: sorted, removed: [] };
    const removed = sorted.filter((v) => v < lo || v > hi);
    return { kept, removed };
  }

  /* Dansk-venlig afrunding til hele kroner. */
  function niceDkk(value) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
    return Math.max(step, Math.round(v / step) * step);
  }

  function stats(values) {
    const sorted = (values || [])
      .map(Number)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    if (!sorted.length) return null;
    const trimmed = trimOutliers(sorted);
    const kept = trimmed.kept;
    return {
      n: kept.length,
      median: quantile(kept, 0.5),
      mean: mean(kept),
      trimmedMean: trimmedMean(kept),
      q1: quantile(kept, 0.25),
      q3: quantile(kept, 0.75),
      min: kept[0],
      max: kept[kept.length - 1],
      outliersRemoved: trimmed.removed.length,
    };
  }

  function broadenQuery(ident) {
    const brand = String((ident && (ident.maerke || ident.brand)) || '').trim();
    const category = String((ident && (ident.kategori || ident.vare)) || '').trim();
    const q = [brand, category].filter(Boolean).join(' ').trim();
    return q || String((ident && ident.model) || '').trim();
  }

  /**
   * analyser(items, ident, opts) -> {
   *   pool, rejected, stats, confidence, needsBroadening, broadenQuery,
   *   emptyReason, modelShare
   * }
   * opts: { condition, minScore, includeSold, includeParts, includeWanted, maxPriceMultiple }
   */
  function analyse(items, ident, opts) {
    const o = opts || {};
    const minScore = Number.isFinite(o.minScore) ? o.minScore : MIN_SCORE;
    const targetCondition = normaliseCondition(o.condition);
    const list = Array.isArray(items) ? items : [];
    const pool = [];
    const rejected = [];
    const seenUrls = new Set();
    const seenTitles = new Set();
    let modelHits = 0;

    for (const raw of list) {
      if (!raw || typeof raw !== 'object') { rejected.push({ item: raw, reason: 'ugyldig' }); continue; }
      const price = Number(raw.pris);
      if (!Number.isFinite(price) || price <= 0) { rejected.push({ item: raw, reason: 'uden-pris' }); continue; }
      const scored = scoreItem(raw, ident || {});
      if (scored.score < minScore) { rejected.push({ item: raw, reason: 'anden-vare', score: scored.score }); continue; }
      const flags = detectionFlags(raw);
      if (flags.wanted) { rejected.push({ item: raw, reason: 'koebes-annonce' }); continue; }
      if (flags.parts && !o.includeParts) { rejected.push({ item: raw, reason: 'reservedele' }); continue; }
      if (flags.sold && !o.includeSold) { rejected.push({ item: raw, reason: 'solgt' }); continue; }
      // En nypris fra en butik siger intet om brugtmarkedet, medmindre varen selv er ny.
      if (flags.dealerNew && targetCondition !== 'ny' && !o.includeDealerNew) {
        rejected.push({ item: raw, reason: 'nypris-fra-butik' });
        continue;
      }
      const urlKey = String(raw.url || '').replace(/\?.*$/, '');
      const titleKey = norm(raw.titel) + '|' + Math.round(price) + '|' + String(raw.valuta || 'DKK').toUpperCase();
      if (urlKey && seenUrls.has(urlKey)) { rejected.push({ item: raw, reason: 'dublet-url' }); continue; }
      if (seenTitles.has(titleKey)) { rejected.push({ item: raw, reason: 'dublet-annonce' }); continue; }
      if (urlKey) seenUrls.add(urlKey);
      seenTitles.add(titleKey);
      if (scored.basis === 'model') modelHits += 1;
      pool.push({ ...raw, pris: price, matchScore: scored.score, matchBasis: scored.basis });
    }

    const enough = pool.length >= MIN_COMPS;
    const result = {
      pool,
      rejected,
      stats: null,
      confidence: 'ingen',
      needsBroadening: !enough,
      broadenQuery: broadenQuery(ident || {}),
      emptyReason: '',
      modelShare: pool.length ? modelHits / pool.length : 0,
    };
    if (!pool.length) {
      result.emptyReason = 'Ingen sammenlignelige annoncer fundet endnu.';
      return result;
    }
    if (!enough) {
      result.stats = stats(pool.map((c) => c.pris));
      result.confidence = 'lav';
      result.emptyReason = `Kun ${pool.length} sammenlignelig${pool.length === 1 ? '' : 'e'} annonce${pool.length === 1 ? '' : 'r'} – for tynd et grundlag til at kalde det en markedspris.`;
      return result;
    }
    result.stats = stats(pool.map((c) => c.pris));
    result.confidence = result.stats.n >= 8 && result.modelShare >= 0.7 ? 'hoej'
      : result.stats.n >= 4 ? 'middel' : 'lav';
    if (result.stats.outliersRemoved > 0) {
      result.emptyReason = '';
    }
    return result;
  }

  function saleTime(condition, modelKey) {
    const key = normaliseCondition(condition) || 'brugt, god stand';
    const row = SALE_TIME[key] || SALE_TIME['brugt, god stand'];
    return row[modelKey] || row.marked;
  }

  /**
   * prismodeller(stats, { condition }) -> {
   *   condition, factor, order, models: { hurtigt, marked, maks }
   * }
   * Formler (n = antal annoncer i prislejet):
   *   hurtigt = n >= 4 ? P25 * 0,97 : median * 0,88
   *   marked  = median
   *   maks    = n >= 4 ? P75 * 1,03 : median * 1,10
   * Alle ganges med standfaktoren og rundes til dansk-venlige hele kroner.
   * Rækkefølgen låses: hurtigt < marked < maks.
   */
  function prismodeller(stats, opts) {
    const o = opts || {};
    if (!stats || !(stats.n > 0) || !(stats.median > 0)) return null;
    const condition = normaliseCondition(o.condition) || 'brugt, god stand';
    const factor = conditionFactor(condition);
    const useQuartiles = stats.n >= 4 && stats.q1 > 0 && stats.q3 > 0;
    const raw = {
      hurtigt: (useQuartiles ? stats.q1 * 0.97 : stats.median * 0.88) * factor,
      marked: stats.median * factor,
      maks: (useQuartiles ? stats.q3 * 1.03 : stats.median * 1.1) * factor,
    };
    let hurtigt = niceDkk(raw.hurtigt);
    let marked = niceDkk(raw.marked);
    let maks = niceDkk(raw.maks);
    if (hurtigt >= marked) hurtigt = niceDkk(marked * 0.9);
    if (maks <= marked) maks = niceDkk(marked * 1.1);
    if (hurtigt < 10) hurtigt = 10;
    const formula = useQuartiles ? { hurtigt: 'P25 - 3 %', marked: 'median', maks: 'P75 + 3 %' }
      : { hurtigt: 'median - 12 %', marked: 'median', maks: 'median + 10 %' };

    const models = {
      hurtigt: {
        key: 'hurtigt',
        label: 'Hurtigt salg',
        hint: 'under prislejet',
        price: hurtigt,
        currency: 'DKK',
        formula: formula.hurtigt,
        expectedSaleTime: saleTime(condition, 'hurtigt'),
      },
      marked: {
        key: 'marked',
        label: 'Markedspris',
        hint: 'midt i prislejet',
        price: marked,
        currency: 'DKK',
        formula: formula.marked,
        expectedSaleTime: saleTime(condition, 'marked'),
      },
      maks: {
        key: 'maks',
        label: 'Maksimal pris',
        hint: 'over prislejet',
        price: maks,
        currency: 'DKK',
        formula: formula.maks,
        expectedSaleTime: saleTime(condition, 'maks'),
      },
    };
    return {
      condition,
      factor,
      usedQuartiles: useQuartiles,
      order: ['hurtigt', 'marked', 'maks'],
      models,
    };
  }

  function adjustForCondition(price, condition) {
    const value = Number(price);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return niceDkk(value * conditionFactor(condition));
  }

  const api = {
    CONDITION_FACTOR,
    normaliseCondition,
    conditionFactor,
    adjustForCondition,
    modelPatterns,
    scoreItem,
    detectionFlags,
    stats,
    quantile,
    trimmedMean,
    niceDkk,
    analyse,
    prismodeller,
    saleTime,
    broadenQuery,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PriceModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
