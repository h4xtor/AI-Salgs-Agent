/* Annoncesiden: prisskilt, hvorfor prisen, priser pr. salgsside, valg af salgssider og annonceteksten.
   Klassisk script: bruger h, state, settings m.m. fra app.js, når funktionerne kaldes. */

/* ---------- pris ---------- */
function setPrice(dkk, { tick = true, suggested = false } = {}) {
  const r = state.result;
  r.priceChoice = suggested ? 'suggested' : 'manual';
  r.priceDkk = Math.max(0, Math.round(dkk));
  const input = $('#price-input');
  if (input && document.activeElement !== input) input.value = r.priceDkk || '';
  const tag = $('.tag');
  if (tag && tick) { tag.classList.remove('tick'); void tag.offsetWidth; tag.classList.add('tick'); }
  const el = $('#panel-price');
  if (el) fillPanelPrice(el);
  const warn = $('#panel-price-warn');
  if (warn) warn.hidden = !!(r.priceDkk > 0);
  paintPrice(r);
  persistResult();
}

function persistResult(result = state.result) {
  const i = history.findIndex((x) => x.id === result.id);
  if (i >= 0) { history[i] = result; saveHistory(); }
}

function applyDraftEdit(result, platform, field, value) {
  result.listingEdits ||= Object.fromEntries(Object.entries(result.listings).map(([key, listing]) => [key, { ...listing }]));
  result.listingEdits[platform] ||= {};
  result.listingEdits[platform][field] = value;
  result.listings[platform][field] = value;
  persistResult(result);
}

function fillPanelPrice(el) {
  const p = platformPrice(state.tab, state.result.priceDkk);
  const nodes = [h('b', {}, `Pris: ${p.main}`)];
  if (p.extra) nodes.push(h('span', {}, ` · ${p.extra}`));
  el.replaceChildren(...nodes);
}

function stepPrice(direction) {
  const r = state.result;
  const v = r.priceDkk || 0;
  const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
  setPrice(Math.max(0, v + direction * step));
}

function priceSign(r) {
  const input = h('input', {
    id: 'price-input', class: 'tag-input', type: 'text', inputmode: 'numeric', 'aria-label': 'Pris i kroner', placeholder: '–',
    value: r.priceDkk || '',
    oninput: (e) => { const n = Number(e.target.value.replace(/\D/g, '')); e.target.value = n ? String(n) : ''; setPrice(n || 0, { tick: false }); },
  });
  const pick = (k) => {
    r.strategy = k;
    if (r.stats) setPrice(niceDkk(strategyPrice(r.stats, k)), { suggested: true });
    else persistResult(r);
    for (const b of document.querySelectorAll('.seg [data-strategy]')) b.setAttribute('aria-pressed', String(b.dataset.strategy === k));
  };
  return h('section', { class: 'tag-wrap', 'aria-label': 'Salgspris' },
    h('div', { class: 'tag-line' },
      h('div', { class: 'tag' }, h('span', { class: 'tag-hole' }),
        h('div', { class: 'tag-shape' }, h('div', { class: 'tag-body' },
          h('div', { class: 'tag-label' }, r.priceCheck?.reason ? 'Din pris' : 'Sælg til'),
          h('div', { class: 'tag-price' }, input, h('span', { class: 'tag-cur' }, 'kr.'))))),
      h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'Hæv prisen', onclick: () => stepPrice(1) }, '+'),
        h('button', { 'aria-label': 'Sænk prisen', onclick: () => stepPrice(-1) }, '−'))),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Hvor hurtigt vil du sælge?' },
      Object.entries(STRATEGIES).map(([k, s]) => h('button', { 'data-strategy': k, 'aria-pressed': String(r.strategy === k), onclick: () => pick(k) },
        s.label, r.stats ? h('small', { class: 'seg-price' }, fmt(niceDkk(strategyPrice(r.stats, k))) + ' kr.') : null))));
}

/* ---------- hvorfor denne pris ---------- */
/** 3 = mange danske annoncer på samme vare, 1 = få, spredte eller kun nye. */
function priceTrust(r) {
  const s = r.stats;
  const wide = s.n >= 4 && s.q1 > 0 && s.q3 / s.q1 >= 4;
  if (s.n < 3 || s.onlyNew || wide || (r.ident.sikkerhed && r.ident.sikkerhed < 0.6)) return { level: 1, text: 'Usikker pris' };
  return s.n >= 8 && s.danish && !s.similar ? { level: 3, text: 'Sikker pris' } : { level: 2, text: 'Rimelig sikker' };
}

function priceReason(r) {
  const s = r.stats, one = s.n === 1;
  const what = s.usedSold ? (one ? 'solgt vare' : 'solgte varer') : (s.danish ? (one ? 'dansk annonce' : 'danske annoncer') : (one ? 'annonce' : 'annoncer'));
  const same = s.similar ? (PriceFilter.component(r.ident) ? ' med samme størrelse og type' : ' på lignende varer') : '';
  const cut = !s.usedSold && settings.askingDiscount > 0 ? `, minus ${settings.askingDiscount} % til at prutte` : '';
  return `Ud fra ${s.n} ${what}${same}${cut}.`;
}

function priceWarnings(r) {
  const s = r.stats, note = (id, title, text) => h('div', { class: 'callout', id }, h('strong', {}, title), text);
  return [
    s.onlyNew ? note('only-new', 'Kun nye varer fundet', 'Din er brugt, så sæt prisen ned.') : null,
    s.n < 3 ? note('few-prices', 'Få sammenligninger', 'Se annoncerne herunder, før du bruger prisen.') : null,
    s.n >= 4 && s.q1 > 0 && s.q3 / s.q1 >= 4 ? note('wide-prices', 'Priserne svinger meget', 'Mærke, størrelse og stand betyder meget her.') : null,
    s.similar && r.note ? h('p', { class: 'hint', id: 'similar-price' }, r.note) : null,
    r.target === 'ny' && Clothing.isWear(r.ident) && r.comps.filter(c => c.stand === 'ny').length < 3
      ? h('p', { class: 'hint', id: 'worn-prices' }, 'Prisen bygger på brugt tøj. Er dit som nyt, kan du prøve lidt højere.') : null,
  ].filter(Boolean);
}

/** Prisskalaen: fra billigst til dyrest, hvor de fleste ligger, og hvor din pris står. */
// Den typiske pris står altid på midten, så den passer til teksten under skalaen.
const onScale = (v, { min, median, max }) => {
  const part = v <= median ? 50 * (v - min) / (median - min || 1) : 50 + 50 * (v - median) / (max - median || 1);
  return Math.min(100, Math.max(0, part)).toFixed(1) + '%';
};
function priceRange(s) {
  if (!(s.max > s.min)) return null;
  const at = (v) => onScale(v, s);
  return h('div', { class: 'range' },
    h('div', { class: 'range-track' }, h('i', { class: 'range-band', style: `left:${at(s.q1)};right:calc(100% - ${at(s.q3)})` }), h('i', { class: 'range-pin', id: 'range-pin' })),
    h('div', { class: 'range-ends' }, h('span', {}, 'Billigst', h('b', {}, fmt(s.min) + ' kr.')), h('span', {}, 'Typisk', h('b', {}, fmt(s.median) + ' kr.')), h('span', {}, 'Dyrest', h('b', {}, fmt(s.max) + ' kr.'))));
}

function paintPrice(r) {
  const pin = $('#range-pin');
  if (pin && r.stats) {
    pin.hidden = !(r.priceDkk > 0);
    pin.style.left = onScale(r.priceDkk, r.stats);
  }
  const above = $('#above-new');
  if (above) above.hidden = !(r.priceDkk >= toDkk(r.nypris.pris, r.nypris.valuta));
}

function priceWhy(r) {
  const trust = priceTrust(r);
  return h('section', { class: 'card', id: 'price-why' },
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Derfor denne pris'),
      h('span', { class: 'trust trust-' + trust.level }, h('i', {}), h('i', {}), h('i', {}), trust.text)),
    h('p', { class: 'stats' }, priceReason(r)),
    priceRange(r.stats),
    r.nypris ? h('div', { class: 'callout', id: 'above-new', hidden: true }, h('strong', {}, 'Dyrere end fra ny'), `Den koster ${fmt(r.nypris.pris)} kr. hos ${r.nypris.kilde}.`) : null,
    ...priceWarnings(r));
}

function noPrice(r) {
  const check = r.priceCheck;
  const explanation = {
    damaged: Market.isChair(r.ident) ? 'Stole med skader prissættes individuelt.' : 'En defekt vare får ikke en automatisk pris. Skriv i teksten, hvad der er galt, og sæt selv prisen.',
    groups: 'Den billige gruppe kan være kopier, tilbehør eller en ældre udgave. Hvilken passer til din vare?',
    spread: 'Annoncerne ligger for langt fra hinanden til et sikkert bud. Se dem herunder.',
    few: `Der er kun ${check?.count} af de mindst 3 annoncer, der skal til.`,
  }[check?.reason];
  const pickGroup = (key) => h('button', { class: 'btn quiet small', 'data-group': key, onclick: () => choosePriceGroup(r, key) },
    `Ca. ${fmt(quantile(check[key], 0.5))} kr. (${check[key].length} annoncer)`);
  const focusPrice = () => { const el = $('#price-input'); if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  const openManual = () => {
    const d = $('#manual-comp');
    if (!d) return;
    if ($('#price-more')) $('#price-more').open = true;
    d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#mc-title')?.focus();
  };
  return h('section', { class: 'notice warn', id: 'noprice-guide' },
    h('strong', {}, check?.reason === 'groups' ? 'To forskellige prisniveauer' : check ? 'Intet sikkert prisforslag' : r.comps.length ? 'Skriv din egen pris' : 'Ingen priser fundet'),
    r.errors?.research || explanation || r.note || 'Skriv din egen pris på skiltet.',
    check?.reason === 'groups' ? h('div', { class: 'row wrap' }, pickGroup('high'), pickGroup('low')) : null,
    r.previousPriceDkk && !r.priceDkk ? h('p', { class: 'hint' }, `Tidligere forslag: ${fmt(r.previousPriceDkk)} kr.`) : null,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn small', id: 'btn-focus-price', onclick: focusPrice }, 'Skriv din pris'),
      h('button', { class: 'btn quiet small', id: 'btn-open-manual-comp', onclick: openManual }, 'Tilføj en pris, du har set')));
}

/* ---------- priser pr. salgsside ---------- */
const COMP_SITES = { DBA: 'dba', GulogGratis: 'gul', Tradera: 'tradera', eBay: 'ebay', 'eBay DE': 'ebay', Vinted: 'vinted' };
const SHOWN_COMPS = 40;

function siteGroups(r) {
  const groups = new Map();
  for (const c of r.comps) {
    const name = c.manual ? 'Tilføjet af dig' : c.kilde || 'Andre sider';
    groups.set(name, [...(groups.get(name) || []), c]);
  }
  return [...groups].map(([name, items]) => {
    const sameStand = items.filter(c => c.stand === r.target), usable = sameStand.length ? sameStand : items;
    const sold = usable.filter(c => c.type === 'solgt'), basis = sold.length >= 3 ? sold : usable;
    const prices = basis.map(c => toDkk(c.pris, c.valuta)).filter(Boolean).sort((a, b) => a - b);
    const danish = items.some(c => c.manual || DANISH_SOURCES.includes(c.kilde));
    return { name, items, danish, typical: prices.length ? quantile(prices, 0.5) : 0, sold: items.filter(c => c.type === 'solgt').length, showsSold: basis === sold };
  }).sort((a, b) => b.danish - a.danish || b.items.length - a.items.length);
}

function compRow(c, r) {
  const dkk = toDkk(c.pris, c.valuta);
  const when = c.soldAt ? 'solgt ' + new Date(c.soldAt).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }) : c.type;
  return h('li', { class: 'comp' },
    h('span', { class: 'comp-title' }, c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.titel || c.kilde) : (c.titel || c.kilde)),
    h('span', { class: 'comp-price' }, dkk ? `${fmt(dkk)} kr.` : `${fmt(c.pris)} ${c.valuta}`),
    h('span', { class: 'comp-meta' }, [when, r.priceCheck ? (c.listedCondition ?? c.stand) || 'stand ukendt' : c.stand,
      c.priceEvidence === 'ai-summary' && r.priceCheck ? 'AI-fund, tjek annoncen' : '', c.manual ? 'Manuelt tilføjet' : '',
      c.google ? 'Google fandt billedet' : c.match === 'visual' || c.visual ? 'Billedmatch' : c.match === 'similar' ? 'Lignende vare' : '',
      c.checkedAt ? 'Tjekket ' + new Date(c.checkedAt).toLocaleDateString('da-DK') : '',
      c.valuta !== 'DKK' ? `${fmt(c.pris)} ${c.valuta}` : ''].filter(Boolean).join(' · ')));
}

function sitePrices(r) {
  if (!r.comps.length && !r.sources) return null;
  const groups = siteGroups(r);
  const newPrice = r.nypris ? toDkk(r.nypris.pris, r.nypris.valuta) : 0;
  const top = Math.max(newPrice, ...groups.map(g => g.typical), 1);
  const bar = (value) => h('span', { class: 'site-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(4, value / top * 100).toFixed(1)}%` }));
  const amount = ({ items, sold }) => sold === items.length ? `${sold} solgt` : sold ? `${sold} solgt, ${items.length - sold} til salg` : `${items.length} til salg nu`;
  const rows = groups.map(g => h('details', { class: 'comps site-row' + (g.danish ? ' danish' : '') },
    h('summary', {}, siteBadge(COMP_SITES[g.name]), h('span', { class: 'site-name' }, h('strong', {}, g.name), h('small', {}, amount(g))),
      h('span', { class: 'site-price' }, g.typical ? `${fmt(g.typical)} kr.` : '–', h('small', {}, g.showsSold ? 'solgt til' : 'typisk')), bar(g.typical)),
    h('ul', { class: 'comp-list' }, g.items.slice(0, SHOWN_COMPS).map(c => compRow(c, r))),
    g.items.length > SHOWN_COMPS ? h('p', { class: 'hint' }, `Viser ${SHOWN_COMPS} af ${g.items.length}.`) : null));
  const read = Object.entries(r.sources || {});
  const found = new Set(groups.map(g => COMP_SITES[g.name]));
  const siteOf = { sold: 'ebay', traderaSold: 'tradera' };
  const names = (list) => [...new Set(list.map(([k]) => Market.SITE_NAMES[k] || k))].filter(Boolean).join(', ');
  const silent = names(read.filter(([k, v]) => v.ok && !found.has(siteOf[k] || k))), failed = names(read.filter(([k, v]) => !v.ok && !found.has(siteOf[k] || k)));
  return h('section', { class: 'card sites', id: 'price-source' },
    h('h2', { class: 'card-title' }, 'Hvad koster den andre steder?'),
    ...rows,
    newPrice ? h('div', { class: 'site-row new' }, h('div', { class: 'site-line' }, h('span', { class: 'site-badge site-new' }, glyph('bag')),
      h('span', { class: 'site-name' }, h('strong', {}, 'Fra ny i butik'), h('small', {}, r.nypris.kilde || '')), h('span', { class: 'site-price' }, `${fmt(newPrice)} kr.`), bar(newPrice))) : null,
    silent ? h('p', { class: 'hint' }, 'Ingen fundet på ' + silent + '.') : null,
    failed ? h('p', { class: 'hint warn-text' }, 'Kunne ikke læse ' + failed + ' lige nu.') : null);
}

/* ---------- flere prisværktøjer ---------- */
function manualCompForm(r) {
  const text = (id, label, extra) => h('div', { class: 'field' }, h('label', { for: id }, label), h('input', { type: 'text', id, ...extra }));
  return h('details', { class: 'comps', id: 'manual-comp' }, h('summary', {}, 'Tilføj en pris, du har set'),
    h('div', { class: 'stack inset' },
      text('mc-title', 'Titel', { placeholder: 'Fx: IKEA kontorstol sort' }),
      h('div', { class: 'row' }, text('mc-price', 'Pris', { inputmode: 'decimal', placeholder: '250' }),
        h('div', { class: 'field' }, h('label', { for: 'mc-currency' }, 'Valuta'), h('select', { id: 'mc-currency' }, ['DKK', 'SEK', 'USD', 'EUR', 'GBP', 'NOK'].map((c) => h('option', { value: c }, c))))),
      text('mc-source', 'Hvor så du den?', { placeholder: 'Fx: Facebook' }),
      text('mc-url', 'Link (valgfrit)', { placeholder: 'https://…' }),
      h('button', { class: 'btn quiet small', id: 'btn-add-comp', onclick: addManualComp }, 'Tilføj pris')));
}

function searchLinks(r) {
  const { searchQuery: q, searchQueryDa: qDa } = { searchQuery: r.ident.searchQuery || r.name, searchQueryDa: r.ident.searchQueryDa || r.name, ...Market.modelQueries(r.ident) };
  const da = Market.searchUrls(qDa), en = Market.searchUrls(q);
  const facebook = 'https://www.facebook.com/marketplace/search/?query=' + encodeURIComponent(qDa);
  // Sælgeren åbner selv siden. Appen læser ikke Facebook.
  return h('div', { class: 'link-grid' }, [['dba', 'DBA', da.dba], ['gul', 'GulogGratis', da.gul], ['tradera', 'Tradera', en.tradera], ['ebay', 'eBay', en.ebay.replace('&_ipg=120', '')], ['vinted', 'Vinted', da.vinted], ['facebook', 'Facebook', facebook]]
    .map(([key, name, href]) => h('a', { class: 'btn quiet small', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Søg selv på ${name}` }, siteBadge(key), name)));
}

function priceTools(r) {
  const foreign = r.comps.some((c) => c.valuta && c.valuta !== 'DKK');
  return h('details', { class: 'more-options', id: 'price-more', open: !r.stats }, h('summary', {}, 'Søg flere priser'), h('div', { class: 'stack' },
    h('div', { class: 'row' },
      h('button', { class: 'btn quiet small', id: 'btn-refresh-prices', onclick: refreshPrices }, glyph('refresh'), 'Opdater'),
      h('button', { class: 'btn quiet small', id: 'btn-deep-search', onclick: deepSearch }, 'Søg grundigt')),
    h('span', { class: 'field-label' }, 'Søg selv på'), searchLinks(r), manualCompForm(r),
    r.ident.webSpecs?.length ? h('details', { class: 'comps' }, h('summary', {}, 'Produktdata med kilder'),
      h('ul', {}, r.ident.webSpecs.map(({ name, value, sources }) => h('li', {}, `${name}: ${value} · `,
        sources.map((url, i) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `Kilde ${i + 1} `)))))) : null,
    foreign ? h('p', { class: 'hint', id: 'fx-hint' }, settings.ratesAt ? `Valutakurser: ${settings.ratesSource || 'ukendt kilde'}, ${settings.ratesAt}.` : 'Fremmed valuta er omregnet med indbyggede ca.-kurser uden dato.') : null,
    r.deepQueries?.length ? h('p', { class: 'hint' }, `Søgte efter: ${r.deepQueries.join(' · ')}`) : null));
}

/* ---------- varen øverst ---------- */
async function fixItem(r) {
  if (state.photosFor !== r.id || !state.photos.length) {
    const owner = account.id;
    const saved = await savedListingPhotos(r.id);
    if (owner !== account.id || state.result !== r || !document.getElementById('btn-fix')) return;
    const thumbs = listingThumbs(r);
    state.photos = (saved || thumbs).map((dataUrl, i) => ({ dataUrl, thumb: thumbs[i] || dataUrl }));
  }
  state.pendingIdent = structuredClone(r.ident);
  state.photosFor = null;
  state.stand = r.stand || '';
  state.notes = r.notes || '';
  state.visualRequested = false;
  state.confirmOpen = true;
  go('confirm');
}

function itemCard(r) {
  return h('section', { class: 'item-card' },
    h('img', { src: r.thumb || listingThumbs(r)[0] || '', alt: '' }),
    h('div', {}, h('h1', { class: 'item-name' }, r.name), h('p', { class: 'item-sub' }, r.stand || 'Stand ikke valgt')),
    !isLocal() || localAi() ? h('button', { class: 'icon-btn round', id: 'btn-fix', 'aria-label': 'Forkert vare? Ret og søg igen', onclick: () => fixItem(r) }, glyph('pencil')) : null);
}

/* ---------- sæt til salg ---------- */
function shippingChoice(r) {
  const pickup = r.shipping === 'afhentning';
  const send = () => { setShipping(r, settings.shipping === 'afhentning' ? 'koeber' : settings.shipping); render(); };
  const chip = (id, picked, label, onclick) => h('button', { type: 'button', id, 'aria-pressed': String(picked), onclick }, label);
  return h('div', { class: 'field', role: 'group', 'aria-label': 'Fragt eller afhentning' },
    h('span', { class: 'field-label' }, 'Hvordan får køberen varen?'),
    h('div', { class: 'seg two' }, chip('ship-send', !pickup, 'Jeg sender den', send),
      chip('ship-pickup', pickup, 'Afhentning' + (!pickup && suggestsPickup(r) ? ' · forslag' : ''), () => { choosePickup(r); render(); })));
}

function siteTile(r, k, update) {
  const status = r.published?.[k] ? 'Udgivet' : loginInfo(k).state === 'login' ? 'Log ind først' : '';
  return h('label', { class: 'site-tile' }, siteBadge(k),
    h('span', {}, h('strong', {}, PLATFORMS[k].name.replace(' Marketplace', '')), status ? h('small', { class: r.published?.[k] ? 'ok-text' : 'warn-text' }, status) : null),
    h('input', { type: 'checkbox', id: 'upload-' + k, 'aria-label': PLATFORMS[k].name, checked: r.uploadChoices[k] ?? settings.platforms[k],
      onchange: e => { r.uploadChoices[k] = e.target.checked; persistResult(r); update(); } }));
}

function sellSection(r, keys) {
  r.uploadChoices ||= {};
  const upload = h('button', { class: 'btn go big', id: 'btn-publish-all', onclick: publishAll });
  const update = () => {
    const n = selectedSites(r).length;
    upload.disabled = !n;
    upload.textContent = n ? `Sæt til salg på ${n} ${n === 1 ? 'side' : 'sider'}` : 'Vælg en salgsside';
  };
  const quick = [['Alle', keys], ...(keys.includes(settings.favourite) ? [['Kun ★ ' + PLATFORMS[settings.favourite].name, [settings.favourite]]] : []), ['Ingen', []]];
  const section = h('section', { class: 'card', id: 'sell-where' },
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Hvor skal den sælges?'),
      h('div', { class: 'chip-line', id: 'upload-quick' }, quick.map(([text, on]) => h('button', { type: 'button', class: 'link', onclick: () => {
        r.uploadChoices = Object.fromEntries(keys.map(k => [k, on.includes(k)])); persistResult(r); render();
      } }, text)))),
    h('div', { class: 'site-tiles' }, siteOrder().filter(k => keys.includes(k)).map(k => siteTile(r, k, update))),
    h('div', { class: 'field' }, h('label', { for: 'r-stand' }, 'Stand'),
      h('select', { id: 'r-stand', onchange: (e) => { setStand(r, e.target.value); render(); } },
        STAND.map((s) => h('option', { value: s, selected: s === (r.stand || '') }, s || 'Vælg stand'))),
      r.stand ? null : h('span', { class: 'hint warn-text' }, 'Vælg stand. eBay kan ikke fortsætte uden.')),
    r.ident.itemType === 'vehicle' ? null : shippingChoice(r));
  update();
  return { section, bar: h('div', { class: 'cta-bar' }, upload, h('small', {}, 'Vi udfylder. Du trykker selv Udgiv.')) };
}

/* ---------- annonceteksten ---------- */
async function copyText(text, what) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' }, text);
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  toast(ok ? `${what} er kopieret` : 'Kunne ikke kopiere. Hold fingeren på teksten og vælg kopiér.');
}

function packageFields(r, pf) {
  if (r.ident.itemType === 'vehicle') return null;
  const shownWeight = () => r.packageWeightKg ? String(r.packageWeightKg).replace('.', ',') : '';
  const saveWeight = (e) => {
    const input = e.target.value.trim();
    const weight = Number(input.replace(',', '.'));
    if (input && (!/^\d+(?:[.,]\d+)?$/.test(input) || !(weight > 0 && weight < 500))) {
      e.target.value = shownWeight();
      toast('Skriv en pakkevægt mellem 0 og 500 kg.');
      return;
    }
    r.packageWeightKg = weight;
    delete r.parcelChoices;
    $('#change-parcel')?.setAttribute('hidden', '');
    persistResult(r);
  };
  const changeParcel = async () => {
    if (publishing) return;
    const choice = await askParcel(r, [pf], publishData(pf));
    if (!choice || r !== state.result) return;
    if (choice === 'pickup') choosePickup(r);
    else if (choice === 'manual') delete r.parcelChoices[pf];
    else r.parcelChoices = { ...r.parcelChoices, ...choice };
    persistResult(r);
    render();
  };
  return h('div', { class: 'field' },
    h('label', { for: 'l-package-weight' }, 'Pakkens vægt i kg (valgfri)'),
    h('input', { type: 'text', inputmode: 'decimal', id: 'l-package-weight', value: shownWeight(), 'aria-describedby': 'shipping-summary', onchange: saveWeight }),
    ['dba', 'gul'].includes(pf) && h('button', { id: 'change-parcel', class: 'btn quiet small', hidden: !r.parcelChoices?.[pf], onclick: changeParcel }, pf === 'dba' ? 'Skift pakkestørrelse' : 'Skift vægtinterval'),
    h('p', { class: 'hint', id: 'shipping-summary' }, (SHIPPING[r.shipping] || SHIPPING.koeber) + '.',
      r.ident.weightKg > 0 ? ` Anslået varevægt: ca. ${Number(r.ident.weightKg).toLocaleString('da-DK')} kg.` : ''));
}

function listingPanel(pf) {
  const r = state.result;
  const def = PLATFORMS[pf];
  const l = r.listings[pf];
  const priceEl = h('p', { class: 'panel-price', id: 'panel-price' });
  fillPanelPrice(priceEl);
  const counter = h('span', { class: 'counter' });
  const updateCounter = (v) => {
    counter.textContent = `${v.length} af ${def.maxTitle} tegn`;
    counter.classList.toggle('over', v.length > def.maxTitle);
  };
  updateCounter(l.titel);
  const copyIcon = (label, text, what) => h('button', { class: 'icon-btn', 'aria-label': label, onclick: () => copyText(text(), what) }, icon('copy'));
  return h('div', { class: 'panel', role: 'tabpanel' },
    priceEl,
    r.ident.itemType !== 'vehicle' ? h('p', { class: 'hint warn-text', id: 'panel-price-warn', hidden: r.priceDkk > 0 }, 'Skriv en pris på skiltet, før du sætter varen til salg.') : null,
    h('div', { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { for: 'l-title' }, `Overskrift (${def.lang})`), counter, copyIcon('Kopiér overskrift', () => l.titel, 'Overskriften')),
      h('textarea', { id: 'l-title', class: 'title-area', rows: '2', oninput: (e) => { applyDraftEdit(r, pf, 'titel', e.target.value); updateCounter(e.target.value); } }, l.titel)),
    h('div', { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { for: 'l-desc' }, `Beskrivelse (${def.lang})`), copyIcon('Kopiér beskrivelse', () => l.beskrivelse, 'Beskrivelsen')),
      h('textarea', { id: 'l-desc', oninput: (e) => { applyDraftEdit(r, pf, 'beskrivelse', e.target.value); } }, l.beskrivelse)),
    packageFields(r, pf),
    h('div', { class: 'row' },
      h('button', { class: 'btn quiet small', onclick: () => copyText(l.titel + '\n\n' + l.beskrivelse, 'Opslaget') }, icon('copy'), 'Kopiér opslag'),
      r.errors?.listings ? null : h('button', { class: 'btn quiet small', id: 'btn-regenerate-listings', onclick: regenerateListings }, glyph('refresh'), 'Skriv igen')),
    demo ? null : h('button', { class: 'btn', id: 'btn-publish', onclick: () => publish([pf]) }, icon('out'), `Kun på ${def.name}`));
}

function listingSection(keys) {
  return h('section', { class: 'card', id: 'listing-text' }, h('h2', { class: 'card-title' }, 'Din annonce'),
    h('div', { class: 'tabs', role: 'tablist' }, keys.map((k) => h('button', { role: 'tab', 'aria-selected': String(state.tab === k), 'aria-label': PLATFORMS[k].name,
      onclick: () => { state.tab = k; const y = window.scrollY; render(); window.scrollTo(0, y); } }, siteBadge(k), PLATFORMS[k].name.replace(' Marketplace', '')))),
    listingPanel(state.tab));
}

function viewResult() {
  const r = state.result;
  const keys = Object.keys(r.listings || {});
  const out = [flowBar(2), itemCard(r)];
  if (r.ident.sikkerhed && r.ident.sikkerhed < 0.6) {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, 'Robotten er usikker på varen'), r.ident.usikkerhed || 'Tjek navnet, før du bruger prisen.'));
  }
  out.push(priceSign(r), r.stats ? priceWhy(r) : noPrice(r), sitePrices(r), priceTools(r));
  if (r.errors?.listings) {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, 'Annoncerne blev ikke skrevet'), r.errors.listings,
      h('button', { class: 'btn small quiet', onclick: regenerateListings }, 'Skriv annoncerne igen')));
  }
  if (keys.length) {
    if (!keys.includes(state.tab)) state.tab = keys.includes(settings.favourite) ? settings.favourite : keys[0];
    const sell = demo ? null : sellSection(r, keys);
    out.push(sell?.section || h('div', { class: 'notice' }, 'Prøvetilstand. Du kan rette kladden, men ikke sætte til salg.'), listingSection(keys), sell?.bar);
  }
  queueMicrotask(() => { if (state.result === r && screen === 'result') paintPrice(r); });
  return out.filter(Boolean);
}
