/* Rammen om alle skærme: trinviser, bundmenu, mærker for salgssiderne og tilbage-knappen.
   Klassisk script: bruger h, icon, state, go m.m. fra app.js, når funktionerne kaldes. */
const APP_NAME = 'AI Salgs Agent';

const line = (path, width = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const SHELL_ICONS = {
  items: line('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>'),
  sliders: line('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  tag: line('<path d="M3.5 11.5V5a1.5 1.5 0 0 1 1.5-1.5h6.5L20.5 12a1.6 1.6 0 0 1 0 2.3l-6.2 6.2a1.6 1.6 0 0 1-2.3 0z"/><circle cx="8" cy="8" r="1.3"/>'),
  bag: line('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
  truck: line('<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
  refresh: line('<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 5v6h-6"/>'),
  trash: line('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>'),
  spark: line('<path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13l-5.6-2 5.6-2z"/>'),
  key: line('<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l3 3"/>'),
  pencil: line('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  chevron: line('<path d="m9 5 7 7-7 7"/>', 2),
  check: line('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.4),
  open: line('<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>'),
};
const glyph = (name) => h('span', { class: 'glyph', svg: SHELL_ICONS[name] || ICONS[name] });

/* ---------- salgssidernes mærker ---------- */
const SITE_MARKS = { facebook: 'f', dba: 'DBA', gul: 'GG', tradera: 'T', ebay: 'eB', vinted: 'V' };
const siteBadge = (key) => h('span', { class: 'site-badge site-' + (SITE_MARKS[key] ? key : 'other'), 'aria-hidden': 'true' }, SITE_MARKS[key] || '+');

/* ---------- top og trin ---------- */
function topBar({ title, left, right }) {
  return h('header', { class: 'bar' }, left || h('span', { class: 'brand' }, h('i', { class: 'brand-tag' }), title), right || h('span'));
}

const backButton = (onclick = navigateBack, id = null) =>
  h('button', { class: 'icon-btn', id, 'aria-label': 'Tilbage', onclick }, icon('back'));

function restartButton() {
  return h('button', { class: 'restart', id: 'btn-home', 'aria-label': 'Start forfra med en ny vare', onclick: startOver }, icon('plus'), 'Ny vare');
}

function photoSteps(step) {
  return h('ol', { class: 'photo-steps', 'aria-label': 'Fra foto til annonce' },
    ['Foto', 'Tjek vare', 'Annonce'].map((title, i) =>
      h('li', { class: i < step ? 'done' : '', 'aria-current': i === step ? 'step' : null },
        h('span', {}, i < step ? '✓' : i + 1), title)));
}

/** Toppen, mens en vare er i gang. Den bliver stående, så man altid kan se, hvor langt man er. */
function flowBar(step, back = navigateBack) {
  const settingsButton = ['home', 'result'].includes(screen) ? h('button', { class: 'icon-btn', 'aria-label': 'Indstillinger', onclick: () => go('settings') }, glyph('sliders')) : null;
  return h('header', { class: 'bar flow' }, h('div', { class: 'flow-row' }, backButton(back), settingsButton, restartButton()), photoSteps(step));
}

/** Toppen på Mine varer, Indstillinger og AI-model. */
function pageBar(title, back, id = null) {
  return h('header', { class: 'bar' }, backButton(back, id), h('span', { class: 'bar-title' }, title), h('span', { class: 'bar-space' }));
}

/* ---------- bundmenu ---------- */
function tabBar(current) {
  const tab = (key, label, name, id) => h('button', { id, class: 'tab' + (key === 'home' ? ' tab-sell' : ''), 'aria-label': label,
    'aria-current': key === current ? 'page' : null, onclick: () => { if (key !== current) go(key); else window.scrollTo({ top: 0, behavior: 'smooth' }); } }, glyph(name), h('span', {}, label));
  return h('nav', { class: 'tabbar', 'aria-label': 'Menu' },
    tab('overview', 'Mine varer', 'items', 'btn-overview'), tab('home', 'Sælg', 'camera', 'tab-sell'), tab('settings', 'Indstillinger', 'sliders', 'tab-settings'));
}

/* ---------- tilbage ---------- */
// Androids tilbage-knap ender altid her. Appen går ét skridt tilbage og lukker aldrig af sig selv.
function navigateBack() {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) { dialog.close(); return; }
  if (screen !== 'home') { if (navDepth > 0) window.history.back(); else go('home'); return; }
  if (state.photos.length) startOver();
  else toast('Du er på forsiden. Stryg op for at lukke appen.');
}
window.appBack = () => { navigateBack(); return true; };

/* ---------- velkomst ---------- */
function visionIntro() {
  const choose = allow => {
    settings.visionConsent = allow;
    settings.quickVision = true;
    saveSettings();
    onboarded = true;
    LS.set('sr.onboarded', true);
    if (screen === 'intro') window.history.back();
    else render();
  };
  const step = (name, title, text) => h('li', {}, glyph(name), h('div', {}, h('strong', {}, title), h('span', {}, text)));
  return [h('div', { class: 'welcome' },
    h('div', { class: 'welcome-top' },
      h('div', { class: 'welcome-tag' }, h('span', { class: 'tag-hole' }), 'Sælg det,', h('br'), 'du ikke bruger'),
      h('h1', {}, 'Velkommen til ' + APP_NAME),
      h('p', {}, 'Tag et par gode billeder. Vi finder prisen og udfylder annoncerne for dig.')),
    h('ol', { class: 'welcome-steps' },
      step('camera', 'Tag billeder', 'Forside, bagside og mærke er nok.'),
      step('key', 'Log ind én gang', 'På de markedspladser, hvor du vil sælge.'),
      step('check', 'Tryk Udgiv', 'Annoncen er udfyldt. Du trykker bare.')),
    h('button', { class: 'btn go big', id: 'intro-search', onclick: () => choose(true) }, 'Kom i gang'),
    h('p', { class: 'hint center' }, 'Når du kommer i gang, sender vi det første foto af hver vare til Google for at finde ud af, hvad det er. Du kan altid ændre det under Indstillinger.'),
    h('button', { class: 'btn text', id: 'intro-local', onclick: () => choose(false) }, 'Nej tak, genkend kun på telefonen'))];
}
