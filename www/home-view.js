/* Forsiden, Mine varer og arbejdsskærmen. Klassisk script: bruger h, state, settings m.m. fra app.js, når funktionerne kaldes. */

/* ---------- forside ---------- */
const priceTag = (dkk) => h('span', { class: 'hist-price' }, dkk ? `${fmt(dkk)} kr.` : '–');

function setupNotice(needsKey) {
  if (!needsKey) return null;
  return isLocal() ? h('div', { class: 'notice warn' },
    h('strong', {}, local.downloading ? 'AI-modellen hentes' : 'Hent AI-modellen for at starte'),
    h('span', {}, `Den er gratis og kører på telefonen. Brug wifi (${gb(currentModel().size)}).`),
    h('button', { class: 'btn small quiet', id: 'btn-open-model', onclick: () => openModelScreen('home') }, local.downloading ? 'Se download' : 'Hent AI-model'))
    : h('div', { class: 'notice warn' },
      h('strong', {}, 'Indsæt din API-nøgle for at starte'),
      h('span', {}, 'Den bruges til at se billedet og søge priser.'),
      h('button', { class: 'btn small quiet', onclick: () => go('settings') }, 'Åbn indstillinger'));
}

function photoForm(needsKey) {
  const web = h('button', { class: 'btn go big', id: 'web-detect', onclick: () => runPipeline({ web: true }) }, account.server ? 'Send første foto til Google og genkend varen' : 'Find varen');
  return [
    h('div', { class: 'shots' },
      state.photos.map((p, i) => h('div', { class: 'shot' },
        h('img', { src: p.thumb, alt: `Billede ${i + 1}` }),
        h('button', { 'aria-label': `Fjern billede ${i + 1}`, onclick: () => { state.photos.splice(i, 1); saveDraft(); render(); } }, '×'))),
      state.photos.length < MAX_PHOTOS ? h('button', { class: 'shot-add', onclick: () => $('#file-camera').click() }, h('span', {}, icon('plus'), h('br'), 'Tag flere')) : null),
    h('button', { class: 'btn quiet small', onclick: () => $('#file-gallery').click() }, icon('image'), 'Galleri'),
    h('div', { class: 'card' },
      h('div', { class: 'field' },
        h('label', { for: 'f-stand' }, 'Stand'),
        h('select', { id: 'f-stand', onchange: (e) => { state.stand = e.target.value; saveDraftForm(); } },
          STAND.map((s) => h('option', { value: s, selected: s === state.stand }, s || 'Ikke oplyst')))),
      h('div', { class: 'field' },
        h('label', { for: 'f-notes' }, 'Noter til annoncen'),
        h('input', { type: 'text', id: 'f-notes', value: state.notes, placeholder: 'Fx: strømkabel følger med', oninput: (e) => { state.notes = e.target.value; saveDraftForm(); } }))),
    ...(autoWeb() && quickVision() ? [web, moreOptions(true, 'Andre muligheder', h('button', { class: 'btn quiet small', id: 'btn-run', onclick: runPipeline }, 'Analysér på telefonen'))] : []),
    ...(account.server && quickVision() ? [web, h('p', { class: 'hint' }, 'Google kontrollerer billedet og søger efter varen. Mærkater læses lokalt.')] : account.server ? [visualChoice('home-visual')] : []),
    autoWeb() && quickVision() ? null : h('button', { class: 'btn go big', id: 'btn-run', onclick: runPipeline, disabled: needsKey }, quickVision() ? 'Analysér på telefonen' : 'Lav annonce'),
  ];
}

function recentItems() {
  if (!history.length) return null;
  return h('section', {},
    h('div', { class: 'section-head' }, h('h2', {}, 'Seneste varer'), h('button', { class: 'link', onclick: () => go('overview') }, 'Se alle')),
    h('div', { class: 'recent' }, history.slice(0, 8).map((it) =>
      h('button', { class: 'hist-item', onclick: () => openHistory(it.id) },
        h('img', { src: it.thumb || '', alt: '' }), priceTag(it.priceDkk), h('span', { class: 'hist-name' }, it.name)))));
}

function viewHome() {
  const needsKey = isLocal() ? !modelReady() && !quickVision() : !settings[settings.provider].key;
  const started = state.photos.length > 0;
  const body = h('div', { class: 'stack' });
  if (demo) body.append(h('div', { class: 'notice' }, h('strong', {}, 'Prøvetilstand · ingen upload'),
    h('button', { class: 'btn quiet small', onclick: () => { showMarkets = true; render(); } }, 'Vælg salgssider')));
  if (isLocal() && lightPhone() && settings.localModel === 'e4b' && !settings.modelChosen) {
    body.append(h('div', { class: 'notice' }, h('strong', {}, 'Vil du bruge mindre hukommelse?'),
      'Vi anbefaler den kompakte model på denne telefon.',
      h('div', { class: 'row' },
        h('button', { class: 'btn small quiet', onclick: () => openModelScreen('home') }, 'Se modeller'),
        h('button', { class: 'btn small quiet', onclick: () => { settings.modelChosen = true; saveSettings(); render(); } }, 'Behold E4B'))));
  }
  const setup = setupNotice(needsKey);
  if (setup) body.append(setup);

  if (started) {
    body.append(...(quickVision() && !account.server ? [photoCollection()] : photoForm(needsKey)).filter(Boolean));
    return [flowBar(0), body];
  }
  body.append(
    h('h1', { class: 'home-title' }, 'Hvad vil du sælge?'),
    h('button', { class: 'sell-tag', id: 'btn-camera', onclick: () => $('#file-camera').click() },
      h('span', { class: 'sell-hole' }), h('span', { class: 'sell-icon' }, icon('camera')), h('strong', {}, 'Tag billede'),
      h('span', {}, 'Forside, bagside og mærke. Ét er også nok.')),
    h('button', { class: 'btn quiet', id: 'btn-gallery', onclick: () => $('#file-gallery').click() }, icon('image'), 'Vælg fra galleri'));
  const login = loginNotice();
  if (login) body.append(login);
  if (state.notes?.trim()) body.append(restartButton());
  const recent = recentItems();
  if (recent) body.append(recent);
  if (!relayAvailable() && quickVision()) body.append(h('div', { class: 'analysis-mode' },
    h('div', {}, h('strong', {}, account.server ? 'Vælg analyse efter foto' : 'Lokal analyse'),
      h('span', {}, account.server ? 'Google får kun et foto, hvis du vælger billedsøgning.' : 'Billederne bliver på telefonen.')),
    h('button', { class: 'btn quiet small', onclick: () => openModelScreen('home') }, 'Modeller')));
  return [topBar({ title: APP_NAME }), body, tabBar('home')];
}

/* ---------- mine varer ---------- */
// Ærligt overblik: appen ved, hvornår salgssiden blev åbnet med kladden, men IKKE om brugeren selv trykkede Udgiv.
// Derfor spørger den, og den skriver aldrig selv "til salg".
function viewOverview() {
  const out = [pageBar('Mine varer', () => go('home'), 'btn-overview-back')];
  if (!history.length) {
    return [...out, h('div', { class: 'empty' }, h('div', { class: 'welcome-tag' }, h('span', { class: 'tag-hole' }), '0 kr.'),
      h('strong', {}, 'Ingen varer endnu'), h('p', {}, 'Tag et billede af noget, du vil af med.'),
      h('button', { class: 'btn go', onclick: () => go('home') }, icon('camera'), 'Sælg din første vare')), tabBar('overview')];
  }
  const total = history.reduce((sum, it) => sum + (it.priceDkk || 0), 0);
  const live = history.filter((it) => Object.values(it.published || {}).some(Boolean)).length;
  const fact = (value, label) => h('div', {}, h('b', {}, value), h('span', {}, label));
  out.push(h('div', { class: 'facts' }, fact(String(history.length), 'varer'), fact(String(live), 'sat til salg'), fact(fmt(total) + ' kr.', 'i alt')));
  out.push(h('div', { class: 'overview' }, history.map((it) => {
    const chips = siteChips(it);
    return h('div', { class: 'overview-row' },
      h('button', { class: 'hist-item', onclick: () => openHistory(it.id) },
        h('img', { src: it.thumb || '', alt: '' }),
        h('span', {}, h('span', { class: 'hist-name' }, it.name), h('span', { class: 'hist-date' }, new Date(it.ts).toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' }))),
        priceTag(it.priceDkk)),
      h('div', { class: 'overview-chips' }, chips.length ? chips : [h('span', { class: 'chip' }, 'Kladde')]),
      h('button', { class: 'icon-btn overview-del', 'aria-label': `Fjern ${it.name}`, onclick: () => removeHistory(it.id) }, glyph('trash')));
  })));
  return [...out, tabBar('overview')];
}

/* ---------- arbejder ---------- */
function viewWorking() {
  clearInterval(progressClock);
  progressClock = setInterval(updateProgress, 1000);
  queueMicrotask(updateProgress);
  const web = state.stepSet === 'localSee' && state.usingWeb && !state.secondLook;
  const defs = STEP_DEFS[state.stepSet || 'cloud'].map((d) => web && d[0] === 'see' ? ['see', 'Finder varen', 'Sammenligner med lignende varer'] : d);
  const pricing = state.stepSet === 'localPrice';
  return [
    flowBar(pricing ? 2 : 1),
    h('h1', { class: 'home-title' }, pricing ? 'Finder den bedste pris' : 'Ser på din vare'),
    state.photos.length ? h('div', { class: 'scan' }, h('img', { src: analysisPhoto(state.photos[0]).dataUrl, alt: 'Din vare' })) : null,
    h('div', { class: 'job-status' }, h('strong', { id: 'job-count' }),
      h('div', { class: 'progress', id: 'job-progress', role: 'progressbar', 'aria-label': 'Fremdrift', 'aria-valuemin': '0', 'aria-valuemax': '100' },
        h('div', { class: 'progress-bar' })),
      h('span', { class: 'hint', id: 'analysis-time' })),
    h('ol', { class: 'steps' }, defs.map(([key, title, sub]) =>
      h('li', { class: 'step', 'data-step': key, 'data-state': state.steps[key] || 'wait' },
        h('span', { class: 'dot' }), h('span', {}, h('strong', {}, title), h('small', {}, sub))))),
    h('div', { class: 'row' },
      state.stepSet === 'localSee' ? h('button', { class: 'btn quiet', id: 'manual-now', onclick: () => {
        cancelLocalRequest(); runId++;
        fail(new ApiError('manual', 'Du kan fortsætte med de billeder, du allerede har valgt.'));
      } }, 'Skriv selv') : null,
      h('button', { class: 'btn quiet', id: 'btn-stop', onclick: stopRun }, 'Stop')),
  ].filter(Boolean);
}
