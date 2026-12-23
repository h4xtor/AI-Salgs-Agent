/* Fotodelen af flowet: billedtjek, spørgsmål om at klippe varen fri og sparsom brug af Google-opslag.
   Klassisk script som item-frame.js: bruger h, state, account m.m. fra app.js, når funktionerne kaldes. */
const MAX_PHOTOS = 8;
const GOOD_PHOTOS = 3;

/* Et foto genkendes på sin SHA-256, så samme foto aldrig koster to opslag, heller ikke efter genstart. */
const VisionLookup = (() => {
  const LIMIT = 900, WARN = 720, KEEP = 80;
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });
  const period = () => month.format(new Date());
  const pending = new Map();

  async function fingerprint(dataUrl) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl));
    return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function usage() {
    const saved = LS.get('sr.vision-usage', null);
    const current = saved?.period === period() ? saved : { period: period(), used: 0 };
    const used = Number.isInteger(current.used) ? current.used : 0;
    // Serveren tæller for alle testere. Afviser den, prøver vi først igen næste dag.
    const stopped = used >= LIMIT || Date.now() - (current.stoppedAt || 0) < 24 * 3600 * 1000;
    return { used, left: Math.max(0, LIMIT - used), warn: !stopped && used >= WARN, stopped };
  }
  const save = change => LS.set('sr.vision-usage', { period: period(), used: usage().used, ...change });
  const cached = key => LS.get('sr.vision-cache', {})?.[key] || null;
  function remember(key, { labels = [], entities = [], hints = [] }) {
    const old = Object.entries(LS.get('sr.vision-cache', {}) || {}).filter(([k]) => k !== key);
    LS.set('sr.vision-cache', Object.fromEntries([...old.slice(1 - KEEP), [key, { available: true, labels, entities, hints }]]));
  }

  async function find(photo, detect) {
    const key = await fingerprint(photo.dataUrl);
    const saved = cached(key);
    if (saved) return saved;
    if (!pending.has(key)) {
      pending.set(key, detect({ image: photo.dataUrl, consent: true }).then(result => {
        save({ used: Number.isInteger(result.used) ? result.used : usage().used + 1 });
        if (result.available) remember(key, result);
        return result;
      }, error => {
        if (String(error?.code) === '429') save({ stoppedAt: Date.now() });
        throw error;
      }).finally(() => pending.delete(key)));
    }
    return pending.get(key);
  }
  return { find, usage, fingerprint };
})();

function visionNotice() {
  if (!autoWeb()) return null;
  const { left, warn, stopped } = VisionLookup.usage();
  if (stopped) return h('p', { class: 'hint', id: 'vision-usage' }, 'Månedens billedsøgninger er brugt. Varen genkendes på telefonen i stedet.');
  return warn ? h('p', { class: 'hint', id: 'vision-usage' }, 'Der er ca. ' + left + ' billedsøgninger tilbage i denne måned.') : null;
}

function readLabelsNow() {
  if (!quickVision()) return;
  for (const photo of state.photos) readLabelInBackground(analysisPhoto(photo));
}

/* ---------- klip varen fri ---------- */
const clipAsked = new WeakSet();
// Telefonens egen billedgenkendelse er gratis. Den spørges før Google, så baggrunden ikke koster et opslag.
async function thingsInPhoto(photo) {
  if (!localAi()?.labelPhoto) return [];
  const { labels = [] } = await Promise.race([
    localAi().labelPhoto({ image: photo.dataUrl }), new Promise(resolve => setTimeout(resolve, 3000, {})),
  ]).catch(() => ({}));
  const byGroup = new Map();
  for (const item of labels.map(label => window.ItemNames.find(label))) {
    if (!item || ['kasse', 'pose'].includes(item.da)) continue;
    const group = item.type === 'shoes' ? 'clothing' : item.type; // et sæt tøj er sjældent flere varer
    if (!byGroup.has(group)) byGroup.set(group, item.da);
  }
  // Hjul hører til cyklen, og en seng eller stol under tøjet er bare baggrund.
  const wearFirst = byGroup.keys().next().value === 'clothing';
  return [...byGroup].filter(([group]) => !(byGroup.size > 1 && group === 'vehicle_part') &&
    !(wearFirst && ['furniture', 'decor'].includes(group))).map(([, name]) => name);
}

function frameItem(web) {
  const photo = state.photos[0];
  const owner = account.id;
  clipAsked.add(photo);
  openItemFrame({ photo, previous: selections.get(photo)?.rect, web, onScan: selection => {
    if (!account.active || owner !== account.id || photo !== state.photos[0] || running) return;
    if (selection.useInListing) {
      const { dataUrl, ocrUrl, listUrl, thumb } = selection;
      state.photos[0] = { dataUrl, ocrUrl, listUrl, thumb };
      saveDraft();
    } else selections.set(photo, selection);
    if (screen === 'confirm') return reanalyzeFromConfirm(web);
    return runPipeline({ web });
  } });
}

function askClip(things) {
  const names = things.slice(0, 3);
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' og ' + names.at(-1) : names[0];
  const dialog = h('dialog', { class: 'quick-question', id: 'clip-question', 'aria-labelledby': 'clip-title' },
    h('div', { class: 'stack' },
      h('h2', { id: 'clip-title' }, 'Hvad vil du sælge?'),
      h('p', {}, 'Jeg ser flere ting: ' + list + '. Klip din vare fri, så blander jeg ikke resten ind i annoncen.'),
      h('button', { class: 'btn go', id: 'clip-item', onclick: () => { dialog.close(); frameItem(autoWeb()); } }, 'Klip varen fri'),
      h('button', { class: 'btn quiet', id: 'clip-skip', onclick: () => { dialog.close(); runPipeline({ web: autoWeb() }); } }, 'Fortsæt med hele billedet')));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

/* ---------- er du tilfreds med billederne? ---------- */
let approvingPhotos = false;
async function approvePhotos() {
  const photo = state.photos[0];
  if (!photo || running || approvingPhotos) return;
  approvingPhotos = true;
  const button = $('#finish-photos');
  if (button) { button.disabled = true; button.textContent = 'Kigger på billedet…'; }
  try {
    if (!selections.has(photo) && !clipAsked.has(photo)) {
      const things = await thingsInPhoto(photo);
      if (screen !== 'home' || photo !== state.photos[0] || !account.active) return;
      clipAsked.add(photo);
      if (things.length > 1) { render(); return askClip(things); }
    }
    return runPipeline({ web: autoWeb() });
  } finally {
    approvingPhotos = false;
    if (button?.isConnected) { button.disabled = false; button.textContent = 'Godkend billeder & find varen'; }
  }
}

function photoCollection() {
  const photos = state.photos;
  const chooseMain = i => {
    if (!i || running) return;
    photos.unshift(photos.splice(i, 1)[0]);
    saveDraft(); render();
  };
  const tip = photos.length >= GOOD_PHOTOS ? 'Flot. Tryk på et foto for at gøre det til hovedfoto.'
    : photos.length > 1 ? 'Tag gerne ét mere, fx af mærket eller en fejl. Tryk på et foto for at gøre det til hovedfoto.'
      : 'Tag gerne ' + (GOOD_PHOTOS - 1) + ' mere: bagsiden og et nærbillede af mærket.';
  return h('div', { class: 'stack collection' },
    h('div', { class: 'photo-count' }, h('strong', {}, 'Er du tilfreds med billederne?'), h('span', {}, photos.length + ' af ' + MAX_PHOTOS)),
    h('div', { class: 'shots' },
      photos.map((photo, i) => h('div', { class: 'shot' },
        h('button', { class: 'pick-main', 'aria-label': i ? 'Brug billede ' + (i + 1) + ' som hovedfoto' : 'Hovedfoto',
          onclick: () => chooseMain(i) }, h('img', { src: photo.thumb, alt: '' }), i ? null : h('span', {}, 'Hovedfoto')),
        h('button', { 'aria-label': 'Fjern billede ' + (i + 1), onclick: () => { photos.splice(i, 1); saveDraft(); render(); } }, '×')))),
    h('p', { class: 'hint', id: 'photo-search' }, tip),
    photos.length < MAX_PHOTOS ? h('div', { class: 'row' },
      h('button', { class: 'btn quiet small', id: 'btn-camera', onclick: () => $('#file-camera').click() }, icon('camera'), 'Tag et mere'),
      h('button', { class: 'btn quiet small', id: 'btn-gallery', onclick: () => $('#file-gallery').click() }, icon('image'), 'Galleri')) : null,
    visionNotice(),
    h('button', { class: 'btn go', id: 'finish-photos', onclick: approvePhotos }, 'Godkend billeder & find varen'),
    moreOptions(true, 'Stand og noter',
      h('select', { id: 'f-stand', 'aria-label': 'Stand', onchange: e => { state.stand = e.target.value; saveDraftForm(); } },
        STAND.map(s => h('option', { value: s, selected: s === state.stand }, s || 'Vælg stand'))),
      h('input', { id: 'f-notes', 'aria-label': 'Noter', placeholder: 'Fx tilbehør eller små ridser', value: state.notes,
        oninput: e => { state.notes = e.target.value; saveDraftForm(); } })));
}
