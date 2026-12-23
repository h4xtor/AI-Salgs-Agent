/* Indstillinger og valg af salgssider. Klassisk script: bruger h, settings m.m. fra app.js, når funktionerne kaldes. */

/* ---------- salgssider ---------- */
const canOpenMarkets = () => !!localAi()?.openPublisher;

function marketRow(key) {
  const name = PLATFORMS[key].name, selected = settings.platforms[key];
  const confirmed = LS.get('sr.market.' + key, false) === true;
  const toggle = (e) => {
    if (!e.target.checked && !PUB_ORDER.some(k => k !== key && settings.platforms[k])) {
      e.target.checked = true;
      toast('Vælg mindst én salgsside til dine kladder.');
      return;
    }
    settings.platforms[key] = e.target.checked;
    saveSettings();
    render();
    $('#market-' + key + ' input')?.focus({ preventScroll: true });
  };
  return h('div', { class: 'market-row' + (confirmed && selected ? ' confirmed' : '') + (selected ? ' login-' + loginInfo(key).state : ' off'), id: 'market-' + key },
    siteBadge(key),
    h('div', { class: 'market-text' }, h('strong', {}, name.replace(' Marketplace', '')),
      canOpenMarkets() ? h('small', {}, !selected ? 'Slået fra' : loginText(key)) : null),
    canOpenMarkets() && selected ? h('button', { class: 'btn small ' + (confirmed ? 'quiet' : 'go'), id: 'market-login-' + key,
      'aria-label': (confirmed ? 'Tjek login på ' : 'Log ind på ') + name, disabled: !!openingMarket,
      onclick: () => setupMarket(key) }, openingMarket === key ? 'Åbner…' : confirmed ? 'Tjek' : 'Log ind') : null,
    h('input', { type: 'checkbox', 'aria-label': name, checked: selected, disabled: !!openingMarket, onchange: toggle }),
    PLATFORMS[key].fee ? h('small', { class: 'market-fee' }, PLATFORMS[key].fee) : null);
}

const marketChoices = () => h('div', { class: 'market-list' }, siteOrder().map(marketRow));

function viewMarkets() {
  const pending = siteOrder().filter(k => settings.platforms[k] && !LS.get('sr.market.' + k, false));
  const next = pending[0];
  return [topBar({ title: APP_NAME }),
    h('div', { class: 'stack' },
      h('h1', { class: 'home-title' }, 'Hvor vil du sælge?'),
      h('p', { class: 'lead' }, 'Log ind én gang på de sider, du vil bruge. Så kan vi udfylde annoncen for dig.'),
      marketChoices(),
      next ? h('button', { class: 'btn go big', id: 'markets-next', disabled: !!openingMarket,
        onclick: () => setupMarket(next) }, `Log ind på ${PLATFORMS[next].name}`) : null,
      h('button', { class: next ? 'btn text' : 'btn go big', id: 'markets-continue', disabled: !!openingMarket || !PUB_ORDER.some(k => settings.platforms[k]),
        onclick: () => {
          LS.set('sr.marketsSeen', true);
          LS.set('sr.marketsGuide', true);
          saveSettings();
          demo = false;
          showMarkets = false;
          go('home');
        } }, next ? 'Gør det senere' : onboarded ? 'Så er vi klar' : 'Fortsæt til valg af AI'),
      !account.server ? h('button', { class: 'btn text', id: 'markets-demo', onclick: () => {
        demo = true; showMarkets = false; go('home');
      } }, 'Prøv uden at sætte til salg') : null)];
}

function marketAccounts() {
  const chosen = siteOrder().filter(k => settings.platforms[k]);
  const confirmed = chosen.filter(k => LS.get('sr.market.' + k, false) === true);
  return h('section', { class: 'group', id: 'market-accounts' },
    h('div', { class: 'section-head' }, h('h2', {}, 'Salgssider'),
      canOpenMarkets() ? h('small', { class: 'pill' + (confirmed.length === chosen.length ? ' ok' : '') }, `${confirmed.length} af ${chosen.length} logget ind`) : null),
    marketChoices(),
    canOpenMarkets() && localAi()?.checkLogin && confirmed.length ? h('button', { class: 'btn text', id: 'check-logins', disabled: checkingLogins,
      onclick: () => { toast('Tjekker dine login…'); checkLogins(true); render(); } }, checkingLogins ? 'Tjekker…' : 'Tjek alle login') : null);
}

/* ---------- rækker ---------- */
const settingRow = (name, label, control, hint) => h('div', { class: 'setting' }, glyph(name),
  h('div', { class: 'setting-text' }, h('label', { for: control.id }, label), hint ? h('small', {}, hint) : null), control);
const actionRow = (id, name, label, onclick, { value = '', danger = false } = {}) =>
  h('button', { class: 'setting action' + (danger ? ' danger' : ''), id, onclick }, glyph(name), h('span', { class: 'setting-text' }, label), value ? h('small', {}, value) : null, glyph('chevron'));

function saleSettings() {
  const pick = (id, options, current, save) => h('select', { id, onchange: (e) => { save(e.target.value); saveSettings(); render(); } },
    options.map(([value, label]) => h('option', { value: String(value), selected: String(value) === String(current) }, label)));
  const cut = Number(settings.askingDiscount) || 0;
  const cuts = [...new Set([0, 5, 10, 15, 20, 25, 30, cut])].sort((a, b) => a - b).map(n => [n, n ? n + ' %' : 'Intet']);
  return h('section', { class: 'group' }, h('div', { class: 'section-head' }, h('h2', {}, 'Pris og fragt')),
    h('div', { class: 'setting-list' },
      h('div', { class: 'setting tall' }, h('div', { class: 'setting-text' }, h('strong', {}, 'Hvor hurtigt vil du sælge?')),
        h('div', { class: 'seg', id: 's-strategy', role: 'group', 'aria-label': 'Hvor hurtigt vil du sælge?' }, Object.entries(STRATEGIES).map(([k, s]) =>
          h('button', { type: 'button', 'aria-pressed': String(settings.strategy === k), onclick: () => { settings.strategy = k; saveSettings(); render(); } },
            s.label, h('small', { class: 'seg-price' }, { under: 'lavere pris', marked: 'midterpris', over: 'højere pris' }[k]))))),
      settingRow('tag', 'Plads til at prutte', pick('s-discount', cuts, cut, v => { settings.askingDiscount = Number(v); }), 'Trækkes fra andres annoncepriser'),
      settingRow('truck', 'Fragt', pick('s-shipping', Object.entries(SHIPPING), settings.shipping, v => { settings.shipping = v; })),
      settingRow('bag', 'Favoritside', pick('s-favourite', [['', 'Ingen favorit'], ...PUB_ORDER.map(k => [k, PLATFORMS[k].name])], settings.favourite || '', v => { settings.favourite = v; }))));
}

/* ---------- avanceret ---------- */
function aiSettings() {
  const p = settings.provider;
  const bind = (obj, key) => (e) => { obj[key] = e.target.value.trim(); saveSettings(); };
  const field = (label, input, hint) => h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
  const provider = field('AI', h('select', { id: 's-provider', onchange: (e) => { settings.provider = e.target.value; state.advancedOpen = true; saveSettings(); refreshLocalStatus().then(render); } },
    h('option', { value: 'local', selected: p === 'local' }, 'På telefonen (gratis, anbefalet)'),
    h('option', { value: 'anthropic', selected: p === 'anthropic' }, 'Anthropic (Claude) med API-nøgle'),
    h('option', { value: 'openai', selected: p === 'openai' }, 'OpenAI-kompatibel (fx OpenRouter)')));
  const check = (id, label, checked, save) => h('label', { class: 'check' }, h('span', {}, label), h('input', { type: 'checkbox', id, checked, onchange: (e) => save(e.target.checked) }));
  if (p === 'local') {
    const m = currentModel();
    return [provider,
      localAi()?.labelPhoto ? check('s-quick-vision', 'Hurtig genkendelse af varen', quickVision(), on => { settings.quickVision = on; if (!on && relayAvailable()) settings.visionConsent = false; saveSettings(); render(); }) : null,
      check('s-gpu', 'Brug grafikchippen (hurtigere)', settings.preferGpu !== false, on => { settings.preferGpu = on; saveSettings(); toast('Træder i kraft næste gang appen åbnes'); }),
      h('button', { class: 'btn quiet', id: 'btn-model', onclick: () => openModelScreen('settings') }, modelReady() ? `AI-model: ${m.label} (klar)` : local.downloading ? 'AI-model: hentes…' : `Hent AI-model (${gb(m.size)})`)];
  }
  const c = settings[p];
  return [provider,
    field('API-nøgle', h('input', { type: 'password', id: 's-key', value: c.key, autocomplete: 'off', placeholder: p === 'anthropic' ? 'sk-ant-…' : 'sk-…', oninput: bind(c, 'key') }), 'Nøglen gemmes kun på denne telefon.'),
    field('Model', h('input', { type: 'text', id: 's-model', value: c.model, placeholder: p === 'anthropic' ? 'claude-sonnet-5-5' : 'google/gemini-4-carbon:online', oninput: bind(c, 'model') }),
      p === 'anthropic' ? '' : 'Vælg en model, der kan se billeder. Tilføj :online for prissøgning.'),
    h('details', {}, h('summary', { class: 'field-label' }, 'Avanceret: API-adresse'), field('Adresse', h('input', { type: 'url', id: 's-base', value: c.baseUrl, oninput: bind(c, 'baseUrl') }))),
    h('button', { class: 'btn quiet', id: 'btn-test', onclick: testConnection }, 'Test forbindelsen')];
}

function rateSettings() {
  return h('details', { class: 'more-options' }, h('summary', {}, 'Valutakurser'),
    h('div', { class: 'rates' }, ['USD', 'EUR', 'GBP', 'SEK', 'NOK'].map((cur) => h('div', { class: 'field' }, h('label', { for: 'rate-' + cur }, `1 ${cur} i kr.`),
      h('input', { type: 'number', id: 'rate-' + cur, step: '0.01', inputmode: 'decimal', value: settings.rates[cur],
        oninput: (e) => { const n = Number(e.target.value.replace(',', '.')); if (n > 0) { settings.rates[cur] = n; saveSettings(); } } })))));
}

function helpSettings() {
  const copyLog = async () => { try { await navigator.clipboard.writeText(errorReport()); toast('Fejlloggen er kopieret'); } catch (x) { toast('Kunne ikke kopiere'); } };
  return h('details', { class: 'more-options' }, h('summary', {}, `Fejllog (${LS.get('sr.errors', []).length})`),
    h('div', { class: 'stack' }, h('pre', { class: 'log' }, errorReport()),
      h('button', { class: 'btn quiet small', onclick: copyLog }, 'Kopiér fejllog'),
      localAi()?.resetEngine ? h('button', { class: 'btn quiet small', onclick: async () => { await localAi().resetEngine(); local.loaded = false; toast('AI-motoren er nulstillet'); } }, 'Nulstil AI-motoren') : null));
}

function viewSettings() {
  const back = () => go(state.back === 'result' && state.result ? 'result' : state.back === 'overview' ? 'overview' : 'home');
  const clear = () => { if (confirm('Slette alle gemte varer og annoncefotos på telefonen?')) { forgetListingPhotos(history); history = []; saveHistory(); toast('Dine varer er slettet'); render(); } };
  const cloud = !isLocal();
  return [
    pageBar('Indstillinger', back, 'btn-settings-back'),
    marketAccounts(),
    saleSettings(),
    h('section', { class: 'group' }, h('div', { class: 'section-head' }, h('h2', {}, 'Appen')),
      h('div', { class: 'setting-list' },
        relayAvailable() ? actionRow('show-intro', 'spark', 'Velkomst og billedsøgning', () => go('intro'), { value: settings.visionConsent ? 'Google til' : 'Google fra' }) : null,
        updateInfo.enabled ? actionRow('btn-update', 'refresh', 'Søg efter opdatering', (e) => runUpdate(e.currentTarget), { value: updateInfo.version || '' }) : null,
        actionRow('btn-clear', 'trash', 'Slet alle mine varer', clear, { danger: true }),
        account.server ? actionRow('btn-logout', 'out', 'Log ud', () => account.logout().catch(() => toast('Appen er låst. Serverens session udløber automatisk.'))) : null)),
    h('details', { class: 'group fold', open: cloud || state.advancedOpen, ontoggle: (e) => { state.advancedOpen = e.target.open; } }, h('summary', {}, h('h2', {}, 'AI og fejlfinding')),
      h('div', { class: 'stack card' }, ...aiSettings()), rateSettings(), helpSettings()),
    tabBar('settings'),
  ];
}
