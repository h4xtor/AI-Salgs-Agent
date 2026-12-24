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
  return h('section', { class: 'tag-wrap', 'aria-label': 'Salgspris' },
    h('div', { class: 'tag-line' },
      h('div', { class: 'tag' }, h('span', { class: 'tag-hole' }),
        h('div', { class: 'tag-shape' }, h('div', { class: 'tag-body' },
          h('div', { class: 'tag-label' }, r.priceCheck?.reason ? 'Din pris' : 'Sælg til'),
          h('div', { class: 'tag-price' }, input, h('span', { class: 'tag-cur' }, 'kr.'))))),
      h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'Hæv prisen', onclick: () => stepPrice(1) }, '+'),
        h('button', { 'aria-label': 'Sænk prisen', onclick: () => stepPrice(-1) }, '−'))),
    r.stats ? priceSlider(r) : null);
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

/* ---------- skyd prisen ---------- */
// Den typiske pris står altid på midten, så den passer til teksten under skalaen.
// Er der kun én pris at gå ud fra, kan der skydes fra det halve til det halvanden gange så dyre.
const scaleOf = ({ min, median, max }) => max > min ? { min, median, max } : { min: median * 0.5, median, max: median * 1.5 };
const onScale = (v, stats) => {
  const { min, median, max } = scaleOf(stats);
  const part = v <= median ? 50 * (v - min) / (median - min || 1) : 50 + 50 * (v - median) / (max - median || 1);
  return Math.min(100, Math.max(0, part));
};
const priceAt = (part, stats) => {
  const { min, median, max } = scaleOf(stats);
  return niceDkk(part <= 50 ? min + (median - min) * part / 50 : median + (max - median) * (part - 50) / 50);
};
/** Hvilket tempo prisen svarer til. Er den lave eller høje pris den samme som den typiske, er det et normalt salg. */
function paceOf(dkk, stats) {
  const [low, normal, high] = ['under', 'marked', 'over'].map((k) => niceDkk(strategyPrice(stats, k)));
  return dkk <= low && dkk < normal ? 'under' : dkk >= high && dkk > normal ? 'over' : 'marked';
}

function priceSlider(r) {
  const s = r.stats, { min, median, max } = scaleOf(s), at = (v) => onScale(v, s).toFixed(1) + '%';
  const end = (label, v) => h('span', {}, label, h('b', {}, fmt(v) + ' kr.'));
  return h('div', { class: 'slide' },
    h('p', { class: 'slide-pace', id: 'price-pace' }),
    h('div', { class: 'slide-track' },
      h('i', { class: 'range-band', style: `left:${at(s.q1)};right:calc(100% - ${at(s.q3)})` }),
      h('input', { type: 'range', id: 'price-slide', min: '0', max: '100', step: '0.5', 'aria-label': 'Skyd for at ændre prisen',
        oninput: (e) => { const dkk = priceAt(Number(e.target.value), s); r.strategy = paceOf(dkk, s); setPrice(dkk, { tick: false }); } })),
    h('div', { class: 'range-ends' }, end('Billigst', min), end('Typisk', median), end('Dyrest', max)));
}

function paintPrice(r) {
  const slide = $('#price-slide');
  if (slide && r.stats) {
    if (document.activeElement !== slide || priceAt(Number(slide.value), r.stats) !== r.priceDkk) slide.value = String(onScale(r.priceDkk, r.stats));
    const pace = STRATEGIES[paceOf(r.priceDkk, r.stats)].label;
    slide.setAttribute('aria-valuetext', `${fmt(r.priceDkk)} kr., ${pace}`);
    $('#price-pace').textContent = r.priceDkk > 0 ? pace : 'Skyd til en pris';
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
  if (deepSearching) {
    return h('section', { class: 'notice', id: 'noprice-guide', role: 'status' }, h('strong', {}, 'Søger flere steder…'), 'Jeg leder videre efter priser. Du kan rette annoncen imens.');
  }
  return h('section', { class: 'notice warn', id: 'noprice-guide' },
    h('strong', {}, check?.reason === 'groups' ? 'To forskellige prisniveauer' : check ? 'Intet sikkert prisforslag' : r.comps.length ? 'Skriv din egen pris' : 'Ingen priser fundet'),
    r.errors?.research || explanation || r.note || 'Skriv din egen pris på skiltet.',
    check?.reason === 'groups' ? h('div', { class: 'row wrap' }, pickGroup('high'), pickGroup('low')) : null,
    r.previousPriceDkk && !r.priceDkk ? h('p', { class: 'hint' }, `Tidligere forslag: ${fmt(r.previousPriceDkk)} kr.`) : null,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn small', id: 'btn-focus-price', onclick: focusPrice }, 'Skriv din pris')));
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
  const foreign = r.comps.some((c) => c.valuta && c.valuta !== 'DKK');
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
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Hvad koster den andre steder?'),
      h('button', { class: 'icon-btn', id: 'btn-refresh-prices', 'aria-label': 'Hent priserne igen', onclick: refreshPrices }, glyph('refresh'))),
    ...rows,
    newPrice ? h('div', { class: 'site-row new' }, h('div', { class: 'site-line' }, h('span', { class: 'site-badge site-new' }, glyph('bag')),
      h('span', { class: 'site-name' }, h('strong', {}, 'Fra ny i butik'), h('small', {}, r.nypris.kilde || '')), h('span', { class: 'site-price' }, `${fmt(newPrice)} kr.`), bar(newPrice))) : null,
    silent ? h('p', { class: 'hint' }, 'Ingen fundet på ' + silent + '.') : null,
    failed ? h('p', { class: 'hint warn-text' }, 'Kunne ikke læse ' + failed + ' lige nu.') : null,
    r.ident.webSpecs?.length ? h('details', { class: 'comps' }, h('summary', {}, 'Produktdata med kilder'),
      h('ul', {}, r.ident.webSpecs.map(({ name, value, sources }) => h('li', {}, `${name}: ${value} · `,
        sources.map((url, i) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `Kilde ${i + 1} `)))))) : null,
    foreign ? h('p', { class: 'hint', id: 'fx-hint' }, settings.ratesAt ? `Valutakurser: ${settings.ratesSource || 'ukendt kilde'}, ${settings.ratesAt}.` : 'Fremmed valuta er omregnet med indbyggede ca.-kurser uden dato.') : null);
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
  const quick = [['Alle', keys], ['Ingen', []]];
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
    ...(r.ident.itemType === 'vehicle' ? [] : [shippingChoice(r), r.shipping === 'afhentning' ? null : packageFields(r)]));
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

function packageFields(r) {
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
    for (const button of document.querySelectorAll('.change-parcel')) button.hidden = true;
    persistResult(r);
  };
  const changeParcel = async (pf) => {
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
    h('label', { for: 'l-package-weight' }, 'Pakkens vægt i kg'),
    h('input', { type: 'text', inputmode: 'decimal', id: 'l-package-weight', value: shownWeight(), 'aria-describedby': 'shipping-summary', onchange: saveWeight }),
    ...['dba', 'gul'].filter(pf => r.listings[pf]).map(pf => h('button', { class: 'btn quiet small change-parcel', 'data-site': pf, hidden: !r.parcelChoices?.[pf], onclick: () => changeParcel(pf) },
      pf === 'dba' ? 'Skift pakkestørrelse på DBA' : 'Skift vægt på GulogGratis')),
    h('p', { class: 'hint', id: 'shipping-summary' }, (SHIPPING[r.shipping] || SHIPPING.koeber) + '.',
      r.ident.weightKg > 0 ? ` Anslået varevægt: ca. ${Number(r.ident.weightKg).toLocaleString('da-DK')} kg.` : ''));
}

/** Sider med præcis samme tekst vises som ét valg. Har sælgeren rettet teksten på én af dem før, står den for sig selv. */
function textGroups(r) {
  const groups = new Map();
  for (const pf of Object.keys(r.listings)) {
    const { titel, beskrivelse } = r.listings[pf], key = JSON.stringify([PLATFORMS[pf].lang, titel, beskrivelse]);
    groups.set(key, [...(groups.get(key) || []), pf]);
  }
  return [...groups.values()];
}
const siteName = (pf) => PLATFORMS[pf].name.replace(' Marketplace', '');

function listingPanel(sites) {
  const r = state.result;
  const l = r.listings[sites[0]], { lang } = PLATFORMS[sites[0]];
  const max = Math.min(...sites.map((pf) => PLATFORMS[pf].maxTitle));
  const priceEl = h('p', { class: 'panel-price', id: 'panel-price' });
  fillPanelPrice(priceEl);
  const counter = h('span', { class: 'counter' });
  const updateCounter = (v) => {
    counter.textContent = `${v.length} af ${max} tegn`;
    counter.classList.toggle('over', v.length > max);
  };
  updateCounter(l.titel);
  const edit = (field, value) => { for (const pf of sites) applyDraftEdit(r, pf, field, value); };
  const copyIcon = (label, text, what) => h('button', { class: 'icon-btn', 'aria-label': label, onclick: () => copyText(text(), what) }, icon('copy'));
  return h('div', { class: 'panel', role: 'tabpanel' },
    priceEl,
    r.ident.itemType !== 'vehicle' ? h('p', { class: 'hint warn-text', id: 'panel-price-warn', hidden: r.priceDkk > 0 }, 'Skriv en pris på skiltet, før du sætter varen til salg.') : null,
    h('div', { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { for: 'l-title' }, `Overskrift på ${lang}`), counter, copyIcon('Kopiér overskrift', () => r.listings[sites[0]].titel, 'Overskriften')),
      h('textarea', { id: 'l-title', class: 'title-area', rows: '2', oninput: (e) => { edit('titel', e.target.value); updateCounter(e.target.value); } }, l.titel)),
    h('div', { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { for: 'l-desc' }, `Tekst på ${lang}`), copyIcon('Kopiér beskrivelse', () => r.listings[sites[0]].beskrivelse, 'Beskrivelsen')),
      h('textarea', { id: 'l-desc', oninput: (e) => edit('beskrivelse', e.target.value) }, l.beskrivelse)));
}

function showText(pf) {
  state.tab = pf;
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

function listingSection() {
  const r = state.result, groups = textGroups(r);
  const current = groups.find((sites) => sites.includes(state.tab)) || groups[0];
  const alone = (sites) => groups.filter((g) => PLATFORMS[g[0]].lang === PLATFORMS[sites[0]].lang).length === 1;
  const language = (sites) => PLATFORMS[sites[0]].lang.replace(/^./, (c) => c.toUpperCase());
  return h('section', { class: 'card', id: 'listing-text' },
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Din annonce'),
      r.errors?.listings ? null : h('button', { class: 'link', id: 'btn-regenerate-listings', onclick: regenerateListings }, 'Skriv igen')),
    groups.length > 1 ? h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Vælg annoncetekst' }, groups.map((sites) => {
      const names = sites.map(siteName).join(', ');
      return h('button', { role: 'tab', 'aria-selected': String(sites === current), 'aria-label': names, onclick: () => showText(sites[0]) },
        h('span', { class: 'badges' }, sites.map(siteBadge)), h('strong', {}, alone(sites) ? language(sites) : names), h('small', {}, alone(sites) ? names : language(sites)));
    })) : null,
    listingPanel(current));
}

function viewResult() {
  const r = state.result;
  const keys = Object.keys(r.listings || {});
  const out = [flowBar(2), itemCard(r)];
  if (r.ident.sikkerhed && r.ident.sikkerhed < 0.6) {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, 'Robotten er usikker på varen'), r.ident.usikkerhed || 'Tjek navnet, før du bruger prisen.'));
  }
  out.push(priceSign(r), r.stats ? priceWhy(r) : noPrice(r), sitePrices(r));
  if (r.errors?.listings) {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, 'Annoncerne blev ikke skrevet'), r.errors.listings,
      h('button', { class: 'btn small quiet', onclick: regenerateListings }, 'Skriv annoncerne igen')));
  }
  if (keys.length) {
    if (!keys.includes(state.tab)) state.tab = keys.includes(settings.favourite) ? settings.favourite : keys[0];
    const sell = demo ? null : sellSection(r, keys);
    out.push(sell?.section || h('div', { class: 'notice' }, 'Prøvetilstand. Du kan rette kladden, men ikke sætte til salg.'), listingSection(), sell?.bar);
  }
  queueMicrotask(() => { if (state.result === r && screen === 'result') paintPrice(r); });
  return out.filter(Boolean);
}
