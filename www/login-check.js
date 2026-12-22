/* Login-tjek, favorit og cookievalg for salgssiderne. Højst ét tjek pr. valgt side i døgnet.
   Klassisk script: bruger h, LS, settings m.m. fra app.js, når funktionerne kaldes. */
const DAY_MS = 24 * 60 * 60 * 1000;
const LOGIN_PATH = /\/(?:auth|login|log-in|signin|sign-in|challenge|checkpoint|captcha)(?:\/|$)/i;

/** Hvad siden viste, da vi åbnede dens "opret annonce". Kun sikre tegn giver grønt eller rødt. */
function loginState(key, page) {
  let url;
  try { url = new URL(page?.url); } catch { return 'unknown'; }
  if (page.failed) return 'unknown';
  const start = new URL(window.Publishers.SITES[key].start);
  if (/captcha|challenge|checkpoint/i.test(url.pathname)) return 'unknown'; // robot-tjek er ikke det samme som logget ud
  if (LOGIN_PATH.test(url.pathname) || /^(?:signin|login|auth|account)\./i.test(url.hostname) || page.password) return 'login';
  if (url.hostname !== start.hostname) return 'unknown';
  const onForm = url.pathname.startsWith(start.pathname) || (key === 'ebay' && /^\/(?:sl|lstng)(?:\/|$)/.test(url.pathname)) ||
    (key === 'dba' && url.pathname.startsWith('/recommerce/create'));
  return onForm && !page.loginLink ? 'ok' : 'unknown';
}

const loginInfo = key => {
  const saved = LS.get('sr.login.' + key, null);
  const confirmed = LS.get('sr.market.' + key, false) === true;
  if (saved?.state === 'login' && !confirmed) return { state: 'login', at: saved.at };
  if (saved?.state === 'ok' && confirmed) return { state: 'ok', at: saved.at };
  return { state: confirmed ? 'unknown' : 'none', at: LS.get('sr.market.confirmedAt.' + key, 0) };
};
function saveLogin(key, state) {
  LS.set('sr.login.' + key, { state, at: Date.now() });
  if (state === 'login') LS.set('sr.market.' + key, false);
}

function loginText(key) {
  const { state, at } = loginInfo(key);
  const date = Number.isFinite(at) && at > 0 ? ' · ' + new Date(at).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }) : '';
  return { ok: 'Logget ind, tjekket' + date, unknown: 'Bekræftet af dig' + date, login: 'Du er logget ud. Log ind igen', none: 'Login ikke bekræftet' }[state];
}

let checkingLogins = false;
async function checkLogins(force = false) {
  const ai = localAi();
  if (!ai?.checkLogin || checkingLogins || !account.active || demo) return;
  const owner = account.id;
  checkingLogins = true;
  try {
    for (const key of siteOrder()) {
      if (!settings.platforms[key] || LS.get('sr.market.' + key, false) !== true) continue;
      if (!force && Date.now() - (LS.get('sr.login.' + key, null)?.at || 0) < DAY_MS) continue;
      if (running || publishing || openingMarket || document.visibilityState === 'hidden') return; // prøves igen næste gang forsiden åbnes
      let state = 'unknown';
      try {
        // Google-login til Tradera ligger i browseren. Det kan appen ikke se, og det må den heller ikke gætte på.
        if (key !== 'tradera' || !LS.get('sr.market.tradera.google', false)) {
          state = loginState(key, await ai.checkLogin({ account: owner, url: window.Publishers.SITES[key].start }));
        }
      } catch { /* uden svar er tjekket usikkert, ikke rødt */ }
      if (account.id !== owner) return;
      saveLogin(key, state);
    }
  } finally {
    checkingLogins = false;
    if (account.id === owner && !running && (screen === 'home' || screen === 'settings') && !document.querySelector('dialog[open]')) render();
  }
}

/** På forsiden vises kun det, sælgeren skal gøre noget ved. De andre sider kan bruges imens. */
function loginNotice() {
  const out = siteOrder().filter(key => settings.platforms[key] && loginInfo(key).state === 'login');
  if (!out.length) return null;
  const names = out.map(key => PLATFORMS[key].name).join(' og ');
  return h('div', { class: 'notice warn', id: 'login-notice' }, h('strong', {}, 'Du er logget ud af ' + names),
    'Du kan godt gå i gang nu. De andre salgssider virker stadig.',
    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;margin-top:10px' },
      out.map(key => h('button', { class: 'btn quiet small', id: 'login-again-' + key, disabled: !!openingMarket, onclick: () => setupMarket(key) }, 'Log ind på ' + PLATFORMS[key].name))));
}

/* ---------- favorit ---------- */
const siteOrder = () => PUB_ORDER.includes(settings.favourite) ? [settings.favourite, ...PUB_ORDER.filter(k => k !== settings.favourite)] : PUB_ORDER;
function favouriteButton(key) {
  const picked = settings.favourite === key;
  return h('button', { class: 'fav' + (picked ? ' is-picked' : ''), id: 'fav-' + key, type: 'button', 'aria-pressed': String(picked),
    'aria-label': (picked ? 'Fjern favorit: ' : 'Gør til favorit: ') + PLATFORMS[key].name,
    onclick: () => { settings.favourite = picked ? '' : key; saveSettings(); render(); } }, picked ? '★' : '☆');
}

/* ---------- cookies ---------- */
const COOKIE_CHOICES = { necessary: 'Kun nødvendige', all: 'Accepter alle', ask: 'Spørg mig hver gang' };
const cookieChoice = () => COOKIE_CHOICES[settings.cookies] ? settings.cookies : 'necessary';
const cookieField = () => h('div', { class: 'field' }, h('label', { for: 'cookie-choice' }, 'Cookies på salgssiderne'),
  h('select', { id: 'cookie-choice', onchange: e => { settings.cookies = e.target.value; saveSettings(); } },
    Object.entries(COOKIE_CHOICES).map(([k, text]) => h('option', { value: k, selected: cookieChoice() === k }, text))),
  h('span', { class: 'hint' }, 'Dit valg trykkes for dig, når en salgsside spørger. Kan jeg ikke finde knappen, vælger du selv.'));
// Valget gælder først, når sælgeren har set det og trykket videre.
const cookieScript = () => ['necessary', 'all'].includes(settings.cookies) ? window.Publishers.cookieScript(settings.cookies) : '';

/* ---------- hvad og hvor ---------- */
function setPublished(item, pf, published) {
  item.published = { ...item.published, [pf]: published ? Date.now() : 0 };
  if (published) item.uploadChoices = { ...item.uploadChoices, [pf]: false };
  else if (item.uploadChoices) delete item.uploadChoices[pf];
  persistResult(item);
}
function siteChips(item) {
  const day = ts => new Date(ts).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' });
  return Object.keys(item.listings || {}).map(pf => {
    const name = PLATFORMS[pf]?.name || pf, opened = item.listingOpened?.[pf], published = item.published?.[pf];
    if (!opened && !published) return h('span', { class: 'chip' }, `${name}: kladde`);
    return h('button', { class: 'chip chip-open' + (published ? ' chip-live' : ''), 'aria-pressed': String(!!published), 'data-site': pf,
      onclick: () => { setPublished(item, pf, !published); render(); } },
    published ? `✓ ${name}: udgivet ${day(published)}` : `${name}: åbnet ${day(opened)} · Udgivet?`);
  });
}
